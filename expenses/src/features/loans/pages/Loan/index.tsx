import React, { useEffect, useMemo, useState } from 'react';
import LoanDetails from '@features/loans/components/Loan/LoanDetails';
import LoanDashboard from '@features/loans/components/Loan/dashboard/LoanDashboard';
import LoanForm from '@features/loans/components/Loan/LoanForm';
import LoanSimulateDrawer from '@features/loans/components/Loan/LoanSimulateDrawer';
import VaulDrawer from '@shared/components/VaulDrawer';
import { Link, useNavigate, useParams } from '@tanstack/react-router';
import PaymentDetails from '@features/loans/components/Loan/PaymentDetails';
import PaymentForm from '@features/loans/components/Loan/PaymentForm';
import { Loader } from '@shared/components/Common';
import PageSkeleton from '@shared/components/Common/Skeleton';
import { BTN_SUBMIT_CLASS, FAB_CLASS } from '@shared/utils/layoutClasses';
import { useLoan } from '@shared/context/loan';
import {
  calculateDaysFrom,
  formatDate,
  formatMoney,
  formatNumber,
  transformDateFormat,
  transformToNumber,
  getLoanStatus,
} from '@shared/utils/utils';
import { fetchLoans as fetchLoansService } from '@features/loans/api/loans';
import { useApiClient } from '@shared/hooks/useApiClient';
import { useAmortization } from '@features/loans/hooks/useAmortization';
import {
  getNextRegularPayment,
  scheduleDateToFormDate,
  calculateInterestSavings,
  buildEventsFromApiPayments,
} from '@features/loans/utils/amortization';
import { calculateMilestones } from '@features/loans/utils/loanSimulation';
import { getEffectiveRateFromSchedule } from '@features/loans/utils/loanSnapshot';
import type { ApiLoan, ApiPaymentItem, LoanPaymentsEntry } from '@shared/type/types';
import {
  FiDollarSign,
  FiEdit2,
  FiPlus,
  FiCheckCircle,
  FiBarChart2,
  FiCalendar,
  FiClock,
  FiPercent,
  FiTrendingDown,
  FiAlertCircle,
  FiZap,
} from 'react-icons/fi';
import Notification from '@shared/components/Notification/Notification';
import { useLocalization } from '@shared/context/localization';
import { usePendingSyncIds } from '@shared/hooks/usePendingSyncIds';
import { useChartsThemeSync } from '@shared/context/highcharts';
import { PAGE_CONTAINER_CLASS } from '@shared/utils/layoutClasses';
import { localTodayString } from '@shared/utils/localDate';

const EPSILON = 0.001;

const isChangeMarkerRow = (row: {
  installment?: number | string;
  reduction?: number | string;
  interest?: number | string;
}): boolean =>
  row.installment === '-' && row.reduction === '-' && row.interest === '-';

const parseScheduleAmount = (value: number | string | undefined): number => {
  if (typeof value === 'number') return Number.isFinite(value) ? value : 0;
  if (value == null || value === '' || value === '-') return 0;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
};

/** Last time a value actually changed (ignores repeats of the same value). */
const findLastActualChange = (
  events: Array<{ date: string; rate?: number; new_principal?: number }>,
  initialValue: number,
  getValue: (event: {
    date: string;
    rate?: number;
    new_principal?: number;
  }) => number | undefined
): { date: string; value: number } | null => {
  let current = initialValue;
  let changeDate: string | null = null;
  let changeValue = initialValue;

  for (const event of events) {
    const next = getValue(event);
    if (next == null || !Number.isFinite(next)) continue;
    if (Math.abs(next - current) > EPSILON) {
      current = next;
      changeDate = event.date;
      changeValue = next;
    }
  }

  if (!changeDate || Math.abs(changeValue - initialValue) <= EPSILON) {
    return null;
  }

  return { date: changeDate, value: changeValue };
};

