/** Server replacement for `crypto/encryptionState` (see vite.integration.config.mts). */
import { currentScope } from './requestScope';

/** The Supabase client already carries the user's token, so tools only need a non-empty value. */
export const getSession = () => ({ uid: currentScope().uid, token: 'scoped' });

/** Encrypted accounts are rejected before any tool runs. */
export const getEncryptionSnapshot = () => ({ status: 'off' as const });
