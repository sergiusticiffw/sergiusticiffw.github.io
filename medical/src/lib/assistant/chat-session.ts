import type { AssistantTurn } from "@/lib/assistant/types";

const LEGACY_CHAT_KEY = "medicalAssistantChat";
const CHATS_KEY = "medicalAssistantChats";
/** Which family member the chat is limited to. */
export const SCOPE_STORAGE_KEY = "medicalAssistantProfileScope";
const MAX_STORED_MESSAGES = 60;
const FAMILY_SCOPE = "family";

/** Auth user whose chat is bound on this device. Null = local-only / unbound. */
let boundUserId: string | null = null;

/** Scope currently mirrored in `chatSession` (family | person:uuid). */
let activeScopeKey: string = FAMILY_SCOPE;

function chatKey(userId: string | null) {
  return userId ? `${LEGACY_CHAT_KEY}:${userId}` : LEGACY_CHAT_KEY;
}

function chatsKey(userId: string | null) {
  return userId ? `${CHATS_KEY}:${userId}` : CHATS_KEY;
}

function scopeKey(userId: string | null) {
  return userId ? `${SCOPE_STORAGE_KEY}:${userId}` : SCOPE_STORAGE_KEY;
}

/**
 * Chat is kept in localStorage keyed by auth user so it survives tab close and
 * can sync to Supabase. Logout clears only this device; cloud prefs remain.
 */
