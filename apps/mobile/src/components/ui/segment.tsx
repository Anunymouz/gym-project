import { Pressable, View } from 'react-native';
import { radii, themed, useColors } from '@/theme';
import { Text } from './text';

/** Switches between two or three views of the same screen. */
export function Segment<T extends string>({ options, value, onChange }: { options: readonly { value: T; label: string }[]; value: T; onChange: (value: T) => void }) {
  const colors = useColors();
  const styles = useStyles();
  return (
    <View style={styles.segment} accessibilityRole="tablist">
      {options.map((o) => (
        <Pressable key={o.value} accessibilityRole="tab" accessibilityState={{ selected: value === o.value }} onPress={() => value !== o.value && onChange(o.value)} style={[styles.item, value === o.value && styles.on]}>
          <Text variant="smallBold" style={value === o.value ? { color: colors.onInk } : undefined}>{o.label}</Text>
        </Pressable>
      ))}
    </View>
  );
}

const useStyles = themed((colors) => ({
  segment: { flexDirection: 'row', backgroundColor: colors.surface, borderRadius: radii.pill, borderWidth: 1, borderColor: colors.border, padding: 3 },
  item: { flex: 1, minHeight: 38, alignItems: 'center', justifyContent: 'center', borderRadius: radii.pill },
  on: { backgroundColor: colors.ink },
}));
