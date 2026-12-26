import { useCallback, useEffect, useMemo, useState } from 'react';
import { Linking, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import Animated, { FadeIn, FadeInUp } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { formatGhs, openingStatus, pesewas, planPeriodLabel, type ChallengeCard, type FeedPost, type GymDetail, type GymFollowState, type TrainerCard as TrainerCardData, type MembershipPlanSummary, type Rating } from '@bgym/shared';
import { ChallengeRow } from '@/components/challenges/challenge-panel';
import { GlassButton } from '@/components/glass-button';
import { FollowButton } from '@/components/feed/follow-button';
import { PostCard } from '@/components/feed/post-card';
import { ReportSheet, type ReportTarget } from '@/components/feed/report-sheet';
import { GymGallery } from '@/components/gym-gallery';
import { ArrowLeftIcon, CheckCircleIcon, MapTrifoldIcon, PhoneIcon, NewspaperIcon, ShoppingBagIcon, UsersThreeIcon, WifiSlashIcon } from '@/components/icons';
import { Skeleton } from '@/components/motion/skeleton';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { FilterTabs } from '@/components/ui/filter-tabs';
import { Text } from '@/components/ui/text';
import { challengesApi, feedApi, fetchGym, trainersApi } from '@/lib/api';
import { followStore } from '@/lib/follows';
import { ReviewsSection } from '@/components/reviews/reviews-section';
import { RatingBadge, ratingLabel } from '@/components/reviews/stars';
import { TrainerPortrait } from '@/components/trainers/trainer-card';
import { radii, space, themed, useColors } from '@/theme';

type Tab = 'Plans' | 'Info' | 'Feed' | 'Trainers' | 'Reviews';
const TABS = (['Plans', 'Trainers', 'Feed', 'Info', 'Reviews'] as const).map((t) => ({ value: t, label: t }));
const HERO = 420;
const DAYS: [string, string][] = [['mon', 'Monday'], ['tue', 'Tuesday'], ['wed', 'Wednesday'], ['thu', 'Thursday'], ['fri', 'Friday'], ['sat', 'Saturday'], ['sun', 'Sunday']];

export default function GymPage() {
  const colors = useColors();
  const styles = useStyles();
  const { slug } = useLocalSearchParams<{ slug: string }>();
  const insets = useSafeAreaInsets();
  const [gym, setGym] = useState<GymDetail | null>(null);
  const onRating = useCallback((rating: Rating | null) => setGym((g) => (g ? { ...g, rating } : g)), []);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab>('Plans');
  const [planId, setPlanId] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;
    fetchGym(slug)
      .then((g) => {
        if (cancelled) return;
        setGym(g);
        setError(null);
        // Preselect the most popular choice: a ~monthly plan if there is one.
        setPlanId((g.plans.find((p) => p.durationDays === 30) ?? g.plans[0])?.id ?? null);
      })
      .catch((e: unknown) => !cancelled && setError(e instanceof Error ? e.message : 'Something went wrong'));
    return () => {
      cancelled = true;
    };
  }, [slug, attempt]);

  const status = useMemo(() => (gym ? openingStatus(gym.openingHours) : null), [gym]);
  const bestValueId = useMemo(() => bestValue(gym?.plans ?? []), [gym]);
  const plan = gym?.plans.find((p) => p.id === planId);

  return (
    <View style={styles.root}>
      <ScrollView contentContainerStyle={{ paddingBottom: 140 }} showsVerticalScrollIndicator={false}>
        <GymGallery photos={gym?.photos ?? []} coverUrl={gym?.coverUrl ?? null} height={HERO} name={gym?.name ?? 'Gym'}>
          {gym && (
            // Lets touches through, so the photos behind can still be swiped and opened.
            <LinearGradient pointerEvents="none" colors={['rgba(0,0,0,0)', 'rgba(0,0,0,0.8)']} locations={[0.45, 1]} style={[StyleSheet.absoluteFill, styles.heroText]}>
              <Text variant="display" accessibilityRole="header" style={{ color: colors.white }}>{gym.name}</Text>
              <Text style={{ color: colors.white }}>{gym.addressText}</Text>
            </LinearGradient>
          )}
        </GymGallery>

        <View style={styles.body}>
          {!gym && !error && (
            <View style={{ gap: 10 }}>
              <Skeleton width="70%" height={26} />
              <Skeleton width="50%" height={15} />
              <Skeleton height={44} radius={12} style={{ marginTop: 10 }} />
              <Skeleton height={86} radius={18} />
              <Skeleton height={86} radius={18} />
            </View>
          )}
          {error && (
            <EmptyState
              icon={<WifiSlashIcon size={28} color={colors.flare} weight="duotone" />}
              title="Couldn't load this gym"
              body={error}
              action={<View style={{ alignSelf: 'stretch', marginTop: space.sm }}><Button title="Try again" variant="dark" onPress={() => { setError(null); setAttempt((n) => n + 1); }} /></View>}
            />
          )}
          {gym && status && (
            <Animated.View entering={FadeIn.duration(300)} style={{ gap: space.lg }}>
              <View style={styles.statusRow}>
                <View style={[styles.dot, { backgroundColor: status.isOpen ? colors.success : colors.danger }]} />
                <Text variant="bodyBold" style={{ flex: 1 }}>{status.isOpen || status.label === 'Closed now' ? status.label : `Closed. ${status.label}`}</Text>
                {gym.rating && (
                  <Pressable accessibilityRole="button" accessibilityLabel={`${ratingLabel(gym.rating)}. Read them`} hitSlop={12} onPress={() => setTab('Reviews')}>
                    <RatingBadge rating={gym.rating} words />
                  </Pressable>
                )}
              </View>

              <GymFollowers gym={gym} />
              <GymChallenges slug={gym.slug} />

              <FilterTabs tabs options={TABS} value={tab} onChange={setTab} />

              {tab === 'Plans' && (
                <View style={{ gap: space.xl }}>
                  {gym.plans.length === 0 && <Text muted>This gym hasn&apos;t published its plans yet.</Text>}
                  {gym.plans.length > 0 && (
                    <View accessibilityRole="radiogroup">
                      {gym.plans.map((p) => <PlanRow key={p.id} plan={p} selected={p.id === planId} bestValue={p.id === bestValueId} onPress={() => setPlanId(p.id)} />)}
                    </View>
                  )}
                  {gym.facilities.length > 0 && (
                    <View style={{ gap: space.sm }}>
                      <Text variant="heading">Facilities</Text>
                      <Text>{gym.facilities.join(', ')}</Text>
                    </View>
                  )}
                </View>
              )}

              {tab === 'Info' && (
                <View style={{ gap: space.xl }}>
                  {gym.description && <Text>{gym.description}</Text>}
                  <View style={{ flexDirection: 'row', gap: space.sm }}>
                    <View style={{ flex: 1 }}>
                      <Button
                        title="Directions"
                        variant="secondary"
                        icon={<MapTrifoldIcon size={19} color={colors.text} />}
                        onPress={() => void Linking.openURL(`https://www.google.com/maps/dir/?api=1&destination=${gym.location.lat},${gym.location.lng}`)}
                      />
                    </View>
                    {gym.phone && (
                      <View style={{ flex: 1 }}>
                        <Button title="Call" variant="secondary" icon={<PhoneIcon size={19} color={colors.text} />} onPress={() => void Linking.openURL(`tel:${gym.phone}`)} />
                      </View>
                    )}
                  </View>
                  <View>
                    <Text variant="heading" style={{ marginBottom: space.xs }}>Opening hours</Text>
                    {DAYS.map(([key, label], i) => {
                      const ranges = gym.openingHours[key] ?? [];
                      const today = i === (new Date().getUTCDay() + 6) % 7; // Ghana is on UTC all year.
                      return (
                        <View key={key} style={styles.hoursRow}>
                          <Text variant={today ? 'bodyBold' : 'body'}>{today ? `${label}, today` : label}</Text>
                          <Text variant={today ? 'bodyBold' : 'body'} muted={!ranges.length}>{ranges.length ? ranges.map((r) => `${r.open}–${r.close}`).join(', ') : 'Closed'}</Text>
                        </View>
                      );
                    })}
                  </View>
                </View>
              )}

              {tab === 'Feed' && <GymPosts slug={gym.slug} />}

              {tab === 'Trainers' && <GymTrainers slug={gym.slug} />}

              {tab === 'Reviews' && <ReviewsSection type="gym" id={gym.id} onRating={onRating} />}
            </Animated.View>
          )}
        </View>
      </ScrollView>

      <View style={[styles.topBar, { top: insets.top + 8 }]} pointerEvents="box-none">
        <GlassButton label="Back" onPress={() => router.back()}>
          <ArrowLeftIcon size={20} color={colors.text} />
        </GlassButton>
        <GlassButton label="Open the BGYM Store" wide onPress={() => router.dismissTo('/store')}>
          <ShoppingBagIcon size={18} color={colors.flare} weight="fill" />
          <Text variant="smallBold">Store</Text>
        </GlassButton>
      </View>

      {plan && gym && (
        <Animated.View entering={FadeInUp.delay(200).duration(400)} style={[styles.joinBar, { paddingBottom: Math.max(insets.bottom, 12) }]}>
          <View style={{ flex: 1 }}>
            <Text variant="small" muted>{plan.name}, {planPeriodLabel(plan.durationDays)}</Text>
            <Text variant="heading">{formatGhs(pesewas(plan.pricePesewas))}</Text>
          </View>
          <View style={{ flex: 1.3 }}>
            <Button title="Join now" onPress={() => router.push({ pathname: '/checkout/[planId]', params: { planId: plan.id, gym: gym.slug } })} />
          </View>
        </Animated.View>
      )}
    </View>
  );
}

