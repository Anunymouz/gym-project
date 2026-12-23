import { useCallback, useRef, useState } from 'react';
import { Alert, FlatList, Pressable, RefreshControl, StyleSheet, View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { ActivityPage, PersonListItem } from '@bgym/shared';
import { Avatar } from '@/components/feed/avatar';
import { FollowButton } from '@/components/feed/follow-button';
import { Header, IconButton } from '@/components/header';
import { BellIcon, CaretRightIcon, DeviceMobileIcon, GearSixIcon, UsersThreeIcon, WifiSlashIcon } from '@/components/icons';
import { Skeleton } from '@/components/motion/skeleton';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { Text } from '@/components/ui/text';
import { ApiError, peopleApi } from '@/lib/api';
import { followState, followStore, openPerson } from '@/lib/follows';
import { pushStatus } from '@/lib/push';
import { timeAgo } from '@/lib/time-ago';
import { colors, radii, space } from '@/theme';

/** Who asked to follow you, then who started following you, newest first (the bell on Home, or a tapped notification). */
export default function Activity() {
  const [page, setPage] = useState<ActivityPage | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [phoneOff, setPhoneOff] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const [answering, setAnswering] = useState<string | null>(null);
  const busy = useRef(false);

  const load = useCallback(async () => {
    try {
      const next = await peopleApi.activity();
      setNow(Date.now());
      setPage(next);
      setError(null);
      for (const i of next.items) followStore.refresh(i.person.id, followState(i.person));
      if (next.requests.length || next.items.some((i) => i.isNew)) void peopleApi.markSeen().catch(() => undefined);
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
  const answer = async (p: PersonListItem, accept: boolean) => {
    setAnswering(p.id);
    try {
      await peopleApi.answerRequest(p.id, accept);
      await load();
    } catch (e) {
      if (e instanceof ApiError && e.status === 404) await load(); // they took it back
      else Alert.alert('Couldn’t save', e instanceof Error ? e.message : 'Try again.');
    } finally {
      setAnswering(null);
    }
  };
  const more = async () => {
    if (!page?.nextCursor || busy.current) return;
    busy.current = true;
    const next = await peopleApi.activity(page.nextCursor).catch(() => null);
    busy.current = false;
    if (next) setPage((p) => ({ requests: p?.requests ?? [], items: [...(p?.items ?? []), ...next.items.filter((n) => !p?.items.some((x) => x.person.id === n.person.id))], nextCursor: next.nextCursor }));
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
            {!!page?.requests.length && (
              <View style={{ gap: space.sm }}>
                <Text variant="bodyBold">Follow requests</Text>
                {page.requests.map((p) => (
                  <View key={p.id} style={[styles.row, styles.new]}>
                    <Pressable accessibilityRole="link" accessibilityLabel={`${p.name} asked to follow you. Open their profile`} onPress={() => openPerson(p.id)} style={styles.person}>
                      <Avatar author={{ kind: 'member', ...p }} gym={{ name: p.name, coverUrl: null }} size={44} />
                      <Text variant="bodyBold" style={{ flex: 1 }} numberOfLines={2}>{p.name}</Text>
                    </Pressable>
                    <Pressable accessibilityRole="button" accessibilityLabel={`Confirm ${p.name}`} disabled={!!answering} onPress={() => void answer(p, true)} style={[styles.answer, styles.confirm, answering === p.id && { opacity: 0.6 }]}>
                      <Text variant="smallBold" style={{ color: colors.white }}>Confirm</Text>
                    </Pressable>
                    <Pressable accessibilityRole="button" accessibilityLabel={`Decline ${p.name}`} disabled={!!answering} onPress={() => void answer(p, false)} style={[styles.answer, answering === p.id && { opacity: 0.6 }]}>
                      <Text variant="smallBold">Decline</Text>
                    </Pressable>
                  </View>
                ))}
                {page.items.length > 0 && <Text variant="bodyBold" style={{ marginTop: space.sm }}>Followers</Text>}
              </View>
            )}
          </View>
        }
        ListEmptyComponent={
          error ? (
            <EmptyState icon={<WifiSlashIcon size={28} color={colors.flare} weight="duotone" />} title="Couldn’t load your activity" body={error} action={<Button title="Try again" variant="dark" onPress={() => void load()} />} />
          ) : !page ? (
            <View style={{ gap: space.sm }}>{[0, 1, 2].map((i) => <Skeleton key={i} height={68} radius={radii.md} />)}</View>
          ) : page.requests.length > 0 ? undefined : (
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
            <FollowButton person={item.person} initial={followState(item.person)} back />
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
  answer: { minHeight: 34, justifyContent: 'center', paddingHorizontal: 12, borderRadius: radii.pill, borderWidth: 1, borderColor: colors.border },
  confirm: { backgroundColor: colors.flare, borderColor: colors.flare },
  badge: { position: 'absolute', right: -3, bottom: -3, width: 20, height: 20, borderRadius: 10, backgroundColor: colors.violet, borderWidth: 2, borderColor: colors.white, alignItems: 'center', justifyContent: 'center' },
});
