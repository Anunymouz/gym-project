import type { ReactNode } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View, type PressableProps } from 'react-native';
import * as Haptics from 'expo-haptics';
import { type Colors, fonts, radii, useColors } from '@/theme';
import { Text } from './text';

type Variant = 'primary' | 'secondary' | 'dark' | 'black';

const palette = (colors: Colors): Record<Variant, { bg: string; fg: string; border?: string }> => ({
  primary: { bg: colors.flare, fg: colors.onFlare },
  secondary: { bg: colors.surface, fg: colors.text, border: colors.outline },
  dark: { bg: colors.ink, fg: colors.onInk },
  black: { bg: '#000000', fg: colors.white },
});

export function Button({
  title,
  variant = 'primary',
  icon,
  loading,
  disabled,
  onPress,
  ...props
}: Omit<PressableProps, 'children'> & { title: string; variant?: Variant; icon?: ReactNode; loading?: boolean }) {
  const p = palette(useColors())[variant];
  const isDisabled = disabled || loading;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: !!isDisabled, busy: !!loading }}
      disabled={isDisabled}
      onPress={(e) => {
        void Haptics.selectionAsync();
        onPress?.(e);
      }}
      style={({ pressed }) => [
        styles.base,
        { backgroundColor: p.bg, borderColor: p.border ?? p.bg, opacity: isDisabled ? 0.6 : pressed ? 0.88 : 1 },
        pressed && { transform: [{ scale: 0.985 }] },
      ]}
      {...props}
    >
      {loading ? (
        <ActivityIndicator color={p.fg} />
      ) : (
        <View style={styles.row}>
          {icon}
          <Text style={[styles.label, { color: p.fg }]}>{title}</Text>
        </View>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: { height: 52, borderRadius: radii.md, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 16 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  label: { fontFamily: fonts.bold, fontSize: 16 },
});