function PlanRow({ plan, selected, bestValue, onPress }: { plan: MembershipPlanSummary; selected: boolean; bestValue: boolean; onPress: () => void }) {
  const colors = useColors();
  const styles = useStyles();
  return (
    <Pressable accessibilityRole="radio" accessibilityState={{ checked: selected }} onPress={onPress} style={({ pressed }) => [styles.plan, pressed && { opacity: 0.7 }]}>
      {selected ? <CheckCircleIcon size={26} color={colors.flare} weight="fill" /> : <View style={styles.radio} />}
      <View style={{ flex: 1, gap: 2 }}>
        <Text variant="heading">{plan.name}</Text>
        <Text variant="small" muted>{plan.description ?? planPeriodLabel(plan.durationDays)}</Text>
      </View>
      <View style={{ alignItems: 'flex-end' }}>
        <Text variant="heading">{formatGhs(pesewas(plan.pricePesewas))}</Text>
        {bestValue && <Text variant="smallBold" style={{ color: colors.success }}>Best value</Text>}
      </View>
    </Pressable>
  );
}

/** Lowest price per day among plans longer than a day. */
function bestValue(plans: MembershipPlanSummary[]): string | null {
  const multi = plans.filter((p) => p.durationDays > 1);
  if (multi.length < 2) return null;
  return multi.reduce((a, b) => (b.pricePesewas / b.durationDays < a.pricePesewas / a.durationDays ? b : a)).id;
}

