/**
 * Sync assistant prefs between localStorage and Supabase user_preferences.
 * Chat + profile scope only — AI usage stays in ai_usage_days (family quota).
 */
import {
  CONSENT_VERSION,
  getBoundChatUserId,
  newerConsent,
  readLocalConsent,
  writeLocalConsent,
  type AssistantConsent,
  hydrateChatsFromPrefs,
  hydrateScopeFromPrefs,
  loadChatSession,
  normalizePreferences,
  readLocalPreferences,
  type AssistantPreferences,
  type StoredChat,
} from "@/lib/assistant/chat-session";
import { createClient } from "@/lib/supabase/client";

const DEBOUNCE_MS = 500;

export type PreferencesPatch = {
  /** Partial map — only scopes that changed. Merged over the base. */
  chatsByScope?: Record<string, StoredChat>;
  profileScope?: string | null;
};

let applyingRemote = false;
let debounceTimer: ReturnType<typeof setTimeout> | null = null;
let pendingPatch: PreferencesPatch = {};
let flushInFlight: Promise<boolean> | null = null;

const isUuid = (value: string) =>
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
    value,
  );

function mergePreferences(
  base: AssistantPreferences,
  patch: PreferencesPatch,
): AssistantPreferences {
  return {
    v: 2,
    ...(base.consent ? { consent: base.consent } : {}),
    chatsByScope: {
      ...base.chatsByScope,
      ...(patch.chatsByScope ?? {}),
    },
    profileScope:
      patch.profileScope !== undefined ? patch.profileScope : base.profileScope,
  };
}

function restorePending(patch: PreferencesPatch) {
  pendingPatch = {
    chatsByScope: {
      ...(patch.chatsByScope ?? {}),
      ...(pendingPatch.chatsByScope ?? {}),
    },
    profileScope:
      pendingPatch.profileScope !== undefined
        ? pendingPatch.profileScope
        : patch.profileScope,
  };
}

function asRemotePreferences(raw: unknown): AssistantPreferences | null {
  return normalizePreferences(raw);
}

/** Debounced push of local assistant prefs to Supabase. */
export function schedulePreferencesPush(patch?: PreferencesPatch): void {
  if (applyingRemote) {
    return;
  }
  if (typeof navigator !== "undefined" && !navigator.onLine) {
    return;
  }
  const userId = getBoundChatUserId();
  if (!userId || !isUuid(userId)) {
    return;
  }

  if (patch) {
    pendingPatch = {
      chatsByScope: {
        ...(pendingPatch.chatsByScope ?? {}),
        ...(patch.chatsByScope ?? {}),
      },
      profileScope:
        patch.profileScope !== undefined
          ? patch.profileScope
          : pendingPatch.profileScope,
    };
  }

  if (debounceTimer) {
    clearTimeout(debounceTimer);
  }
  debounceTimer = setTimeout(() => {
    debounceTimer = null;
    void flushPreferencesPush();
  }, DEBOUNCE_MS);
}

export async function flushPreferencesPush(): Promise<boolean> {
  if (applyingRemote) {
    return false;
  }
  if (typeof navigator !== "undefined" && !navigator.onLine) {
    return false;
  }
  const userId = getBoundChatUserId();
  if (!userId || !isUuid(userId)) {
    return false;
  }

  if (flushInFlight) {
    return flushInFlight;
  }

  if (debounceTimer) {
    clearTimeout(debounceTimer);
    debounceTimer = null;
  }

  const patch = pendingPatch;
  pendingPatch = {};
  const next = mergePreferences(readLocalPreferences(), patch);

  flushInFlight = (async () => {
    try {
      const supabase = createClient();
      const { data: auth } = await supabase.auth.getSession();
      if (!auth.session?.access_token || auth.session.user.id !== userId) {
        restorePending(patch);
        return false;
      }

      // Merge with remote so another device's other scopes are not wiped.
      const { data: existing } = await supabase
        .from("user_preferences")
        .select("preferences")
        .eq("user_id", userId)
        .maybeSingle();
      const remote = asRemotePreferences(
        existing && typeof existing === "object" && "preferences" in existing
          ? (existing as { preferences: unknown }).preferences
          : null,
      );
      const toWrite = mergePreferences(
        remote ?? { v: 2, chatsByScope: {}, profileScope: null },
        {
          chatsByScope: next.chatsByScope,
          profileScope: next.profileScope,
        },
      );

      const consent = newerConsent(readLocalConsent(userId), remote?.consent);
      if (consent) {
        toWrite.consent = consent;
      }

      const { error } = await supabase.from("user_preferences").upsert(
        {
          user_id: userId,
          preferences: toWrite,
          updated_at: new Date().toISOString(),
        },
        { onConflict: "user_id" },
      );

      if (error) {
        console.error("flushPreferencesPush", error.code);
        restorePending(patch);
        return false;
      }
      return true;
    } catch (error) {
      console.error(
        "flushPreferencesPush",
        error instanceof Error ? error.name : "unknown",
      );
      restorePending(patch);
      return false;
    } finally {
      flushInFlight = null;
    }
  })();

  return flushInFlight;
}

