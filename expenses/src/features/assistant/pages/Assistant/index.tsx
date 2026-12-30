import { LuSparkles } from 'react-icons/lu';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from '@tanstack/react-router';
import {
  FiArrowUp,
  FiCheck,
  FiCopy,
  FiKey,
  FiList,
  FiMic,
  FiMicOff,
  FiPlus,
  FiRefreshCw,
  FiRotateCcw,
  FiShuffle,
  FiSquare,
} from 'react-icons/fi';
import PageSkeleton from '@shared/components/Common/Skeleton';
import { useLocalization } from '@shared/context/localization';
import { fetchExpenses } from '@features/expenses/api/expenses';
import { fetchLoans } from '@features/loans/api/loans';
import { useApiClient } from '@shared/hooks/useApiClient';
import { useExpenseData, useExpenseRaw } from '@stores/expenseStore';
import { useLoan } from '@stores/loanStore';
import {
  useGoalsEnabled,
  useLoansEnabled,
  useNetWorthEnabled,
} from '@stores/settingsStore';
import {
  modelLabel,
  providerForModel,
  retryTargetLabel,
} from '../../../../ai/config';
import { nextRetryTarget } from '../../../../ai/client';
import {
  buildFamilyPrompts,
  buildNetWorthPrompts,
} from '../../../../ai/featurePrompts';
import {
  hasActiveFamilyMembership,
  loadFamilyAiContext,
  type FamilyAiSnapshot,
} from '../../../../ai/tools/familyTools';
import { ChatMessage } from '../../../../ai/chatSession';
import { getAiItems } from '../../../../ai/data';
import { isAiDebugEnabled } from '../../../../ai/debug';
import { buildLoanPrompts } from '../../../../ai/loans';
import { buildDataPrompts } from '../../../../ai/dataPrompts';
import { useAiAccess } from '../../../../ai/hooks/useAiAccess';
import { useAiChat } from '../../../../ai/hooks/useAiChat';
import { useSpeechInput } from '../../../../ai/hooks/useSpeechInput';
import { getShareDescriptions } from '../../../../ai/storage';
import {
  SuggestedPrompt,
  pickSuggestedPrompts,
} from '../../../../ai/suggestedPrompts';
import VaulDrawer from '@shared/components/VaulDrawer';
import AiDebugPanel from '../../components/AiDebugPanel';
import AiMarkdown from '../../components/AiMarkdown';

const formatTokens = (tokens: number) =>
  tokens >= 1000 ? `${(tokens / 1000).toFixed(1)}k` : `${tokens}`;

const useCopy = (text: string) => {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard may be blocked (non-secure context / permissions).
    }
  };
  return { copied, copy };
};

const UserMessage: React.FC<{ text: string }> = ({ text }) => {
  const { t } = useLocalization();
  const { copied, copy } = useCopy(text);
  return (
    <div className="flex items-center justify-end gap-1.5">
      <button
        type="button"
        onClick={copy}
        aria-label={t('assistant.copy')}
        title={copied ? t('assistant.copied') : t('assistant.copy')}
        className={`shrink-0 rounded-md p-1.5 text-xs transition-colors ${
          copied
            ? 'bg-emerald-500/15 text-emerald-300'
            : 'text-app-muted hover:bg-white/5 hover:text-app-secondary'
        }`}
      >
        {copied ? <FiCheck /> : <FiCopy />}
      </button>
      <div className="max-w-[85%] rounded-2xl bg-[var(--color-app-accent)]/15 px-3.5 py-2 text-sm text-app-primary">
        {text}
      </div>
    </div>
  );
};

