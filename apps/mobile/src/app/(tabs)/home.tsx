import { useCallback, useEffect, useRef, useState } from 'react';
import { FlatList, Pressable, RefreshControl, View } from 'react-native';
import { Image } from 'expo-image';
import { router, useFocusEffect } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { FeedChoice, FeedPost, StoryTray as Tray, SuggestedPerson } from '@bgym/shared';
import { Wordmark } from '@/components/brand/wordmark';
import { PostCard } from '@/components/feed/post-card';
import { ReportSheet, type ReportTarget } from '@/components/feed/report-sheet';
import { SuggestionsStrip } from '@/components/feed/suggestions-strip';
import { StoryTray } from '@/components/feed/story-tray';
import { IconButton } from '@/components/header';
import { BellIcon, MagnifyingGlassIcon, NewspaperIcon, PlusIcon, ShoppingBagIcon, UsersThreeIcon, WifiSlashIcon } from '@/components/icons';
import { Skeleton } from '@/components/motion/skeleton';
import { useTabBarSpace } from '@/components/tab-bar';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { Text } from '@/components/ui/text';
import { feedApi, peopleApi, storiesApi } from '@/lib/api';
import { feedEvents } from '@/lib/feed-events';
import { followStore } from '@/lib/follows';
import { storyStore } from '@/lib/story-store';
import { radii, space, themed, useColors } from '@/theme';

type State = { status: 'loading' } | { status: 'error'; message: string } | { status: 'ready'; posts: FeedPost[]; cursor: string | null };
const FEED_TABS = [{ value: 'everyone', label: 'For you' }, { value: 'following', label: 'Following' }] as const;
/** "People to follow" goes after this many posts. */
const POSTS_BEFORE_PEOPLE = 2;

