import type {
  ApiLoan,
  DataProviderKind,
  FamilyCategoryDailyTotal,
  FamilyCategoryMemberTotal,
  FamilyCategoryTotal,
  FamilyTagMemberTotal,
  FamilyTagTotal,
  Household,
  HouseholdActivityItem,
  HouseholdCategoryGoal,
  HouseholdRole,
  LoanRecord,
  PaymentRecord,
  ProfilePatch,
  ProviderResult,
  TransactionOrIncomeItem,
  TransactionRecord,
  UserProfile,
  WriteResult,
} from './types';

export interface DataProviderHooks {
  showNotification?: (
    message: string,
    type: string,
    options?: { groupId?: string; duration?: number }
  ) => void;
  dataDispatch?: (action: unknown) => void;
  dispatch?: (action: unknown) => void;
  onSessionExpired?: () => void;
}

export interface DataProvider {
  readonly kind: DataProviderKind;

  /** Bind the active access token (and optional hooks). */
  configure(token: string, hooks?: DataProviderHooks): void;

  listTransactions(options?: {
    since?: string;
    idsOnly?: boolean;
  }): Promise<ProviderResult<TransactionOrIncomeItem[]>>;
  createTransaction(body: unknown): Promise<ProviderResult<WriteResult>>;
  updateTransaction(
    id: string,
    body: unknown
  ): Promise<ProviderResult<WriteResult>>;
  deleteTransaction(id: string): Promise<ProviderResult<void>>;

  listLoans(): Promise<ProviderResult<ApiLoan[]>>;
  createLoan(body: unknown): Promise<ProviderResult<WriteResult>>;
  updateLoan(id: string, body: unknown): Promise<ProviderResult<WriteResult>>;
  deleteLoan(id: string): Promise<ProviderResult<void>>;

  listPayments(loanId: string): Promise<ProviderResult<PaymentRecord[]>>;
  createPayment(body: unknown): Promise<ProviderResult<WriteResult>>;
  updatePayment(
    id: string,
    body: unknown
  ): Promise<ProviderResult<WriteResult>>;
  deletePayment(id: string): Promise<ProviderResult<void>>;

  getProfile(uid: string): Promise<ProviderResult<UserProfile>>;
  updateProfile(
    uid: string,
    patch: ProfilePatch
  ): Promise<ProviderResult<UserProfile>>;

  /** Family / household (Supabase). Drupal returns unsupported. */
  getHousehold(): Promise<ProviderResult<Household | null>>;
  createHousehold(name: string): Promise<ProviderResult<Household>>;
  updateHouseholdName(name: string): Promise<ProviderResult<Household>>;
  updateSharedCategories(
    categoryIds: string[]
  ): Promise<ProviderResult<Household>>;
  inviteByEmail(email: string): Promise<ProviderResult<Household>>;
  revokeInvite(inviteId: string): Promise<ProviderResult<Household>>;
  removeMember(userId: string): Promise<ProviderResult<Household>>;
  leaveHousehold(): Promise<ProviderResult<void>>;
  transferOwnership(newOwnerUserId: string): Promise<ProviderResult<Household>>;
  deleteHousehold(): Promise<ProviderResult<void>>;
  setMemberRole(
    userId: string,
    role: Extract<HouseholdRole, 'admin' | 'member'>
  ): Promise<ProviderResult<Household>>;
  setMyDisplayName(name: string): Promise<ProviderResult<Household>>;
  upsertCategoryGoal(
    categoryId: string,
    monthlyLimit: number
  ): Promise<ProviderResult<Household>>;
  deleteCategoryGoal(categoryId: string): Promise<ProviderResult<Household>>;
  listHouseholdActivity(): Promise<ProviderResult<HouseholdActivityItem[]>>;
  acceptPendingInvites(): Promise<
    ProviderResult<{ accepted: number; already_member?: boolean }>
  >;
  /** Shared-category monthly totals for the household (aggregates only). */
  listFamilyCategoryTotals(): Promise<ProviderResult<FamilyCategoryTotal[]>>;
  /** Per-member shared-category totals (aggregates only). */
  listFamilyCategoryMemberTotals(): Promise<
    ProviderResult<FamilyCategoryMemberTotal[]>
  >;
  /** Shared-category day totals for one YYYY-MM (calendar drawer). */
  listFamilyCategoryDailyTotals(
    month: string
  ): Promise<ProviderResult<FamilyCategoryDailyTotal[]>>;
  /** Shared-category income aggregates (privacy-preserving). */
  listFamilyIncomeTotals(): Promise<ProviderResult<FamilyCategoryTotal[]>>;
  listFamilyIncomeMemberTotals(): Promise<
    ProviderResult<FamilyCategoryMemberTotal[]>
  >;
  /** Shared-category monthly totals grouped by hashtag (aggregates only). */
  listFamilyTagTotals(): Promise<ProviderResult<FamilyTagTotal[]>>;
  listFamilyTagMemberTotals(): Promise<ProviderResult<FamilyTagMemberTotal[]>>;
  /** Day×member totals for one YYYY-MM and one hashtag (calendar). */
  listFamilyTagDailyTotals(
    month: string,
    tag: string
  ): Promise<ProviderResult<FamilyCategoryDailyTotal[]>>;
}

export type { TransactionRecord, LoanRecord, PaymentRecord };
