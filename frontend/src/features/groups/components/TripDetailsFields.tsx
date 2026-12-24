import type { ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { MAX_GROUP_NAME } from '@/features/groups/hooks/use-group-actions';
import { DateRangeField } from '@/shared/ui/DateRangeField';
import { SectionTitle } from '@/shared/ui/SectionTitle';
import { TextField } from '@/shared/ui/TextField';
import { useStyles } from '@/theme/ThemeProvider';
import { makeTypography, spacing } from '@/theme/tokens';

export interface TripDetails {
  name: string;
  startsOn: string | null;
  endsOn: string | null;
}

/** A trip's name and its optional dates: the same fields when starting and when editing. */
export function TripDetailsFields({
  value,
  onChange,
  autoFocusName = false,
}: {
  value: TripDetails;
  onChange: (next: TripDetails) => void;
  autoFocusName?: boolean;
}): ReactNode {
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
      <DateRangeField
        title="Trip dates"
        value={{ start: value.startsOn, end: value.endsOn }}
        onChange={({ start, end }) => onChange({ ...value, startsOn: start, endsOn: end })}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  hint: {
    marginBottom: spacing.md,
  },
});
