interface Session {
  uid: string;
  token: string;
  /** Normalized Google email when known (preferred Drive Goals owner key). */
  email?: string;
}

const readStoredUser = (): any => {
  try {
    const text = localStorage.getItem('currentUser');
    return text ? JSON.parse(text) : null;
  } catch {
    return null;
  }
};

const normalizeEmail = (value: unknown): string | undefined => {
  const raw = String(value ?? '')
    .trim()
    .toLowerCase();
  if (!raw || !raw.includes('@')) return undefined;
  return raw;
};

export const getSession = (): Session | null => {
  const user = readStoredUser();
  const uid = user?.current_user?.uid;
  const token = user?.access_token || user?.jwt_token;
  if (!uid || !token) return null;
  const email =
    normalizeEmail(user?.current_user?.email) ||
    normalizeEmail(user?.current_user?.name);
  return {
    uid: String(uid),
    token: String(token),
    ...(email ? { email } : {}),
  };
};

export const getEncryptionSnapshot = () => ({ status: 'off' as const });
