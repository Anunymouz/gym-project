import { useState } from 'react';
import { Pressable, View } from 'react-native';
import * as Haptics from 'expo-haptics';
import type { CommentThread as Thread, PostComment } from '@bgym/shared';
import { HeartIcon } from '@/components/icons';
import { Text } from '@/components/ui/text';
import { ApiError, postsApi } from '@/lib/api';
import { openPerson } from '@/lib/follows';
import { askToJoinGym } from '@/lib/join-gym';
import { timeAgo } from '@/lib/time-ago';
import { space, themed, useColors } from '@/theme';
import { Avatar } from './avatar';

interface Props {
  now: number;
  /** Not given: the viewer can't comment. */
  onReply?: (comment: PostComment) => void;
  onMenu: (comment: PostComment) => void;
}

/** A comment with its replies under it; the rest load on tap. */
export function CommentThread({ thread, onMore, ...props }: { thread: Thread; onMore: (thread: Thread) => Promise<void> } & Props) {
  const styles = useStyles();
  const [loading, setLoading] = useState(false);
  const left = thread.replyCount - thread.replies.length;
  const more = async () => {
    setLoading(true);
    await onMore(thread);
    setLoading(false);
  };
  return (
    <View style={{ gap: space.md }}>
      <Comment comment={thread} size={34} {...props} />
      {(thread.replies.length > 0 || left > 0) && (
        <View style={styles.replies}>
          {thread.replies.map((r) => <Comment key={r.id} comment={r} size={28} {...props} />)}
          {left > 0 && thread.repliesCursor && (
            <Pressable accessibilityRole="button" disabled={loading} hitSlop={8} onPress={() => void more()} style={styles.more}>
              <View style={styles.line} />
              <Text variant="smallBold" muted>{loading ? 'Loading…' : `View ${left} more ${left === 1 ? 'reply' : 'replies'}`}</Text>
            </Pressable>
          )}
        </View>
      )}
    </View>
  );
}

function Comment({ comment: c, size, now, onReply, onMenu }: { comment: PostComment; size: number } & Props) {
  const colors = useColors();
  const styles = useStyles();
  const [like, setLike] = useState({ on: c.likedByMe, count: c.likeCount });
  const toggleLike = async () => {
    const before = like;
    const on = !like.on;
    // Feels instant; undone if the server says no.
    setLike({ on, count: like.count + (on ? 1 : -1) });
    if (on) void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    try {
      const r = await postsApi.likeComment(c.id, on);
      setLike({ on: r.likedByMe, count: r.likeCount });
    } catch (e) {
      setLike(before);
      if (e instanceof ApiError && e.status === 403) askToJoinGym();
    }
  };
  return (
    <View style={styles.comment}>
      <Pressable accessibilityRole="link" accessibilityLabel={`Open ${c.author.name}'s profile`} onPress={() => openPerson(c.author.id)}>
        <Avatar author={{ kind: 'member', ...c.author }} gym={{ name: c.author.name, coverUrl: null }} size={size} />
      </Pressable>
      <View style={{ flex: 1, gap: 2 }}>
        <Text variant="small"><Text variant="smallBold" onPress={() => openPerson(c.author.id)}>{c.author.name}</Text>  <Text variant="small" muted>{timeAgo(c.createdAt, now)}</Text></Text>
        <Text>{c.replyTo && <Text style={{ color: colors.link }}>@{c.replyTo} </Text>}{c.body}</Text>
        <View style={styles.actions}>
          <Pressable accessibilityRole="button" accessibilityLabel={`${like.on ? 'Unlike' : 'Like'} ${c.author.name}'s comment${like.count ? `, ${like.count} ${like.count === 1 ? 'like' : 'likes'}` : ''}`} accessibilityState={{ selected: like.on }} hitSlop={8} onPress={() => void toggleLike()} style={styles.action}>
            <HeartIcon size={16} color={like.on ? colors.flare : colors.textMuted} weight={like.on ? 'fill' : 'bold'} />
            {like.count > 0 && <Text variant="smallBold" muted>{like.count}</Text>}
          </Pressable>
          {onReply && (
            <Pressable accessibilityRole="button" accessibilityLabel={`Reply to ${c.author.name}`} hitSlop={8} onPress={() => onReply(c)} style={styles.action}>
              <Text variant="smallBold" muted>Reply</Text>
            </Pressable>
          )}
        </View>
      </View>
      <Pressable accessibilityRole="button" accessibilityLabel="Comment options" hitSlop={8} onPress={() => onMenu(c)} style={{ padding: 4 }}>
        <Text muted style={{ fontSize: 18, lineHeight: 18 }}>⋯</Text>
      </Pressable>
    </View>
  );
}

const useStyles = themed((colors) => ({
  comment: { flexDirection: 'row', gap: space.md, alignItems: 'flex-start' },
  replies: { gap: space.md, paddingLeft: 34 + space.md },
  actions: { flexDirection: 'row', alignItems: 'center', gap: space.lg },
  action: { flexDirection: 'row', alignItems: 'center', gap: 4, minHeight: 24 },
  more: { flexDirection: 'row', alignItems: 'center', gap: space.sm, minHeight: 28 },
  line: { width: 24, height: 1, backgroundColor: colors.border },
}));