const ACTIVITY_KEYS: Record<string, string> = {
  Thinking: 'assistant.thinking',
  Working: 'assistant.working',
  'Looking up transactions': 'assistant.lookingUp',
  'Calculating totals': 'assistant.calculating',
  'Summarizing the month': 'assistant.summarizing',
  'Comparing periods': 'assistant.comparing',
  'Checking budgets': 'assistant.checkingBudgets',
  'Comparing budget and spend': 'assistant.comparingBudget',
  'Detecting spend spikes': 'assistant.detectingSpikes',
  'Tracking savings rate': 'assistant.savingsTrend',
  'Reviewing loans': 'assistant.reviewingLoans',
  'Reading the loan': 'assistant.readingLoan',
  'Looking up loan payments': 'assistant.loanPayments',
  'Simulating an extra payment': 'assistant.simulatingExtra',
  'Measuring extra payments': 'assistant.extraImpact',
  'Simulating extra payments': 'assistant.simulatingRecurring',
  'Solving the loan goal': 'assistant.solvingGoal',
  'Simulating a rate change': 'assistant.simulatingRate',
  'Reading the schedule': 'assistant.readingSchedule',
  'Comparing loans': 'assistant.comparingLoans',
  'Comparing prepay and invest': 'assistant.prepayVsInvest',
  'Simulating combined loan changes': 'assistant.simulatingScenario',
  'Suggesting a category': 'assistant.suggestingCategory',
  'Listing category tags': 'assistant.listingTags',
  'Finding similar expenses': 'assistant.findingSimilar',
  'Detecting recurring expenses': 'assistant.detectingRecurring',
  'Opening the transaction': 'assistant.openingTransaction',
  'Summarizing the days': 'assistant.summarizingDays',
  'Reading the category': 'assistant.readingCategory',
  'Reading the budget history': 'assistant.budgetHistory',
  'Reading the goal history': 'assistant.goalHistory',
  'Reading the member profile': 'assistant.memberProfile',
  'Looking up member spending': 'assistant.memberSpending',
  'Analyzing merchants': 'assistant.merchants',
  'Reviewing income sources': 'assistant.incomeSources',
  'Reviewing subscriptions': 'assistant.subscriptions',
  'Checking data quality': 'assistant.dataQuality',
  'Preparing the forecast': 'assistant.forecast',
  'Preparing budget recommendations': 'assistant.budgetAdvice',
  'Building the timeline': 'assistant.timeline',
};

const useOnline = () => {
  const [online, setOnline] = useState(navigator.onLine);
  useEffect(() => {
    const update = () => setOnline(navigator.onLine);
    window.addEventListener('online', update);
    window.addEventListener('offline', update);
    return () => {
      window.removeEventListener('online', update);
      window.removeEventListener('offline', update);
    };
  }, []);
  return online;
};