const useStyles = themed((colors) => ({
  root: { flex: 1, backgroundColor: colors.background },
  heroText: { justifyContent: 'flex-end', paddingHorizontal: space.lg, paddingBottom: 30 },
  body: { padding: space.lg, minHeight: 400 },
  statusRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  dot: { width: 9, height: 9, borderRadius: 5 },
  plan: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: space.lg, borderBottomWidth: 1, borderBottomColor: colors.border },
  radio: { width: 24, height: 24, margin: 1, borderRadius: 12, borderWidth: 2, borderColor: colors.outline },
  hoursRow: { flexDirection: 'row', justifyContent: 'space-between', gap: space.md, paddingVertical: space.md, borderBottomWidth: 1, borderBottomColor: colors.border },
  topBar: { position: 'absolute', left: space.lg, right: space.lg, flexDirection: 'row', justifyContent: 'space-between' },
  joinBar: {
    position: 'absolute', left: 0, right: 0, bottom: 0, flexDirection: 'row', alignItems: 'center', gap: space.md,
    backgroundColor: colors.background, borderTopWidth: 1, borderTopColor: colors.border, paddingHorizontal: space.lg, paddingTop: space.md,
  },
}));

/** The gym's recent posts. */
function GymPosts({ slug }: { slug: string }) {
  const colors = useColors();
  const [posts, setPosts] = useState<FeedPost[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [reporting, setReporting] = useState<ReportTarget | null>(null);
  const [now] = useState(() => Date.now());
  useEffect(() => {
    let live = true;
    feedApi.gymPosts(slug).then((p) => live && setPosts(p), () => live && setFailed(true));
    return () => { live = false; };
  }, [slug]);

  if (failed) return <EmptyState icon={<WifiSlashIcon size={28} color={colors.flare} weight="duotone" />} title="Couldn’t load posts" body="Check your connection and try again." />;
  if (!posts) return <View style={{ gap: space.md }}>{[0, 1].map((i) => <Skeleton key={i} height={260} radius={radii.lg} />)}</View>;
  if (posts.length === 0) return <EmptyState icon={<NewspaperIcon size={28} color={colors.flare} weight="duotone" />} title="No posts yet" body="Tips, news and photos from this gym will show up here." />;
  return (
    <View style={{ gap: space.md }}>
      {posts.map((p) => <PostCard key={p.id} post={p} now={now} showGym={false} onReport={setReporting} />)}
      <ReportSheet target={reporting} onClose={() => setReporting(null)} />
    </View>
  );
}

/** How many people follow the gym, and Follow (members and staff get its posts anyway). */
function GymFollowers({ gym }: { gym: GymDetail }) {
  const [state, setState] = useState<GymFollowState | null>(null);
  useEffect(() => {
    let live = true;
    feedApi.gymFollow(gym.slug).then((s) => {
      if (!live) return;
      followStore.refresh(gym.id, s.following ? 'following' : 'none');
      setState(s);
    }, () => undefined);
    return () => { live = false; };
  }, [gym.id, gym.slug]);
  if (!state) return <View style={{ height: 36 }} />;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: 36 }}>
      <Text style={{ flex: 1 }}><Text variant="bodyBold">{state.followers}</Text> {state.followers === 1 ? 'follower' : 'followers'}</Text>
      {!state.belongs && <FollowButton person={{ id: gym.id, name: gym.name, gymSlug: gym.slug }} initial={state.following ? 'following' : 'none'} onChange={(followers) => setState((s) => s && { ...s, followers })} />}
    </View>
  );
}

