import { Pressable, StyleSheet, View } from 'react-native';
import { colors, radii } from '@/theme';
import { Text } from './text';

/** Switches between two or three views of the same screen. */
export function Segment<T extends string>({ options, value, onChange }: { options: readonly { value: T; label: string }[]; value: T; onChange: (value: T) => void }) {
  return (
    <View style={styles.segment} accessibilityRole="tablist">
      {options.map((o) => (
        <Pressable key={o.value} accessibilityRole="tab" accessibilityState={{ selected: value === o.value }} onPress={() => value !== o.value && onChange(o.value)} style={[styles.item, value === o.value && styles.on]}>
          <Text variant="smallBold" style={value === o.value ? { color: colors.white } : undefined}>{o.label}</Text>
        </Pressable>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  segment: { flexDirection: 'row', backgroundColor: colors.white, borderRadius: radii.pill, borderWidth: 1, borderColor: colors.border, padding: 3 },
  item: { flex: 1, minHeight: 38, alignItems: 'center', justifyContent: 'center', borderRadius: radii.pill },
  on: { backgroundColor: colors.midnight },
});
