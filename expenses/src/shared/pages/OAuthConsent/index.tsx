import React from 'react';
import { FiCheck, FiLink, FiLogIn, FiX } from 'react-icons/fi';
import { useLocalization } from '@shared/context/localization';
import { getStoredCurrentUser } from '@shared/utils/authStorage';
import { logger } from '@shared/utils/logger';
import { getSupabaseClient } from '../../../data/providers/supabase/client';

interface ConsentRequest {
  appName: string;
  email: string;
  redirectHost: string;
}

type Problem = 'invalid' | 'failed' | 'framed' | 'otherAccount';

type View =
  | { kind: 'loading' }
  | { kind: 'signIn' }
  | { kind: 'consent'; request: ConsentRequest }
  | { kind: 'problem'; problem: Problem };

const authorizationId = () =>
  new URLSearchParams(window.location.search).get('authorization_id') || '';

/** Supabase returns to registered addresses; still refuse anything that is not a web page. */
const leaveTo = (redirectUrl: string) => {
  const url = new URL(redirectUrl);
  const isLocal = ['localhost', '127.0.0.1'].includes(url.hostname);
  if (url.protocol !== 'https:' && !(url.protocol === 'http:' && isLocal)) {
    throw new Error('Unexpected redirect address');
  }
  window.location.assign(url.href);
};

/** The user the app is signed in as with Supabase, if any. */
const appUserId = () => {
  const stored = getStoredCurrentUser() as {
    provider?: string;
    current_user?: { uid?: string | number };
  } | null;
  return stored?.provider === 'supabase'
    ? String(stored.current_user?.uid || '')
    : '';
};

const loadView = async (id: string): Promise<View> => {
  if (window.top !== window.self) return { kind: 'problem', problem: 'framed' };
  if (!id) return { kind: 'problem', problem: 'invalid' };

  const { auth } = getSupabaseClient();
  const { data: sessionData } = await auth.getSession();
  const user = sessionData.session?.user;
  if (!user) return { kind: 'signIn' };

  // The app and this page share one Supabase session. If the sign-in here was
  // for someone else, drop it so the app never runs with the wrong account.
  const currentUser = appUserId();
  if (currentUser && currentUser !== user.id) {
    await auth.signOut({ scope: 'local' });
    return { kind: 'problem', problem: 'otherAccount' };
  }

  const { data, error } = await auth.oauth.getAuthorizationDetails(id);
  if (error || !data) {
    logger.error('OAuth authorization request failed:', error);
    return { kind: 'problem', problem: 'invalid' };
  }
  if (!('authorization_id' in data)) {
    // Approved earlier for the same app.
    leaveTo(data.redirect_url);
    return { kind: 'loading' };
  }
  return {
    kind: 'consent',
    request: {
      appName: data.client.name || data.client.id,
      email: data.user.email,
      redirectHost: new URL(data.redirect_uri).host,
    },
  };
};

const buttonClass =
  'flex items-center justify-center gap-3 w-full py-3 px-6 text-base font-semibold min-h-[48px] rounded-xl border border-[var(--color-border-subtle)] transition-colors disabled:opacity-50 disabled:cursor-not-allowed';
const primaryClass = `${buttonClass} bg-[var(--color-app-accent)] text-[var(--color-btn-on-accent)] hover:bg-[var(--color-app-accent-hover)]`;
const secondaryClass = `${buttonClass} text-[var(--color-text-primary)] hover:bg-[var(--color-app-bg)]`;