function store(): Storage | null {
  if (typeof window === "undefined") {
    return null;
  }
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

function removeLegacyUnscoped() {
  if (typeof window === "undefined") {
    return;
  }
  try {
    window.localStorage.removeItem(LEGACY_CHAT_KEY);
    window.localStorage.removeItem(CHATS_KEY);
    window.localStorage.removeItem(SCOPE_STORAGE_KEY);
    window.sessionStorage.removeItem(LEGACY_CHAT_KEY);
    window.sessionStorage.removeItem(CHATS_KEY);
    window.sessionStorage.removeItem(SCOPE_STORAGE_KEY);
  } catch {
    // ignore
  }
}

/** Map a profile tab id (or null = whole family) to a storage scope key. */
export function toScopeKey(profileId: string | null | undefined): string {
  if (typeof profileId === "string" && profileId.trim().length > 0) {
    return `person:${profileId.trim()}`;
  }
  return FAMILY_SCOPE;
}

export function getBoundChatUserId() {
  return boundUserId;
}

/** Bind storage keys to an auth user before load/save/hydrate. */
export function bindChatUser(userId: string | undefined | null) {
  const next =
    typeof userId === "string" && userId.trim().length > 0 ? userId.trim() : null;
  if (boundUserId === next) {
    return;
  }
  boundUserId = next;
  activeScopeKey = toScopeKey(readAssistantScope());
}

export function readAssistantScope(): string | null {
  try {
    return store()?.getItem(scopeKey(boundUserId)) ?? null;
  } catch {
    return null;
  }
}

export function writeAssistantScope(scope: string | null) {
  try {
    const key = scopeKey(boundUserId);
    if (scope) {
      store()?.setItem(key, scope);
    } else {
      store()?.removeItem(key);
    }
  } catch {
    // ignore
  }
  activeScopeKey = toScopeKey(scope);
  scheduleChatPush({ profileScope: scope });
}

/** Removes every assistant trace from this device (logout, account change). Cloud prefs stay. */
export function clearAssistantDeviceData(userId?: string | null) {
  const target =
    typeof userId === "string" && userId.trim().length > 0
      ? userId.trim()
      : boundUserId;
  clearChatSession(false);
  try {
    const storage = store();
    if (storage) {
      if (target) {
        storage.removeItem(chatKey(target));
        storage.removeItem(chatsKey(target));
        storage.removeItem(scopeKey(target));
        storage.removeItem(consentKey(target));
      }
      storage.removeItem(chatKey(null));
      storage.removeItem(chatsKey(null));
      storage.removeItem(scopeKey(null));
    }
  } catch {
    // ignore
  }
  removeLegacyUnscoped();
  boundUserId = null;
  activeScopeKey = FAMILY_SCOPE;
}

export const INTERRUPTED = "Întrerupt înainte să se termine răspunsul.";

export type StoredChat = {
  messages: AssistantTurn[];
  error: string | null;
  failedModel: string | null;
  /** True while a request is in flight — survives tab changes via localStorage. */
  awaiting: boolean;
};

export type AssistantConsent = {
  version: string;
  accepted: boolean;
  at: number;
};

export type AssistantPreferences = {
  v: 2;
  chatsByScope: Record<string, StoredChat>;
  profileScope: string | null;
  consent?: AssistantConsent;
};

/** Bump when what is sent to the AI provider changes, to ask again. */
export const CONSENT_VERSION = "1";

function consentKey(userId: string | null | undefined) {
  return `medicalAssistantConsent:${CONSENT_VERSION}:${userId ?? "anonymous"}`;
}

function asConsent(raw: unknown): AssistantConsent | undefined {
  if (!raw || typeof raw !== "object") {
    return undefined;
  }
  const row = raw as Record<string, unknown>;
  if (typeof row.version !== "string" || typeof row.accepted !== "boolean") {
    return undefined;
  }
  return {
    version: row.version,
    accepted: row.accepted,
    at: typeof row.at === "number" ? row.at : 0,
  };
}

export function readLocalConsent(userId: string | null | undefined): AssistantConsent | undefined {
  try {
    const raw = store()?.getItem(consentKey(userId));
    if (!raw) {
      return undefined;
    }
    if (raw === "1") {
      return { version: CONSENT_VERSION, accepted: true, at: 0 };
    }
    return asConsent(JSON.parse(raw));
  } catch {
    return undefined;
  }
}

export function writeLocalConsent(userId: string | null | undefined, consent: AssistantConsent) {
  try {
    store()?.setItem(consentKey(userId), JSON.stringify(consent));
  } catch {
    // Without storage the choice only lasts for this visit.
  }
}

export function newerConsent(
  left: AssistantConsent | undefined,
  right: AssistantConsent | undefined,
) {
  if (!left) return right;
  if (!right) return left;
  return right.at >= left.at ? right : left;
}

export function hasConsent(consent: AssistantConsent | undefined) {
  return Boolean(consent?.accepted && consent.version === CONSENT_VERSION);
}

function empty(): StoredChat {
  return { messages: [], error: null, failedModel: null, awaiting: false };
}

function asSources(value: unknown): AssistantTurn["sources"] {
  if (!Array.isArray(value)) {
    return undefined;
  }
  const sources = value.flatMap((item) => {
    if (
      !item ||
      typeof item !== "object" ||
      typeof item.id !== "string" ||
      typeof item.title !== "string" ||
      typeof item.profile !== "string"
    ) {
      return [];
    }
    return [
      {
        id: item.id,
        title: item.title,
        profile: item.profile,
        date: typeof item.date === "string" ? item.date : null,
        href: typeof item.href === "string" ? item.href : null,
      },
    ];
  });
  return sources.length > 0 ? sources : undefined;
}

function asTurns(value: unknown): AssistantTurn[] {
  if (!Array.isArray(value)) {
    return [];
  }
  return value.flatMap((item) => {
    if (
      !item ||
      typeof item !== "object" ||
      (item.role !== "user" && item.role !== "assistant") ||
      typeof item.text !== "string" ||
      item.text.trim().length === 0
    ) {
      return [];
    }
    const sources = asSources(
      "sources" in item ? (item as { sources?: unknown }).sources : undefined,
    );
    const model =
      "model" in item && typeof item.model === "string" ? item.model : undefined;
    return [
      {
        role: item.role,
        text: item.text,
        ...(sources ? { sources } : {}),
        ...(model ? { model } : {}),
      },
    ];
  });
}

function parseStoredChat(raw: unknown): StoredChat {
  if (!raw || typeof raw !== "object") {
    return empty();
  }
  const stored = raw as Record<string, unknown>;
  const messages = asTurns(stored.messages).slice(-MAX_STORED_MESSAGES);
  const error = typeof stored.error === "string" ? stored.error : null;
  const failedModel =
    typeof stored.failedModel === "string" ? stored.failedModel : null;
  const awaiting = stored.awaiting === true;
  return markInterrupted({ messages, error, failedModel, awaiting });
}

function parseChatsByScope(raw: unknown): Record<string, StoredChat> {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return {};
  }
  const out: Record<string, StoredChat> = {};
  for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
    if (typeof key !== "string" || key.trim().length === 0) {
      continue;
    }
    out[key] = parseStoredChat(value);
  }
  return out;
}

