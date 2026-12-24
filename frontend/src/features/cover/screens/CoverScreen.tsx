import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { useSession } from '@/features/auth/hooks/use-session';
import { CoverPartCard } from '@/features/cover/components/CoverPartCard';
import { PickExpensesSheet } from '@/features/cover/components/PickExpensesSheet';
import {
  billsOf,
  draftFor,
  EMPTY_RULE,
  hasPayer,
  partTitle,
  payersOf,
  replaceCover,
  togglePayer,
} from '@/features/cover/utils/cover-draft';
import {
  activeMembers,
  TripChangedError,
  useGroupActions,
} from '@/features/groups/hooks/use-group-actions';
import type { Group } from '@/features/groups/types/group';
import { useTripReport } from '@/features/report/hooks/use-trip-report';
import { sharedBills } from '@/features/report/utils/trip-report';
import { toUserMessage } from '@/shared/errors/app-error';
import { coverParts, type Cover } from '@/shared/money/ledger';
import { formatRupees } from '@/shared/money/money';
import { Button } from '@/shared/ui/Button';
import { Card } from '@/shared/ui/Card';
import { Chip } from '@/shared/ui/Chip';
import { useSafeBack } from '@/shared/ui/HeaderBack';
import { LoadGate } from '@/shared/ui/LoadGate';
import { notify } from '@/shared/ui/notify';
import { Screen } from '@/shared/ui/Screen';
import { useStyles } from '@/theme/ThemeProvider';
import { fonts, makeTypography, spacing, typeScale, type Palette } from '@/theme/tokens';

/** The trip's saved covers this screen started from, and the one being edited. */
interface Editing {
  readonly covers: readonly Cover[];
  readonly version: number;
  readonly draft: Cover | null;
}

function startFrom(group: Group, member?: string): Editing {
  const who = member ?? group.covers[0]?.member;
  return {
    covers: group.covers,
    version: group.version,
    draft: who ? draftFor(who, group.covers) : null,
  };
}

/** Pay for a friend who isn't paying: all of it, or split by category or single bills. */
export function CoverScreen({ groupId }: { groupId: string }): ReactNode {
  const styles = useStyles(makeStyles);
  const typography = useStyles(makeTypography);
  const { user } = useSession();
  const uid = user?.id ?? '';
  const { detail, trip, names, load } = useTripReport(uid, groupId);
  const actions = useGroupActions(uid);
  const back = useSafeBack({ pathname: '/trip/[id]', params: { id: groupId } });
  const [editing, setEditing] = useState<Editing | null>(null);
  const [picking, setPicking] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    if (detail && !editing) {
      setEditing(startFrom(detail.group));
    }
  }, [detail, editing]);

  const bills = useMemo(() => sharedBills(trip.expenses), [trip.expenses]);
  const members = useMemo(
    () =>
      (detail ? activeMembers(detail) : []).map((m) => ({
        id: m.id,
        name: names[m.id] ?? m.displayName,
      })),
    [detail, names],
  );
  const memberIds = members.map((m) => m.id);
  const draft = editing?.draft ?? null;
  const others = (editing?.covers ?? []).filter((c) => c.member !== draft?.member);
  const saved = editing?.covers.some((c) => c.member === draft?.member) ?? false;

  const setDraft = (next: Cover): void => setEditing((e) => (e ? { ...e, draft: next } : e));

  async function save(cover: Cover | null): Promise<void> {
    if (!editing || !draft) {
      return;
    }
    const friend = names[draft.member] ?? 'They';
    setSaving(true);
    try {
      await actions.updateCovers(groupId, {
        covers: replaceCover(editing.covers, draft.member, cover),
        version: editing.version,
      });
      notify.success(
        cover ? `${friend} ${friend === 'You' ? 'are' : 'is'} covered` : 'Cover removed',
      );
      back();
    } catch (error) {
      if (error instanceof TripChangedError) {
        setEditing(startFrom(error.current, draft.member));
      }
      notify.error("Couldn't save", toUserMessage(error));
    } finally {
      setSaving(false);
    }
  }

  // Someone paying for another friend can't be covered too, and the other way round.
  const paysElsewhere = new Set((editing?.covers ?? []).flatMap((c) => payersOf(c, memberIds)));
  const canBeCovered = members.filter((m) => m.id === draft?.member || !paysElsewhere.has(m.id));

  return (
    <Screen
      contentStyle={styles.content}
      footer={
        draft ? (
          <View style={styles.footer}>
            {saved ? (
              <Button
                label="Stop covering"
                variant="secondary"
                style={styles.stop}
                disabled={saving}
                onPress={() => void save(null)}
              />
            ) : null}
            <Button
              label={saved ? 'Save' : `Cover ${coveredName(names[draft.member])}`}
              style={styles.save}
              loading={saving}
              disabled={!hasPayer(draft)}
              onPress={() => void save(draft)}
            />
          </View>
        ) : undefined
      }
    >
      <LoadGate load={load} loadingLabel="Opening the trip" errorTitle="Couldn't open the trip">
        <View style={styles.root}>
          <Text style={styles.title}>Who isn't paying?</Text>
          <View style={styles.chips}>
            {canBeCovered.map((m) => (
              <Chip
                key={m.id}
                label={m.name}
                selected={m.id === draft?.member}
                onPress={() => setDraft(draftFor(m.id, editing?.covers ?? []))}
              />
            ))}
          </View>
          {draft ? (
            <DraftParts
              draft={draft}
              bills={billsOf(draft.member, bills)}
              payers={members.filter(
                (m) => m.id !== draft.member && !others.some((c) => c.member === m.id),
              )}
              memberIds={memberIds}
              names={names}
              picking={picking}
              onPicking={setPicking}
              onChange={setDraft}
            />
          ) : (
            <Text style={typography.caption}>
              Pick a friend, then who pays for them. Everyone still sees what each bill was, and
              your friend owes nothing for the parts you cover.
            </Text>
          )}
        </View>
      </LoadGate>
    </Screen>
  );
}

