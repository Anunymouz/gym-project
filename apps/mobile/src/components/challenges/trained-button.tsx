import { useState } from 'react';
import { Alert, Pressable, View } from 'react-native';
import * as Haptics from 'expo-haptics';
import type { TrainedToday } from '@bgym/shared';
import { CheckCircleIcon } from '@/components/icons';
import { Button } from '@/components/ui/button';
import { Text } from '@/components/ui/text';
import { challengesApi } from '@/lib/api';
import { space, useColors } from '@/theme';

/** "I trained today", then a tick with Undo. One tap counts for every challenge you're in. */
export function TrainedButton({ today, onDark, onChange }: { today: TrainedToday; /** On a dark panel. */ onDark?: boolean; onChange: () => void | Promise<void> }) {
  const colors = useColors();
  const [busy, setBusy] = useState(false);
  const fg = onDark ? colors.white : colors.text;
  const set = async (on: boolean) => {
    setBusy(true);
    try {
      await challengesApi.trainedToday(on);
      if (on) void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      await onChange();
    } catch (e) {
      Alert.alert('That didn’t save', e instanceof Error ? e.message : 'Try again.');
    } finally {
      setBusy(false);
    }
  };
  if (!today.trained) return <Button title="I trained today" loading={busy} onPress={() => void set(true)} />;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm, minHeight: 52 }}>
      <CheckCircleIcon size={26} color={colors.flare} weight="fill" />
      <Text variant="bodyBold" style={{ flex: 1, color: fg }}>Today is counted</Text>
      {today.canUndo && (
        <Pressable accessibilityRole="button" accessibilityLabel="Undo: I didn’t train today" disabled={busy} hitSlop={12} onPress={() => void set(false)} style={{ opacity: busy ? 0.5 : 1 }}>
          <Text variant="smallBold" style={{ color: fg, textDecorationLine: 'underline' }}>Undo</Text>
        </Pressable>
      )}
    </View>
  );
}