const sumPaidAfterMarker = (
  schedule: Array<{
    date?: string;
    installment?: number | string;
    reduction?: number | string;
    interest?: number | string;
    principal?: number | string;
    rate?: number | string;
    was_payed?: boolean | null;
  }>,
  change: { date: string; value: number },
  matchMarker: (
    row: {
      date?: string;
      principal?: number | string;
      rate?: number | string;
    },
    change: { date: string; value: number }
  ) => boolean,
  getPaidAmount: (row: {
    reduction?: number | string;
    interest?: number | string;
  }) => number
): number | null => {
  const markerIndex = schedule.findLastIndex(
    (row) => isChangeMarkerRow(row) && matchMarker(row, change)
  );

  const rowsAfterChange =
    markerIndex >= 0
      ? schedule.slice(markerIndex + 1)
      : schedule.filter((row) => {
          if (!row.date) return false;
          // Fallback: include paid rows on/after the change date, skip change markers.
          const [d1, m1, y1] = change.date.split('.');
          const [d2, m2, y2] = row.date.split('.');
          const changeKey = Number(`${y1}${m1.padStart(2, '0')}${d1.padStart(2, '0')}`);
          const rowKey = Number(`${y2}${m2.padStart(2, '0')}${d2.padStart(2, '0')}`);
          if (!Number.isFinite(changeKey) || !Number.isFinite(rowKey)) return false;
          if (rowKey < changeKey) return false;
          if (rowKey === changeKey && isChangeMarkerRow(row)) return false;
          return true;
        });

  if (markerIndex < 0 && rowsAfterChange.length === 0) return null;

  return Math.max(
    0,
    rowsAfterChange.reduce((sum, row) => {
      if (row.was_payed !== true) return sum;
      return sum + getPaidAmount(row);
    }, 0)
  );
};

