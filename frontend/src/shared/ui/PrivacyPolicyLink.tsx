import type { ReactNode } from 'react';

import { getPrivacyPolicyUrl } from '@/shared/config/env';
import { toUserMessage } from '@/shared/errors/app-error';
import { Button } from '@/shared/ui/Button';
import { notify } from '@/shared/ui/notify';
import { openExternalUrl } from '@/shared/utils/external-link';

/** Opens the privacy policy in the browser: before signing in, and any time from Settings. */
export function PrivacyPolicyLink(): ReactNode {
  return (
    <Button
      label="Privacy policy"
      variant="ghost"
      size="sm"
      accessibilityRole="link"
      onPress={() => {
        openExternalUrl(getPrivacyPolicyUrl()).catch((error: unknown) =>
          notify.error("Couldn't open the page", toUserMessage(error)),
        );
      }}
    />
  );
}