/** The gym's challenges, if it has any; reloaded on coming back from one, so joining shows. */
function GymChallenges({ slug }: { slug: string }) {
  const [list, setList] = useState<ChallengeCard[]>([]);
  useFocusEffect(useCallback(() => void challengesApi.ofGym(slug).then((l) => setList(l.challenges), () => undefined), [slug]));
  if (list.length === 0) return null;
  return <View style={{ gap: space.sm }}>{list.map((c) => <ChallengeRow key={c.id} challenge={c} />)}</View>;
}

/** Personal trainers at this gym, the best rated first. */
function GymTrainers({ slug }: { slug: string }) {
  const colors = useColors();
  const [trainers, setTrainers] = useState<TrainerCardData[] | null>(null);
  useEffect(() => {
    let live = true;
    trainersApi.list(slug).then((t) => live && setTrainers(t), () => live && setTrainers([]));
    return () => { live = false; };
  }, [slug]);
  if (!trainers) return <View style={{ gap: space.md }}>{[0, 1].map((i) => <Skeleton key={i} height={380} radius={radii.lg} />)}</View>;
  if (trainers.length === 0) return <EmptyState icon={<UsersThreeIcon size={28} color={colors.flare} weight="duotone" />} title="No trainers yet" body="This gym hasn’t added personal trainers to BGYM yet." />;
  return <View style={{ gap: space.lg }}>{trainers.map((t) => <TrainerPortrait key={t.id} trainer={t} />)}</View>;
}
