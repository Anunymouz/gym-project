import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { space } from '@/theme';
import { Text } from './text';

export function EmptyState({ icon, title, body, action }: { icon: ReactNode; title: string; body: string; action?: ReactNode }) {
  return (
    <View style={styles.box}>
      {icon}
      <Text variant="heading" style={styles.center}>{title}</Text>
      <Text muted style={styles.center}>{body}</Text>
      {action}
    </View>
  );
}

const styles = StyleSheet.create({
  box: { paddingVertical: space.xxl, paddingHorizontal: space.lg, alignItems: 'center', gap: space.sm },
  center: { textAlign: 'center' },
});
