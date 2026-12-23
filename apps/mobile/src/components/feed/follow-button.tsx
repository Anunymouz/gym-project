import { useState } from 'react';
import { Alert, Pressable, } from 'react-native';
import * as Haptics from 'expo-haptics';
import { Text } from '@/components/ui/text';
import { ApiError, peopleApi } from '@/lib/api';
import { followStore, useFollowState, type FollowState } from '@/lib/follows';
import { askToJoinGym } from '@/lib/join-gym';
import { radii, themed, useColors } from '@/theme';

/** Follow / Requested (private accounts) / Following. Needs a gym; people without one are asked to join. */
export function FollowButton({ person, initial, large, back, onChange }: { person: { id: string; name: string; isPrivate?: boolean }; initial: FollowState; large?: boolean; /** They follow you: says "Follow back". */ back?: boolean; onChange?: (followers: number) => void }) {
  const colors = useColors();
  const styles = useStyles();
  const state = useFollowState(person.id, initial);
  const [busy, setBusy] = useState(false);
  const toggle = async () => {
    const next = state === 'none';
    setBusy(true);
    void Haptics.selectionAsync();
    try {
      const r = await peopleApi.follow(person.id, next);
      followStore.set(person.id, r.following ? 'following' : r.requested ? 'requested' : 'none');
      onChange?.(r.followers);
    } catch (e) {
      if (e instanceof ApiError && e.status === 403) askToJoinGym();
      else Alert.alert(next ? 'Couldn’t follow' : 'Couldn’t unfollow', e instanceof Error ? e.message : 'Try again.');
    } finally {
      setBusy(false);
    }
  };
  const press = () => {
    // Following a private account again means asking again, so check first.
    if (state === 'following' && person.isPrivate) {
      Alert.alert(`Unfollow ${person.name}?`, 'Their account is private. You’ll have to ask to follow them again.', [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Unfollow', style: 'destructive', onPress: () => void toggle() },
      ]);
    } else void toggle();
  };
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={state === 'following' ? `Following ${person.name}. Tap to unfollow` : state === 'requested' ? `Asked to follow ${person.name}. Tap to cancel` : `Follow ${person.name}`}
      accessibilityState={{ selected: state !== 'none', busy }}
      disabled={busy}
      onPress={press}
      hitSlop={large ? 0 : 6}
      style={({ pressed }) => [styles.base, large && styles.large, state !== 'none' && styles.on, (pressed || busy) && { opacity: 0.7 }]}
    >
      <Text variant={large ? 'bodyBold' : 'smallBold'} style={{ color: state === 'none' ? colors.onFlare : colors.text }}>{state === 'following' ? 'Following' : state === 'requested' ? 'Requested' : back ? 'Follow back' : 'Follow'}</Text>
    </Pressable>
  );
}

const useStyles = themed((colors) => ({
  base: { minHeight: 32, justifyContent: 'center', alignItems: 'center', paddingHorizontal: 14, borderRadius: radii.pill, borderWidth: 1, borderColor: colors.flare, backgroundColor: colors.flare },
  large: { minHeight: 46, alignSelf: 'stretch', borderRadius: radii.md },
  on: { backgroundColor: colors.surface, borderColor: colors.border },
}));