const AssistantMessage: React.FC<{
  message: ChatMessage;
  onRetry?: () => void;
  onRetryAlt?: () => void;
  onFollowUp?: (question: string) => void;
  onAddPrefill?: () => void;
  altModel?: string | null;
  /** Shown while the request is slow: restart with a smaller model. */
  slowAltModel?: string | null;
  onSwitchSlow?: () => void;
}> = ({
  message,
  onRetry,
  onRetryAlt,
  onFollowUp,
  onAddPrefill,
  altModel,
  slowAltModel,
  onSwitchSlow,
}) => {
  const { t } = useLocalization();
  const { copied, copy } = useCopy(message.text);
  const activity = message.activity
    ? t(ACTIVITY_KEYS[message.activity] || 'assistant.working')
    : '';

  return (
    <div className="flex items-start gap-2.5">
      <div
        className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[var(--color-app-accent)]/15 text-[var(--color-app-accent)]"
        aria-hidden
      >
        <LuSparkles />
      </div>
      <div className="min-w-0 flex-1">
        {message.activity && !message.text && (
          <p className="animate-pulse text-sm text-app-muted">{activity}…</p>
        )}
        {message.status === 'streaming' && slowAltModel && onSwitchSlow && (
          <div className="mb-2 flex flex-wrap items-center gap-2 text-xs text-app-muted">
            <span>{t('assistant.slowHint')}</span>
            <button
              type="button"
              onClick={onSwitchSlow}
              className="inline-flex items-center gap-1.5 rounded-md border border-white/12 bg-white/[0.07] px-2.5 py-1.5 text-app-primary transition-colors hover:border-[var(--color-app-accent)] hover:text-[var(--color-app-accent)]"
            >
              <FiRefreshCw />
              {providerForModel(message.slowModel) !==
              providerForModel(slowAltModel)
                ? t('assistant.slowRetryWithProvider').replace(
                    '{provider}',
                    retryTargetLabel(slowAltModel)
                  )
                : t('assistant.slowRetryWith').replace(
                    '{model}',
                    retryTargetLabel(slowAltModel)
                  )}
            </button>
          </div>
        )}
        {message.text && <AiMarkdown text={message.text} />}
        {message.status !== 'streaming' && message.text && (
          <div className="mt-2 flex flex-wrap items-center gap-1.5 text-xs text-app-muted">
            <button
              type="button"
              onClick={copy}
              aria-label={t('assistant.copy')}
              className={`inline-flex items-center gap-1.5 rounded-md px-2 py-1.5 transition-colors ${
                copied
                  ? 'bg-emerald-500/15 text-emerald-300'
                  : 'text-app-muted hover:bg-white/5 hover:text-app-secondary'
              }`}
            >
              {copied ? <FiCheck /> : <FiCopy />}
              <span>{copied ? t('assistant.copied') : t('assistant.copy')}</span>
            </button>
            {onRetry && (
              <button
                type="button"
                onClick={onRetry}
                className="inline-flex items-center gap-1 rounded-md px-2 py-1.5 hover:bg-white/5 hover:text-app-secondary"
              >
                <FiRefreshCw />
                {t('assistant.retry')}
              </button>
            )}
            {onRetryAlt && altModel && (
              <button
                type="button"
                onClick={onRetryAlt}
                className="inline-flex items-center gap-1 rounded-md px-2 py-1.5 hover:bg-white/5 hover:text-app-secondary"
              >
                <FiRefreshCw />
                {t('assistant.retryWith').replace(
                  '{model}',
                  retryTargetLabel(altModel)
                )}
              </button>
            )}
            {message.status === 'stopped' && (
              <span className="px-1.5">{t('assistant.stopped')}</span>
            )}
            {!!message.tokens && (
              <span className="px-1.5">
                {formatTokens(message.tokens)} {t('assistant.tokens')}
              </span>
            )}
            {modelLabel(message.model) && (
              <span className="px-1.5">{modelLabel(message.model)}</span>
            )}
          </div>
        )}
        {message.status === 'done' && message.prefill && onAddPrefill && (
          <button
            type="button"
            onClick={onAddPrefill}
            className="mt-3 inline-flex items-center gap-1.5 rounded-full border border-[var(--color-app-accent)]/40 bg-[var(--color-app-accent)]/10 px-3.5 py-2 text-[0.8rem] font-medium text-[var(--color-app-accent)] transition-colors hover:bg-[var(--color-app-accent)]/20"
          >
            <FiPlus />
            {t('assistant.addWithCategory')}
          </button>
        )}
        {message.status === 'done' &&
          !!message.followUps?.length &&
          onFollowUp && (
            <div className="mt-3 flex flex-wrap gap-2">
              {message.followUps.map((question) => (
                <button
                  key={question}
                  type="button"
                  onClick={() => onFollowUp(question)}
                  className="rounded-full border border-white/12 bg-white/[0.07] px-3.5 py-2 text-left text-[0.8rem] leading-snug text-app-primary transition-colors hover:border-[var(--color-app-accent)] hover:text-[var(--color-app-accent)]"
                >
                  {question}
                </button>
              ))}
            </div>
          )}
        {isAiDebugEnabled() && message.debug ? (
          <AiDebugPanel trace={message.debug} />
        ) : null}
      </div>
    </div>
  );
};

const AssistantHeader: React.FC<{ action?: React.ReactNode }> = ({
  action,
}) => {
  const { t } = useLocalization();
  return (
    <header className="relative z-10 flex min-h-[3.75rem] shrink-0 items-center justify-between gap-3 border-b border-white/[0.08] bg-[var(--color-app-bg)] px-4 py-3 md:px-6 lg:px-8">
      <h1 className="m-0 truncate text-2xl font-bold tracking-tight text-white">
        {t('assistant.title')}
      </h1>
      {action}
    </header>
  );
};

