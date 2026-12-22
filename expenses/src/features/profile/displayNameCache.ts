const keyFor = (uid: string) => `expenses.displayName.${uid}`;

export const readPersistedDisplayName = (uid: string): string => {
  if (!uid) return '';
  try {
    return String(localStorage.getItem(keyFor(uid)) || '').trim();
  } catch {
    return '';
  }
};

export const writePersistedDisplayName = (uid: string, name: string): void => {
  const value = String(name || '').trim();
  if (!uid || !value) return;
  try {
    localStorage.setItem(keyFor(uid), value);
  } catch {
    // ignore quota / private mode
  }
};

export const clearPersistedDisplayName = (uid: string): void => {
  if (!uid) return;
  try {
    localStorage.removeItem(keyFor(uid));
  } catch {
    // ignore
  }
};