const coveredName = (name: string | undefined): string =>
  name === 'You' ? 'me' : (name ?? 'them');

function DraftParts({
  draft,
  bills,
  payers,
  memberIds,
  names,
  picking,
  onPicking,
  onChange,
}: {
  draft: Cover;
  bills: ReturnType<typeof billsOf>;
  payers: readonly { id: string; name: string }[];
  memberIds: readonly string[];
  names: Readonly<Record<string, string>>;
  picking: number | null;
  onPicking: (part: number | null) => void;
  onChange: (cover: Cover) => void;
}): ReactNode {
  const styles = useStyles(makeStyles);
  const parts = coverParts(draft, bills);
  const rest = draft.exceptions.length;

  function addPart(): void {
    onChange({ ...draft, exceptions: [...draft.exceptions, EMPTY_RULE] });
    onPicking(rest);
  }

  return (
    <>
      {parts.map((part, i) => (
        <CoverPartCard
          // Parts have no id of their own; they are only added at the end or removed.
          key={i === rest ? 'rest' : `part-${i}`}
          title={partTitle(draft, i, bills)}
          part={part}
          people={payers}
          payers={i === rest ? draft.payers : draft.exceptions[i]!.payers}
          onTogglePayer={(id) => onChange(togglePayer(draft, i, id, memberIds))}
          onPick={i === rest ? undefined : () => onPicking(i)}
          onRemove={
            i === rest
              ? undefined
              : () => onChange({ ...draft, exceptions: draft.exceptions.filter((_, k) => k !== i) })
          }
        />
      ))}
      <Button
        label={rest === 0 ? 'Someone else pays for some of it' : 'Add another part'}
        icon="add"
        variant="ghost"
        size="sm"
        onPress={addPart}
      />
      <Card tone="highlight" style={styles.summary}>
        <Text style={styles.title}>{leftText(names[draft.member], parts)}</Text>
        {payersOf(draft, memberIds).map((id) => (
          <View key={id} style={styles.line}>
            <Text style={styles.lineText}>
              {names[id] === 'You' ? 'You pay' : `${names[id] ?? 'They'} pays`}
            </Text>
            <Text style={styles.lineAmount}>
              {formatRupees(
                parts
                  .flatMap((p) => p.portions)
                  .filter((p) => p.member === id)
                  .reduce((sum, p) => sum + p.amount, 0),
              )}
            </Text>
          </View>
        ))}
      </Card>
      <PickExpensesSheet
        part={picking}
        cover={draft}
        bills={bills}
        onChange={onChange}
        onClose={() => onPicking(null)}
      />
    </>
  );
}

/** What the covered person still pays of their own share. */
function leftText(name: string | undefined, parts: ReturnType<typeof coverParts>): string {
  const left = parts.filter((p) => p.portions.length === 0).reduce((sum, p) => sum + p.total, 0);
  const who = name === 'You' ? 'You still pay' : `${name ?? 'They'} still pays`;
  return `${who} ${formatRupees(left)}`;
}

const makeStyles = (c: Palette) =>
  StyleSheet.create({
    content: {
      paddingTop: 12,
      paddingBottom: 8,
    },
    root: {
      gap: 10,
    },
    title: {
      fontFamily: fonts.bodySemiBold,
      fontSize: typeScale.bodyLarge,
      color: c.text,
    },
    chips: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: spacing.sm,
    },
    summary: {
      gap: spacing.xs,
      paddingVertical: 12,
    },
    line: {
      flexDirection: 'row',
      justifyContent: 'space-between',
    },
    lineText: {
      fontFamily: fonts.body,
      fontSize: typeScale.body,
      color: c.text,
    },
    lineAmount: {
      fontFamily: fonts.bodySemiBold,
      fontSize: typeScale.body,
      color: c.text,
    },
    footer: {
      flexDirection: 'row',
      gap: spacing.sm,
    },
    stop: {
      flex: 1,
      paddingHorizontal: spacing.sm,
    },
    save: {
      flex: 1,
    },
  });
