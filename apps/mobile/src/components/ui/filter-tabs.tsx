import { Pressable, ScrollView } from 'react-native';
import { Text } from '@/components/ui/text';
import { fonts, space, themed, useColors } from '@/theme';

/** Filters as a row of words, the chosen one underlined. Runs from edge to edge of a padded screen. */
export function FilterTabs<T extends string | null>({ options, value, onChange }: { options: readonly { value: T; label: string }[]; value: T; onChange: (value: T) => void }) {
  const colors = useColors();
  const styles = useStyles();
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" contentContainerStyle={styles.row} style={styles.bleed}>
      {options.map((o) => {
        const on = o.value === value;
        return (
          <Pressable key={o.value ?? 'all'} accessibilityRole="button" accessibilityState={{ selected: on }} onPress={() => onChange(o.value)} style={[styles.tab, on && { borderBottomColor: colors.text }]}>
            <Text style={{ fontFamily: on ? fonts.bold : fonts.regular, color: on ? colors.text : colors.textMuted }}>{o.label}</Text>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

const useStyles = themed(() => ({
  bleed: { marginHorizontal: -space.lg },
  row: { paddingHorizontal: space.lg, gap: space.xl },
  tab: { minHeight: 44, justifyContent: 'center', borderBottomWidth: 2.5, borderBottomColor: 'transparent' },
}));