/**
 * Pull preferences for the bound auth user and hydrate local chat/scope.
 * Returns the hydrated local snapshot (or null when nothing applied).
 */
export async function pullPreferences(
  userId: string,
): Promise<AssistantPreferences | null> {
  if (!isUuid(userId)) {
    return null;
  }
  if (typeof navigator !== "undefined" && !navigator.onLine) {
    return readLocalPreferences();
  }

  try {
    const supabase = createClient();
    const { data, error } = await supabase
      .from("user_preferences")
      .select("preferences")
      .eq("user_id", userId)
      .maybeSingle();

    if (error) {
      if (error.code !== "42P01" && error.code !== "PGRST205") {
        console.error("pullPreferences", error.code);
      }
      return readLocalPreferences();
    }

    const remote = asRemotePreferences(
      data && typeof data === "object" && "preferences" in data
        ? (data as { preferences: unknown }).preferences
        : null,
    );

    if (!remote) {
      return readLocalPreferences();
    }

    const consent = newerConsent(readLocalConsent(userId), remote.consent);
    if (consent) {
      writeLocalConsent(userId, consent);
    }

    applyingRemote = true;
    try {
      hydrateScopeFromPrefs(remote.profileScope);
      hydrateChatsFromPrefs(remote.chatsByScope);
      loadChatSession(remote.profileScope);
    } finally {
      applyingRemote = false;
    }

    return readLocalPreferences();
  } catch (error) {
    console.error(
      "pullPreferences",
      error instanceof Error ? error.name : "unknown",
    );
    return readLocalPreferences();
  }
}

/** Reads the account's AI consent without touching the chat session. */
export async function loadConsent(userId: string): Promise<AssistantConsent | undefined> {
  const local = readLocalConsent(userId);
  if (!isUuid(userId)) {
    return local;
  }
  try {
    const supabase = createClient();
    const { data } = await supabase
      .from("user_preferences")
      .select("preferences")
      .eq("user_id", userId)
      .maybeSingle();
    const remote = asRemotePreferences(
      (data as { preferences?: unknown } | null)?.preferences,
    );
    const consent = newerConsent(local, remote?.consent);
    if (consent) {
      writeLocalConsent(userId, consent);
    }
    return consent;
  } catch {
    return local;
  }
}

/** Saves the AI consent on the account so it follows the user across devices. */
export async function saveConsent(userId: string | undefined, accepted: boolean) {
  const consent: AssistantConsent = { version: CONSENT_VERSION, accepted, at: Date.now() };
  writeLocalConsent(userId, consent);
  if (!userId || !isUuid(userId)) {
    return true;
  }
  try {
    const supabase = createClient();
    const { data, error: readError } = await supabase
      .from("user_preferences")
      .select("preferences")
      .eq("user_id", userId)
      .maybeSingle();
    if (readError) {
      return false;
    }
    const remote = asRemotePreferences(
      (data as { preferences?: unknown } | null)?.preferences,
    ) ?? { v: 2 as const, chatsByScope: {}, profileScope: null };
    const { error } = await supabase.from("user_preferences").upsert(
      {
        user_id: userId,
        preferences: { ...remote, consent },
        updated_at: new Date().toISOString(),
      },
      { onConflict: "user_id" },
    );
    return !error;
  } catch {
    return false;
  }
}
