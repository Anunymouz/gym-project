import { useState } from 'react';
import { Alert, Pressable, StyleSheet } from 'react-native';
import * as Haptics from 'expo-haptics';
import { Text } from '@/components/ui/text';
import { ApiError, peopleApi } from '@/lib/api';
import { followStore, useFollowing } from '@/lib/follows';
import { askToJoinGym } from '@/lib/join-gym';
import { colors, radii } from '@/theme';

/** Follow / Following. Needs a gym; people without one are asked to join. */
export function FollowButton({ person, initial, large, back, onChange }: { person: { id: string; name: string }; initial: boolean; large?: boolean; /** They follow you: says "Follow back". */ back?: boolean; onChange?: (followers: number) => void }) {
  const following = useFollowing(person.id, initial);
  const [busy, setBusy] = useState(false);
  const toggle = async () => {
    const next = !following;
    setBusy(true);
    void Haptics.selectionAsync();
    try {
      const r = await peopleApi.follow(person.id, next);
      followStore.set(person.id, r.following);
      onChange?.(r.followers);
    } catch (e) {
      if (e instanceof ApiError && e.status === 403) askToJoinGym();
      else Alert.alert(next ? 'Couldn’t follow' : 'Couldn’t unfollow', e instanceof Error ? e.message : 'Try again.');
    } finally {
      setBusy(false);
    }
  };
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={following ? `Following ${person.name}. Tap to unfollow` : `Follow ${person.name}`}
      accessibilityState={{ selected: following, busy }}
      disabled={busy}
      onPress={() => void toggle()}
      hitSlop={large ? 0 : 6}
      style={({ pressed }) => [styles.base, large && styles.large, following && styles.on, (pressed || busy) && { opacity: 0.7 }]}
    >
      <Text variant={large ? 'bodyBold' : 'smallBold'} style={{ color: following ? colors.text : colors.white }}>{following ? 'Following' : back ? 'Follow back' : 'Follow'}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: { minHeight: 32, justifyContent: 'center', alignItems: 'center', paddingHorizontal: 14, borderRadius: radii.pill, borderWidth: 1, borderColor: colors.flare, backgroundColor: colors.flare },
  large: { minHeight: 46, alignSelf: 'stretch', borderRadius: radii.md },
  on: { backgroundColor: colors.white, borderColor: colors.border },
});
