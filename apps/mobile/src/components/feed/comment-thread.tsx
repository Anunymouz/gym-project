import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import type { CommentThread as Thread, PostComment } from '@bgym/shared';
import { Text } from '@/components/ui/text';
import { openPerson } from '@/lib/follows';
import { timeAgo } from '@/lib/time-ago';
import { colors, space } from '@/theme';
import { Avatar } from './avatar';

interface Props {
  now: number;
  /** Not given: the viewer can't comment. */
  onReply?: (comment: PostComment) => void;
  onMenu: (comment: PostComment) => void;
}

/** A comment with its replies under it; the rest load on tap. */
export function CommentThread({ thread, onMore, ...props }: { thread: Thread; onMore: (thread: Thread) => Promise<void> } & Props) {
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
  return (
    <View style={styles.comment}>
      <Pressable accessibilityRole="link" accessibilityLabel={`Open ${c.author.name}'s profile`} onPress={() => openPerson(c.author.id)}>
        <Avatar author={{ kind: 'member', ...c.author }} gym={{ name: c.author.name, coverUrl: null }} size={size} />
      </Pressable>
      <View style={{ flex: 1, gap: 2 }}>
        <Text variant="small"><Text variant="smallBold" onPress={() => openPerson(c.author.id)}>{c.author.name}</Text>  <Text variant="small" muted>{timeAgo(c.createdAt, now)}</Text></Text>
        <Text>{c.replyTo && <Text style={{ color: colors.violet }}>@{c.replyTo} </Text>}{c.body}</Text>
        {onReply && (
          <Pressable accessibilityRole="button" accessibilityLabel={`Reply to ${c.author.name}`} hitSlop={8} onPress={() => onReply(c)} style={styles.reply}>
            <Text variant="smallBold" muted>Reply</Text>
          </Pressable>
        )}
      </View>
      <Pressable accessibilityRole="button" accessibilityLabel="Comment options" hitSlop={8} onPress={() => onMenu(c)} style={{ padding: 4 }}>
        <Text muted style={{ fontSize: 18, lineHeight: 18 }}>⋯</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  comment: { flexDirection: 'row', gap: space.md, alignItems: 'flex-start' },
  replies: { gap: space.md, paddingLeft: 34 + space.md },
  reply: { alignSelf: 'flex-start', paddingVertical: 2 },
  more: { flexDirection: 'row', alignItems: 'center', gap: space.sm, minHeight: 28 },
  line: { width: 24, height: 1, backgroundColor: colors.border },
});
