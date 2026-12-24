/**
 * Per-request state for the server build of the assistant tools.
 * In the browser the session, tag catalog and data provider are module globals;
 * on a server they must belong to one request, or users would share data.
 */
import { AsyncLocalStorage } from 'node:async_hooks';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { TagCatalog } from '../../tags/catalog';
import type { FamilyData } from './data';

export interface RequestScope {
  uid: string;
  supabase: SupabaseClient;
  tagCatalog: TagCatalog;
  /** Set before family tools run; absent when the user has no household. */
  family?: FamilyData | null;
}

const storage = new AsyncLocalStorage<RequestScope>();

export const runInScope = <T>(scope: RequestScope, fn: () => T): T =>
  storage.run(scope, fn);

/** Throws outside a request, so a missing scope can never fall back to shared state. */
export const currentScope = (): RequestScope => {
  const scope = storage.getStore();
  if (!scope) throw new Error('Assistant tools were called outside a request');
  return scope;
};
