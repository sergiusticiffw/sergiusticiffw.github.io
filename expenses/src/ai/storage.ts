import {
  AI_INSIGHT_LIMITS,
  AI_LANGUAGES,
  AI_REMOVED_STORAGE_KEYS,
  AI_STORAGE_KEYS,
} from './config';

export const getStoredApiKey = (): string =>
  localStorage.getItem(AI_STORAGE_KEYS.apiKey) || '';

export const setStoredApiKey = (key: string) => {
  if (key) {
    localStorage.setItem(AI_STORAGE_KEYS.apiKey, key);
  } else {
    localStorage.removeItem(AI_STORAGE_KEYS.apiKey);
  }
};

export const getStoredOpenrouterApiKey = (): string =>
  localStorage.getItem(AI_STORAGE_KEYS.openrouterApiKey) || '';

/** Persist OpenRouter key locally (server sync goes through updateProfile). */
export const setStoredOpenrouterApiKey = (key: string) => {
  if (key) {
    localStorage.setItem(AI_STORAGE_KEYS.openrouterApiKey, key);
  } else {
    localStorage.removeItem(AI_STORAGE_KEYS.openrouterApiKey);
  }
};

/** Session flag: Drupal confirmed there is no Gemini key, so components don't ask again. */
export const keyLookup = { serverHasNoKey: false };

/** Session flag: server confirmed there is no OpenRouter key. */
export const openrouterKeyLookup = { serverHasNoKey: false };

export const getShareDescriptions = (): boolean =>
  localStorage.getItem(AI_STORAGE_KEYS.shareDescriptions) !== 'false';

export const setShareDescriptions = (value: boolean) => {
  localStorage.setItem(AI_STORAGE_KEYS.shareDescriptions, String(value));
  void import('../features/profile/preferencesSync')
    .then((m) => m.schedulePreferencesPush({ aiShareDescriptions: value }))
    .catch(() => undefined);
};

export const getShareLocation = (): boolean =>
  localStorage.getItem(AI_STORAGE_KEYS.shareLocation) !== 'false';

export const setShareLocation = (value: boolean) => {
  localStorage.setItem(AI_STORAGE_KEYS.shareLocation, String(value));
  void import('../features/profile/preferencesSync')
    .then((m) => m.schedulePreferencesPush({ aiShareLocation: value }))
    .catch(() => undefined);
};

export const getAiLanguage = (): string => {
  const value = localStorage.getItem(AI_STORAGE_KEYS.language);
  return value && (AI_LANGUAGES as readonly string[]).includes(value)
    ? value
    : AI_LANGUAGES[0];
};

export const setAiLanguage = (value: string) => {
  localStorage.setItem(AI_STORAGE_KEYS.language, value);
  void import('../features/profile/preferencesSync')
    .then((m) => m.schedulePreferencesPush({ aiLanguage: value }))
    .catch(() => undefined);
};

export type InsightTone =
  'positive' | 'negative' | 'warning' | 'tip' | 'neutral';

export interface Insight {
  headline: string;
  bullets: { tone: InsightTone; text: string }[];
  suggestions: string[];
  followUps: string[];
}

export interface InsightEntry {
  /** Hash of the data + language the insight was generated from. */
  hash: string;
  insight: Insight;
  at: number;
  tokens: number;
  model?: string;
  /** The user minimized the card; it stays a pill until opened again. */
  collapsed?: boolean;
}

const readInsights = (): Record<string, InsightEntry> => {
  try {
    return (
      JSON.parse(localStorage.getItem(AI_STORAGE_KEYS.insights) || '{}') || {}
    );
  } catch {
    return {};
  }
};

export const getInsightEntry = (key: string): InsightEntry | null =>
  readInsights()[key] || null;

export const saveInsightEntry = (key: string, entry: InsightEntry) => {
  const entries = { ...readInsights(), [key]: entry };
  const keys = Object.keys(entries).sort(
    (a, b) => entries[b].at - entries[a].at
  );
  keys.slice(AI_INSIGHT_LIMITS.cacheEntries).forEach((k) => delete entries[k]);
  localStorage.setItem(AI_STORAGE_KEYS.insights, JSON.stringify(entries));
};

/** Last rate-limit (429) error received for a model, kept for diagnosis. */
export interface ModelLimitRecord {
  at: number;
  /** Cooldown applied by the app. */
  until: number;
  daily: boolean;
  retryAfterSeconds?: number;
  quotaId?: string;
  limit?: number;
}

/** Prefer Google's retryDelay when the record still has one. */
export const effectiveCooldownUntil = (record: ModelLimitRecord) =>
  record.retryAfterSeconds
    ? record.at + record.retryAfterSeconds * 1000
    : record.until;

export const getModelLimitLog = (): Record<string, ModelLimitRecord> => {
  try {
    return (
      JSON.parse(localStorage.getItem(AI_STORAGE_KEYS.modelLimits) || '{}') ||
      {}
    );
  } catch {
    return {};
  }
};

export const saveModelLimit = (model: string, record: ModelLimitRecord) => {
  localStorage.setItem(
    AI_STORAGE_KEYS.modelLimits,
    JSON.stringify({ ...getModelLimitLog(), [model]: record })
  );
};

/** Model → timestamp (ms) until which it is rate limited. Expired entries are dropped. */
export const getModelCooldowns = (): Record<string, number> => {
  try {
    const all =
      JSON.parse(
        localStorage.getItem(AI_STORAGE_KEYS.modelCooldowns) || '{}'
      ) || {};
    const log = getModelLimitLog();
    for (const [model, record] of Object.entries(log)) {
      all[model] = effectiveCooldownUntil(record);
    }
    const now = Date.now();
    return Object.fromEntries(
      Object.entries(all).filter(
        ([, until]) => typeof until === 'number' && until > now
      )
    ) as Record<string, number>;
  } catch {
    return {};
  }
};

export const setModelCooldown = (model: string, until: number) => {
  localStorage.setItem(
    AI_STORAGE_KEYS.modelCooldowns,
    JSON.stringify({ ...getModelCooldowns(), [model]: until })
  );
};

/** Removes every AI-related value from this device (used on logout). */
export const clearAiLocalData = () => {
  Object.values(AI_STORAGE_KEYS).forEach((key) => localStorage.removeItem(key));
  AI_REMOVED_STORAGE_KEYS.forEach((key) => localStorage.removeItem(key));
  keyLookup.serverHasNoKey = false;
  openrouterKeyLookup.serverHasNoKey = false;
};
