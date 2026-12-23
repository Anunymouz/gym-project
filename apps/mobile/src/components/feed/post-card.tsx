import { useState } from 'react';
import { Alert, FlatList, Pressable, View } from 'react-native';
import * as Haptics from 'expo-haptics';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import Animated, { useAnimatedStyle, useSharedValue, withSequence, withSpring } from 'react-native-reanimated';
import type { FeedPost } from '@bgym/shared';
import { ChatCircleIcon, DotsThreeIcon, FlagIcon, HeartIcon, ProhibitIcon, ShareFatIcon, TrashIcon } from '@/components/icons';
import { Text } from '@/components/ui/text';
import { ApiError, feedApi, postsApi } from '@/lib/api';
import { blockPerson, openPerson } from '@/lib/follows';
import { askToJoinGym } from '@/lib/join-gym';
import { sharePost } from '@/lib/share';
import { timeAgo } from '@/lib/time-ago';
import { space, themed, useColors } from '@/theme';
import { ActionSheet, type SheetAction } from './action-sheet';
import { Avatar } from './avatar';
import { FollowButton } from './follow-button';
import { PostVideo } from './post-video';
import type { ReportTarget } from './report-sheet';

export interface PostCardEvents {
  onReport: (target: ReportTarget) => void;
  /** The post was deleted, or its author blocked: drop it from the list. */
  onGone?: (post: FeedPost, reason: 'deleted' | 'blocked') => void;
}

