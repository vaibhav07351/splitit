import type { ReactNode } from 'react';

import { useSession } from '@/features/auth/hooks/use-session';
import { SignInScreen } from '@/features/auth/screens/SignInScreen';
import { LoadingState } from '@/shared/ui/LoadingState';

/**
 * Renders `children` only once someone is signed in: a loader while the saved session is
 * read, the sign-in screen when there is none (after sign-in, the children show). Without
 * it a reloaded page would load data with no user before the session is back.
 */
export function SessionGate({
  loadingLabel,
  children,
}: {
  loadingLabel: string;
  children: (uid: string) => ReactNode;
}): ReactNode {
  const { state } = useSession();
  if (state.status === 'loading') {
    return <LoadingState label={loadingLabel} />;
  }
  if (state.status === 'signed-out') {
    return <SignInScreen />;
  }
  return children(state.user.id);
}