const Loan: React.FC = () => {
  useChartsThemeSync();
  const { id } = useParams({ from: '/expenses/loan/$id' });
  const navigate = useNavigate();
  const { data, dataDispatch } = useLoan();
  const [showEditModal, setShowEditModal] = useState(false);
  const [showSimulate, setShowSimulate] = useState(false);
  const [showAddPaymentModal, setShowAddPaymentModal] = useState(false);
  const [prefillNextPayment, setPrefillNextPayment] = useState(false);
  const [loanFormEditSubmitting, setLoanFormEditSubmitting] = useState(false);
  const [paymentFormSubmitting, setPaymentFormSubmitting] = useState(false);
  const { loans } = data;
  const noData = data.loans === null;
  const { t } = useLocalization();
  const apiClient = useApiClient();

  // Event-driven pending sync tracking (no polling) - for payments
  const pendingPaymentIds = usePendingSyncIds(['payment']);

  useEffect(() => {
    if (noData && apiClient) {
      fetchLoansService(apiClient, dataDispatch);
    }
  }, [noData, apiClient, dataDispatch]);

  const loan = loans?.find((l) => l.id === id) as ApiLoan | undefined;
  const filteredData = (data?.payments as LoanPaymentsEntry[] | undefined)?.find(
    (item) => item?.loanId === id && item?.data?.length > 0
  );
  const paymentsForLoan = useMemo(
    () => (filteredData?.data ?? []) as ApiPaymentItem[],
    [filteredData?.data]
  );
  const amort = useAmortization(loan ?? null, paymentsForLoan);
  const interestSavings = useMemo(() => {
    try {
      return calculateInterestSavings(loan, paymentsForLoan);
    } catch {
      return 0;
    }
  }, [loan, paymentsForLoan]);
  const nextRegularPayment = useMemo(
    () => getNextRegularPayment(amort.schedule),
    [amort.schedule]
  );
  const emptyPaymentValues = useMemo(() => {
    const today = localTodayString();
    return {
      nid: '',
      title: '',
      field_date: today,
      field_rate: '',
      field_pay_installment: '',
      field_pay_single_fee: '',
      field_new_recurring_amount: '',
      field_new_principal: '',
      field_payment_method: '',
    };
  }, []);

  const prefilledPaymentValues = useMemo(() => {
    if (!nextRegularPayment) return emptyPaymentValues;
    return {
      nid: '',
      title: nextRegularPayment.title,
      field_date: scheduleDateToFormDate(nextRegularPayment.date),
      field_rate: '',
      field_pay_installment: nextRegularPayment.installment,
      field_pay_single_fee: '',
      field_new_recurring_amount: '',
      field_new_principal: '',
      field_payment_method: '',
    };
  }, [nextRegularPayment, emptyPaymentValues]);

  const addPaymentValues = prefillNextPayment
    ? prefilledPaymentValues
    : emptyPaymentValues;

  const openAddPayment = (prefill: boolean) => {
    setPrefillNextPayment(prefill);
    setShowAddPaymentModal(true);
  };

  const closeAddPayment = () => {
    setShowAddPaymentModal(false);
    setPrefillNextPayment(false);
  };

  const loanData = useMemo(
    () => ({
      start_date: transformDateFormat(loan?.sdt ?? ''),
      end_date: transformDateFormat(loan?.edt ?? ''),
      principal: transformToNumber(loan?.fp ?? 0),
      rate: transformToNumber(loan?.fr ?? 0),
    }),
    [loan?.sdt, loan?.edt, loan?.fp, loan?.fr]
  );

  const amortizationSchedule = amort.schedule;

  const loanEvents = useMemo(
    () => buildEventsFromApiPayments(paymentsForLoan),
    [paymentsForLoan]
  );

  const latestPrincipalChange = useMemo(
    () =>
      findLastActualChange(
        loanEvents,
        loanData.principal,
        (event) => event.new_principal
      ),
    [loanEvents, loanData.principal]
  );

  const latestRateChange = useMemo(
    () =>
      findLastActualChange(loanEvents, loanData.rate, (event) => event.rate),
    [loanEvents, loanData.rate]
  );

  /** Same cutoff as principal when refinanced; otherwise rate-change cutoff. */
  const currentLoanChange = latestPrincipalChange ?? latestRateChange;

  const currentLoanPrincipalPaid = useMemo(() => {
    if (!latestPrincipalChange) return null;
    return sumPaidAfterMarker(
      amortizationSchedule,
      latestPrincipalChange,
      (row, change) =>
        row.date === change.date &&
        Math.abs(parseScheduleAmount(row.principal) - change.value) <= EPSILON,
      (row) => parseScheduleAmount(row.reduction)
    );
  }, [amortizationSchedule, latestPrincipalChange]);

  const currentLoanInterestPaid = useMemo(() => {
    // Same cutoff/marker as principal (refinance), else rate change.
    // Same formula as page principalPaid, inverted:
    //   principalPaid = totalPaid - interestPaid - fees
    //   ⇒ interestPaid = totalPaid - principalPaid - fees
    if (!currentLoanChange) return null;

    const matchMarker = latestPrincipalChange
      ? (
          row: { date?: string; principal?: number | string; rate?: number | string },
          change: { date: string; value: number }
        ) =>
          row.date === change.date &&
          Math.abs(parseScheduleAmount(row.principal) - change.value) <= EPSILON
      : (
          row: { date?: string; principal?: number | string; rate?: number | string },
          change: { date: string; value: number }
        ) =>
          row.date === change.date &&
          Math.abs(parseScheduleAmount(row.rate) - change.value) <= EPSILON;

    const markerIndex = amortizationSchedule.findLastIndex(
      (row) => isChangeMarkerRow(row) && matchMarker(row, currentLoanChange)
    );

    const rowsAfterChange =
      markerIndex >= 0
        ? amortizationSchedule.slice(markerIndex + 1)
        : amortizationSchedule.filter((row) => {
            if (!row.date) return false;
            const [d1, m1, y1] = currentLoanChange.date.split('.');
            const [d2, m2, y2] = row.date.split('.');
            const changeKey = Number(
              `${y1}${m1.padStart(2, '0')}${d1.padStart(2, '0')}`
            );
            const rowKey = Number(
              `${y2}${m2.padStart(2, '0')}${d2.padStart(2, '0')}`
            );
            if (!Number.isFinite(changeKey) || !Number.isFinite(rowKey)) {
              return false;
            }
            if (rowKey < changeKey) return false;
            if (rowKey === changeKey && isChangeMarkerRow(row)) return false;
            return true;
          });

    if (markerIndex < 0 && rowsAfterChange.length === 0) return null;

    let totalPaid = 0;
    let principalPaidSince = 0;
    let feesPaidSince = 0;

    for (const row of rowsAfterChange) {
      if (row.was_payed !== true) continue;
      totalPaid += parseScheduleAmount(row.installment);
      principalPaidSince += parseScheduleAmount(row.reduction);
      feesPaidSince += parseScheduleAmount(row.fee);
    }

    return Math.max(0, totalPaid - principalPaidSince - feesPaidSince);
  }, [amortizationSchedule, currentLoanChange, latestPrincipalChange]);

  if (!loan) {
    // Loans list not loaded yet: keep the spinner. Loaded but missing: say so.
    if (loans == null) {
      return (
        <div className={PAGE_CONTAINER_CLASS}>
          <PageSkeleton />
        </div>
      );
    }
    return (
      <div
        className={`${PAGE_CONTAINER_CLASS} flex min-h-[70vh] flex-col items-center justify-center`}
      >
        <div
          role="alert"
          className="flex w-full max-w-sm flex-col items-center gap-5 px-2 text-center"
        >
          <div
            className="flex size-16 items-center justify-center rounded-full border border-white/10 bg-white/[0.04]"
            aria-hidden="true"
          >
            <FiAlertCircle className="size-8 text-app-muted" />
          </div>
          <div className="flex w-full flex-col gap-2">
            <h1 className="m-0 text-2xl font-semibold tracking-tight text-app-primary">
              {t('ux.loanNotFound')}
            </h1>
            <p className="m-0 text-pretty text-base leading-relaxed text-app-secondary">
              {t('ux.loanNotFoundDesc')}
            </p>
          </div>
          <Link
            to="/expenses/loans"
            className="inline-flex min-h-12 w-full items-center justify-center whitespace-nowrap rounded-xl bg-[var(--color-app-accent)] px-6 text-base font-semibold text-[var(--color-btn-on-accent)] transition-opacity hover:opacity-90"
          >
            {t('ux.backToLoans')}
          </Link>
        </div>
      </div>
    );
  }

  const loanStatus = getLoanStatus(String(loan?.fls ?? ''));
  const paydown = amort.paydown;
  const errorMessage = amort.error;

  // Sum ONLY actual (non-simulated) payments; include installment + any single-fee payments.
  // This keeps Paid/Remaining/Progress consistent with Principal Paid / Interest Paid (which are based on actual payments).
  const totalPaidAmount =
    filteredData?.data
      ?.filter((item) => Number(item.fisp ?? 0) === 0)
      .reduce((sum: number, item: ApiPaymentItem) => {
        const installment = parseFloat(String(item.fpi ?? '0')) || 0;
        const singleFee = parseFloat(String(item.fpsf ?? '0')) || 0;
        return sum + installment + singleFee;
      }, 0) ?? 0;

  // Use effective_principal from paydown (new_principal if refinanced, else init)
  const totalPrincipal =
    (paydown?.effective_principal ?? parseFloat(String(loan.fp ?? '0'))) ||
    parseFloat(String(loan.fp ?? '0'));
  const totalInstallments =
    (paydown?.sum_of_installments ?? 0) +
    (paydown?.remaining_principal ?? 0) +
    (paydown?.unpaid_interest ?? 0) +
    (paydown?.sum_of_fees ?? 0);

  // Progress excludes fees (both paid single fees and expected fees).
  const installmentsPaidAmount =
    filteredData?.data
      ?.filter((item) => Number(item.fisp ?? 0) === 0)
      .reduce(
        (sum: number, item: ApiPaymentItem) =>
          sum + (parseFloat(String(item.fpi ?? '0')) || 0),
        0
      ) ?? 0;
  const totalInstallmentsWithoutFees =
    totalInstallments - (paydown?.sum_of_fees ?? 0);

  const calculateProgress = () => {
    if (loanStatus === 'completed') return 100;
    if (loanStatus === 'pending') return 0;
    if (!loan.fp || !paydown) return 0;

    if (totalInstallmentsWithoutFees <= 0) return 0;

    const progressValue =
      (installmentsPaidAmount / totalInstallmentsWithoutFees) * 100;

    return Math.max(0, Math.min(progressValue, 100));
  };

  const progress = calculateProgress();

  // Remaining amount (principal + interest + fees left based on total installments)
  const remainingAmount = totalInstallments - (totalPaidAmount ?? 0);
  const remainingDisplay =
    loanStatus === 'completed' || loanStatus === 'pending'
      ? loanStatus === 'completed'
        ? t('common.completed')
        : t('loan.notStarted')
      : formatMoney(remainingAmount, { whole: true });

  const daysCalculated = paydown?.days_calculated || 0;

  // Calculate days passed and remaining
  const startDateParts = loanData.start_date?.split('.') || [];
  const [day, month, year] =
    startDateParts.length >= 3 ? startDateParts : ['01', '01', '2024'];
  const formattedStartDate = `${year}-${month}-${day}`;
  const daysSince = calculateDaysFrom(formattedStartDate);
  const daysPassed = daysSince > 0 ? Math.min(daysSince, daysCalculated) : 0;
  const daysRemaining = Math.max(daysCalculated - daysPassed, 0);

  // Calculate time-based metrics for progress section
  const monthsPassed = Math.floor(daysPassed / 30);
  const totalMonths = Math.ceil(daysCalculated / 30);

  const monthsPassedDisplay =
    loanStatus === 'active'
      ? `${monthsPassed} / ${totalMonths}`
      : loanStatus === 'completed'
        ? `${totalMonths} / ${totalMonths}`
        : t('loan.notStarted');

  const remainingMonths = Math.round(daysRemaining / 30.4375);
  const remainingYears = Math.floor(remainingMonths / 12);
  const remainingDuration = [
    remainingYears > 0 ? `${remainingYears}${t('loan.yearShort')}` : '',
    remainingMonths % 12 > 0 || remainingYears === 0
      ? `${remainingMonths % 12}${t('loan.monthShort')}`
      : '',
  ]
    .filter(Boolean)
    .join(' ');
  const daysRemainingDisplay =
    loanStatus === 'active'
      ? remainingMonths > 0
        ? `${remainingDuration} (${formatNumber(daysRemaining)} ${t('loan.daysUnit')})`
        : `${formatNumber(daysRemaining)} ${t('loan.daysUnit')}`
      : loanStatus === 'completed'
        ? t('common.completed')
        : t('loan.notStarted');

  // Get total interest paid from paydown calculation
  const interestPaid =
    loanStatus === 'pending' || !paydown ? 0 : paydown.interest_paid || 0;
  const interestPaidDisplay =
    loanStatus === 'pending'
      ? t('loan.notStarted')
      : formatMoney(interestPaid, { whole: true });

  // Fees paid from actual (non-simulated) payments only
  const feesPaidActual =
    filteredData?.data
      ?.filter((item) => Number(item.fisp ?? 0) === 0)
      .reduce((sum: number, item: ApiPaymentItem) => {
        const singleFee = parseFloat(String(item.fpsf ?? '0')) || 0;
        return sum + singleFee;
      }, 0) ?? 0;

  const interestSavingsValue =
    loanStatus === 'pending' || !paydown ? 0 : interestSavings;
  const interestSavingsDisplay =
    loanStatus === 'pending'
      ? t('loan.notStarted')
      : interestSavingsValue > 0
        ? formatMoney(interestSavingsValue, { whole: true })
        : formatMoney(0, { whole: true });

  // Principal paid from actual payments only (not simulated future)
  const principalPaid =
    loanStatus === 'pending' || !paydown
      ? 0
      : Math.max(0, (totalPaidAmount ?? 0) - (interestPaid ?? 0) - feesPaidActual);
  const principalPaidDisplay =
    loanStatus === 'pending'
      ? t('loan.notStarted')
      : formatMoney(principalPaid, { whole: true });

  const milestones = calculateMilestones(
    amortizationSchedule,
    totalPrincipal,
    principalPaid,
    paydown?.remaining_principal_after_paid ?? paydown?.remaining_principal
  );

  const totalInterestExpected =
    (paydown?.sum_of_interests ?? 0) + (paydown?.unpaid_interest ?? 0);
  const remainingInterest =
    loanStatus === 'pending' || !paydown
      ? 0
      : Math.max(0, totalInterestExpected - interestPaid);
  const remainingInterestDisplay =
    loanStatus === 'pending'
      ? t('loan.notStarted')
      : loanStatus === 'completed'
        ? t('common.completed')
        : formatMoney(remainingInterest, { whole: true });

  // Remaining principal after last actual payment (not simulated future)
  const remainingPrincipal =
    loanStatus === 'pending' || !paydown
      ? 0
      : paydown.remaining_principal_after_paid ?? paydown.remaining_principal ?? 0;
  const remainingPrincipalDisplay =
    loanStatus === 'pending' || loanStatus === 'completed'
      ? loanStatus === 'completed'
        ? t('common.completed')
        : t('loan.notStarted')
      : formatMoney(remainingPrincipal, { whole: true });

  const currentRate =
    loanStatus === 'pending' || !paydown
      ? loanData.rate || 0
      : getEffectiveRateFromSchedule(amortizationSchedule) ??
          (loanData.rate || 0);

  // Current daily interest (approx): remaining principal * APR / 365
  // Uses latest effective rate from the amortization schedule to reflect rate changes.
  const dailyInterest =
    loanStatus === 'pending' || !paydown
      ? 0
      : Math.max(0, remainingPrincipal * ((currentRate || 0) / 100) / 365);
  const dailyInterestDisplay =
    loanStatus === 'pending'
      ? t('loan.notStarted')
      : loanStatus === 'completed'
        ? t('common.completed')
        : formatMoney(dailyInterest);

  const iconTw = 'w-4 h-4 shrink-0 text-[var(--color-app-accent)]';

  return (
    <div className={`${PAGE_CONTAINER_CLASS} loan-container`}>
      {/* Header */}
      <div className="w-full mb-5 pt-4 flex flex-col items-stretch">
        <div className="flex items-start gap-2">
          <h1 className="flex-1 min-w-0 text-2xl font-bold text-white tracking-tight m-0 text-left">
            {loan?.title}
          </h1>
          <button
            type="button"
            onClick={() => setShowEditModal(true)}
            aria-label={t('loan.editLoan')}
            title={t('loan.editLoan')}
            className="inline-flex size-10 shrink-0 items-center justify-center rounded-lg text-app-muted hover:bg-white/8 hover:text-[var(--color-app-accent)] focus-visible:outline-2 focus-visible:outline-[var(--color-app-accent)]"
          >
            <FiEdit2 className="size-4" aria-hidden />
          </button>
        </div>
        {loan && (
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setShowSimulate(true)}
              className="inline-flex min-h-9 items-center gap-1.5 rounded-full border border-white/10 bg-white/[0.05] px-3.5 text-sm font-medium text-app-secondary transition-colors hover:border-[var(--color-border-accent)] hover:bg-white/[0.08] hover:text-[var(--color-app-accent)] focus-visible:outline-2 focus-visible:outline-[var(--color-app-accent)]"
            >
              <FiTrendingDown className="size-3.5 shrink-0" aria-hidden />
              <span>{t('simulate.openShort')}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                const name = String(loan.title || '').trim() || t('loan.loan');
                navigate({
                  to: '/expenses/assistant',
                  state: {
                    prompt: t('loan.askAiPrompt').replace('{name}', name),
                  },
                });
              }}
              className="inline-flex min-h-9 items-center gap-1.5 rounded-full border border-white/10 bg-white/[0.05] px-3.5 text-sm font-medium text-app-secondary transition-colors hover:border-[var(--color-border-accent)] hover:bg-white/[0.08] hover:text-[var(--color-app-accent)] focus-visible:outline-2 focus-visible:outline-[var(--color-app-accent)]"
            >
              <FiZap className="size-3.5 shrink-0" aria-hidden />
              <span>{t('loan.askAiShort')}</span>
            </button>
          </div>
        )}
      </div>

      {/* Error Message */}
      {errorMessage && (
        <div className="mb-6">
          <Notification message={errorMessage} type="error" />
        </div>
      )}

      {/* HERO: Payment progress */}
      <div className="bg-gradient-to-br from-white/[0.07] to-white/[0.03] border border-white/10 rounded-2xl p-6 pb-5 mb-5 shadow-lg">
        <h2 className="text-xs font-semibold text-white/50 uppercase tracking-wider mb-2 m-0">
          {t('loan.paymentProgress')}
        </h2>
        <div className="mb-1">
          <span className="text-4xl font-extrabold text-white tracking-tight tabular-nums sm:text-3xl">
            {formatNumber(progress)}%
          </span>
        </div>
        <p className="m-0 mb-3 text-xs leading-snug text-white/45">
          {t('loan.paymentProgressHint')}
        </p>
        <div
          role="progressbar"
          aria-label={t('loan.paymentProgress')}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(progress)}
          className="w-full h-3 rounded-md bg-black/20 overflow-hidden shadow-inner"
        >
          <div
            className="h-full rounded-md bg-gradient-to-r from-[var(--color-app-accent)] to-[var(--color-app-accent-hover)] transition-[width] duration-500"
            style={{ width: `${progress}%` }}
          />
        </div>
        {milestones.length > 0 && (
          <div className="mt-4 grid grid-cols-4 gap-2">
            <p className="col-span-4 m-0 mb-1 text-xs leading-snug text-white/45">
              {t('loan.milestones.principalCaption')}
            </p>
            {milestones.map((m) => (
              <div key={m.id} className="min-w-0 text-center">
                <div
                  className={`text-sm font-semibold tabular-nums ${
                    m.completed
                      ? 'text-[var(--color-app-accent)]'
                      : 'text-white/45'
                  }`}
                >
                  {m.percent}%
                </div>
                <div className="mt-0.5 text-[0.7rem] leading-tight text-white/45 tabular-nums">
                  {m.date ? formatDate(m.date) : t('loan.milestones.estimated')}
                </div>
              </div>
            ))}
          </div>
        )}
        <div className="flex flex-wrap gap-4 mt-4 pt-4 border-t border-white/5 text-sm text-white/55">
          <span className="inline-flex items-center gap-2">
            <FiCalendar className={iconTw} />
            <span>{t('loan.monthsPassed')}: <strong className="text-white font-semibold">{monthsPassedDisplay}</strong></span>
          </span>
          <span className="inline-flex items-center gap-2">
            <FiClock className={iconTw} />
            <span>{t('loan.timeRemaining')}: <strong className="text-white font-semibold">{daysRemainingDisplay}</strong></span>
          </span>
        </div>
      </div>

      {/* Dashboard: KPIs, upcoming payments */}
      <LoanDashboard
        paydown={paydown}
        schedule={amortizationSchedule}
        loanStatus={loanStatus}
        totalPrincipal={totalPrincipal}
        totalPaidAmount={totalPaidAmount}
        remainingDisplay={remainingPrincipalDisplay}
        onAddPayment={() => openAddPayment(true)}
        detailRows={
          <>
            <div className="flex items-center justify-between py-3 px-4 border-b border-white/5">
              <span className="inline-flex items-center gap-2 text-[0.825rem] text-white/55 font-medium">
                <FiCalendar className={iconTw} />
                {t('loan.startDate')}
              </span>
              <span className="text-sm font-semibold text-white tabular-nums text-right">
                {loanData.start_date || '-'}
              </span>
            </div>
            <div className="flex items-center justify-between py-3 px-4 border-b border-white/5">
              <span className="inline-flex items-center gap-2 text-[0.825rem] text-white/55 font-medium">
                <FiCalendar className={iconTw} />
                {t('loan.endDate')}
              </span>
              <span className="text-sm font-semibold text-white tabular-nums text-right">
                {loanData.end_date ||
                  (amortizationSchedule.length > 0
                    ? (() => {
                        const lastRow =
                          amortizationSchedule[amortizationSchedule.length - 1];
                        if (Array.isArray(lastRow)) return lastRow[0] || '-';
                        return lastRow?.date || '-';
                      })()
                    : '-')}
              </span>
            </div>
            <div className="flex items-center justify-between py-3 px-4 border-b border-white/5">
              <span className="inline-flex items-center gap-2 text-[0.825rem] text-white/55 font-medium">
                <FiBarChart2 className={iconTw} />
                {t('common.total')}
              </span>
              <span className="text-sm font-semibold text-white tabular-nums text-right">
                {formatMoney(totalInstallments, { whole: true })}
              </span>
            </div>
            <div className="flex items-center justify-between py-3 px-4 border-b border-white/5">
              <span className="inline-flex items-center gap-2 text-[0.825rem] text-white/55 font-medium">
                <FiPercent className={iconTw} />
                {t('ux.interestPaid')}
              </span>
              <span className="text-sm font-semibold text-white tabular-nums text-right">
                {interestPaidDisplay}
              </span>
            </div>
            <div className="flex items-center justify-between py-3 px-4 border-b border-white/5">
              <span className="inline-flex items-center gap-2 text-[0.825rem] text-white/55 font-medium">
                <FiPercent className={iconTw} />
                {t('loan.remainingInterest')}
              </span>
              <span className="text-sm font-semibold text-white tabular-nums text-right">
                {remainingInterestDisplay}
              </span>
            </div>
            <div className="flex items-center justify-between py-3 px-4 border-b border-white/5">
              <span className="inline-flex items-center gap-2 text-[0.825rem] text-white/55 font-medium">
                <FiPercent className={iconTw} />
                {t('loan.dailyInterest')}
              </span>
              <span className="text-sm font-semibold text-white tabular-nums text-right">
                {dailyInterestDisplay}
              </span>
            </div>
            <div className="flex items-center justify-between py-3 px-4 border-b border-white/5">
              <span className="inline-flex items-center gap-2 text-[0.825rem] text-white/55 font-medium">
                <FiTrendingDown className={iconTw} />
                {t('loan.interestSavings')}
              </span>
              <span className="text-sm font-semibold text-white tabular-nums text-right">
                {interestSavingsDisplay}
              </span>
            </div>
            <div className="flex items-center justify-between py-3 px-4 border-b border-white/5">
              <span className="inline-flex items-center gap-2 text-[0.825rem] text-white/55 font-medium">
                <FiCheckCircle className={iconTw} />
                {t('loan.principalPaid')}
              </span>
              <span className="text-sm font-semibold text-white tabular-nums text-right">
                {principalPaidDisplay}
              </span>
            </div>
            {currentLoanInterestPaid !== null && (
              <div className="flex items-center justify-between py-3 px-4 border-b border-white/5">
                <span className="inline-flex items-center gap-2 text-[0.825rem] text-white/55 font-medium">
                  <FiPercent className={iconTw} />
                  {t('loan.currentLoanInterestPaid')}
                </span>
                <span className="text-sm font-semibold text-white tabular-nums text-right">
                  {formatMoney(currentLoanInterestPaid, { whole: true })}
                </span>
              </div>
            )}
            {currentLoanPrincipalPaid !== null && (
              <div className="flex items-center justify-between py-3 px-4 border-b border-white/5">
                <span className="inline-flex items-center gap-2 text-[0.825rem] text-white/55 font-medium">
                  <FiCheckCircle className={iconTw} />
                  {t('loan.currentLoanPrincipalPaid')}
                </span>
                <span className="text-sm font-semibold text-white tabular-nums text-right">
                  {formatMoney(currentLoanPrincipalPaid, { whole: true })}
                </span>
              </div>
            )}
            <div className="flex items-center justify-between py-3 px-4">
              <span className="inline-flex items-center gap-2 text-[0.825rem] text-white/55 font-medium">
                <FiAlertCircle className={iconTw} />
                {t('loan.remaining')}
              </span>
              <span className="text-sm font-semibold text-white tabular-nums text-right">
                {remainingDisplay}
              </span>
            </div>
          </>
        }
      />

      {/* Loan Sections */}
      <div className="flex flex-col gap-8 w-full mt-5 sm:gap-6">
        {/* Payment Details Section */}
        <div className="w-full">
          <div className="flex items-center justify-center gap-3 pt-2 pb-3 mb-4 border-b border-white/5">
            <FiDollarSign className="text-xl text-[var(--color-app-accent)]" />
            <h3 className="text-lg font-semibold text-white m-0">{t('loan.paymentHistory')}</h3>
          </div>
          <PaymentDetails
            loan={loan}
            payments={filteredData?.data || []}
            totalPaidAmount={totalPaidAmount}
            pendingSyncIds={pendingPaymentIds}
          />
        </div>

        {/* Loan Details Section (Amortization) */}
        <div className="w-full">
          <LoanDetails
            loanData={loanData}
            loan={paydown}
            amortizationSchedule={amortizationSchedule}
            totalPaidAmount={totalPaidAmount}
          />
        </div>
      </div>

      {/* Edit Loan Drawer */}
      <VaulDrawer
        show={showEditModal}
        onClose={(e) => {
          e.preventDefault();
          setShowEditModal(false);
        }}
        title={t('loan.editLoan')}
        footer={
          <button
            type="submit"
            form="loan-form-edit"
            disabled={loanFormEditSubmitting}
            className={BTN_SUBMIT_CLASS}
          >
            {loanFormEditSubmitting ? (
              <Loader variant="on-button" />
            ) : (
              <>
                <FiEdit2 />
                <span>{t('loan.editLoan')}</span>
              </>
            )}
          </button>
        }
      >
        <LoanForm
          formType={'edit'}
          values={{
            nid: loan.id,
            title: loan.title,
            field_principal: loan.fp,
            field_start_date: loan.sdt,
            field_end_date: loan.edt,
            field_rate: loan.fr,
            field_payment_method: loan.fpm || 'equal_installment',
            field_initial_fee: loan.fif,
            field_rec_first_payment_date: loan.pdt,
            field_recurring_payment_day: loan.frpd,
            field_loan_status: loan.fls,
          }}
          hideSubmitButton={true}
          onFormReady={(_submitHandler, isSubmitting) => {
            setLoanFormEditSubmitting(isSubmitting);
          }}
          onSuccess={() => {
            setShowEditModal(false);
            // UI update is handled by useFormSubmit, only fetch if online
            if (navigator.onLine && apiClient) {
              fetchLoansService(apiClient, dataDispatch);
            }
          }}
        />
      </VaulDrawer>

      {/* Add Payment Drawer */}
      <VaulDrawer
        show={showAddPaymentModal}
        onClose={(e) => {
          e.preventDefault();
          closeAddPayment();
        }}
        title={t('loan.addPayment')}
        footer={
          <button
            type="submit"
            form="payment-form-add"
            disabled={paymentFormSubmitting}
            className={BTN_SUBMIT_CLASS}
          >
            {paymentFormSubmitting ? (
              <Loader variant="on-button" />
            ) : (
              <>
                <FiPlus />
                <span>{t('loan.addPayment')}</span>
              </>
            )}
          </button>
        }
      >
        <PaymentForm
          key={
            showAddPaymentModal
              ? `add-${prefillNextPayment ? 'prefill' : 'empty'}-${addPaymentValues.field_date}-${addPaymentValues.field_pay_installment}`
              : 'add-closed'
          }
          formType="add"
          values={addPaymentValues}
          startDate={loan.sdt}
          endDate={loan.edt}
          hideSubmitButton={true}
          onFormReady={(_submitHandler, isSubmitting) => {
            setPaymentFormSubmitting(isSubmitting);
          }}
          onSuccess={() => {
            closeAddPayment();
            if (navigator.onLine && apiClient) {
              fetchLoansService(apiClient, dataDispatch);
            }
          }}
        />
      </VaulDrawer>

      {loan && (
        <LoanSimulateDrawer
          show={showSimulate}
          onClose={() => setShowSimulate(false)}
          loan={loan}
          payments={paymentsForLoan}
        />
      )}

      {/* Floating Action Button */}
      <button
        onClick={() => openAddPayment(false)}
        className={FAB_CLASS}
        title={t('loan.addPayment')}
        aria-label={t('loan.addPayment')}
      >
        <FiPlus />
      </button>

    </div>
  );
};

export default Loan;
