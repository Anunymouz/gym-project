import { useEffect, useRef, useState, type ComponentRef } from 'react';
import { Alert, FlatList, KeyboardAvoidingView, Platform, Pressable, StyleSheet, TextInput, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { MAX_COMMENT_LENGTH, type CommentThread as Thread, type FeedPost, type PostComment } from '@bgym/shared';
import { ActionSheet, type SheetAction } from '@/components/feed/action-sheet';
import { CommentThread } from '@/components/feed/comment-thread';
import { CommunityRules } from '@/components/feed/community-rules';
import { PostCard } from '@/components/feed/post-card';
import { ReportSheet, type ReportTarget } from '@/components/feed/report-sheet';
import { Header } from '@/components/header';
import { ChatCircleIcon, FlagIcon, PaperPlaneRightIcon, TrashIcon, WifiSlashIcon, XIcon } from '@/components/icons';
import { Skeleton } from '@/components/motion/skeleton';
import { EmptyState } from '@/components/ui/empty-state';
import { Text } from '@/components/ui/text';
import { ApiError, postsApi } from '@/lib/api';
import { findGym } from '@/lib/join-gym';
import { fonts, radii, space, themed, useColors } from '@/theme';

/** One post with its comments (opened from the feed, a shared link or a notification). */
export default function PostScreen() {
  const colors = useColors();
  const styles = useStyles();
  const { id } = useLocalSearchParams<{ id: string }>();
  const insets = useSafeAreaInsets();
  const [post, setPost] = useState<FeedPost | null>(null);
  const [missing, setMissing] = useState<string | null>(null);
  const [comments, setComments] = useState<Thread[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [canComment, setCanComment] = useState(true);
  const [draft, setDraft] = useState('');
  const [replyingTo, setReplyingTo] = useState<PostComment | null>(null);
  const [sending, setSending] = useState(false);
  const [needsRules, setNeedsRules] = useState(false);
  const [menuFor, setMenuFor] = useState<PostComment | null>(null);
  const [reporting, setReporting] = useState<ReportTarget | null>(null);
  const [now] = useState(() => Date.now());
  const list = useRef<FlatList<Thread>>(null);
  const input = useRef<ComponentRef<typeof TextInput>>(null);

  useEffect(() => {
    let live = true;
    Promise.all([postsApi.get(id), postsApi.comments(id)]).then(
      ([p, page]) => {
        if (!live) return;
        setPost(p);
        setComments(page.comments);
        setCanComment(page.canComment);
        setCursor(page.nextCursor);
      },
      (e: unknown) =>
        live && setMissing(e instanceof ApiError && e.status === 404 ? 'This post isn’t available. It may have been deleted.' : e instanceof Error ? e.message : 'Couldn’t load this post.'),
    );
    return () => {
      live = false;
    };
  }, [id]);

  const more = async () => {
    if (!cursor) return;
    const page = await postsApi.comments(id, cursor).catch(() => null);
    if (!page) return;
    setComments((c) => [...c, ...page.comments.filter((n) => !c.some((x) => x.id === n.id))]);
    setCursor(page.nextCursor);
  };

  const moreReplies = async (t: Thread) => {
    if (!t.repliesCursor) return;
    const page = await postsApi.replies(t.id, t.repliesCursor).catch(() => null);
    if (!page) return;
    setComments((l) =>
      l.map((c) => {
        if (c.id !== t.id) return c;
        // A reply just written may already be here, ahead of these.
        const replies = [...c.replies, ...page.replies.filter((n) => !c.replies.some((x) => x.id === n.id))].sort((a, b) => a.createdAt.localeCompare(b.createdAt));
        return { ...c, replies, repliesCursor: page.nextCursor, replyCount: page.nextCursor ? c.replyCount : replies.length };
      }),
    );
  };
  const reply = (c: PostComment) => {
    setReplyingTo(c);
    input.current?.focus();
  };

  const send = async () => {
    const body = draft.trim();
    if (!body || sending) return;
    setSending(true);
    try {
      const c = await postsApi.comment(id, { body, replyTo: replyingTo?.id });
      setComments((l) => (c.parentId ? l.map((t) => (t.id === c.parentId ? { ...t, replies: [...t.replies, c], replyCount: t.replyCount + 1 } : t)) : [...l, { ...c, replies: [], replyCount: 0, repliesCursor: null }]));
      setReplyingTo(null);
      setPost((p) => (p ? { ...p, commentCount: p.commentCount + 1 } : p));
      setDraft('');
      if (!c.parentId) setTimeout(() => list.current?.scrollToEnd({ animated: true }), 100);
    } catch (e) {
      if (e instanceof ApiError && e.status === 403 && /community rules/i.test(e.message)) setNeedsRules(true);
      else {
        if (e instanceof ApiError && e.status === 404) setReplyingTo(null); // the comment was deleted meanwhile
        Alert.alert('Couldn’t comment', e instanceof Error ? e.message : 'Try again.');
      }
    } finally {
      setSending(false);
    }
  };

  const removeComment = (c: PostComment) =>
    Alert.alert('Delete this comment?', comments.some((t) => t.id === c.id && t.replyCount > 0) ? 'Its replies will be deleted too.' : undefined, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: () =>
          void postsApi.removeComment(c.id).then(
            (r) => {
              setComments((l) => l.filter((x) => x.id !== c.id).map((t) => (t.id === c.parentId ? { ...t, replies: t.replies.filter((x) => x.id !== c.id), replyCount: t.replyCount - 1 } : t)));
              setReplyingTo((r) => (r && (r.id === c.id || r.parentId === c.id) ? null : r));
              setPost((p) => (p ? { ...p, commentCount: r.commentCount } : p));
            },
            () => Alert.alert('Couldn’t delete', 'Try again.'),
          ),
      },
    ]);
  const commentActions: SheetAction[] = menuFor
    ? [
        ...(menuFor.canDelete ? [{ label: 'Delete comment', destructive: true, icon: <TrashIcon size={22} color={colors.danger} />, onPress: () => removeComment(menuFor) }] : []),
        { label: 'Report comment', destructive: true, icon: <FlagIcon size={22} color={colors.danger} />, onPress: () => setReporting({ type: 'comment', id: menuFor.id }) },
      ]
    : [];

  return (
    <KeyboardAvoidingView style={[styles.screen, { paddingTop: insets.top + 4 }]} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <View style={{ paddingHorizontal: space.lg, paddingBottom: space.sm }}>
        <Header title={post?.author.kind === 'member' ? 'Post' : (post?.gym.name ?? 'Post')} back />
      </View>

      {missing ? (
        <View style={{ padding: space.lg }}>
          <EmptyState icon={<WifiSlashIcon size={28} color={colors.flare} weight="duotone" />} title="Post not available" body={missing} />
        </View>
      ) : !post ? (
        <View style={{ padding: space.lg, gap: space.md }}>
          <Skeleton height={320} radius={radii.lg} />
          <Skeleton height={60} radius={radii.md} />
        </View>
      ) : (
        <FlatList
          ref={list}
          keyboardShouldPersistTaps="handled"
          data={comments}
          keyExtractor={(c) => c.id}
          contentContainerStyle={{ padding: space.lg, gap: space.md, paddingBottom: space.xl }}
          ListHeaderComponent={
            <View style={{ gap: space.lg, marginBottom: space.sm }}>
              <PostCard post={post} now={now} openable={false} onReport={setReporting} onGone={() => router.back()} />
              <Text variant="heading">Comments</Text>
              {comments.length === 0 && (
                <View style={styles.noComments}>
                  <ChatCircleIcon size={26} color={colors.textMuted} weight="duotone" />
                  <Text muted>No comments yet.{canComment ? ' Say something encouraging!' : ''}</Text>
                </View>
              )}
            </View>
          }
          renderItem={({ item }) => <CommentThread thread={item} now={now} onReply={canComment ? reply : undefined} onMenu={setMenuFor} onMore={moreReplies} />}
          onEndReached={() => void more()}
          onEndReachedThreshold={0.4}
        />
      )}

      {post && needsRules && (
        <View style={styles.rules}>
          <CommunityRules onAccepted={() => { setNeedsRules(false); void send(); }} />
        </View>
      )}

      {post && !canComment && (
        <View style={[styles.join, { paddingBottom: insets.bottom + space.md }]}>
          <Text variant="small" muted style={{ flex: 1 }}>Join a gym to like and comment.</Text>
          <Pressable accessibilityRole="button" onPress={findGym} style={styles.joinButton}><Text variant="smallBold" style={{ color: colors.onFlare }}>Find a gym</Text></Pressable>
        </View>
      )}

      {post && canComment && !needsRules && (
        <View style={[styles.bottom, { paddingBottom: insets.bottom + space.sm }]}>
          {replyingTo && (
            <View style={styles.replying}>
              <Text variant="small" muted numberOfLines={1} style={{ flex: 1 }}>Replying to <Text variant="smallBold">{replyingTo.author.name}</Text></Text>
              <Pressable accessibilityRole="button" accessibilityLabel="Stop replying" hitSlop={10} onPress={() => setReplyingTo(null)}><XIcon size={16} color={colors.textMuted} weight="bold" /></Pressable>
            </View>
          )}
          <View style={styles.composer}>
            <TextInput
              ref={input}
              value={draft}
              onChangeText={setDraft}
              placeholder={replyingTo ? 'Write a reply…' : 'Add a comment…'}
              placeholderTextColor={colors.textMuted}
              maxLength={MAX_COMMENT_LENGTH}
              multiline
              style={styles.input}
              accessibilityLabel="Comment"
            />
            <Pressable accessibilityRole="button" accessibilityLabel="Send comment" disabled={!draft.trim() || sending} onPress={() => void send()} style={[styles.send, (!draft.trim() || sending) && { opacity: 0.4 }]}>
              <PaperPlaneRightIcon size={20} color={colors.onFlare} weight="fill" />
            </Pressable>
          </View>
        </View>
      )}

      <ActionSheet visible={menuFor !== null} actions={commentActions} onClose={() => setMenuFor(null)} />
      <ReportSheet target={reporting} onClose={() => setReporting(null)} />
    </KeyboardAvoidingView>
  );
}

