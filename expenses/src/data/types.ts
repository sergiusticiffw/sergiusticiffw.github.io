import type {
  ApiLoan,
  ApiPaymentItem,
  TransactionOrIncomeItem,
} from '@shared/type/types';
import type { TagCatalog, TagMode } from '../tags/catalog';

export type DataProviderKind = 'drupal' | 'supabase';

export interface ProviderUser {
  uid: string;
  /** Google email — stable across Drupal ↔ Supabase for the same person. */
  email?: string;
  name?: string;
  currency?: string;
  encryption_status?: string;
}

/** Provider-agnostic session stored in localStorage (`currentUser`). */
export interface AuthSession {
  current_user: ProviderUser;
  /** Canonical token for API calls. */
  access_token: string;
  /** Legacy alias kept for Drupal-era readers / AuthReducer. */
  jwt_token: string;
  refresh_token?: string;
  provider: DataProviderKind;
}

export interface ProviderResult<T> {
  success: boolean;
  data?: T;
  error?: Error;
}

/** Normalized write response — maps Drupal `nid` or Supabase `id`. */
export interface WriteResult {
  id: string;
  raw?: unknown;
}

/** Portable prefs synced in `profiles.preferences` (Supabase). */
export type ProfilePreferences = {
  v: 1;
  theme?: string;
  language?: 'en' | 'ro' | string;
  onboardingComplete?: boolean;
  goalsEnabled?: boolean;
  netWorthEnabled?: boolean;
  loansEnabled?: boolean;
  tripsEnabled?: boolean;
  locationAuto?: boolean;
  locationManual?: boolean;
  largeAmountInput?: boolean;
  visibleCharts?: string[];
  customChartsEnabled?: boolean;
  aiLanguage?: string;
  aiShareDescriptions?: boolean;
  aiShareLocation?: boolean;
  aiChat?: unknown;
  /** Today's AI usage per device: `{ date, devices }`. Resets with the Gemini daily quota. */
  aiUsage?: unknown;
  /** Per-request AI usage events for Usage dashboard (merged across devices). */
  aiUsageEvents?: unknown;
  /** Provider order / enable / timeout / model preferences. */
  aiProviders?: unknown;
  /** Reply style and financial-context behavior toggles. */
  aiBehavior?: unknown;
  emergencyFund?: Record<string, unknown>;
  /** Optional cash / accounts balance for net worth (legacy). */
  netWorthCash?: number;
  /** Cash + custom assets (apartment, car, …) for net worth. */
  netWorthAssets?: Record<string, unknown>;
};

export interface UserProfile {
  uid: string;
  currency?: string;
  encryption_status?: string;
  gemini_api_key?: string;
  /** Supabase column; never a Drupal field_* (device-local on Drupal). */
  openrouter_api_key?: string;
  tag_mode?: TagMode;
  custom_tags?: TagCatalog['custom'];
  preferences?: ProfilePreferences | Record<string, unknown>;
  /** Trips JSON (plaintext or AES-GCM ciphertext when encrypted). */
  trips?: string | null;
  /** 2-letter ISO home country code. */
  home_country?: string | null;
  /** Raw provider payload when callers need Drupal field shapes. */
  raw?: Record<string, unknown>;
}

export interface ProfilePatch {
  currency?: string;
  encryption_status?: string;
  gemini_api_key?: string | null;
  openrouter_api_key?: string | null;
  tag_mode?: TagMode;
  custom_tags?: TagCatalog['custom'];
  preferences?: ProfilePreferences | Record<string, unknown>;
  trips?: string | null;
  home_country?: string | null;
}

export type TransactionRecord = TransactionOrIncomeItem & {
  encrypted_payload?: string | null;
};

export type LoanRecord = ApiLoan & {
  encrypted_payload?: string | null;
};

export type PaymentRecord = ApiPaymentItem & {
  id?: string;
  encrypted_payload?: string | null;
  loan_id?: string;
};

export type HouseholdRole = 'owner' | 'admin' | 'member';
export type HouseholdInviteStatus =
  | 'pending'
  | 'accepted'
  | 'revoked'
  | 'expired';

export interface HouseholdMember {
  user_id: string;
  role: HouseholdRole;
  joined_at?: string;
  email?: string;
  name?: string;
  display_name?: string;
}

export interface HouseholdInvite {
  id: string;
  email: string;
  status: HouseholdInviteStatus;
  invited_by: string;
  created_at?: string;
  expires_at?: string;
}

export interface HouseholdCategoryGoal {
  category_id: string;
  monthly_limit: number;
  updated_at?: string;
}

export type HouseholdActivityEvent =
  | 'member_joined'
  | 'member_left'
  | 'member_removed'
  | 'member_role_changed'
  | 'shared_categories_updated'
  | 'ownership_transferred'
  | 'goal_updated'
  | 'goal_deleted'
  | string;

export interface HouseholdActivityItem {
  id: string;
  event_type: HouseholdActivityEvent;
  actor_id?: string | null;
  payload?: Record<string, unknown>;
  created_at: string;
}

export interface Household {
  id: string;
  name: string;
  created_by: string;
  my_role?: HouseholdRole;
  members: HouseholdMember[];
  invites: HouseholdInvite[];
  shared_categories: string[];
  goals?: HouseholdCategoryGoal[];
  activity?: HouseholdActivityItem[];
}

/** Aggregated family spend — no individual partner transactions. */
export interface FamilyCategoryTotal {
  category_id: string;
  /** YYYY-MM */
  month: string;
  total: number;
}

/** Day×category×member shared spend — aggregates only (calendar drawer). */
export interface FamilyCategoryDailyTotal {
  category_id: string;
  /** YYYY-MM-DD */
  day: string;
  user_id: string;
  total: number;
}

/** Per-member shared-category aggregate — still no transaction row details. */
export interface FamilyCategoryMemberTotal {
  category_id: string;
  /** YYYY-MM */
  month: string;
  user_id: string;
  total: number;
}

/** Shared-category spend grouped by hashtag — tag token only, no descriptions. */
export interface FamilyTagTotal {
  category_id: string;
  /** Lowercased hashtag without # */
  tag: string;
  /** YYYY-MM */
  month: string;
  total: number;
}

/** Per-member shared spend for one hashtag. */
export interface FamilyTagMemberTotal {
  category_id: string;
  tag: string;
  /** YYYY-MM */
  month: string;
  user_id: string;
  total: number;
}

export type { ApiLoan, ApiPaymentItem, TransactionOrIncomeItem, TagCatalog };
