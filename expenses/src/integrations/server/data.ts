/**
 * Server replacement for `data/index` (see vite.integration.config.mts).
 * Read-only: only the calls the family tools make. The family tools turn a
 * failed load into "no family", so everything is loaded here first and a
 * failure stops the request instead.
 */
import * as household from '../../data/providers/supabase/household';
import type { ProviderResult } from '../../data/types';
import type { SupabaseClient } from '@supabase/supabase-js';
import { fetchAllRows } from './fetchAllRows';
import { currentScope } from './requestScope';

const required = <T>(result: ProviderResult<T>): ProviderResult<T> => {
  if (!result.success) throw new Error('Family data could not be loaded');
  return result;
};

export const loadFamilyData = async (supabase: SupabaseClient, uid: string) => {
  const house = required(
    await household.loadHousehold(supabase, fetchAllRows, uid)
  );
  if (!house.data) return null;
  // loadHousehold reports a failed read of these as "none", which would give
  // wrong figures, so read them again with errors checked.
  const [shared, goals] = await Promise.all([
    supabase
      .from('household_shared_categories')
      .select('category_id')
      .eq('household_id', house.data.id),
    supabase
      .from('household_category_goals')
      .select('category_id, monthly_limit, updated_at')
      .eq('household_id', house.data.id),
  ]);
  if (
    shared.error ||
    goals.error ||
    shared.data.length !== house.data.shared_categories.length ||
    goals.data.length !== (house.data.goals || []).length
  ) {
    throw new Error('Family data could not be loaded');
  }
  const [activity, totals, memberTotals, income, incomeMembers] =
    await Promise.all([
      household.listHouseholdActivity(supabase).then(required),
      household.listFamilyCategoryTotals(supabase).then(required),
      household.listFamilyCategoryMemberTotals(supabase).then(required),
      household.listFamilyIncomeTotals(supabase).then(required),
      household.listFamilyIncomeMemberTotals(supabase).then(required),
    ]);
  return { house, activity, totals, memberTotals, income, incomeMembers };
};

export type FamilyData = NonNullable<
  Awaited<ReturnType<typeof loadFamilyData>>
>;

const family = (): FamilyData => {
  const data = currentScope().family;
  if (!data) throw new Error('Family data was not loaded for this request');
  return data;
};

export const getDataProviderKind = () => 'supabase' as const;

export const getHouseholdCached = async () => family().house;

const provider = {
  configure: () => undefined,
  listHouseholdActivity: async () => family().activity,
  listFamilyCategoryTotals: async () => family().totals,
  listFamilyCategoryMemberTotals: async () => family().memberTotals,
  listFamilyIncomeTotals: async () => family().income,
  listFamilyIncomeMemberTotals: async () => family().incomeMembers,
  listFamilyCategoryDailyTotals: (month: string) =>
    household.listFamilyCategoryDailyTotals(currentScope().supabase, month),
};

export const getDataProvider = () => provider;
