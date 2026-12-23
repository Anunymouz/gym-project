import { useCallback, useEffect, useRef, useState } from 'react';
import { FlatList, Pressable, RefreshControl, StyleSheet, View } from 'react-native';
import { Image } from 'expo-image';
import { router, useFocusEffect } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { FeedPost, StoryTray as Tray } from '@bgym/shared';
import { Mark } from '@/components/brand/mark';
import { Wordmark } from '@/components/brand/wordmark';
import { PostCard } from '@/components/feed/post-card';
import { ReportSheet, type ReportTarget } from '@/components/feed/report-sheet';
import { StoryTray } from '@/components/feed/story-tray';
import { IconButton } from '@/components/header';
import { BellIcon, NewspaperIcon, PlusIcon, ShoppingBagIcon, WifiSlashIcon } from '@/components/icons';
import { Skeleton } from '@/components/motion/skeleton';
import { useTabBarSpace } from '@/components/tab-bar';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { Text } from '@/components/ui/text';
import { feedApi, peopleApi, storiesApi } from '@/lib/api';
import { feedEvents } from '@/lib/feed-events';
import { followStore } from '@/lib/follows';
import { storyStore } from '@/lib/story-store';
import { colors, radii, space } from '@/theme';

type State = { status: 'loading' } | { status: 'error'; message: string } | { status: 'ready'; posts: FeedPost[]; cursor: string | null; gyms: number };

export default function Home() {
  const tabSpace = useTabBarSpace();
  const [state, setState] = useState<State>({ status: 'loading' });
  const [refreshing, setRefreshing] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [reporting, setReporting] = useState<ReportTarget | null>(null);
  const [tray, setTray] = useState<Tray | null>(() => storyStore.get());
  const [unread, setUnread] = useState(0);
  const [now, setNow] = useState(() => Date.now());
  const busy = useRef(false);

  const load = useCallback(async () => {
    void storiesApi.tray().then((t) => storyStore.set(t), () => undefined);
    void peopleApi.unread().then(setUnread, () => undefined);
    try {
      const page = await feedApi.page();
      setNow(Date.now());
      setState({ status: 'ready', posts: page.posts, cursor: page.nextCursor, gyms: page.gyms });
    } catch (e) {
      setState((s) => (s.status === 'ready' ? s : { status: 'error', message: e instanceof Error ? e.message : 'Couldn’t load your feed.' }));
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);
  // Stories watched in the viewer turn grey here; posts made in the composer appear at the top.
  useEffect(() => storyStore.subscribe(setTray), []);
  useEffect(
    () =>
      feedEvents.onPosted((post) => {
        setNow(Date.now());
        setState((s) => (s.status === 'ready' ? { ...s, posts: [post, ...s.posts.filter((p) => p.id !== post.id)] } : s));
      }),
    [],
  );
  // Following someone brings their stories in; blocking takes their posts away.
  useEffect(() => followStore.subscribe(() => void storiesApi.tray().then((t) => storyStore.set(t), () => undefined)), []);
  useEffect(
    () => feedEvents.onBlocked((id) => setState((s) => (s.status === 'ready' ? { ...s, posts: s.posts.filter((p) => !(p.author.kind === 'member' && p.author.id === id)) } : s))),
    [],
  );
  const member = (state.status === 'ready' && state.gyms > 0) || !!tray?.postableGyms.length;
  // Back on Home after joining a gym: posting opens up without pulling to refresh.
  useFocusEffect(
    useCallback(() => {
      if (!member) void storiesApi.tray().then((t) => storyStore.set(t), () => undefined);
    }, [member]),
  );
  // New followers show as a dot on the bell; gone after opening Activity.
  useFocusEffect(useCallback(() => void peopleApi.unread().then(setUnread, () => undefined), []));
  const drop = (post: FeedPost, reason: 'deleted' | 'blocked') =>
    setState((s) =>
      s.status === 'ready'
        ? { ...s, posts: s.posts.filter((p) => (reason === 'deleted' ? p.id !== post.id : !(p.author.kind === 'member' && post.author.kind === 'member' && p.author.id === post.author.id))) }
        : s,
    );
  const compose = (mode: 'post' | 'story') => router.push({ pathname: '/compose', params: { mode } });

  const refresh = async () => {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  };

  const loadMore = async () => {
    if (state.status !== 'ready' || !state.cursor || busy.current) return;
    busy.current = true;
    setLoadingMore(true);
    try {
      const page = await feedApi.page(state.cursor);
      setState((s) => {
        if (s.status !== 'ready') return s;
        const seen = new Set(s.posts.map((p) => p.id));
        return { ...s, posts: [...s.posts, ...page.posts.filter((p) => !seen.has(p.id))], cursor: page.nextCursor };
      });
    } catch {
      // Leave the cursor as it is; scrolling again retries.
    } finally {
      busy.current = false;
      setLoadingMore(false);
    }
  };

  const ready = state.status === 'ready' ? state : null;

  const header = (
    <View style={{ gap: space.md }}>
      <View style={styles.top}>
        <View style={styles.brand}>
          <Mark width={44} />
          <Wordmark height={22} />
        </View>
        {member && <IconButton label="Create a post or story" onPress={() => compose('post')}><PlusIcon size={21} color={colors.text} weight="bold" /></IconButton>}
        <IconButton label={unread ? `Activity, ${unread} new` : 'Activity'} onPress={() => router.push('/activity')}>
          <BellIcon size={21} color={colors.text} />
          {unread > 0 && <View style={styles.dot} />}
        </IconButton>
        <IconButton label="BGYM Store" onPress={() => router.push('/store')}><ShoppingBagIcon size={21} color={colors.text} /></IconButton>
      </View>

      {tray && <StoryTray tray={tray} onCreate={() => compose('story')} />}

      {state.status === 'loading' && [0, 1].map((i) => <Skeleton key={i} height={320} radius={radii.lg} />)}

      {state.status === 'error' && (
        <EmptyState
          icon={<WifiSlashIcon size={28} color={colors.flare} weight="duotone" />}
          title="Couldn’t load your feed"
          body={state.message}
          action={<Button title="Try again" variant="dark" onPress={() => { setState({ status: 'loading' }); void load(); }} />}
        />
      )}

      {ready && !member && (
        <View style={styles.join}>
          <View style={styles.joinText}>
            <Image source={require('@/assets/images/photos/feed.jpg')} style={styles.joinPhoto} contentFit="cover" />
            <View style={{ flex: 1, gap: 2 }}>
              <Text variant="bodyBold">Be part of the community</Text>
              <Text variant="small" muted>Join a gym to like, comment, follow people and share your own training.</Text>
            </View>
          </View>
          <Button title="Find a gym near you" onPress={() => router.navigate('/gyms')} />
        </View>
      )}

      {ready && ready.posts.length === 0 && (
        <EmptyState
          icon={<NewspaperIcon size={28} color={colors.flare} weight="duotone" />}
          title="No posts yet"
          body={member ? 'Be the first: share a workout, a PR or a progress photo.' : 'Posts from gyms and members across BGYM show here.'}
          action={member ? <Button title="Create a post" onPress={() => compose('post')} /> : undefined}
        />
      )}
    </View>
  );

  return (
    <SafeAreaView edges={['top']} style={styles.safe}>
      <FlatList
        data={ready?.posts ?? []}
        keyExtractor={(p) => p.id}
        renderItem={({ item }) => <PostCard post={item} now={now} onReport={setReporting} onGone={drop} />}
        ListHeaderComponent={header}
        ListFooterComponent={
          ready ? (
            <View style={{ gap: space.md }}>
              {loadingMore && <Skeleton height={240} radius={radii.lg} />}
              {!ready.cursor && ready.posts.length > 0 && <Text variant="small" muted style={{ textAlign: 'center' }}>You’re all caught up</Text>}
              <StoreBanner />
            </View>
          ) : undefined
        }
        contentContainerStyle={[styles.content, { paddingBottom: tabSpace + space.md }]}
        onEndReached={() => void loadMore()}
        onEndReachedThreshold={0.6}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void refresh()} tintColor={colors.flare} colors={[colors.flare]} />}
        showsVerticalScrollIndicator={false}
      />
      <ReportSheet target={reporting} onClose={() => setReporting(null)} />
    </SafeAreaView>
  );
}

