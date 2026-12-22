import { isOnline } from '@shared/utils/indexedDB';
import type {
  DataProvider,
  DataProviderHooks,
} from '../../dataProvider';
import type {
  ApiLoan,
  PaymentRecord,
  ProfilePatch,
  ProviderResult,
  TransactionOrIncomeItem,
  UserProfile,
  WriteResult,
} from '../../types';
import { getSupabaseClient } from './client';
import {
  loanFromRow,
  loanRowFromBody,
  paymentFromRow,
  paymentRowFromBody,
  profileFromRow,
  profileUpdateFromPatch,
  transactionFromRow,
  transactionRowFromBody,
} from './mappers';
import { isUuid, resolveEntityId } from './stableId';
import * as householdApi from './household';
import { retryWithBackoff } from '@shared/utils/retry';
import { seedProfileCache } from '../../profileCache';
import {
  invalidateHouseholdCache,
  seedHouseholdCache,
} from '../../householdCache';

export function createSupabaseDataProvider(): DataProvider {
  let token = '';
  let hooks: DataProviderHooks = {};
  let userId = '';
  /** Avoid hammering /auth/v1/token after a bad refresh. */
  let authSyncFailed = false;

  const failOffline = <T,>(): ProviderResult<T> => ({
    success: false,
    error: new Error('No internet connection'),
  });

  const readStoredAuth = () => {
    try {
      return JSON.parse(localStorage.getItem('currentUser') || '{}') as Record<
        string,
        unknown
      >;
    } catch {
      return {};
    }
  };

  const persistClientSession = (session: {
    access_token: string;
    refresh_token: string;
  }) => {
    try {
      const stored = readStoredAuth();
      const next = {
        ...stored,
        access_token: session.access_token,
        jwt_token: session.access_token,
        refresh_token: session.refresh_token,
      };
      localStorage.setItem('currentUser', JSON.stringify(next));
      token = session.access_token;
    } catch {
      // ignore
    }
  };

  const sessionStillValid = (expiresAt: number | undefined) => {
    if (!expiresAt) return false;
    return expiresAt > Math.floor(Date.now() / 1000) + 30;
  };

  const applySession = (session: {
    access_token: string;
    refresh_token: string;
    user?: { id?: string } | null;
  }) => {
    authSyncFailed = false;
    persistClientSession({
      access_token: session.access_token,
      refresh_token: session.refresh_token,
    });
    if (session.user?.id) userId = String(session.user.id);
  };

  const ensureAuth = async () => {
    const supabase = getSupabaseClient();
    const stored = readStoredAuth();
    const refresh =
      (stored.refresh_token as string | undefined) ||
      ((stored as { refreshToken?: string }).refreshToken as string | undefined) ||
      '';
    const storedUid = String(
      (stored.current_user as { uid?: string } | undefined)?.uid || ''
    );

    let { data: existing } = await supabase.auth.getSession();
    const live = existing.session;
    const liveOk =
      !!live?.access_token && sessionStillValid(live.expires_at);

    if (liveOk && live) {
      // Client already has a fresh JWT (possibly rotated by autoRefresh).
      if (live.access_token !== token || live.refresh_token !== refresh) {
        applySession(live);
      }
    } else if (!authSyncFailed) {
      // 1) Refresh via client storage first (avoids stale app refresh_token 400s).
      let restored = false;
      if (live?.refresh_token || refresh) {
        const { data, error } = await supabase.auth.refreshSession();
        if (!error && data.session) {
          existing = data;
          applySession(data.session);
          restored = true;
        }
      }
      // 2) Fall back to restoring from app-stored tokens.
      if (!restored && token && refresh) {
        const { data, error } = await supabase.auth.setSession({
          access_token: token,
          refresh_token: refresh,
        });
        if (!error && data.session) {
          existing = data;
          applySession(data.session);
          restored = true;
        }
      }
      if (!restored) {
        authSyncFailed = true;
        if (token || refresh || live) {
          hooks.onSessionExpired?.();
        }
      }
    }

    // Prefer session / cached uid — avoid /auth/v1/user on every API call.
    const sessionUid = existing.session?.user?.id
      ? String(existing.session.user.id)
      : '';
    if (sessionUid) {
      userId = sessionUid;
    } else if (storedUid && !authSyncFailed) {
      userId = storedUid;
    } else if (authSyncFailed) {
      userId = '';
    }
    return {
      supabase,
      userId,
      authenticated: !authSyncFailed && sessionStillValid(existing.session?.expires_at),
    };
  };

  const onAuthError = (error: {
    message?: string;
    code?: string;
    status?: number;
  } | null) => {
    const msg = (error?.message || '').toLowerCase();
    if (
      msg.includes('jwt') ||
      msg.includes('session') ||
      msg.includes('refresh') ||
      msg.includes('expired') ||
      msg.includes('unauthorized') ||
      error?.code === 'PGRST301' ||
      error?.status === 401
    ) {
      authSyncFailed = true;
      hooks.onSessionExpired?.();
    }
  };

  const isAuthFailure = (error: unknown): boolean => {
    if (!error || typeof error !== 'object') return false;
    const status = Number((error as { status?: number }).status || 0);
    const code = String((error as { code?: string }).code || '');
    const msg = String(
      (error as { message?: string }).message || error
    ).toLowerCase();
    return (
      status === 401 ||
      code === 'PGRST301' ||
      msg.includes('jwt') ||
      msg.includes('unauthorized') ||
      msg.includes('session') ||
      msg.includes('expired')
    );
  };

  const recoverAuthOnce = async (): Promise<boolean> => {
    authSyncFailed = false;
    const auth = await ensureAuth();
    return auth.authenticated;
  };

  const isRetryableSupabaseError = (error: unknown): boolean => {
    if (!error || typeof error !== 'object') {
      if (error instanceof TypeError) return true;
      return false;
    }
    const status = Number((error as { status?: number }).status || 0);
    if (status === 429 || status >= 500) return true;
    if (status >= 400 && status < 500) return false;
    const msg = String(
      (error as { message?: string }).message || error
    ).toLowerCase();
    return (
      msg.includes('fetch') ||
      msg.includes('network') ||
      msg.includes('timeout') ||
      msg.includes('failed to fetch')
    );
  };

  const withSupabaseRetry = async <T,>(
    run: () => PromiseLike<{
      data: T;
      error: { message: string; code?: string; status?: number } | null;
    }>
  ): Promise<{
    data: T;
    error: { message: string; code?: string; status?: number } | null;
  }> => {
    const result = await retryWithBackoff(
      async () => {
        const next = await run();
        if (next.error && isRetryableSupabaseError(next.error)) {
          const err = new Error(next.error.message) as Error & {
            status?: number;
          };
          err.status = next.error.status;
          throw err;
        }
        return next;
      },
      {
        maxAttempts: 3,
        initialDelay: 400,
        maxDelay: 4000,
        retryable: isRetryableSupabaseError,
      }
    );
    if (!result.success) {
      return {
        data: null as T,
        error: {
          message:
            result.error instanceof Error
              ? result.error.message
              : 'Request failed',
        },
      };
    }
    return result.data!;
  };

  /** PostgREST caps a single response (default 1000). Page until exhausted. */
  const PAGE_SIZE = 1000;
  const fetchAllRows = async <T,>(
    build: (from: number, to: number) => PromiseLike<{
      data: T[] | null;
      error: { message: string; code?: string } | null;
    }>
  ): Promise<{ data: T[]; error: { message: string; code?: string } | null }> => {
    const all: T[] = [];
    for (let from = 0; ; from += PAGE_SIZE) {
      const to = from + PAGE_SIZE - 1;
      let { data, error } = await withSupabaseRetry(() => build(from, to));
      if (error && isAuthFailure(error) && (await recoverAuthOnce())) {
        ({ data, error } = await withSupabaseRetry(() => build(from, to)));
      }
      if (error) return { data: all, error };
      const chunk = data || [];
      all.push(...chunk);
      if (chunk.length < PAGE_SIZE) break;
    }
    return { data: all, error: null };
  };

  const retryProviderResult = async <T,>(
    run: () => Promise<ProviderResult<T>>
  ): Promise<ProviderResult<T>> => {
    const result = await retryWithBackoff(
      async () => {
        let next = await run();
        if (!next.success && isAuthFailure(next.error) && (await recoverAuthOnce())) {
          next = await run();
        }
        if (!next.success && isRetryableSupabaseError(next.error)) {
          throw next.error;
        }
        return next;
      },
      {
        maxAttempts: 3,
        initialDelay: 400,
        maxDelay: 4000,
        retryable: isRetryableSupabaseError,
      }
    );
    if (!result.success) {
      return {
        success: false,
        error:
          result.error instanceof Error
            ? result.error
            : new Error('Request failed'),
      };
    }
    return result.data!;
  };

  const loadHouse = async () => {
    const { supabase, userId: uid } = await ensureAuth();
    const result = await householdApi.loadHousehold(
      supabase,
      fetchAllRows,
      uid
    );
    if (result.success) seedHouseholdCache(result.data ?? null);
    return result;
  };

  return {
    kind: 'supabase',

    configure(nextToken: string, nextHooks?: DataProviderHooks) {
      if (nextToken && nextToken !== token) {
        authSyncFailed = false;
      }
      token = nextToken;
      // Merge hooks — bare configure(token) must not wipe onSessionExpired.
      if (nextHooks) {
        hooks = { ...hooks, ...nextHooks };
      }
      try {
        const stored = JSON.parse(localStorage.getItem('currentUser') || '{}');
        userId = String(stored?.current_user?.uid || '');
      } catch {
        userId = '';
      }
    },

    async listTransactions(options?: { since?: string; idsOnly?: boolean }) {
      if (!isOnline()) return failOffline();
      try {
        const { supabase } = await ensureAuth();
        if (options?.idsOnly) {
          const { data, error } = await fetchAllRows<{ id: string }>((from, to) =>
            supabase.from('transactions').select('id').range(from, to)
          );
          if (error) {
            onAuthError(error);
            return { success: false, error: new Error(error.message) };
          }
          return {
            success: true,
            data: data.map((row) => ({
              id: String(row.id),
              dt: '',
              sum: '',
              type: 'transaction',
            })) as TransactionOrIncomeItem[],
          };
        }

        const { data, error } = await fetchAllRows((from, to) => {
          let query = supabase
            .from('transactions')
            .select('*')
            .order('date', { ascending: false })
            .order('created_at', { ascending: false })
            .range(from, to);
          if (options?.since) {
            query = query.gt('updated_at', options.since);
          }
          return query;
        });
        if (error) {
          onAuthError(error);
          return { success: false, error: new Error(error.message) };
        }
        return {
          success: true,
          data: data.map(transactionFromRow) as TransactionOrIncomeItem[],
        };
      } catch (error) {
        return {
          success: false,
          error: error instanceof Error ? error : new Error(String(error)),
        };
      }
    },

    async createTransaction(body: unknown) {
      if (!isOnline()) return failOffline();
      try {
        const { supabase, userId: uid } = await ensureAuth();
        if (!uid) return { success: false, error: new Error('Not signed in') };
        const srcId = (body as { id?: unknown })?.id;
        const resolvedId = await resolveEntityId(uid, 'tx', srcId);
        const row = transactionRowFromBody(body, uid, resolvedId);
        const query = resolvedId
          ? supabase.from('transactions').upsert(row, { onConflict: 'id' })
          : supabase.from('transactions').insert(row);
        const { data, error } = await query.select('id').single();
        if (error) {
          onAuthError(error);
          return { success: false, error: new Error(error.message) };
        }
        return { success: true, data: { id: String(data.id), raw: data } };
      } catch (error) {
        return {
          success: false,
          error: error instanceof Error ? error : new Error(String(error)),
        };
      }
    },

    async updateTransaction(id: string, body: unknown) {
      if (!isOnline()) return failOffline();
      try {
        const { supabase, userId: uid } = await ensureAuth();
        if (!uid) return { success: false, error: new Error('Not signed in') };
        const resolvedId =
          (await resolveEntityId(uid, 'tx', id)) ||
          (isUuid(id) ? id.toLowerCase() : id);
        const row = transactionRowFromBody(body, uid, resolvedId);
        const { data, error } = await supabase
          .from('transactions')
          .upsert(row, { onConflict: 'id' })
          .select('id')
          .single();
        if (error) {
          onAuthError(error);
          return { success: false, error: new Error(error.message) };
        }
        return {
          success: true,
          data: { id: String(data?.id || resolvedId), raw: data },
        };
      } catch (error) {
        return {
          success: false,
          error: error instanceof Error ? error : new Error(String(error)),
        };
      }
    },

    async deleteTransaction(id: string) {
      if (!isOnline()) return failOffline();
      try {
        const { supabase } = await ensureAuth();
        const { error } = await supabase
          .from('transactions')
          .delete()
          .eq('id', id);
        if (error) {
          onAuthError(error);
          return { success: false, error: new Error(error.message) };
        }
        return { success: true };
      } catch (error) {
        return {
          success: false,
          error: error instanceof Error ? error : new Error(String(error)),
        };
      }
    },

    async listLoans() {
      if (!isOnline()) return failOffline();
      try {
        const { supabase } = await ensureAuth();
        const { data, error } = await fetchAllRows((from, to) =>
          supabase
            .from('loans')
            .select('*')
            .order('created_at', { ascending: false })
            .range(from, to)
        );
        if (error) {
          onAuthError(error);
          return { success: false, error: new Error(error.message) };
        }
        return {
          success: true,
          data: data.map(loanFromRow) as ApiLoan[],
        };
      } catch (error) {
        return {
          success: false,
          error: error instanceof Error ? error : new Error(String(error)),
        };
      }
    },

    async createLoan(body: unknown) {
      if (!isOnline()) return failOffline();
      try {
        const { supabase, userId: uid } = await ensureAuth();
        if (!uid) return { success: false, error: new Error('Not signed in') };
        const srcId = (body as { id?: unknown })?.id;
        const resolvedId = await resolveEntityId(uid, 'loan', srcId);
        const row = loanRowFromBody(body, uid, resolvedId);
        const query = resolvedId
          ? supabase.from('loans').upsert(row, { onConflict: 'id' })
          : supabase.from('loans').insert(row);
        const { data, error } = await query.select('id').single();
        if (error) {
          onAuthError(error);
          return { success: false, error: new Error(error.message) };
        }
        return { success: true, data: { id: String(data.id), raw: data } };
      } catch (error) {
        return {
          success: false,
          error: error instanceof Error ? error : new Error(String(error)),
        };
      }
    },

    async updateLoan(id: string, body: unknown) {
      if (!isOnline()) return failOffline();
      try {
        const { supabase, userId: uid } = await ensureAuth();
        if (!uid) return { success: false, error: new Error('Not signed in') };
        const resolvedId =
          (await resolveEntityId(uid, 'loan', id)) ||
          (isUuid(id) ? id.toLowerCase() : id);
        const row = loanRowFromBody(body, uid, resolvedId);
        const { data, error } = await supabase
          .from('loans')
          .upsert(row, { onConflict: 'id' })
          .select('id')
          .single();
        if (error) {
          onAuthError(error);
          return { success: false, error: new Error(error.message) };
        }
        return {
          success: true,
          data: { id: String(data?.id || resolvedId), raw: data },
        };
      } catch (error) {
        return {
          success: false,
          error: error instanceof Error ? error : new Error(String(error)),
        };
      }
    },

    async deleteLoan(id: string) {
      if (!isOnline()) return failOffline();
      try {
        const { supabase } = await ensureAuth();
        const { error } = await supabase.from('loans').delete().eq('id', id);
        if (error) {
          onAuthError(error);
          return { success: false, error: new Error(error.message) };
        }
        return { success: true };
      } catch (error) {
        return {
          success: false,
          error: error instanceof Error ? error : new Error(String(error)),
        };
      }
    },

    async listPayments(loanId: string) {
      if (!isOnline()) return failOffline();
      try {
        const { supabase } = await ensureAuth();
        const { data, error } = await fetchAllRows((from, to) =>
          supabase
            .from('payments')
            .select('*')
            .eq('loan_id', loanId)
            .order('fdt', { ascending: false })
            .range(from, to)
        );
        if (error) {
          onAuthError(error);
          return { success: false, error: new Error(error.message) };
        }
        return {
          success: true,
          data: data.map(paymentFromRow) as PaymentRecord[],
        };
      } catch (error) {
        return {
          success: false,
          error: error instanceof Error ? error : new Error(String(error)),
        };
      }
    },

    async createPayment(body: unknown) {
      if (!isOnline()) return failOffline();
      try {
        const { supabase, userId: uid } = await ensureAuth();
        if (!uid) return { success: false, error: new Error('Not signed in') };
        const b = body as { id?: unknown; loan_id?: unknown; loanId?: unknown };
        const resolvedId = await resolveEntityId(uid, 'pay', b?.id);
        const loanSrc = b?.loan_id ?? b?.loanId;
        const resolvedLoanId = await resolveEntityId(uid, 'loan', loanSrc);
        const row = paymentRowFromBody(body, uid, resolvedId, resolvedLoanId);
        const query = resolvedId
          ? supabase.from('payments').upsert(row, { onConflict: 'id' })
          : supabase.from('payments').insert(row);
        const { data, error } = await query.select('id').single();
        if (error) {
          onAuthError(error);
          return { success: false, error: new Error(error.message) };
        }
        return { success: true, data: { id: String(data.id), raw: data } };
      } catch (error) {
        return {
          success: false,
          error: error instanceof Error ? error : new Error(String(error)),
        };
      }
    },

    async updatePayment(id: string, body: unknown) {
      if (!isOnline()) return failOffline();
      try {
        const { supabase, userId: uid } = await ensureAuth();
        if (!uid) return { success: false, error: new Error('Not signed in') };
        const b = body as { loan_id?: unknown; loanId?: unknown };
        const resolvedId =
          (await resolveEntityId(uid, 'pay', id)) ||
          (isUuid(id) ? id.toLowerCase() : id);
        const loanSrc = b?.loan_id ?? b?.loanId;
        const resolvedLoanId = await resolveEntityId(uid, 'loan', loanSrc);
        const row = paymentRowFromBody(body, uid, resolvedId, resolvedLoanId);
        const { data, error } = await supabase
          .from('payments')
          .upsert(row, { onConflict: 'id' })
          .select('id')
          .single();
        if (error) {
          onAuthError(error);
          return { success: false, error: new Error(error.message) };
        }
        return {
          success: true,
          data: { id: String(data?.id || resolvedId), raw: data },
        };
      } catch (error) {
        return {
          success: false,
          error: error instanceof Error ? error : new Error(String(error)),
        };
      }
    },

    async deletePayment(id: string) {
      if (!isOnline()) return failOffline();
      try {
        const { supabase } = await ensureAuth();
        const { error } = await supabase.from('payments').delete().eq('id', id);
        if (error) {
          onAuthError(error);
          return { success: false, error: new Error(error.message) };
        }
        return { success: true };
      } catch (error) {
        return {
          success: false,
          error: error instanceof Error ? error : new Error(String(error)),
        };
      }
    },

    async getProfile(uid: string): Promise<ProviderResult<UserProfile>> {
      if (!isOnline()) return failOffline();
      try {
        const { supabase } = await ensureAuth();
        let { data, error } = await withSupabaseRetry(() =>
          supabase.from('profiles').select('*').eq('id', uid).maybeSingle()
        );
        if (error && isAuthFailure(error) && (await recoverAuthOnce())) {
          ({ data, error } = await withSupabaseRetry(() =>
            supabase.from('profiles').select('*').eq('id', uid).maybeSingle()
          ));
        }
        if (error) {
          onAuthError(error);
          return { success: false, error: new Error(error.message) };
        }
        if (!data) {
          return { success: false, error: new Error('Profile not found') };
        }
        const profile = profileFromRow(data);
        seedProfileCache(profile);
        return { success: true, data: profile };
      } catch (error) {
        return {
          success: false,
          error: error instanceof Error ? error : new Error(String(error)),
        };
      }
    },

    async updateProfile(
      uid: string,
      patch: ProfilePatch
    ): Promise<ProviderResult<UserProfile>> {
      if (!isOnline()) return failOffline();
      try {
        const { supabase, userId: authUid, authenticated } = await ensureAuth();
        if (!authenticated) {
          return {
            success: false,
            error: new Error('Not authenticated'),
          };
        }
        // RLS: auth.uid() must equal profiles.id — never upsert with a stale uid.
        const profileId = authUid || uid;
        if (!profileId) {
          return {
            success: false,
            error: new Error('Not authenticated'),
          };
        }
        const row = { id: profileId, ...profileUpdateFromPatch(patch) };
        const { data, error } = await supabase
          .from('profiles')
          .upsert(row, { onConflict: 'id' })
          .select('*')
          .single();
        if (error) {
          onAuthError(error);
          return { success: false, error: new Error(error.message) };
        }
        const profile = profileFromRow(data);
        seedProfileCache(profile);
        return { success: true, data: profile };
      } catch (error) {
        return {
          success: false,
          error: error instanceof Error ? error : new Error(String(error)),
        };
      }
    },

    async getHousehold() {
      if (!isOnline()) return failOffline();
      try {
        const result = await loadHouse();
        if (result.success) seedHouseholdCache(result.data ?? null);
        return result;
      } catch (error) {
        return {
          success: false,
          error: error instanceof Error ? error : new Error(String(error)),
        };
      }
    },

    async createHousehold(name: string) {
      if (!isOnline()) return failOffline();
      try {
        const { supabase } = await ensureAuth();
        const reload = () => loadHouse();
        return householdApi.createHousehold(supabase, name, reload);
      } catch (error) {
        return {
          success: false,
          error: error instanceof Error ? error : new Error(String(error)),
        };
      }
    },

    async updateHouseholdName(name: string) {
      if (!isOnline()) return failOffline();
      try {
        const { supabase } = await ensureAuth();
        const reload = () => loadHouse();
        return householdApi.updateHouseholdName(supabase, name, reload);
      } catch (error) {
        return {
          success: false,
          error: error instanceof Error ? error : new Error(String(error)),
        };
      }
    },

    async updateSharedCategories(categoryIds: string[]) {
      if (!isOnline()) return failOffline();
      try {
        const { supabase } = await ensureAuth();
        const reload = () => loadHouse();
        return householdApi.updateSharedCategories(
          supabase,
          categoryIds,
          reload
        );
      } catch (error) {
        return {
          success: false,
          error: error instanceof Error ? error : new Error(String(error)),
        };
      }
    },

    async inviteByEmail(email: string) {
      if (!isOnline()) return failOffline();
      try {
        const { supabase } = await ensureAuth();
        const reload = () => loadHouse();
        return householdApi.inviteByEmail(supabase, email, reload);
      } catch (error) {
        return {
          success: false,
          error: error instanceof Error ? error : new Error(String(error)),
        };
      }
    },

    async revokeInvite(inviteId: string) {
      if (!isOnline()) return failOffline();
      try {
        const { supabase } = await ensureAuth();
        const reload = () => loadHouse();
        return householdApi.revokeInvite(supabase, inviteId, reload);
      } catch (error) {
        return {
          success: false,
          error: error instanceof Error ? error : new Error(String(error)),
        };
      }
    },

    async removeMember(memberUserId: string) {
      if (!isOnline()) return failOffline();
      try {
        const { supabase } = await ensureAuth();
        const reload = () => loadHouse();
        return householdApi.removeMember(supabase, memberUserId, reload);
      } catch (error) {
        return {
          success: false,
          error: error instanceof Error ? error : new Error(String(error)),
        };
      }
    },

    async leaveHousehold() {
      if (!isOnline()) return failOffline();
      try {
        const { supabase } = await ensureAuth();
        const result = await householdApi.leaveHousehold(supabase);
        if (result.success) seedHouseholdCache(null);
        return result;
      } catch (error) {
        return {
          success: false,
          error: error instanceof Error ? error : new Error(String(error)),
        };
      }
    },

    async transferOwnership(newOwnerUserId: string) {
      if (!isOnline()) return failOffline();
      try {
        const { supabase } = await ensureAuth();
        const reload = () => loadHouse();
        return householdApi.transferOwnership(
          supabase,
          newOwnerUserId,
          reload
        );
      } catch (error) {
        return {
          success: false,
          error: error instanceof Error ? error : new Error(String(error)),
        };
      }
    },

    async deleteHousehold() {
      if (!isOnline()) return failOffline();
      try {
        const { supabase } = await ensureAuth();
        const result = await householdApi.deleteHousehold(supabase);
        if (result.success) seedHouseholdCache(null);
        return result;
      } catch (error) {
        return {
          success: false,
          error: error instanceof Error ? error : new Error(String(error)),
        };
      }
    },

    async setMemberRole(userId, role) {
      if (!isOnline()) return failOffline();
      try {
        const { supabase } = await ensureAuth();
        const reload = () => loadHouse();
        return householdApi.setMemberRole(supabase, userId, role, reload);
      } catch (error) {
        return {
          success: false,
          error: error instanceof Error ? error : new Error(String(error)),
        };
      }
    },

    async setMyDisplayName(name: string) {
      if (!isOnline()) return failOffline();
      try {
        const { supabase } = await ensureAuth();
        const reload = () => loadHouse();
        return householdApi.setMyDisplayName(supabase, name, reload);
      } catch (error) {
        return {
          success: false,
          error: error instanceof Error ? error : new Error(String(error)),
        };
      }
    },

    async upsertCategoryGoal(categoryId: string, monthlyLimit: number) {
      if (!isOnline()) return failOffline();
      try {
        const { supabase } = await ensureAuth();
        const reload = () => loadHouse();
        return householdApi.upsertCategoryGoal(
          supabase,
          categoryId,
          monthlyLimit,
          reload
        );
      } catch (error) {
        return {
          success: false,
          error: error instanceof Error ? error : new Error(String(error)),
        };
      }
    },

    async deleteCategoryGoal(categoryId: string) {
      if (!isOnline()) return failOffline();
      try {
        const { supabase } = await ensureAuth();
        const reload = () => loadHouse();
        return householdApi.deleteCategoryGoal(supabase, categoryId, reload);
      } catch (error) {
        return {
          success: false,
          error: error instanceof Error ? error : new Error(String(error)),
        };
      }
    },

    async listHouseholdActivity() {
      if (!isOnline()) return failOffline();
      try {
        const { supabase } = await ensureAuth();
        return retryProviderResult(() =>
          householdApi.listHouseholdActivity(supabase)
        );
      } catch (error) {
        return {
          success: false,
          error: error instanceof Error ? error : new Error(String(error)),
        };
      }
    },

    async acceptPendingInvites() {
      if (!isOnline()) return failOffline();
      try {
        const { supabase } = await ensureAuth();
        return householdApi.acceptPendingInvites(supabase);
      } catch (error) {
        return {
          success: false,
          error: error instanceof Error ? error : new Error(String(error)),
        };
      }
    },

    async listFamilyCategoryTotals() {
      if (!isOnline()) return failOffline();
      try {
        const { supabase } = await ensureAuth();
        return retryProviderResult(() =>
          householdApi.listFamilyCategoryTotals(supabase)
        );
      } catch (error) {
        return {
          success: false,
          error: error instanceof Error ? error : new Error(String(error)),
        };
      }
    },

    async listFamilyCategoryMemberTotals() {
      if (!isOnline()) return failOffline();
      try {
        const { supabase } = await ensureAuth();
        return retryProviderResult(() =>
          householdApi.listFamilyCategoryMemberTotals(supabase)
        );
      } catch (error) {
        return {
          success: false,
          error: error instanceof Error ? error : new Error(String(error)),
        };
      }
    },

    async listFamilyCategoryDailyTotals(month: string) {
      if (!isOnline()) return failOffline();
      try {
        const { supabase } = await ensureAuth();
        return retryProviderResult(() =>
          householdApi.listFamilyCategoryDailyTotals(supabase, month)
        );
      } catch (error) {
        return {
          success: false,
          error: error instanceof Error ? error : new Error(String(error)),
        };
      }
    },

    async listFamilyIncomeTotals() {
      if (!isOnline()) return failOffline();
      try {
        const { supabase } = await ensureAuth();
        return retryProviderResult(() =>
          householdApi.listFamilyIncomeTotals(supabase)
        );
      } catch (error) {
        return {
          success: false,
          error: error instanceof Error ? error : new Error(String(error)),
        };
      }
    },

    async listFamilyIncomeMemberTotals() {
      if (!isOnline()) return failOffline();
      try {
        const { supabase } = await ensureAuth();
        return retryProviderResult(() =>
          householdApi.listFamilyIncomeMemberTotals(supabase)
        );
      } catch (error) {
        return {
          success: false,
          error: error instanceof Error ? error : new Error(String(error)),
        };
      }
    },

    async listFamilyTagTotals() {
      if (!isOnline()) return failOffline();
      try {
        const { supabase } = await ensureAuth();
        return retryProviderResult(() =>
          householdApi.listFamilyTagTotals(supabase)
        );
      } catch (error) {
        return {
          success: false,
          error: error instanceof Error ? error : new Error(String(error)),
        };
      }
    },

    async listFamilyTagMemberTotals() {
      if (!isOnline()) return failOffline();
      try {
        const { supabase } = await ensureAuth();
        return retryProviderResult(() =>
          householdApi.listFamilyTagMemberTotals(supabase)
        );
      } catch (error) {
        return {
          success: false,
          error: error instanceof Error ? error : new Error(String(error)),
        };
      }
    },

    async listFamilyTagDailyTotals(month: string, tag: string) {
      if (!isOnline()) return failOffline();
      try {
        const { supabase } = await ensureAuth();
        return retryProviderResult(() =>
          householdApi.listFamilyTagDailyTotals(supabase, month, tag)
        );
      } catch (error) {
        return {
          success: false,
          error: error instanceof Error ? error : new Error(String(error)),
        };
      }
    },
  };
}