/** A question left without an answer (nav away / reload) becomes retryable. */
export function markInterrupted(chat: StoredChat): StoredChat {
  const last = chat.messages.at(-1);
  if (chat.awaiting || (last?.role === "user" && !chat.error)) {
    return {
      ...chat,
      error: chat.error || INTERRUPTED,
      awaiting: false,
    };
  }
  return { ...chat, awaiting: false };
}

function readLegacySingleChat(): StoredChat | null {
  try {
    const raw = store()?.getItem(chatKey(boundUserId));
    if (!raw) {
      return null;
    }
    return parseStoredChat(JSON.parse(raw));
  } catch {
    return null;
  }
}

function readChatsMap(): Record<string, StoredChat> {
  removeLegacyUnscoped();
  try {
    const raw = store()?.getItem(chatsKey(boundUserId));
    if (raw) {
      return parseChatsByScope(JSON.parse(raw));
    }
  } catch {
    // fall through to v1 migration
  }

  const legacy = readLegacySingleChat();
  if (!legacy) {
    return {};
  }
  // v1 had one shared chat across tabs — keep it under family.
  const migrated = { [FAMILY_SCOPE]: legacy };
  writeChatsMap(migrated);
  try {
    store()?.removeItem(chatKey(boundUserId));
  } catch {
    // ignore
  }
  return migrated;
}

function writeChatsMap(chats: Record<string, StoredChat>) {
  try {
    store()?.setItem(chatsKey(boundUserId), JSON.stringify(chats));
  } catch {
    // Storage full: keep chats in memory only.
  }
}

function applyToSession(chat: StoredChat): StoredChat {
  chatSession.messages = chat.messages;
  chatSession.error = chat.error;
  chatSession.failedModel = chat.failedModel;
  chatSession.awaiting = chat.awaiting;
  return chat;
}

export const chatSession: StoredChat =
  typeof window === "undefined" ? empty() : empty();

export function loadChatForScope(profileId: string | null): StoredChat {
  activeScopeKey = toScopeKey(profileId);
  const chats = readChatsMap();
  const stored = parseStoredChat(chats[activeScopeKey]);
  return applyToSession(stored);
}

/** Load the chat for the active profile tab into `chatSession`. */
export function loadChatSession(profileId?: string | null): StoredChat {
  const scope =
    profileId !== undefined ? profileId : readAssistantScope();
  return loadChatForScope(scope);
}

function snapshotChat(): StoredChat {
  return {
    messages: chatSession.messages.slice(-MAX_STORED_MESSAGES),
    error: chatSession.error,
    failedModel: chatSession.failedModel,
    awaiting: chatSession.awaiting,
  };
}

function scheduleChatPush(patch?: {
  chatsByScope?: Record<string, StoredChat>;
  profileScope?: string | null;
}) {
  if (!boundUserId || typeof window === "undefined") {
    return;
  }
  void import("@/lib/assistant/preferences-sync")
    .then((m) =>
      m.schedulePreferencesPush(
        patch ?? {
          chatsByScope: { [activeScopeKey]: readChatSessionForPrefs() },
          profileScope: readAssistantScope(),
        },
      ),
    )
    .catch(() => undefined);
}

/** Persist the in-memory session under a specific profile tab (or active). */
export function saveChatForScope(profileId?: string | null) {
  if (typeof window === "undefined") {
    return;
  }
  const key =
    profileId !== undefined ? toScopeKey(profileId) : activeScopeKey;
  const data = snapshotChat();
  const chats = readChatsMap();
  chats[key] = data;
  writeChatsMap(chats);
  scheduleChatPush({
    chatsByScope: { [key]: data },
    profileScope: readAssistantScope(),
  });
}

