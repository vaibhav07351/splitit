import { useEffect, useState, type ReactNode } from 'react';

import { useSession } from '@/features/auth/hooks/use-session';
import {
  TripDetailsFields,
  type TripDetails,
} from '@/features/groups/components/TripDetailsFields';
import { TripChangedError, useGroupActions } from '@/features/groups/hooks/use-group-actions';
import { useGroup } from '@/features/groups/hooks/use-groups';
import type { Group } from '@/features/groups/types/group';
import { tripDatesProblem } from '@/features/groups/utils/trip-dates';
import { toUserMessage } from '@/shared/errors/app-error';
import { Button } from '@/shared/ui/Button';
import { EmptyState } from '@/shared/ui/EmptyState';
import { useSafeBack } from '@/shared/ui/HeaderBack';
import { LoadGate } from '@/shared/ui/LoadGate';
import { notify } from '@/shared/ui/notify';
import { Screen } from '@/shared/ui/Screen';

function detailsOf(group: Group): TripDetails {
  return { name: group.name, startsOn: group.startsOn, endsOn: group.endsOn };
}

/** Change a trip's name and dates. Needs a connection; a clash with someone's edit reloads. */
export function EditTripScreen({ groupId }: { groupId: string }): ReactNode {
  const { user } = useSession();
  const uid = user?.id ?? '';
  const { detail, gone, load } = useGroup(uid, groupId);
  const actions = useGroupActions(uid);
  const back = useSafeBack({ pathname: '/trip/[id]', params: { id: groupId } });
  // The form starts from the saved trip once, then belongs to the person typing.
  const [form, setForm] = useState<{ details: TripDetails; version: number } | null>(null);
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    if (detail && !form) {
      setForm({ details: detailsOf(detail.group), version: detail.group.version });
    }
  }, [detail, form]);

  const problem = form ? tripDatesProblem(form.details.startsOn, form.details.endsOn) : null;
  const canSave = Boolean(form?.details.name.trim()) && !problem && !saving;

  async function onSave(): Promise<void> {
    if (!form || !canSave) {
      return;
    }
    setSaving(true);
    try {
      await actions.updateGroup(groupId, {
        ...form.details,
        name: form.details.name.trim(),
        version: form.version,
      });
      notify.success('Trip saved');
      back();
    } catch (error) {
      if (error instanceof TripChangedError) {
        setForm({ details: detailsOf(error.current), version: error.current.version });
      }
      notify.error("Couldn't save the trip", toUserMessage(error));
    } finally {
      setSaving(false);
    }
  }

  if (gone) {
    return (
      <Screen>
        <EmptyState
          icon="alert-circle-outline"
          title="This trip isn't available"
          message="You may have left it, or it was deleted."
        />
      </Screen>
    );
  }

  return (
    <Screen
      footer={
        <Button label="Save" loading={saving} disabled={!canSave} onPress={() => void onSave()} />
      }
    >
      <LoadGate load={load} loadingLabel="Opening the trip" errorTitle="Couldn't open the trip">
        {form ? (
          <TripDetailsFields
            value={form.details}
            onChange={(details) => setForm({ ...form, details })}
            problem={problem}
          />
        ) : null}
      </LoadGate>
    </Screen>
  );
}
