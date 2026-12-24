import { useState, type ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { CategoryGrid } from '@/features/expenses/components/CategoryGrid';
import type { Category } from '@/features/expenses/types/expense';
import { BottomSheet } from '@/shared/ui/BottomSheet';
import { Button } from '@/shared/ui/Button';
import { useStyles } from '@/theme/ThemeProvider';
import { makeTypography, spacing } from '@/theme/tokens';

interface ArrangeProps {
  order: readonly Category[];
  arranged: readonly Category[];
  onArrange: (order: readonly Category[]) => void;
}

/** Choose which categories come first. The rest follow by how often they are used. */
export function ArrangeCategoriesSheet({
  visible,
  onClose,
  ...rest
}: ArrangeProps & { visible: boolean; onClose: () => void }): ReactNode {
  return (
    <BottomSheet visible={visible} title="Arrange categories" onClose={onClose}>
      <Arrange {...rest} />
      <Button label="Done" onPress={onClose} />
    </BottomSheet>
  );
}

function Arrange({ order, arranged, onArrange }: ArrangeProps): ReactNode {
  const typography = useStyles(makeTypography);
  // Tiles stay where they were when the sheet opened; only the numbers change while tapping.
  const [tiles] = useState(order);
  return (
    <View style={styles.body}>
      <Text style={typography.caption}>
        Tap the ones you want first, in order. The rest follow by how often you use them.
      </Text>
      <CategoryGrid
        numbered
        order={tiles}
        selected={arranged}
        onPress={(c) =>
          onArrange(arranged.includes(c) ? arranged.filter((a) => a !== c) : [...arranged, c])
        }
      />
      <Button
        label="Most used first"
        variant="ghost"
        size="sm"
        disabled={arranged.length === 0}
        onPress={() => onArrange([])}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  body: {
    gap: spacing.md,
  },
});