function StoreBanner() {
  return (
    <Pressable accessibilityRole="button" onPress={() => router.push('/store')} style={styles.banner}>
      <View style={{ flex: 1 }}>
        <Text variant="label" style={{ color: colors.ember }}>BGYM Store</Text>
        <Text variant="heading" style={{ color: colors.white }}>Fuel your training</Text>
        <Text variant="small" style={{ color: colors.onDarkMuted }}>Protein, creatine, apparel and gear, delivered in Accra.</Text>
      </View>
      <View style={styles.shop}><Text variant="smallBold">Shop</Text></View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.background },
  content: { paddingHorizontal: space.lg, paddingTop: space.sm, gap: space.md },
  top: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: space.sm },
  dot: { position: 'absolute', top: 9, right: 10, width: 10, height: 10, borderRadius: 5, backgroundColor: colors.flare, borderWidth: 2, borderColor: colors.white },
  brand: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 6 },
  join: { gap: space.md, backgroundColor: colors.white, borderRadius: radii.lg, borderWidth: 1, borderColor: colors.border, padding: space.lg },
  joinText: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  joinPhoto: { width: 60, height: 60, borderRadius: radii.md },
  banner: { flexDirection: 'row', alignItems: 'center', gap: space.md, backgroundColor: colors.midnight, borderRadius: radii.lg, padding: space.lg },
  shop: { backgroundColor: colors.flare, borderRadius: radii.pill, paddingHorizontal: 16, paddingVertical: 8 },
});
