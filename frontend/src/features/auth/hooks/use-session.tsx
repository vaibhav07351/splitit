import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';

import {
  deleteAccount as deleteAccountService,
  restoreSession,
  signIn as signInService,
  signOut as signOutService,
  type SessionState,
  type SessionUser,
} from '@/features/auth/services/session.service';
import { logger } from '@/shared/logging/logger';

interface Session {
  state: SessionState;
  /** The signed-in user, or null while loading or signed out. */
  user: SessionUser | null;
  signIn: (idToken: string) => Promise<void>;
  signOut: () => Promise<void>;
  deleteAccount: () => Promise<void>;
}

const SessionContext = createContext<Session | null>(null);

/** Owns who is signed in. Reads the saved session once at start. */
export function SessionProvider({ children }: { children: ReactNode }): ReactNode {
  const [state, setState] = useState<SessionState>({ status: 'loading' });

  useEffect(() => {
    let cancelled = false;
    restoreSession()
      .then((restored) => {
        if (!cancelled) {
          setState(restored);
        }
      })
      .catch((error: unknown) => {
        logger.error('use-session', 'Restoring the session failed', {
          shape: error instanceof Error ? error.name : 'unknown',
        });
        if (!cancelled) {
          setState({ status: 'signed-out' });
        }
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const signIn = useCallback(async (idToken: string): Promise<void> => {
    const user = await signInService(idToken);
    setState({ status: 'signed-in', user });
  }, []);

  const signOut = useCallback(async (): Promise<void> => {
    await signOutService();
    setState({ status: 'signed-out' });
  }, []);

  const deleteAccount = useCallback(async (): Promise<void> => {
    await deleteAccountService();
    setState({ status: 'signed-out' });
  }, []);

  const value = useMemo<Session>(
    () => ({
      state,
      user: state.status === 'signed-in' ? state.user : null,
      signIn,
      signOut,
      deleteAccount,
    }),
    [state, signIn, signOut, deleteAccount],
  );
  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export function useSession(): Session {
  const value = useContext(SessionContext);
  if (!value) {
    throw new Error('useSession must be used inside SessionProvider');
  }
  return value;
}
