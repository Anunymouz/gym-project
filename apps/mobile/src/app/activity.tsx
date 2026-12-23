import { useCallback, useRef, useState } from 'react';
import { Alert, FlatList, Pressable, RefreshControl, View } from 'react-native';
import { Image } from 'expo-image';
import { router, useFocusEffect } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { ActivityItem, ActivityPage, PersonListItem } from '@bgym/shared';
import { Avatar } from '@/components/feed/avatar';
import { FollowButton } from '@/components/feed/follow-button';
import { Header, IconButton } from '@/components/header';
import { BellIcon, CaretRightIcon, ChatCircleIcon, DeviceMobileIcon, GearSixIcon, HeartIcon, UsersThreeIcon, WifiSlashIcon } from '@/components/icons';
import { Skeleton } from '@/components/motion/skeleton';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { Text } from '@/components/ui/text';
import { ApiError, peopleApi } from '@/lib/api';
import { followState, followStore, openPerson } from '@/lib/follows';
import { pushStatus } from '@/lib/push';
import { timeAgo } from '@/lib/time-ago';
import { type Colors, radii, space, themed, useColors } from '@/theme';

/** Who asked to follow you, then new followers, likes and comments, newest first (the bell on Home, or a tapped notification). */
export default function Activity() {
  const colors = useColors();
  const styles = useStyles();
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
    if (next) setPage((p) => ({ requests: p?.requests ?? [], items: [...(p?.items ?? []), ...next.items.filter((n) => !p?.items.some((x) => x.id === n.id))], nextCursor: next.nextCursor }));
  };

  return (
    <SafeAreaView edges={['top']} style={styles.safe}>
      <FlatList
        data={page?.items ?? []}
        keyExtractor={(i) => i.id}
        contentContainerStyle={styles.content}
        onEndReached={() => void more()}
        onEndReachedThreshold={0.5}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void refresh()} tintColor={colors.flare} colors={[colors.flare]} />}
        ListHeaderComponent={
          <View style={{ gap: space.md }}>
            <Header title="Activity" back right={<IconButton label="Notification settings" onPress={() => router.push('/notifications')}><GearSixIcon size={21} color={colors.text} /></IconButton>} />
            {phoneOff && (
              <Pressable accessibilityRole="button" onPress={() => router.push('/notifications')} style={styles.row}>
                <DeviceMobileIcon size={22} color={colors.link} weight="duotone" />
                <Text variant="small" style={{ flex: 1 }}>Turn on notifications to hear about followers, likes and comments on this phone.</Text>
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
                      <Text variant="smallBold" style={{ color: colors.onFlare }}>Confirm</Text>
                    </Pressable>
                    <Pressable accessibilityRole="button" accessibilityLabel={`Decline ${p.name}`} disabled={!!answering} onPress={() => void answer(p, false)} style={[styles.answer, answering === p.id && { opacity: 0.6 }]}>
                      <Text variant="smallBold">Decline</Text>
                    </Pressable>
                  </View>
                ))}
                {page.items.length > 0 && <Text variant="bodyBold" style={{ marginTop: space.sm }}>Recent</Text>}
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
            <EmptyState icon={<BellIcon size={28} color={colors.flare} weight="duotone" />} title="Nothing yet" body="New followers, likes, comments and replies show here." />
          )
        }
        renderItem={({ item }) => <Item item={item} now={now} />}
      />
    </SafeAreaView>
  );
}

const kinds = (colors: Colors) => ({
  follow: { Icon: UsersThreeIcon, color: colors.link },
  like: { Icon: HeartIcon, color: colors.flare },
  comment: { Icon: ChatCircleIcon, color: colors.text },
  reply: { Icon: ChatCircleIcon, color: colors.text },
  comment_like: { Icon: HeartIcon, color: colors.flare },
});

/** One line: a follower opens their profile, a like, comment or reply opens the post. */
function Item({ item, now }: { item: ActivityItem; now: number }) {
  const colors = useColors();
  const styles = useStyles();
  const { Icon, color } = kinds(colors)[item.type];
  const others = 'others' in item && item.others > 0 ? ` and ${item.others} ${item.others === 1 ? 'other' : 'others'}` : '';
  const did = item.type === 'follow' ? ' started following you.' : item.type === 'like' ? ' liked your post.' : ` ${{ reply: 'replied to you', comment: 'commented', comment_like: 'liked your comment' }[item.type]}: “${item.text}”`;
  const open = () => (item.type === 'follow' ? openPerson(item.person.id) : router.push({ pathname: '/post/[id]', params: { id: item.post.id } }));
  return (
    <View style={[styles.row, item.isNew && styles.new]}>
      <Pressable accessibilityRole="link" accessibilityLabel={`${item.isNew ? 'New: ' : ''}${item.person.name}${others}${did} ${item.type === 'follow' ? 'Open their profile' : 'Open the post'}`} onPress={open} style={styles.person}>
        <View>
          <Avatar author={{ kind: 'member', ...item.person }} gym={{ name: item.person.name, coverUrl: null }} size={44} />
          <View style={[styles.badge, { backgroundColor: color }]}><Icon size={11} color={colors.background} weight="fill" /></View>
        </View>
        <View style={{ flex: 1 }}>
          <Text numberOfLines={3}><Text variant="bodyBold">{item.person.name}</Text>{others && <Text variant="bodyBold">{others}</Text>}{did}</Text>
          <Text variant="small" muted numberOfLines={1}>{timeAgo(item.at, now)}{item.type !== 'follow' && !item.post.thumbUrl && item.post.text ? ` · ${item.post.text}` : ''}</Text>
        </View>
        {item.type !== 'follow' && item.post.thumbUrl && <Image source={{ uri: item.post.thumbUrl }} style={styles.thumb} contentFit="cover" />}
      </Pressable>
      {item.type === 'follow' && <FollowButton person={item.person} initial={followState(item.person)} back />}
    </View>
  );
}

const useStyles = themed((colors) => ({
  safe: { flex: 1, backgroundColor: colors.background },
  content: { paddingHorizontal: space.lg, paddingTop: space.sm, paddingBottom: space.xl * 2, gap: space.sm },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md, backgroundColor: colors.surface, borderRadius: radii.md, borderWidth: 1, borderColor: colors.border, padding: space.md },
  new: { borderColor: colors.flareSoft, backgroundColor: colors.flareSoft },
  person: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: space.md },
  answer: { minHeight: 34, justifyContent: 'center', paddingHorizontal: 12, borderRadius: radii.pill, borderWidth: 1, borderColor: colors.border },
  confirm: { backgroundColor: colors.flare, borderColor: colors.flare },
  thumb: { width: 46, height: 46, borderRadius: 10, backgroundColor: colors.soft },
  badge: { position: 'absolute', right: -3, bottom: -3, width: 20, height: 20, borderRadius: 10, borderWidth: 2, borderColor: colors.surface, alignItems: 'center', justifyContent: 'center' },
}));