export function saveChatSession() {
  saveChatForScope();
}

/** Snapshot of the active tab chat for user_preferences sync. */
export function readChatSessionForPrefs(): StoredChat {
  return snapshotChat();
}

/** Full local prefs blob (v2). */
export function readLocalPreferences(): AssistantPreferences {
  const chats = readChatsMap();
  // Ensure the live session is reflected for the active scope.
  chats[activeScopeKey] = snapshotChat();
  return {
    v: 2,
    chatsByScope: chats,
    profileScope: readAssistantScope(),
  };
}

/**
 * Apply a remote chats map. Does not change the active tab; call
 * `loadChatSession` / `hydrateScopeFromPrefs` as needed by the caller.
 */
export function hydrateChatsFromPrefs(raw: unknown): void {
  const next = parseChatsByScope(raw);
  writeChatsMap(next);
  const active = parseStoredChat(next[activeScopeKey]);
  applyToSession(active);
}

/** @deprecated Prefer hydrateChatsFromPrefs — kept for migration callers. */
export function hydrateChatSessionFromPrefs(raw: unknown): void {
  // v1 single chat → family scope
  const chats = readChatsMap();
  chats[FAMILY_SCOPE] = parseStoredChat(raw);
  writeChatsMap(chats);
  if (activeScopeKey === FAMILY_SCOPE) {
    applyToSession(chats[FAMILY_SCOPE]);
  }
}

export function hydrateScopeFromPrefs(raw: unknown): void {
  const scope = typeof raw === "string" && raw.trim() ? raw.trim() : null;
  try {
    const key = scopeKey(boundUserId);
    if (scope) {
      store()?.setItem(key, scope);
    } else {
      store()?.removeItem(key);
    }
  } catch {
    // ignore
  }
  activeScopeKey = toScopeKey(scope);
}

/** Clear only the active tab's chat (or a given profile tab). */
export function clearChatForScope(profileId?: string | null, push = true) {
  const key =
    profileId !== undefined ? toScopeKey(profileId) : activeScopeKey;
  if (key === activeScopeKey) {
    chatSession.messages = [];
    chatSession.error = null;
    chatSession.failedModel = null;
    chatSession.awaiting = false;
  }
  const chats = readChatsMap();
  chats[key] = empty();
  writeChatsMap(chats);
  if (push) {
    scheduleChatPush({
      chatsByScope: { [key]: empty() },
      profileScope: readAssistantScope(),
    });
  }
}

export function clearChatSession(push = true) {
  clearChatForScope(undefined, push);
}

/**
 * Normalize remote or mixed-version preference JSON into v2.
 * v1 `{ aiChat, profileScope }` → chats under `family`.
 */
export function normalizePreferences(raw: unknown): AssistantPreferences | null {
  if (!raw || typeof raw !== "object") {
    return null;
  }
  const row = raw as Record<string, unknown>;
  const profileScope =
    typeof row.profileScope === "string" && row.profileScope.trim()
      ? row.profileScope.trim()
      : null;

  const consent = asConsent(row.consent);
  if (row.v === 2 || (row.chatsByScope && typeof row.chatsByScope === "object")) {
    return {
      v: 2,
      chatsByScope: parseChatsByScope(row.chatsByScope),
      profileScope,
      ...(consent ? { consent } : {}),
    };
  }

  // v1 or unknown with a single aiChat blob
  if ("aiChat" in row) {
    return {
      v: 2,
      chatsByScope: { [FAMILY_SCOPE]: parseStoredChat(row.aiChat) },
      profileScope,
    };
  }

  return {
    v: 2,
    chatsByScope: {},
    profileScope,
  };
}

if (typeof window !== "undefined") {
  window.addEventListener("pagehide", () => {
    if (chatSession.awaiting) {
      Object.assign(chatSession, markInterrupted(chatSession));
    }
    saveChatSession();
  });
}