export default function Home() {
  const colors = useColors();
  const styles = useStyles();
  const tabSpace = useTabBarSpace();
  const [state, setState] = useState<State>({ status: 'loading' });
  const [show, setShow] = useState<FeedChoice>('everyone');
  const [gyms, setGyms] = useState<number | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [reporting, setReporting] = useState<ReportTarget | null>(null);
  const [tray, setTray] = useState<Tray | null>(() => storyStore.get());
  const [unread, setUnread] = useState(0);
  const [suggested, setSuggested] = useState<SuggestedPerson[]>([]);
  const [now, setNow] = useState(() => Date.now());
  const busy = useRef(false);
  const latest = useRef(0); // an answer for the feed you switched away from is dropped

  const load = useCallback(async () => {
    const request = ++latest.current;
    void storiesApi.tray().then((t) => storyStore.set(t), () => undefined);
    void peopleApi.unread().then(setUnread, () => undefined);
    if (show === 'everyone') void peopleApi.suggestions().then((p) => setSuggested(p.slice(0, 10)), () => undefined);
    try {
      const page = await feedApi.page(show);
      if (request !== latest.current) return;
      setNow(Date.now());
      setGyms(page.gyms);
      setState({ status: 'ready', posts: page.posts, cursor: page.nextCursor });
    } catch (e) {
      if (request !== latest.current) return;
      setState((s) => (s.status === 'ready' ? s : { status: 'error', message: e instanceof Error ? e.message : 'Couldn’t load your feed.' }));
    }
  }, [show]);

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
  // Following someone brings their stories in (and their posts to Following); blocking takes their posts away.
  useEffect(
    () => followStore.subscribe(() => void (show === 'following' ? load() : storiesApi.tray().then((t) => storyStore.set(t), () => undefined))),
    [show, load],
  );
  useEffect(
    () =>
      feedEvents.onBlocked((id) => {
        setState((s) => (s.status === 'ready' ? { ...s, posts: s.posts.filter((p) => !(p.author.kind === 'member' && p.author.id === id)) } : s));
        setSuggested((l) => l.filter((p) => p.id !== id));
      }),
    [],
  );
  const member = !!gyms || !!tray?.postableGyms.length;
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
    const request = latest.current;
    setLoadingMore(true);
    try {
      const page = await feedApi.page(show, state.cursor);
      if (request !== latest.current) return;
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

  const switchTo = (next: FeedChoice) => {
    setState({ status: 'loading' });
    setShow(next);
  };

  const ready = state.status === 'ready' ? state : null;
  const people = show === 'everyone' && member && suggested.length > 0 ? <SuggestionsStrip people={suggested} /> : null;

  const header = (
    <View style={{ gap: space.md }}>
      <View style={styles.top}>
        <View style={styles.brand}>
          <Wordmark height={24} />
        </View>
        {member && <IconButton label="Create a post or story" onPress={() => compose('post')}><PlusIcon size={25} color={colors.text} /></IconButton>}
        <IconButton label="Find people" onPress={() => router.push('/find-people')}><MagnifyingGlassIcon size={25} color={colors.text} /></IconButton>
        <IconButton label={unread ? `Activity, ${unread} new` : 'Activity'} onPress={() => router.push('/activity')}>
          <BellIcon size={25} color={colors.text} />
          {unread > 0 && <View style={styles.dot} />}
        </IconButton>
        <IconButton label="BGYM Store" onPress={() => router.push('/store')}><ShoppingBagIcon size={25} color={colors.text} /></IconButton>
      </View>

      {tray && <StoryTray tray={tray} onCreate={() => compose('story')} />}

      <View style={styles.tabs}>
        {FEED_TABS.map((t) => (
          <Pressable key={t.value} accessibilityRole="tab" accessibilityState={{ selected: show === t.value }} hitSlop={8} onPress={() => show !== t.value && switchTo(t.value)}>
            <Text variant="heading" style={[styles.tab, show !== t.value && { color: colors.textMuted }]}>{t.label}</Text>
          </Pressable>
        ))}
      </View>

      {state.status === 'loading' && [0, 1].map((i) => <Skeleton key={i} height={360} radius={0} style={styles.bleed} />)}

      {state.status === 'error' && (
        <EmptyState
          icon={<WifiSlashIcon size={28} color={colors.flare} weight="duotone" />}
          title="Couldn’t load your feed"
          body={state.message}
          action={<Button title="Try again" variant="dark" onPress={() => { setState({ status: 'loading' }); void load(); }} />}
        />
      )}

      {ready && show === 'everyone' && !member && (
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

      {ready && show === 'following' && ready.posts.length === 0 && (
        <EmptyState
          icon={<UsersThreeIcon size={28} color={colors.flare} weight="duotone" />}
          title="Nothing here yet"
          body="Follow people to see their posts here, along with posts from your gyms."
          action={<Button title="Find people to follow" onPress={() => router.push('/find-people')} />}
        />
      )}

      {ready && show === 'everyone' && ready.posts.length === 0 && (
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
        renderItem={({ item, index }) => (
          <View style={{ gap: space.md }}>
            <PostCard post={item} now={now} onReport={setReporting} onGone={drop} />
            {index === POSTS_BEFORE_PEOPLE - 1 && people}
          </View>
        )}
        ListHeaderComponent={header}
        ListFooterComponent={
          ready ? (
            <View style={{ gap: space.md }}>
              {ready.posts.length < POSTS_BEFORE_PEOPLE && people}
              {loadingMore && <Skeleton height={240} radius={0} style={styles.bleed} />}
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
  const colors = useColors();
  const styles = useStyles();
  return (
    <Pressable accessibilityRole="button" onPress={() => router.push('/store')} style={styles.banner}>
      <View style={{ flex: 1 }}>
        <Text variant="heading" style={{ color: colors.white }}>BGYM Store</Text>
        <Text variant="small" style={{ color: colors.onDarkMuted }}>Protein, creatine, apparel and gear, delivered in Accra.</Text>
      </View>
      <View style={styles.shop}><Text variant="smallBold" style={{ color: colors.onFlare }}>Shop</Text></View>
    </Pressable>
  );
}

const useStyles = themed((colors) => ({
  safe: { flex: 1, backgroundColor: colors.background },
  content: { paddingHorizontal: space.lg, paddingTop: space.sm, gap: space.md },
  top: { flexDirection: 'row', alignItems: 'center', gap: space.sm, minHeight: 44 },
  tabs: { flexDirection: 'row', alignItems: 'center', gap: space.xl, marginTop: space.xs },
  tab: { fontSize: 28, lineHeight: 34 },
  bleed: { marginHorizontal: -space.lg, width: 'auto' },
  dot: { position: 'absolute', top: 9, right: 6, width: 11, height: 11, borderRadius: 5, backgroundColor: colors.flare, borderWidth: 2, borderColor: colors.background },
  brand: { flex: 1, alignItems: 'flex-start' },
  join: { gap: space.md, backgroundColor: colors.surface, borderRadius: radii.lg, borderWidth: 1, borderColor: colors.border, padding: space.lg },
  joinText: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  joinPhoto: { width: 60, height: 60, borderRadius: radii.md },
  banner: { flexDirection: 'row', alignItems: 'center', gap: space.md, backgroundColor: colors.block, borderRadius: radii.lg, padding: space.lg },
  shop: { backgroundColor: colors.flare, borderRadius: radii.md, paddingHorizontal: 18, paddingVertical: 10 },
}));
