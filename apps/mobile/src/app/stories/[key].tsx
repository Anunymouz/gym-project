import { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, Pressable, StyleSheet, View } from 'react-native';
import * as Haptics from 'expo-haptics';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { router, useLocalSearchParams } from 'expo-router';
import { useVideoPlayer, VideoView } from 'expo-video';
import Animated, { cancelAnimation, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { scheduleOnRN } from 'react-native-worklets';
import type { StoryGroup, StoryItem } from '@bgym/shared';
import { ActionSheet, type SheetAction } from '@/components/feed/action-sheet';
import { Avatar } from '@/components/feed/avatar';
import { ReportSheet, type ReportTarget } from '@/components/feed/report-sheet';
import { DotsThreeIcon, FlagIcon, HeartIcon, ProhibitIcon, TrashIcon, XIcon } from '@/components/icons';
import { Text } from '@/components/ui/text';
import { ApiError, storiesApi } from '@/lib/api';
import { blockPerson } from '@/lib/follows';
import { askToJoinGym } from '@/lib/join-gym';
import { storyStore } from '@/lib/story-store';
import { timeAgo } from '@/lib/time-ago';
import { AlwaysDark, dark as colors, fonts, radii, space } from '@/theme';

const PHOTO_MS = 5000;

/**
 * Full-screen stories, Instagram-style: bars across the top, tap right for next, left for
 * previous, hold to pause. Moves on to the next person's stories, and closes at the end.
 */
export default function StoryViewer() {
  return <AlwaysDark><StoryViewerContent /></AlwaysDark>;
}

function StoryViewerContent() {
  const { key } = useLocalSearchParams<{ key: string }>();
  const insets = useSafeAreaInsets();
  const [groups] = useState<StoryGroup[]>(() => storyStore.get()?.groups ?? []);
  const [g, setG] = useState(() => Math.max(0, groups.findIndex((x) => x.key === key)));
  const group = groups[g];
  // Start at the first story not yet seen (like Instagram).
  const [i, setI] = useState(() => Math.max(0, group?.stories.findIndex((s) => !s.seen) ?? 0));
  const story = group?.stories[i];
  const [liked, setLiked] = useState<Record<string, boolean>>({});
  const [menu, setMenu] = useState(false);
  const [reporting, setReporting] = useState<ReportTarget | null>(null);
  const [now] = useState(() => Date.now());
  const progress = useSharedValue(0);
  const paused = useRef(false);

  const close = useCallback(() => (router.canGoBack() ? router.back() : router.replace('/home')), []);
  const next = useCallback(() => {
    if (!group) return close();
    if (i < group.stories.length - 1) return setI(i + 1);
    if (g < groups.length - 1) {
      setG(g + 1);
      setI(Math.max(0, groups[g + 1]!.stories.findIndex((s) => !s.seen)));
      return;
    }
    close();
  }, [close, g, group, groups, i]);
  const prev = useCallback(() => {
    if (i > 0) return setI(i - 1);
    if (g > 0) {
      setG(g - 1);
      setI(groups[g - 1]!.stories.length - 1);
      return;
    }
    progress.set(0);
  }, [g, groups, i, progress]);

  const run = useCallback(
    (total: number) => {
      const remaining = (1 - progress.get()) * total;
      progress.set(withTiming(1, { duration: remaining }, (done) => done && scheduleOnRN(next)));
    },
    [next, progress],
  );
  const total = story ? (story.type === 'video' ? Math.max(1, story.durationSec ?? 15) * 1000 : PHOTO_MS) : PHOTO_MS;

  // Each new story: reset the bar, start the clock (videos start when they can play), mark seen.
  useEffect(() => {
    if (!story) return;
    cancelAnimation(progress);
    progress.set(0);
    paused.current = false;
    if (story.type === 'image') run(total);
    if (!group?.mine && !story.seen) void storiesApi.view(story.id).catch(() => undefined);
    storyStore.markSeen(story.id);
  }, [story?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const pause = () => {
    paused.current = true;
    cancelAnimation(progress);
  };
  const resume = () => {
    if (!paused.current) return;
    paused.current = false;
    run(total);
  };

  if (!group || !story) {
    return (
      <View style={[styles.screen, { alignItems: 'center', justifyContent: 'center', gap: space.md }]}>
        <Text style={{ color: colors.white }}>This story is no longer available.</Text>
        <Pressable onPress={close} accessibilityRole="button"><Text variant="bodyBold" style={{ color: colors.flareText }}>Close</Text></Pressable>
      </View>
    );
  }

  const isLiked = liked[story.id] ?? story.likedByMe;
  const author = group.author;
  const toggleLike = async () => {
    const on = !isLiked;
    setLiked((l) => ({ ...l, [story.id]: on }));
    if (on) void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    try {
      await storiesApi.like(story.id, on);
      storyStore.update(story.id, { likedByMe: on });
    } catch (e) {
      setLiked((l) => ({ ...l, [story.id]: !on }));
      if (e instanceof ApiError && e.status === 403) {
        pause();
        askToJoinGym(resume);
      }
    }
  };
  const actions: SheetAction[] = group.mine
    ? [
        {
          label: 'Delete story',
          destructive: true,
          icon: <TrashIcon size={22} color={colors.danger} />,
          onPress: () =>
            Alert.alert('Delete this story?', undefined, [
              { text: 'Cancel', style: 'cancel', onPress: resume },
              { text: 'Delete', style: 'destructive', onPress: () => void storiesApi.remove(story.id).then(() => { storyStore.remove(story.id); close(); }) },
            ]),
        },
      ]
    : [
        { label: 'Report story', destructive: true, icon: <FlagIcon size={22} color={colors.danger} />, onPress: () => setReporting({ type: 'story', id: story.id }) },
        ...(author.kind === 'member'
          ? [{
              label: `Block ${author.name}`,
              icon: <ProhibitIcon size={22} color={colors.text} />,
              onPress: () =>
                Alert.alert(`Block ${author.name}?`, 'You won’t see each other’s posts, comments or stories.', [
                  { text: 'Cancel', style: 'cancel', onPress: resume },
                  { text: 'Block', style: 'destructive', onPress: () => void blockPerson(author.id).then(close) },
                ]),
            }]
          : []),
      ];

  return (
    <View style={[styles.screen, { paddingTop: insets.top }]}>
      <View style={styles.frame}>
        <Media key={story.id} story={story} onReady={() => !paused.current && run(total)} />

        {/* Tap zones: left third = back, rest = next; hold anywhere to pause. */}
        <View style={StyleSheet.absoluteFill}>
          <View style={{ flex: 1, flexDirection: 'row' }}>
            <Pressable style={{ flex: 1 }} onPress={prev} onLongPress={pause} onPressOut={resume} delayLongPress={180} accessibilityRole="button" accessibilityLabel="Previous story" />
            <Pressable style={{ flex: 2 }} onPress={next} onLongPress={pause} onPressOut={resume} delayLongPress={180} accessibilityRole="button" accessibilityLabel="Next story" />
          </View>
        </View>

        <LinearGradient colors={['rgba(0,0,0,0.6)', 'rgba(0,0,0,0)']} style={styles.shadeTop} pointerEvents="none" />
        {story.caption && <LinearGradient colors={['rgba(0,0,0,0)', 'rgba(0,0,0,0.8)']} style={styles.shadeBottom} pointerEvents="none" />}

        <View style={styles.top} pointerEvents="box-none">
          <View style={styles.bars}>
            {group.stories.map((s, n) => (
              <Bar key={s.id} state={n < i ? 'done' : n > i ? 'todo' : 'now'} progress={progress} />
            ))}
          </View>
          <View style={styles.header} pointerEvents="box-none">
            <Pressable
              accessibilityRole="link"
              accessibilityLabel={author.kind === 'gym' ? `Open ${group.gym.name}` : `Open ${author.name}'s profile`}
              onPress={() => router.replace(author.kind === 'gym' ? { pathname: '/gym/[slug]', params: { slug: group.gym.slug } } : { pathname: '/person/[id]', params: { id: author.id } })}
              style={styles.author}
            >
              <Avatar author={author} gym={group.gym} size={42} />
              <View style={{ flex: 1 }}>
                <Text variant="heading" style={{ color: colors.white }} numberOfLines={1}>{group.mine ? 'Your story' : author.kind === 'gym' ? group.gym.name : author.name}</Text>
                <Text variant="small" style={{ color: colors.white }} numberOfLines={1}>{author.kind === 'member' ? `${group.gym.name}, ` : ''}{timeAgo(story.createdAt, now)}</Text>
              </View>
            </Pressable>
            <Pressable accessibilityRole="button" accessibilityLabel="More options" hitSlop={10} onPress={() => { pause(); setMenu(true); }} style={styles.icon}>
              <DotsThreeIcon size={24} color={colors.white} weight="bold" />
            </Pressable>
            <Pressable accessibilityRole="button" accessibilityLabel="Close" hitSlop={10} onPress={close} style={styles.icon}>
              <XIcon size={24} color={colors.white} />
            </Pressable>
          </View>
        </View>

        {story.caption && <Text style={[styles.caption, story.caption.length > 90 && styles.longCaption]} pointerEvents="none">{story.caption}</Text>}
      </View>

      <View style={[styles.bar, { paddingBottom: insets.bottom }]}>
        {group.mine ? (
          <>
            <Text variant="bodyBold" style={{ color: colors.white, flex: 1 }}>Seen by {story.viewCount ?? 0}</Text>
            <HeartIcon size={22} color={colors.flare} weight="fill" />
            <Text variant="bodyBold" style={{ color: colors.white }} accessibilityLabel={`${story.likeCount ?? 0} likes`}>{story.likeCount ?? 0}</Text>
          </>
        ) : (
          <Pressable accessibilityRole="button" accessibilityLabel={isLiked ? 'Unlike story' : 'Like story'} accessibilityState={{ selected: isLiked }} onPress={() => void toggleLike()} style={styles.like}>
            <HeartIcon size={28} color={isLiked ? colors.flare : colors.white} weight={isLiked ? 'fill' : 'regular'} />
            <Text variant="bodyBold" style={{ color: colors.white }}>{isLiked ? 'Liked' : 'Like'}</Text>
          </Pressable>
        )}
      </View>

      <ActionSheet visible={menu} actions={actions} onClose={() => { setMenu(false); if (!reporting) resume(); }} />
      <ReportSheet target={reporting} onClose={() => { setReporting(null); resume(); }} />
    </View>
  );
}

/** The whole photo or video, over a blurred copy that fills the space around it. */
function Media({ story, onReady }: { story: StoryItem; onReady: () => void }) {
  return (
    <>
      <Image source={{ uri: story.thumbUrl }} blurRadius={30} style={[StyleSheet.absoluteFill, { opacity: 0.6 }]} contentFit="cover" />
      {story.type === 'video' ? <StoryVideo url={story.url} onReady={onReady} /> : <Image source={{ uri: story.url }} placeholder={{ uri: story.thumbUrl }} placeholderContentFit="contain" style={StyleSheet.absoluteFill} contentFit="contain" transition={150} />}
    </>
  );
}

function StoryVideo({ url, onReady }: { url: string; onReady: () => void }) {
  const started = useRef(false);
  const player = useVideoPlayer(url, (p) => {
    p.loop = false;
    p.play();
  });
  useEffect(() => {
    const sub = player.addListener('statusChange', ({ status }) => {
      if (status === 'readyToPlay' && !started.current) {
        started.current = true;
        onReady();
      }
    });
    return () => sub.remove();
  }, [onReady, player]);
  return <VideoView player={player} style={StyleSheet.absoluteFill} contentFit="contain" nativeControls={false} />;
}

function Bar({ state, progress }: { state: 'done' | 'now' | 'todo'; progress: { value: number } }) {
  const fill = useAnimatedStyle(() => ({ width: `${(state === 'done' ? 1 : state === 'todo' ? 0 : progress.value) * 100}%` }));
  return (
    <View style={styles.segment}>
      <Animated.View style={[styles.segmentFill, fill]} />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#000' },
  frame: { flex: 1, borderRadius: radii.lg, overflow: 'hidden', backgroundColor: colors.block },
  shadeTop: { position: 'absolute', left: 0, right: 0, top: 0, height: 140 },
  shadeBottom: { position: 'absolute', left: 0, right: 0, bottom: 0, height: 220 },
  top: { position: 'absolute', left: 0, right: 0, top: 0, padding: space.md, gap: space.md },
  bars: { flexDirection: 'row', gap: 4 },
  segment: { flex: 1, height: 3, borderRadius: 2, backgroundColor: 'rgba(255,255,255,0.35)', overflow: 'hidden' },
  segmentFill: { height: 3, backgroundColor: colors.white },
  header: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  author: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: space.sm },
  icon: { width: 40, height: 44, alignItems: 'center', justifyContent: 'center' },
  caption: { position: 'absolute', left: space.lg, right: space.lg, bottom: space.lg, color: colors.white, fontFamily: fonts.heading, fontSize: 25, lineHeight: 31 },
  longCaption: { fontFamily: fonts.medium, fontSize: 17, lineHeight: 24 },
  bar: { flexDirection: 'row', alignItems: 'center', gap: space.sm, minHeight: 60, paddingHorizontal: space.lg },
  like: { flex: 1, minHeight: 60, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: space.sm },
});
