import React, { Suspense, lazy } from 'react';
import {
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  redirect,
  useLocation,
} from '@tanstack/react-router';
import { ErrorBoundary } from '@shared/components/Common';
import PageSkeleton from '@shared/components/Common/Skeleton';
import { PAGE_CONTAINER_CLASS } from '@shared/utils/layoutClasses';
import Navbar from '@shared/components/Navbar';
import SyncStatusIndicator from '@shared/components/Common/SyncStatusIndicator';
import Income from '@features/incomes/pages/Income';
import Profile from '@shared/pages/Profile';

const LazyCharts = lazy(() => import('@features/expenses/pages/LazyCharts'));
const LazyTrips = lazy(() => import('@features/trips/pages/LazyTrips'));
const LazyAssistant = lazy(() => import('@features/assistant/pages/Assistant'));
const LazyOAuthConsent = lazy(() => import('@shared/pages/OAuthConsent'));
import Login from '@shared/pages/Login';
import NewHome from '@features/expenses/pages/NewHome';
import Loans from '@features/loans/pages/Loans';
import Loan from '@features/loans/pages/Loan';
import Goals from '@features/goals/pages/Goals';
import NetWorth from '@features/netWorth/pages/NetWorth';
import { logger } from '@shared/utils/logger';
import { getStoredToken } from '@shared/utils/authStorage';
import { useAuthState } from '@shared/context/context';
import { settingsStore } from '@stores/settingsStore';
import {
  needsEncryptionKey,
  useEncryptionState,
} from '../crypto/encryptionState';
import KeyNeededScreen from '../features/privacy/KeyNeededScreen';
import MigrationProgress from '../features/privacy/MigrationProgress';
import BiometricLockGate from '../features/privacy/BiometricLockGate';

function RouteFallback() {
  return (
    <div className={PAGE_CONTAINER_CLASS}>
      <PageSkeleton />
    </div>
  );
}

function requireAuth() {
  if (!getStoredToken()) throw redirect({ to: '/expenses/login' });
}

function requireGoalsEnabled() {
  requireAuth();
  if (!settingsStore.state.goalsEnabled) {
    throw redirect({ to: '/expenses/user' });
  }
}

function requireNetWorthEnabled() {
  requireAuth();
  if (!settingsStore.state.netWorthEnabled) {
    throw redirect({ to: '/expenses/user' });
  }
}

function requireLoansEnabled() {
  requireAuth();
  if (!settingsStore.state.loansEnabled) {
    throw redirect({ to: '/expenses/user' });
  }
}

function requireTripsEnabled() {
  requireAuth();
  if (!settingsStore.state.tripsEnabled) {
    throw redirect({ to: '/expenses/user' });
  }
}

function RootComponent() {
  const { token, userDetails } = useAuthState();
  const encryption = useEncryptionState();
  const lockedOut = !!token && needsEncryptionKey(encryption);
  const userId = String(userDetails?.current_user?.uid ?? '');
  const pathname = useLocation({ select: (location) => location.pathname });

  const shell = (
    <div className="h-dvh w-full max-w-full flex flex-col overflow-hidden bg-[var(--color-app-bg)]">
      <SyncStatusIndicator />
      <MigrationProgress />
      <Navbar />
      <main
        className="main-content flex-1 min-h-0 overflow-y-auto overflow-x-hidden pb-[calc(95px+env(safe-area-inset-bottom,0px))] w-full relative block scroll-smooth bg-[var(--color-app-bg)] overflow-touch"
      >
        {lockedOut ? (
          <KeyNeededScreen />
        ) : (
          <Suspense fallback={<RouteFallback />}>
            <ErrorBoundary
              resetKey={pathname}
              onError={(error, errorInfo) => {
                logger.error(
                  'Application error caught by ErrorBoundary:',
                  error,
                  errorInfo
                );
              }}
            >
              <Outlet />
            </ErrorBoundary>
          </Suspense>
        )}
      </main>
    </div>
  );

  if (!token || !userId) {
    return shell;
  }

  return <BiometricLockGate userId={userId}>{shell}</BiometricLockGate>;
}

const rootRoute = createRootRoute({
  component: RootComponent,
});

const indexRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/expenses',
  beforeLoad: requireAuth,
  component: NewHome,
});

const loginRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/expenses/login',
  component: Login,
});

const chartsRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/expenses/charts',
  beforeLoad: requireAuth,
  component: LazyCharts,
  pendingComponent: RouteFallback,
});

const incomeRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/expenses/income',
  beforeLoad: requireAuth,
  component: Income,
});

const loansRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/expenses/loans',
  beforeLoad: requireLoansEnabled,
  component: Loans,
});

const loanIdRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/expenses/loan/$id',
  beforeLoad: requireLoansEnabled,
  component: Loan,
});

const goalsRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/expenses/goals',
  beforeLoad: requireGoalsEnabled,
  component: Goals,
});

const netWorthRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/expenses/net-worth',
  beforeLoad: requireNetWorthEnabled,
  component: NetWorth,
});

const tripsRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/expenses/trips',
  validateSearch: (search: Record<string, unknown>): { trip?: string } => ({
    trip: typeof search.trip === 'string' && search.trip ? search.trip : undefined,
  }),
  beforeLoad: requireTripsEnabled,
  component: LazyTrips,
  pendingComponent: RouteFallback,
});

const assistantRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/expenses/assistant',
  beforeLoad: requireAuth,
  component: LazyAssistant,
  pendingComponent: RouteFallback,
});

const userRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/expenses/user',
  beforeLoad: requireAuth,
  component: Profile,
});

/** Supabase OAuth server sends users here to approve an external AI client. */
const oauthConsentRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/expenses/oauth/consent',
  component: LazyOAuthConsent,
  pendingComponent: RouteFallback,
});

const routeTree = rootRoute.addChildren([
  indexRoute,
  loginRoute,
  chartsRoute,
  incomeRoute,
  loansRoute,
  loanIdRoute,
  goalsRoute,
  netWorthRoute,
  tripsRoute,
  assistantRoute,
  userRoute,
  oauthConsentRoute,
]);

export const router = createRouter({
  routeTree,
  defaultPreload: 'intent',
});

declare module '@tanstack/react-router' {
  interface Register {
    router: typeof router;
  }
}
