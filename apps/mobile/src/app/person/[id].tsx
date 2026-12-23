import { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, FlatList, Pressable, View } from 'react-native';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { FeedPost, PersonProfile } from '@bgym/shared';
import { ActionSheet } from '@/components/feed/action-sheet';
import { Avatar } from '@/components/feed/avatar';
import { FollowButton } from '@/components/feed/follow-button';
import { PostCard } from '@/components/feed/post-card';
import { ReportSheet, type ReportTarget } from '@/components/feed/report-sheet';
import { Header, IconButton } from '@/components/header';
import { BarbellIcon, DotsThreeIcon, LockSimpleIcon, NewspaperIcon, ProhibitIcon, WifiSlashIcon } from '@/components/icons';
import { Skeleton } from '@/components/motion/skeleton';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { Text } from '@/components/ui/text';
import { ApiError, peopleApi } from '@/lib/api';
import { blockPerson, followState, followStore } from '@/lib/follows';
import { storyStore } from '@/lib/story-store';
import { radii, space, themed, useColors } from '@/theme';

/** Someone's profile: who they are, their gyms, followers, and their posts. */
export default function PersonScreen() {
  const colors = useColors();
  const styles = useStyles();
  const { id } = useLocalSearchParams<{ id: string }>();
  const [person, setPerson] = useState<PersonProfile | null>(null);
  const [posts, setPosts] = useState<FeedPost[] | null>(null);
  const [cursor, setCursor] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [menu, setMenu] = useState(false);
  const [reporting, setReporting] = useState<ReportTarget | null>(null);
  const [tray, setTray] = useState(() => storyStore.get());
  const [now] = useState(() => Date.now());
  const loadingMore = useRef(false);

  const load = useCallback(() => {
    peopleApi.profile(id).then((p) => {
      followStore.refresh(p.id, followState(p));
      setPerson(p);
    }, (e: unknown) => setError(e instanceof ApiError && e.status === 404 ? 'This profile isn’t available.' : e instanceof Error ? e.message : 'Couldn’t load this profile.'));
  }, [id]);
  // Again when coming back: counts and photo may have changed, or a request been confirmed.
  useFocusEffect(load);
  const canSee = person?.canSee;
  useEffect(() => {
    if (!canSee) return;
    peopleApi.posts(id).then(
      (page) => {
        setPosts(page.posts);
        setCursor(page.nextCursor);
      },
      () => setPosts((p) => p ?? []),
    );
  }, [id, canSee]);
  useEffect(() => storyStore.subscribe(setTray), []);

  const more = async () => {
    if (!cursor || loadingMore.current) return;
    loadingMore.current = true;
    const page = await peopleApi.posts(id, cursor).catch(() => null);
    loadingMore.current = false;
    if (!page) return;
    setPosts((l) => [...(l ?? []), ...page.posts.filter((n) => !l?.some((x) => x.id === n.id))]);
    setCursor(page.nextCursor);
  };

  const block = (p: PersonProfile) =>
    Alert.alert(`Block ${p.name}?`, 'You’ll stop following each other and won’t see each other’s posts, comments or stories. They won’t be told. You can unblock them from Me.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Block', style: 'destructive', onPress: () => void blockPerson(p.id).then(() => router.back(), () => Alert.alert('Couldn’t block', 'Try again.')) },
    ]);

  const story = tray?.groups.find((g) => g.key === `member:${id}`);
  const followsList = (show: 'followers' | 'following') => router.push({ pathname: '/follows/[id]', params: { id, show } });

  const header = (
    <View style={{ gap: space.md }}>
      <Header title={person?.mine ? 'My profile' : 'Profile'} back right={person && !person.mine ? <IconButton label="More options" onPress={() => setMenu(true)}><DotsThreeIcon size={22} color={colors.text} weight="bold" /></IconButton> : undefined} />
      {error && !person && <EmptyState icon={<WifiSlashIcon size={28} color={colors.flare} weight="duotone" />} title="Profile not available" body={error} />}
      {!person && !error && <Skeleton height={230} radius={radii.lg} />}
      {person && (
        <View style={styles.card}>
          <View style={styles.top}>
            <Pressable accessibilityRole="button" accessibilityLabel={story ? `Open ${person.name}'s story` : person.name} disabled={!story} onPress={() => story && router.push({ pathname: '/stories/[key]', params: { key: story.key } })}>
              <Avatar author={{ kind: 'member', ...person }} gym={{ name: person.name, coverUrl: null }} size={76} ring={story && (story.allSeen ? 'seen' : 'new')} />
            </Pressable>
            <View style={styles.counts}>
              <Count n={person.posts} label={person.posts === 1 ? 'Post' : 'Posts'} />
              <Count n={person.followers} label={person.followers === 1 ? 'Follower' : 'Followers'} onPress={person.canSee ? () => followsList('followers') : undefined} />
              <Count n={person.following} label="Following" onPress={person.canSee ? () => followsList('following') : undefined} />
            </View>
          </View>
          <View style={{ gap: 6 }}>
            <View style={styles.gym}>
              <Text variant="heading" style={{ flexShrink: 1 }}>{person.name}</Text>
              {person.isPrivate && <View accessible accessibilityLabel="Private account"><LockSimpleIcon size={16} color={colors.textMuted} weight="bold" /></View>}
            </View>
            {person.gyms.map((g) => (
              <Pressable key={g.slug} accessibilityRole="link" accessibilityLabel={`Open ${g.name}`} hitSlop={4} onPress={() => router.push({ pathname: '/gym/[slug]', params: { slug: g.slug } })} style={styles.gym}>
                <BarbellIcon size={15} color={colors.link} weight="bold" />
                <Text variant="smallBold" style={{ color: colors.link }}>{g.name}</Text>
              </Pressable>
            ))}
            {person.followsMe && <Text variant="small" muted>Follows you</Text>}
          </View>
          {person.mine ? (
            <Button title="Edit profile" variant="secondary" onPress={() => router.push('/profile')} />
          ) : (
            <FollowButton large back={person.followsMe} person={person} initial={followState(person)} onChange={load} />
          )}
        </View>
      )}
      {person && !person.canSee && (
        <EmptyState icon={<LockSimpleIcon size={28} color={colors.flare} weight="duotone" />} title="This account is private" body={person.requestedByMe ? `You’ve asked to follow ${person.name}. Once they confirm, you’ll see their posts and stories.` : `Follow ${person.name} to see their posts and stories.`} />
      )}
      {person?.canSee && !posts && <Skeleton height={280} radius={radii.lg} />}
      {person?.canSee && posts?.length === 0 && (
        <EmptyState icon={<NewspaperIcon size={28} color={colors.flare} weight="duotone" />} title="No posts yet" body={person.mine ? 'What you post on BGYM shows here.' : `When ${person.name} posts, it shows here.`} />
      )}
    </View>
  );

  return (
    <SafeAreaView edges={['top']} style={styles.safe}>
      <FlatList
        data={person?.canSee && posts ? posts : []}
        keyExtractor={(p) => p.id}
        renderItem={({ item }) => <PostCard post={item} now={now} onProfile onReport={setReporting} onGone={(p, reason) => (reason === 'blocked' ? router.back() : setPosts((l) => l?.filter((x) => x.id !== p.id) ?? null))} />}
        ListHeaderComponent={header}
        contentContainerStyle={styles.content}
        onEndReached={() => void more()}
        onEndReachedThreshold={0.6}
        showsVerticalScrollIndicator={false}
      />
      <ActionSheet visible={menu} actions={person ? [{ label: `Block ${person.name}`, destructive: true, icon: <ProhibitIcon size={22} color={colors.danger} />, onPress: () => block(person) }] : []} onClose={() => setMenu(false)} />
      <ReportSheet target={reporting} onClose={() => setReporting(null)} />
    </SafeAreaView>
  );
}

function Count({ n, label, onPress }: { n: number; label: string; onPress?: () => void }) {
  const styles = useStyles();
  return (
    <Pressable accessibilityRole={onPress ? 'button' : 'text'} accessibilityLabel={`${n} ${label}`} disabled={!onPress} onPress={onPress} style={styles.count}>
      <Text variant="heading">{n}</Text>
      <Text variant="small" muted>{label}</Text>
    </Pressable>
  );
}

const useStyles = themed((colors) => ({
  safe: { flex: 1, backgroundColor: colors.background },
  content: { paddingHorizontal: space.lg, paddingTop: space.sm, paddingBottom: space.xl * 2, gap: space.md },
  card: { gap: space.md, backgroundColor: colors.surface, borderRadius: radii.lg, borderWidth: 1, borderColor: colors.border, padding: space.lg },
  top: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  counts: { flex: 1, flexDirection: 'row', justifyContent: 'space-around' },
  count: { alignItems: 'center', minWidth: 60, minHeight: 44, justifyContent: 'center' },
  gym: { flexDirection: 'row', alignItems: 'center', gap: 5 },
}));
