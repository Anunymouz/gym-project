import { useCallback, useRef, useState } from 'react';
import { FlatList, Pressable, RefreshControl, StyleSheet, View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { ActivityPage } from '@bgym/shared';
import { Avatar } from '@/components/feed/avatar';
import { FollowButton } from '@/components/feed/follow-button';
import { Header, IconButton } from '@/components/header';
import { BellIcon, CaretRightIcon, DeviceMobileIcon, GearSixIcon, UsersThreeIcon, WifiSlashIcon } from '@/components/icons';
import { Skeleton } from '@/components/motion/skeleton';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { Text } from '@/components/ui/text';
import { peopleApi } from '@/lib/api';
import { openPerson } from '@/lib/follows';
import { pushStatus } from '@/lib/push';
import { timeAgo } from '@/lib/time-ago';
import { colors, radii, space } from '@/theme';

/** Who started following you, newest first (the bell on Home, or a tapped notification). */
export default function Activity() {
  const [page, setPage] = useState<ActivityPage | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [phoneOff, setPhoneOff] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const busy = useRef(false);

  const load = useCallback(async () => {
    try {
      const next = await peopleApi.activity();
      setNow(Date.now());
      setPage(next);
      setError(null);
      if (next.items.some((i) => i.isNew)) void peopleApi.markSeen().catch(() => undefined);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Couldn’t load your activity.');
    }
  }, []);
  useFocusEffect(
    useCallback(() => {
      void load();
      void pushStatus().then((s) => setPhoneOff(s.state === 'off'));
    }, [load]),
  );
  const refresh = async () => {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  };
  const more = async () => {
    if (!page?.nextCursor || busy.current) return;
    busy.current = true;
    const next = await peopleApi.activity(page.nextCursor).catch(() => null);
    busy.current = false;
    if (next) setPage((p) => ({ items: [...(p?.items ?? []), ...next.items.filter((n) => !p?.items.some((x) => x.person.id === n.person.id))], nextCursor: next.nextCursor }));
  };

  return (
    <SafeAreaView edges={['top']} style={styles.safe}>
      <FlatList
        data={page?.items ?? []}
        keyExtractor={(i) => i.person.id}
        contentContainerStyle={styles.content}
        onEndReached={() => void more()}
        onEndReachedThreshold={0.5}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void refresh()} tintColor={colors.flare} colors={[colors.flare]} />}
        ListHeaderComponent={
          <View style={{ gap: space.md }}>
            <Header title="Activity" back right={<IconButton label="Notification settings" onPress={() => router.push('/notifications')}><GearSixIcon size={21} color={colors.text} /></IconButton>} />
            {phoneOff && (
              <Pressable accessibilityRole="button" onPress={() => router.push('/notifications')} style={styles.row}>
                <DeviceMobileIcon size={22} color={colors.violet} weight="duotone" />
                <Text variant="small" style={{ flex: 1 }}>Turn on notifications to hear about new followers on this phone.</Text>
                <CaretRightIcon size={16} color={colors.textMuted} />
              </Pressable>
            )}
          </View>
        }
        ListEmptyComponent={
          error ? (
            <EmptyState icon={<WifiSlashIcon size={28} color={colors.flare} weight="duotone" />} title="Couldn’t load your activity" body={error} action={<Button title="Try again" variant="dark" onPress={() => void load()} />} />
          ) : !page ? (
            <View style={{ gap: space.sm }}>{[0, 1, 2].map((i) => <Skeleton key={i} height={68} radius={radii.md} />)}</View>
          ) : (
            <EmptyState icon={<BellIcon size={28} color={colors.flare} weight="duotone" />} title="Nothing yet" body="When someone follows you, it shows here." />
          )
        }
        renderItem={({ item }) => (
          <View style={[styles.row, item.isNew && styles.new]}>
            <Pressable accessibilityRole="link" accessibilityLabel={`${item.isNew ? 'New: ' : ''}${item.person.name} started following you. Open their profile`} onPress={() => openPerson(item.person.id)} style={styles.person}>
              <View>
                <Avatar author={{ kind: 'member', ...item.person }} gym={{ name: item.person.name, coverUrl: null }} size={44} />
                <View style={styles.badge}><UsersThreeIcon size={11} color={colors.white} weight="fill" /></View>
              </View>
              <Text style={{ flex: 1 }}><Text variant="bodyBold">{item.person.name}</Text> started following you. <Text variant="small" muted>{timeAgo(item.at, now)}</Text></Text>
            </Pressable>
            <FollowButton person={item.person} initial={item.person.followedByMe} back />
          </View>
        )}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.background },
  content: { paddingHorizontal: space.lg, paddingTop: space.sm, paddingBottom: space.xl * 2, gap: space.sm },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md, backgroundColor: colors.white, borderRadius: radii.md, borderWidth: 1, borderColor: colors.border, padding: space.md },
  new: { borderColor: colors.flare },
  person: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: space.md },
  badge: { position: 'absolute', right: -3, bottom: -3, width: 20, height: 20, borderRadius: 10, backgroundColor: colors.violet, borderWidth: 2, borderColor: colors.white, alignItems: 'center', justifyContent: 'center' },
});