const OAuthConsent = () => {
  const { t } = useLocalization();
  const [id] = React.useState(authorizationId);
  const [view, setView] = React.useState<View>({ kind: 'loading' });
  const [busy, setBusy] = React.useState(false);
  const [failed, setFailed] = React.useState(false);

  React.useEffect(() => {
    let cancelled = false;
    loadView(id)
      .catch((error): View => {
        logger.error('OAuth consent failed to load:', error);
        return { kind: 'problem', problem: 'failed' };
      })
      .then((next) => {
        if (!cancelled) setView(next);
      });
    return () => {
      cancelled = true;
    };
  }, [id]);

  /** Runs one action; the page navigates away when it succeeds. */
  const run = async (action: () => Promise<void>) => {
    setBusy(true);
    setFailed(false);
    try {
      await action();
    } catch (error) {
      logger.error('OAuth consent action failed:', error);
      setFailed(true);
      setBusy(false);
    }
  };

  const signIn = () =>
    run(async () => {
      const { error } = await getSupabaseClient().auth.signInWithOAuth({
        provider: 'google',
        options: {
          redirectTo: `${window.location.origin}/expenses/oauth/consent?authorization_id=${encodeURIComponent(id)}`,
          queryParams: { prompt: 'select_account' },
        },
      });
      if (error) throw error;
    });

  const decide = (approve: boolean) =>
    run(async () => {
      const { oauth } = getSupabaseClient().auth;
      const options = { skipBrowserRedirect: true };
      const { data, error } = approve
        ? await oauth.approveAuthorization(id, options)
        : await oauth.denyAuthorization(id, options);
      if (error) throw error;
      leaveTo(data.redirect_url);
    });

  const appName = view.kind === 'consent' ? view.request.appName : '';
  const withApp = (key: string) => t(key).replace('{app}', () => appName);

  return (
    <div className="flex flex-col items-center justify-center min-h-full w-full p-6 box-border bg-[var(--color-app-bg)]">
      <div className="w-full max-w-[420px] rounded-3xl border border-[var(--color-border-subtle)] bg-[var(--color-surface)] p-6 md:p-8 flex flex-col gap-5 text-[var(--color-text-primary)]">
        {view.kind === 'loading' ? (
          <p role="status" className="text-center">
            {t('common.loading')}
          </p>
        ) : null}

        {view.kind === 'problem' ? (
          <p role="alert" className="text-center leading-relaxed">
            {t(`oauthConsent.${view.problem}`)}
          </p>
        ) : null}

        {view.kind === 'signIn' ? (
          <>
            <p className="text-center leading-relaxed">
              {t('oauthConsent.signIn')}
            </p>
            <button
              type="button"
              className={primaryClass}
              disabled={busy}
              onClick={signIn}
            >
              <FiLogIn aria-hidden />
              {t('login.signInWithGoogle')}
            </button>
          </>
        ) : null}

        {view.kind === 'consent' ? (
          <>
            <div className="flex flex-col items-center gap-3 text-center">
              <FiLink
                className="text-2xl text-[var(--color-app-accent)]"
                aria-hidden
              />
              <h1 className="text-2xl font-semibold break-words max-w-full">
                {withApp('oauthConsent.title')}
              </h1>
              <p className="text-[var(--color-text-muted)] leading-relaxed">
                {withApp('oauthConsent.intro')}
              </p>
            </div>
            <ul className="flex flex-col gap-3 text-sm leading-relaxed">
              <li className="flex gap-3">
                <FiCheck className="mt-1 shrink-0" aria-hidden />
                {t('oauthConsent.canRead')}
              </li>
              <li className="flex gap-3">
                <FiX className="mt-1 shrink-0" aria-hidden />
                {t('oauthConsent.cannot')}
              </li>
            </ul>
            <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-sm">
              <dt className="text-[var(--color-text-muted)]">
                {t('oauthConsent.account')}
              </dt>
              <dd className="break-all text-right">{view.request.email}</dd>
              <dt className="text-[var(--color-text-muted)]">
                {t('oauthConsent.redirect')}
              </dt>
              <dd className="break-all text-right">
                {view.request.redirectHost}
              </dd>
            </dl>
            <div className="flex flex-col gap-3">
              <button
                type="button"
                className={primaryClass}
                disabled={busy}
                onClick={() => decide(true)}
              >
                {t('oauthConsent.approve')}
              </button>
              <button
                type="button"
                className={secondaryClass}
                disabled={busy}
                onClick={() => decide(false)}
              >
                {t('oauthConsent.deny')}
              </button>
            </div>
          </>
        ) : null}

        {failed ? (
          <p role="alert" className="text-center text-sm text-red-400">
            {t('oauthConsent.failed')}
          </p>
        ) : null}
      </div>
    </div>
  );
};

export default OAuthConsent;
