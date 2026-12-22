import { invalidateHouseholdCache } from '../../../../data';
import { clearFamilyAiCache } from '../../../../ai/tools/familyTools';
import { clearFamilyDailyTotalsCache } from './useFamilyDailyTotals';

/** Drop household + family aggregate caches after membership or spend changes. */
export const invalidateFamilyCaches = (): void => {
  invalidateHouseholdCache();
  clearFamilyAiCache();
  clearFamilyDailyTotalsCache();
};
