import "server-only";

import { cacheLife, cacheTag, revalidatePath, updateTag } from "next/cache";

export const PEOPLE_CACHE_TAG = "family-people";
export const RECORDS_INDEX_TAG = "records-index";

export function profileCacheTag(profileId: string) {
  return `profile:${profileId}`;
}

export function profileDocsCardTag(profileId: string) {
  return `profile-docs-card:${profileId}`;
}

const SHORT_LIFE = { stale: 60, revalidate: 60, expire: 360 } as const;

export function usePeopleCache() {
  cacheLife(SHORT_LIFE);
  cacheTag(PEOPLE_CACHE_TAG);
}

export function useRecordsIndexCache() {
  cacheLife(SHORT_LIFE);
  cacheTag(RECORDS_INDEX_TAG);
}

export function useRecordCache(profileId?: string) {
  cacheLife(SHORT_LIFE);
  cacheTag(RECORDS_INDEX_TAG);
  if (profileId) {
    cacheTag(profileCacheTag(profileId));
  }
}

/** Long-lived cache for insurance + identity card metadata on a profile. */
export function useProfileDocsCardCache(profileId: string) {
  cacheLife({ stale: 2_592_000, revalidate: 2_592_000, expire: 31_536_000 });
  cacheTag(profileDocsCardTag(profileId));
}

function revalidateCatalogPaths(profileId?: string, recordId?: string) {
  if (profileId) {
    revalidatePath(`/profiles/${profileId}`);
  }
  revalidatePath("/");
  revalidatePath("/profiles");
  revalidatePath("/records");
  revalidatePath("/assistant");
  if (recordId) {
    revalidatePath(`/records/${recordId}`);
  }
}

/** Profile create / update / delete — people list + catalogs that embed names. */
export function revalidatePeople(profileId?: string) {
  updateTag(PEOPLE_CACHE_TAG);
  updateTag(RECORDS_INDEX_TAG);
  if (profileId) {
    updateTag(profileCacheTag(profileId));
  }
  revalidateCatalogPaths(profileId);
}

/** Document / consultation / lab / record mutations. */
export function revalidateRecords(profileId: string, recordId?: string) {
  updateTag(RECORDS_INDEX_TAG);
  updateTag(profileCacheTag(profileId));
  revalidateCatalogPaths(profileId, recordId);
}

/**
 * Health table mutations (medications, appointments, …).
 * loadHealth is not "use cache"; only route shells need a refresh.
 */
export function revalidateProfilePage(profileId: string) {
  revalidatePath(`/profiles/${profileId}`);
  revalidatePath("/");
}

/**
 * Broad medical invalidation — people + records catalogs.
 * Prefer revalidatePeople / revalidateRecords / revalidateProfilePage.
 */
export function revalidateMedicalData(profileId?: string, recordId?: string) {
  updateTag(PEOPLE_CACHE_TAG);
  updateTag(RECORDS_INDEX_TAG);
  if (profileId) {
    updateTag(profileCacheTag(profileId));
  }
  revalidateCatalogPaths(profileId, recordId);
}

/** Family membership / invites / access grants. */
export function revalidateFamilyMembers() {
  updateTag(PEOPLE_CACHE_TAG);
  updateTag(RECORDS_INDEX_TAG);
  revalidatePath("/");
  revalidatePath("/family");
  revalidatePath("/profiles");
  revalidatePath("/records");
  revalidatePath("/assistant");
  revalidatePath("/profile");
}

/** Account / Drive connection only — no catalog rebuild. */
export function revalidateAccount() {
  revalidatePath("/profile");
  revalidatePath("/profiles");
  revalidatePath("/records");
  revalidatePath("/assistant");
  revalidatePath("/family");
}

/** Insurance / identity card only — not medical records or the people catalog. */
export function revalidateProfileDocsCard(profileId: string) {
  updateTag(profileDocsCardTag(profileId));
  revalidatePath("/");
  revalidatePath(`/profiles/${profileId}`);
}

/** @deprecated Prefer revalidatePeople / revalidateRecords / revalidateProfilePage. */
export function revalidateApp(profileId?: string, recordId?: string) {
  revalidateMedicalData(profileId, recordId);
}
