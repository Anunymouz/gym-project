import { useCallback, useState } from 'react';
import { Alert, Pressable, View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import type { MyReview, Rating, Review, ReviewPage, ReviewTargetType } from '@bgym/shared';
import { ActionSheet, type SheetAction } from '@/components/feed/action-sheet';
import { Avatar } from '@/components/feed/avatar';
import { ReportSheet, type ReportTarget } from '@/components/feed/report-sheet';
import { DotsThreeIcon, FlagIcon, PencilSimpleIcon, ProhibitIcon, StarIcon, WifiSlashIcon } from '@/components/icons';
import { Skeleton } from '@/components/motion/skeleton';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { Text } from '@/components/ui/text';
import { communityApi, reviewsApi } from '@/lib/api';
import { timeAgo } from '@/lib/time-ago';
import { fonts, radii, space, themed, useColors } from '@/theme';
import { Stars } from './stars';

const NOBODY = { name: '', coverUrl: null };

/**
 * Everything about a gym's, trainer's or product's reviews: the average, writing one, reading them.
 * `onRating` (keep it stable) passes the latest average to the page's header.
 */
export function ReviewsSection({ type, id, onRating }: { type: ReviewTargetType; id: string; onRating: (rating: Rating | null) => void }) {
  const colors = useColors();
  const styles = useStyles();
  const [page, setPage] = useState<ReviewPage | null>(null);
  const [mine, setMine] = useState<MyReview | null>(null);
  const [failed, setFailed] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [menuFor, setMenuFor] = useState<Review | null>(null);
  const [reporting, setReporting] = useState<ReportTarget | null>(null);
  const [now] = useState(() => Date.now());

  const load = useCallback(
    () =>
      Promise.all([reviewsApi.list(type, id), reviewsApi.mine(type, id)]).then(
        ([p, m]) => {
          setPage(p);
          onRating(p.summary.rating);
          setMine(m);
          setFailed(false);
        },
        () => setFailed(true),
      ),
    [type, id, onRating],
  );
  // Also when coming back from writing one.
  useFocusEffect(useCallback(() => void load(), [load]));

  const more = async () => {
    if (!page?.nextCursor) return;
    setLoadingMore(true);
    try {
      const next = await reviewsApi.list(type, id, page.nextCursor);
      setPage((p) => (p ? { ...p, reviews: [...p.reviews, ...next.reviews.filter((n) => !p.reviews.some((r) => r.id === n.id))], nextCursor: next.nextCursor } : next));
    } catch (e) {
      Alert.alert('Couldn’t load more', e instanceof Error ? e.message : 'Try again.');
    } finally {
      setLoadingMore(false);
    }
  };

  const block = (r: Review) =>
    Alert.alert(`Block ${r.author.name}?`, 'You won’t see each other’s reviews, posts, comments or stories. They aren’t told.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Block', style: 'destructive', onPress: () => void communityApi.block(r.author.id).then(load, () => Alert.alert('Couldn’t block', 'Try again.')) },
    ]);

  if (!page) {
    return failed ? (
      <EmptyState icon={<WifiSlashIcon size={28} color={colors.flare} weight="duotone" />} title="Couldn’t load reviews" body="Check your connection and try again." action={<View style={styles.wide}><Button title="Try again" variant="dark" onPress={() => void load()} /></View>} />
    ) : (
      <View style={{ gap: space.md }}><Skeleton height={120} radius={radii.lg} /><Skeleton height={90} radius={radii.lg} /></View>
    );
  }

  const { rating, breakdown } = page.summary;
  const write = () => router.push({ pathname: '/review/[type]/[id]', params: { type, id } });
  const actions: SheetAction[] = menuFor
    ? [
        { label: 'Report review', destructive: true, icon: <FlagIcon size={22} color={colors.danger} />, onPress: () => setReporting({ type: 'review', id: menuFor.id }) },
        { label: `Block ${menuFor.author.name}`, destructive: true, icon: <ProhibitIcon size={22} color={colors.danger} />, onPress: () => block(menuFor) },
      ]
    : [];

  return (
    <View style={{ gap: space.md }}>
      {rating ? (
        <View style={[styles.card, styles.summary]}>
          <View style={{ alignItems: 'center', gap: 4 }}>
            <Text style={styles.average}>{rating.average.toFixed(1)}</Text>
            <Stars value={rating.average} />
            <Text variant="small" muted>{rating.count} {rating.count === 1 ? 'review' : 'reviews'}</Text>
          </View>
          <View style={{ flex: 1, gap: 5 }}>
            {[5, 4, 3, 2, 1].map((n) => {
              const count = breakdown[n - 1]!;
              return (
                <View key={n} accessible accessibilityLabel={`${n} stars: ${count}`} style={styles.barRow}>
                  <Text variant="small" muted style={{ width: 10 }}>{n}</Text>
                  <View style={styles.track}><View style={[styles.fill, { width: `${(count / rating.count) * 100}%` }]} /></View>
                </View>
              );
            })}
          </View>
        </View>
      ) : (
        <EmptyState icon={<StarIcon size={28} color={colors.flare} weight="duotone" />} title="No reviews yet" body={mine?.canReview ? 'Be the first to say how it was.' : 'Reviews here come only from people who paid through BGYM.'} />
      )}

      {mine?.canReview ? (
        <Button title={mine.review ? 'Edit your review' : 'Write a review'} variant="secondary" icon={<PencilSimpleIcon size={18} color={colors.text} />} onPress={write} />
      ) : (
        rating && mine?.reason && <Text variant="small" muted>{mine.reason}</Text>
      )}

      {page.reviews.map((r) => (
        <View key={r.id} style={styles.card}>
          <View style={styles.head}>
            <Avatar author={{ kind: 'member', ...r.author }} gym={NOBODY} size={38} />
            <View style={{ flex: 1, gap: 2 }}>
              <Text variant="bodyBold" numberOfLines={1}>{r.mine ? 'You' : r.author.name}</Text>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                <Stars value={r.rating} />
                <Text variant="small" muted>{timeAgo(r.createdAt, now)}{r.edited ? ' · edited' : ''}</Text>
              </View>
            </View>
            {!r.mine && (
              <Pressable accessibilityRole="button" accessibilityLabel={`Options for ${r.author.name}’s review`} hitSlop={8} onPress={() => setMenuFor(r)} style={styles.menu}>
                <DotsThreeIcon size={22} color={colors.textMuted} weight="bold" />
              </Pressable>
            )}
          </View>
          {r.body && <Text>{r.body}</Text>}
          {r.reply && (
            <View style={styles.reply}>
              <Text variant="smallBold">Reply from {type === 'product' ? 'the seller' : type === 'gym' ? 'the gym' : 'the trainer'}  <Text variant="small" muted>{timeAgo(r.reply.at, now)}</Text></Text>
              <Text>{r.reply.body}</Text>
            </View>
          )}
        </View>
      ))}
      {page.nextCursor && <Button title="Show more reviews" variant="secondary" loading={loadingMore} onPress={() => void more()} />}

      <ActionSheet visible={menuFor !== null} actions={actions} onClose={() => setMenuFor(null)} />
      <ReportSheet target={reporting} onClose={() => setReporting(null)} />
    </View>
  );
}

const useStyles = themed((colors) => ({
  card: { backgroundColor: colors.surface, borderRadius: radii.lg, borderWidth: 1, borderColor: colors.border, padding: space.lg, gap: space.sm },
  summary: { flexDirection: 'row', alignItems: 'center', gap: space.xl },
  average: { fontFamily: fonts.heading, fontSize: 40, lineHeight: 44 },
  barRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  track: { flex: 1, height: 7, borderRadius: 4, backgroundColor: colors.soft, overflow: 'hidden' },
  fill: { height: '100%', borderRadius: 4, backgroundColor: colors.star },
  head: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  menu: { width: 32, height: 32, alignItems: 'center', justifyContent: 'center' },
  reply: { gap: 2, backgroundColor: colors.soft, borderRadius: radii.md, padding: space.md, marginTop: space.xs },
  wide: { alignSelf: 'stretch', marginTop: space.sm },
}));