const useStyles = themed((colors) => ({
  screen: { flex: 1, backgroundColor: colors.background },
  noComments: { alignItems: 'center', gap: space.sm, paddingVertical: space.lg },
  rules: { ...StyleSheet.absoluteFill, backgroundColor: 'rgba(0,0,0,0.45)', justifyContent: 'center', padding: space.lg },
  bottom: { gap: space.sm, paddingHorizontal: space.lg, paddingTop: space.sm, backgroundColor: colors.surface, borderTopWidth: 1, borderTopColor: colors.border },
  replying: { flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingHorizontal: space.sm },
  composer: { flexDirection: 'row', alignItems: 'flex-end', gap: space.sm },
  join: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingHorizontal: space.lg, paddingTop: space.md, backgroundColor: colors.surface, borderTopWidth: 1, borderTopColor: colors.border },
  joinButton: { minHeight: 44, justifyContent: 'center', backgroundColor: colors.flare, borderRadius: radii.pill, paddingHorizontal: space.lg },
  input: { flex: 1, maxHeight: 120, minHeight: 44, backgroundColor: colors.soft, borderRadius: 22, paddingHorizontal: space.lg, paddingTop: 12, paddingBottom: 12, fontFamily: fonts.regular, fontSize: 15, color: colors.text },
  send: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.flare, alignItems: 'center', justifyContent: 'center' },
}));
