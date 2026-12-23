import type { ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { MAX_GROUP_NAME } from '@/features/groups/hooks/use-group-actions';
import { DateField } from '@/shared/ui/DateField';
import { SectionTitle } from '@/shared/ui/SectionTitle';
import { TextField } from '@/shared/ui/TextField';
import { useStyles } from '@/theme/ThemeProvider';
import { fonts, makeTypography, spacing, typeScale, type Palette } from '@/theme/tokens';

export interface TripDetails {
  name: string;
  startsOn: string | null;
  endsOn: string | null;
}

/** A trip's name and its optional dates: the same fields when starting and when editing. */
export function TripDetailsFields({
  value,
  onChange,
  problem,
  autoFocusName = false,
}: {
  value: TripDetails;
  onChange: (next: TripDetails) => void;
  /** Why the dates can't be saved, shown under them. */
  problem: string | null;
  autoFocusName?: boolean;
}): ReactNode {
  const styles = useStyles(makeStyles);
  const typography = useStyles(makeTypography);
  return (
    <View>
      <TextField
        label="Trip name"
        placeholder="Nainital"
        value={value.name}
        onChangeText={(name) => onChange({ ...value, name })}
        maxLength={MAX_GROUP_NAME}
        autoFocus={autoFocusName}
        returnKeyType="next"
      />
      <SectionTitle title="When" />
      <Text style={[typography.caption, styles.hint]}>
        Optional. Home shows your trips by these dates; without them it uses the expense dates.
      </Text>
      <View style={styles.dates}>
        <View style={styles.date}>
          <DateField
            label="Starts"
            value={value.startsOn}
            onChange={(startsOn) => onChange({ ...value, startsOn })}
          />
        </View>
        <View style={styles.date}>
          <DateField
            label="Ends"
            value={value.endsOn}
            minimum={value.startsOn}
            onChange={(endsOn) => onChange({ ...value, endsOn })}
          />
        </View>
      </View>
      {problem ? (
        <Text style={styles.problem} accessibilityRole="alert">
          {problem}
        </Text>
      ) : null}
    </View>
  );
}

const makeStyles = (c: Palette) =>
  StyleSheet.create({
    hint: {
      marginBottom: spacing.md,
    },
    dates: {
      flexDirection: 'row',
      gap: spacing.sm,
    },
    date: {
      flex: 1,
      minWidth: 0,
    },
    problem: {
      fontFamily: fonts.bodyMedium,
      fontSize: typeScale.small,
      color: c.danger,
      marginTop: -spacing.sm,
      marginBottom: spacing.md,
    },
  });