const Chat: React.FC<{
  apiKey: string;
  openrouterApiKey?: string;
}> = ({
  apiKey,
  openrouterApiKey = '',
}) => {
  const { t } = useLocalization();
  const {
    messages,
    busy,
    send,
    retry,
    stop,
    switchModel,
    reset,
    hasData,
    loans,
  } = useAiChat(apiKey, openrouterApiKey);
  const [input, setInput] = useState('');
  const raw = useExpenseRaw();
  const [suggestions, setSuggestions] = useState<SuggestedPrompt[] | null>(
    null
  );
  const [browsingSuggestions, setBrowsingSuggestions] = useState(false);
  const seenSuggestions = useRef(new Set<string>());
  const netWorthEnabled = useNetWorthEnabled();
  const goalsEnabled = useGoalsEnabled();
  const loansEnabled = useLoansEnabled();
  const [family, setFamily] = useState<FamilyAiSnapshot | null>(null);
  useEffect(() => {
    let cancelled = false;
    loadFamilyAiContext(getAiItems(raw || []))
      .then((snapshot) => {
        if (!cancelled) {
          setFamily(
            hasActiveFamilyMembership(snapshot) ? snapshot : null
          );
        }
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [raw]);

  const shuffleSuggestions = useCallback(() => {
    const next = pickSuggestedPrompts(
      [
        ...buildDataPrompts(getAiItems(raw || []), getShareDescriptions()),
        ...(loansEnabled ? buildLoanPrompts(loans) : []),
        ...buildFamilyPrompts(family),
        ...buildNetWorthPrompts({
          enabled: netWorthEnabled,
          goalsEnabled,
          hasLoans: loansEnabled && loans.length > 0,
        }),
      ],
      seenSuggestions.current
    );
    seenSuggestions.current = next.seen;
    setSuggestions(next.prompts);
  }, [raw, loans, family, netWorthEnabled, goalsEnabled, loansEnabled]);

  const sourceKey = `${raw?.length ? 'expenses' : ''}:${
    loansEnabled ? loans.length : 0
  }:${
    family
      ? `${family.householdId}:${family.totalsSource}${family.goals.length}`
      : 'nofamily'
  }:${netWorthEnabled}:${goalsEnabled}:${loansEnabled}`;
  const pickedFor = useRef('');
  useEffect(() => {
    if (!raw?.length && !(loansEnabled && loans.length)) return;
    if (pickedFor.current === sourceKey) return;
    pickedFor.current = sourceKey;
    seenSuggestions.current = new Set();
    shuffleSuggestions();
  }, [sourceKey, raw, loans, loansEnabled, shuffleSuggestions]);

  const online = useOnline();
  const endRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const location = useLocation();
  const navigate = useNavigate();
  const pendingPrompt = (location.state as { prompt?: string } | undefined)
    ?.prompt;
  const sentPromptRef = useRef<string | null>(null);

  useEffect(() => {
    if (
      !pendingPrompt ||
      !hasData ||
      !online ||
      busy ||
      sentPromptRef.current === pendingPrompt
    ) {
      return;
    }
    sentPromptRef.current = pendingPrompt;
    navigate({ to: location.pathname, replace: true, state: {} });
    send(pendingPrompt);
  }, [pendingPrompt, hasData, online, busy, navigate, location.pathname, send]);

  const lastMessage = messages[messages.length - 1];
  const lastText = lastMessage?.text;
  const lastFollowUps = lastMessage?.followUps?.length;
  useEffect(() => {
    if (browsingSuggestions) return;
    endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages.length, lastText, lastFollowUps, browsingSuggestions]);

  useEffect(() => {
    const el = inputRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 140)}px`;
  }, [input]);

  const speechPrefixRef = useRef('');
  // A final recognition result can arrive after send and would refill the box.
  const acceptSpeechRef = useRef(true);
  const speech = useSpeechInput((text) => {
    if (!acceptSpeechRef.current) return;
    setInput(
      speechPrefixRef.current ? `${speechPrefixRef.current} ${text}` : text
    );
  });

  const toggleSpeech = () => {
    if (speech.listening) {
      speech.stop();
      return;
    }
    acceptSpeechRef.current = true;
    speechPrefixRef.current = input.trim();
    speech.start();
  };

  const canSend = online && hasData && !busy && input.trim().length > 0;

  const submit = (text = input) => {
    if (!online || !hasData || busy || !text.trim()) return;
    acceptSpeechRef.current = false;
    speechPrefixRef.current = '';
    speech.stop();
    setBrowsingSuggestions(false);
    send(text);
    setInput('');
  };

  const placeholder = !online
    ? t('assistant.offline')
    : !hasData
      ? t('assistant.loadingData')
      : speech.listening
        ? t('assistant.listening')
        : t('assistant.placeholder');

  const suggestionList = suggestions && (
    <>
      <div className="flex w-full flex-col gap-2">
        {suggestions.map((prompt) => (
          <button
            key={prompt.text}
            type="button"
            disabled={!online || !hasData || busy}
            onClick={() => submit(prompt.text)}
            className="flex w-full items-start rounded-2xl border border-white/10 bg-white/[0.03] px-3.5 py-3 text-left text-sm leading-snug text-app-primary transition-colors hover:border-white/20 hover:bg-white/[0.05] active:bg-white/[0.07] disabled:opacity-50"
          >
            {prompt.text}
          </button>
        ))}
      </div>
      <button
        type="button"
        onClick={shuffleSuggestions}
        className="mt-3 inline-flex items-center gap-1.5 rounded-full border border-white/10 px-3 py-1.5 text-sm text-app-secondary hover:bg-white/[0.04]"
      >
        <FiShuffle />
        {t('assistant.moreIdeas')}
      </button>
    </>
  );

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <AssistantHeader
        action={
          messages.length > 0 ? (
            <button
              type="button"
              onClick={reset}
              aria-label={t('assistant.newChat')}
              title={t('assistant.newChat')}
              className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full border border-white/10 bg-white/[0.04] px-3 text-sm text-app-secondary hover:bg-white/[0.08] hover:text-app-primary"
            >
              <FiRotateCcw aria-hidden />
              <span>{t('assistant.newChat')}</span>
            </button>
          ) : null
        }
      />
      {messages.length === 0 ? (
        <div className="min-h-0 w-full min-w-0 flex-1 overflow-y-auto px-4 pb-3 md:px-6 lg:px-8">
          <p className="pt-4 text-sm leading-relaxed text-app-muted">
            {t('assistant.empty')}
          </p>
          <div className="mt-4">{suggestionList}</div>
        </div>
      ) : (
        <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-4 py-4 md:px-6 lg:px-8">
          {messages.map((message, index) => {
            const latest = index === messages.length - 1;
            const canRetry =
              latest &&
              (message.status === 'error' || message.status === 'stopped') &&
              online &&
              !busy;
            const retryKeys = {
              gemini: apiKey,
              openrouter: openrouterApiKey,
            };
            const altModel = canRetry
              ? (nextRetryTarget(message.failedModel || message.model, retryKeys)
                  ?.model ?? null)
              : null;
            const slowAltModel =
              message.status === 'streaming' && message.slowModel
                ? (nextRetryTarget(message.slowModel, retryKeys)?.model ??
                  null)
                : null;
            return message.role === 'user' ? (
              <UserMessage key={message.id} text={message.text} />
            ) : (
              <AssistantMessage
                key={message.id}
                message={message}
                onRetry={canRetry ? () => retry(message.id) : undefined}
                onRetryAlt={
                  altModel ? () => retry(message.id, altModel) : undefined
                }
                slowAltModel={slowAltModel}
                onSwitchSlow={
                  slowAltModel
                    ? () => switchModel(message.id, slowAltModel)
                    : undefined
                }
                onFollowUp={latest && !busy ? submit : undefined}
                onAddPrefill={
                  message.prefill
                    ? () =>
                        navigate({
                          to:
                            message.prefill?.kind === 'income'
                              ? '/expenses/income'
                              : '/expenses',
                          state: { prefill: message.prefill },
                        })
                    : undefined
                }
                altModel={altModel}
              />
            );
          })}
          <div ref={endRef} />
        </div>
      )}

      <VaulDrawer
        show={browsingSuggestions && messages.length > 0}
        onClose={(e) => {
          e?.preventDefault?.();
          setBrowsingSuggestions(false);
        }}
        title={t('assistant.showQuestions')}
      >
        {suggestionList}
      </VaulDrawer>

      <div className="shrink-0 border-t border-white/[0.06] px-4 pt-3 pb-2 md:px-6 lg:px-8">
        {messages.length > 0 && (
          <button
            type="button"
            onClick={() => setBrowsingSuggestions(true)}
            className="mb-2 inline-flex items-center gap-1.5 rounded-full border border-white/10 px-3 py-1.5 text-sm text-app-secondary hover:bg-white/[0.04]"
          >
            <FiList />
            {t('assistant.showQuestions')}
          </button>
        )}
        <form
          className="flex items-end gap-1.5 rounded-2xl border border-white/10 bg-white/[0.04] py-1.5 pr-1.5 pl-3"
          onSubmit={(e) => {
            e.preventDefault();
            submit();
          }}
        >
          <textarea
            ref={inputRef}
            rows={1}
            value={input}
            placeholder={placeholder}
            disabled={!online || !hasData}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                submit();
              }
            }}
            aria-label={t('assistant.message')}
            className={`max-h-[140px] min-h-9 min-w-0 flex-1 resize-none bg-transparent py-2 text-sm text-app-primary outline-none placeholder:truncate placeholder:text-app-muted disabled:opacity-60 ${
              input ? '' : 'truncate'
            }`}
          />
          {speech.supported && (
            <button
              type="button"
              onClick={toggleSpeech}
              disabled={!online || !hasData}
              aria-label={
                speech.listening
                  ? t('assistant.stopVoice')
                  : t('assistant.voice')
              }
              aria-pressed={speech.listening}
              title={
                speech.listening
                  ? t('assistant.stopVoice')
                  : t('assistant.voice')
              }
              className={`mb-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full disabled:opacity-40 ${
                speech.listening
                  ? 'bg-red-500/15 text-red-400'
                  : 'text-app-muted hover:bg-white/5 hover:text-app-secondary'
              }`}
            >
              {speech.listening ? <FiMicOff /> : <FiMic />}
            </button>
          )}
          {busy ? (
            <button
              type="button"
              onClick={stop}
              aria-label={t('assistant.stop')}
              className="mb-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[var(--color-app-accent)] text-[var(--color-btn-on-accent)]"
            >
              <FiSquare />
            </button>
          ) : (
            <button
              type="submit"
              disabled={!canSend}
              aria-label={t('assistant.send')}
              className="mb-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[var(--color-app-accent)] text-[var(--color-btn-on-accent)] disabled:opacity-40"
            >
              <FiArrowUp />
            </button>
          )}
        </form>
        <p
          className={`mt-2 text-center text-xs ${speech.error ? 'text-red-400' : 'text-app-muted'}`}
          role={speech.error ? 'alert' : undefined}
        >
          {speech.error ||
            (isAiDebugEnabled()
              ? t('assistant.debugDisclaimer')
              : t('assistant.disclaimer'))}
        </p>
      </div>
    </div>
  );
};

const Assistant = () => {
  const { t } = useLocalization();
  const { data: expenses, dataDispatch: expenseDispatch } = useExpenseData();
  const { data, dataDispatch } = useLoan();
  const apiClient = useApiClient();
  const { status, geminiApiKey, openrouterApiKey } = useAiAccess();

  const loansEnabled = useLoansEnabled();
  const loansFetched = useRef(false);
  useEffect(() => {
    if (!loansEnabled) return;
    if (loansFetched.current || data.loans || !apiClient) return;
    loansFetched.current = true;
    fetchLoans(apiClient, dataDispatch);
  }, [loansEnabled, data.loans, apiClient, dataDispatch]);

  useEffect(() => {
    if (!apiClient || !expenses.loading) return;
    fetchExpenses(apiClient, expenseDispatch);
  }, [apiClient, expenses.loading, expenseDispatch]);

  return (
    <div className="absolute inset-0 flex w-full flex-col pb-[calc(64px+env(safe-area-inset-bottom,0))] min-[1024px]:right-auto min-[1024px]:left-1/2 min-[1024px]:w-full min-[1024px]:max-w-[1100px] min-[1024px]:-translate-x-1/2">
      {status !== 'ready' && <AssistantHeader />}
      {status === 'loading' && <PageSkeleton className="px-4 md:px-6 lg:px-8" />}
      {status === 'missing' && (
        <div className="grid w-full min-h-0 flex-1 place-items-center px-6 py-8">
          <div
            className="box-border text-center"
            style={{ width: 'min(100%, 22rem)' }}
          >
            <div className="mx-auto mb-5 flex h-14 w-14 items-center justify-center rounded-2xl bg-[var(--color-app-accent)]/15 text-[var(--color-app-accent)]">
              <FiKey className="text-[26px]" aria-hidden />
            </div>
            <p className="m-0 text-sm leading-relaxed text-balance text-app-secondary">
              {t('assistant.needKey')}
            </p>
            <Link
              to="/expenses/user"
              className="mt-6 flex min-h-[44px] w-full items-center justify-center whitespace-nowrap rounded-xl bg-[var(--color-app-accent)] px-5 py-2.5 text-sm font-semibold text-[var(--color-btn-on-accent)] transition-opacity hover:opacity-90"
            >
              {t('assistant.openProfile')}
            </Link>
          </div>
        </div>
      )}
      {status === 'ready' && (
        <Chat apiKey={geminiApiKey} openrouterApiKey={openrouterApiKey} />
      )}
    </div>
  );
};

export default Assistant;