/** A post: who, their gym and when, text, photos or a video, then like, comment and share. */
export function PostCard({ post, now, onReport, onGone, showGym = true, openable = true, onProfile = false }: { post: FeedPost; now: number; showGym?: boolean; openable?: boolean; /** Already on the author's profile: no link to it, no Follow button. */ onProfile?: boolean } & PostCardEvents) {
  const colors = useColors();
  const styles = useStyles();
  // Photos and videos run from edge to edge; measured so they fit any screen.
  const [width, setWidth] = useState(0);
  const [liked, setLiked] = useState(post.likedByMe);
  const [count, setCount] = useState(post.likeCount);
  const [page, setPage] = useState(0);
  const [menu, setMenu] = useState(false);
  const scale = useSharedValue(1);
  const heart = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));
  const member = post.author.kind === 'member' ? post.author : null;

  const toggleLike = async () => {
    const next = !liked;
    // Optimistic: feels instant; undone if the server says no.
    setLiked(next);
    setCount((c) => c + (next ? 1 : -1));
    if (next) {
      void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
      scale.set(withSequence(withSpring(1.3, { damping: 6 }), withSpring(1)));
    }
    try {
      const res = await feedApi.like(post.id, next);
      setLiked(res.likedByMe);
      setCount(res.likeCount);
    } catch (e) {
      setLiked(!next);
      setCount((c) => c + (next ? -1 : 1));
      if (e instanceof ApiError && e.status === 403) askToJoinGym();
    }
  };

  const openGym = () => router.push({ pathname: '/gym/[slug]', params: { slug: post.gym.slug } });
  const openPost = () => {
    if (openable) router.push({ pathname: '/post/[id]', params: { id: post.id } });
  };
  const openAuthor = () => {
    if (!member) openGym();
    else if (!onProfile) openPerson(member.id);
  };
  const confirmDelete = () =>
    Alert.alert('Delete this post?', 'It will be removed for everyone.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: () => void postsApi.remove(post.id).then(() => onGone?.(post, 'deleted'), (e: unknown) => Alert.alert('Couldn’t delete', e instanceof Error ? e.message : 'Try again.')),
      },
    ]);
  const confirmBlock = () =>
    member &&
    Alert.alert(`Block ${member.name}?`, 'You won’t see each other’s posts, comments or stories. They won’t be told. You can unblock them from Me.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Block', style: 'destructive', onPress: () => void blockPerson(member.id).then(() => onGone?.(post, 'blocked'), () => Alert.alert('Couldn’t block', 'Try again.')) },
    ]);

  const actions: SheetAction[] = post.mine
    ? [{ label: 'Delete post', destructive: true, icon: <TrashIcon size={22} color={colors.danger} />, onPress: confirmDelete }]
    : [
        { label: 'Report post', destructive: true, icon: <FlagIcon size={22} color={colors.danger} />, onPress: () => onReport({ type: 'post', id: post.id }) },
        ...(member ? [{ label: `Block ${member.name}`, icon: <ProhibitIcon size={22} color={colors.text} />, onPress: () => void confirmBlock() }] : []),
      ];

  const first = post.media[0];
  const mediaHeight = !width || !first ? 0 : post.media.length === 1 ? Math.min(width * 1.25, (width * first.height) / first.width) : width;

  const body = post.body && (
    <Pressable onPress={openPost} disabled={!openable}>
      <Text style={styles.body}>{post.body}</Text>
    </Pressable>
  );

  return (
    <View style={styles.card}>
      <View style={styles.head}>
        {showGym || member ? (
          <View style={styles.who}>
            <Pressable accessibilityRole="link" accessibilityLabel={member ? `Open ${member.name}'s profile` : `Open ${post.gym.name}`} onPress={openAuthor}>
              <Avatar author={post.author} gym={post.gym} size={40} />
            </Pressable>
            <View style={{ flex: 1 }}>
              <View style={styles.sub}>
                <Text variant="bodyBold" numberOfLines={1} onPress={openAuthor} style={styles.shrink}>{member ? member.name : post.gym.name}</Text>
                {member && showGym && <Text variant="small" muted numberOfLines={1}>· {timeAgo(post.createdAt, now)}</Text>}
              </View>
              {member && showGym ? (
                <Pressable accessibilityRole="link" accessibilityLabel={`Open ${post.gym.name}`} onPress={openGym} hitSlop={6} style={styles.gym}>
                  <Text variant="small" muted numberOfLines={1} style={styles.shrink}>{post.gym.name}</Text>
                </Pressable>
              ) : (
                <Text variant="small" muted>{timeAgo(post.createdAt, now)}</Text>
              )}
            </View>
          </View>
        ) : (
          <Text variant="small" muted style={{ flex: 1 }}>{timeAgo(post.createdAt, now)}</Text>
        )}
        {/* Stays as "Following" after a tap; people already followed don't need the button. */}
        {member && !post.mine && !post.followingAuthor && !onProfile && <FollowButton person={member} initial="none" />}
        <Pressable accessibilityRole="button" accessibilityLabel="More options" hitSlop={10} onPress={() => setMenu(true)} style={styles.more}>
          <DotsThreeIcon size={22} color={colors.textMuted} weight="bold" />
        </Pressable>
      </View>

      {!first && body}

      {first && (
        <View onLayout={(e) => setWidth(Math.round(e.nativeEvent.layout.width))} style={[styles.media, { minHeight: width ? undefined : 200 }]}>
          {width > 0 && first.type === 'video' && <PostVideo url={first.url} poster={first.thumbUrl} width={width} height={mediaHeight} durationSec={first.durationSec} />}
          {width > 0 && first.type === 'image' && (
            <FlatList
              data={post.media}
              keyExtractor={(m) => m.url}
              horizontal
              pagingEnabled
              scrollEnabled={post.media.length > 1}
              showsHorizontalScrollIndicator={false}
              onMomentumScrollEnd={(e) => setPage(Math.round(e.nativeEvent.contentOffset.x / width))}
              style={{ width }}
              renderItem={({ item, index }) => (
                <Image source={{ uri: item.url }} placeholder={{ uri: item.thumbUrl }} style={{ width, height: mediaHeight }} contentFit="cover" transition={250} cachePolicy="memory-disk" accessibilityLabel={`Photo ${index + 1} of ${post.media.length}`} />
              )}
            />
          )}
          {post.media.length > 1 && (
            <View style={styles.counter}><Text variant="smallBold" style={{ color: colors.white }}>{page + 1}/{post.media.length}</Text></View>
          )}
        </View>
      )}

      <View style={styles.actions}>
        <Pressable accessibilityRole="button" accessibilityLabel={liked ? 'Unlike' : 'Like'} accessibilityState={{ selected: liked }} onPress={() => void toggleLike()} hitSlop={8} style={styles.action}>
          <Animated.View style={heart}>
            <HeartIcon size={24} color={liked ? colors.flare : colors.text} weight={liked ? 'fill' : 'regular'} />
          </Animated.View>
          {count > 0 && <Text variant="smallBold">{count}</Text>}
        </Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel={`Comments${post.commentCount ? `, ${post.commentCount}` : ''}`} onPress={openPost} disabled={!openable} hitSlop={8} style={styles.action}>
          <ChatCircleIcon size={24} color={colors.text} />
          {post.commentCount > 0 && <Text variant="smallBold">{post.commentCount}</Text>}
        </Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel="Share" onPress={() => void sharePost(post)} hitSlop={8} style={[styles.action, { marginLeft: 'auto' }]}>
          <ShareFatIcon size={23} color={colors.text} />
        </Pressable>
      </View>

      {first && body}

      <ActionSheet visible={menu} actions={actions} onClose={() => setMenu(false)} />
    </View>
  );
}

const useStyles = themed((colors) => ({
  card: { gap: space.md, paddingBottom: space.md },
  // Every screen that lists posts has this much padding at the sides.
  media: { marginHorizontal: -space.lg, backgroundColor: colors.soft },
  head: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  who: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: space.md },
  sub: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  gym: { alignSelf: 'flex-start', maxWidth: '100%', flexDirection: 'row', alignItems: 'center', gap: 4 },
  shrink: { flexShrink: 1 },
  more: { width: 32, height: 32, alignItems: 'center', justifyContent: 'center' },
  body: { fontSize: 15, lineHeight: 22 },
  counter: { position: 'absolute', top: 10, right: 10, backgroundColor: 'rgba(0,0,0,0.6)', borderRadius: 999, paddingHorizontal: 9, paddingVertical: 3 },
  actions: { flexDirection: 'row', alignItems: 'center', gap: space.xl },
  action: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 32 },
}));
