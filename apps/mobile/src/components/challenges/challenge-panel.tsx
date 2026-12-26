import { Pressable, ScrollView, View } from 'react-native';
import { router } from 'expo-router';
import type { ChallengeCard, ChallengeList } from '@bgym/shared';
import { Text } from '@/components/ui/text';
import { challengeTime, goalText, peopleText } from '@/lib/challenges';
import { radii, space, themed, useColors } from '@/theme';
import { Tally } from './tally';
import { TrainedButton } from './trained-button';

const open = (id: string) => router.push({ pathname: '/challenge/[id]', params: { id } });

/** One you're in: your tally and today's button. */
function MyChallenge({ challenge: c, today, onChange }: { challenge: ChallengeCard; today: ChallengeList['today']; onChange: () => void | Promise<void> }) {
  const colors = useColors();
  const styles = useStyles();
  const done = c.myDays >= c.goalDays;
  return (
    <View style={styles.mine}>
      <Pressable accessibilityRole="link" accessibilityLabel={`${c.title}, ${c.gym.name}. ${c.myDays} of ${c.goalDays} days. ${challengeTime(c)}`} onPress={() => open(c.id)} style={{ gap: space.md, flexGrow: 1 }}>
        <View>
          <Text variant="heading" numberOfLines={2} style={{ color: colors.white }}>{c.title}</Text>
          <Text variant="small" numberOfLines={1} style={{ color: colors.onDarkMuted }}>{c.gym.name}</Text>
        </View>
        <Tally goal={c.goalDays} done={c.myDays} color={colors.flare} rest="rgba(255,255,255,0.3)" size={30} />
        <View style={styles.row}>
          <Text variant="smallBold" style={{ flex: 1, color: colors.white }}>{done ? `Goal reached, ${c.myDays} days` : `${c.myDays} of ${c.goalDays} days`}</Text>
          <Text variant="small" style={{ color: colors.onDarkMuted }}>{challengeTime(c)}</Text>
        </View>
      </Pressable>
      {c.phase === 'live' && <TrainedButton today={today} onDark onChange={onChange} />}
    </View>
  );
}

/** One you can join (or look at). */
export function ChallengeRow({ challenge: c, showGym }: { challenge: ChallengeCard; showGym?: boolean }) {
  const colors = useColors();
  const styles = useStyles();
  return (
    <Pressable accessibilityRole="link" accessibilityLabel={`Open the challenge ${c.title}`} onPress={() => open(c.id)} style={({ pressed }) => [styles.open, pressed && { opacity: 0.75 }]}>
      <View>
        <Text variant="heading" numberOfLines={2}>{c.title}</Text>
        <Text variant="small" muted numberOfLines={1}>{showGym ? `${c.gym.name}. ` : ''}{goalText(c)}. {challengeTime(c)}</Text>
      </View>
      <Tally goal={c.goalDays} done={c.myDays} color={colors.flare} rest={colors.outline} size={26} />
      {c.prize && <Text variant="small" numberOfLines={2}><Text variant="smallBold">Prize:</Text> {c.prize}</Text>}
      <View style={[styles.row, { marginTop: 'auto' }]}>
        <Text variant="small" muted style={{ flex: 1 }}>{peopleText(c.people)}</Text>
        <Text variant="smallBold" style={{ color: colors.flareText }}>{c.phase === 'ended' ? 'See the results' : c.joined ? 'You’re in' : 'Join'}</Text>
      </View>
    </Pressable>
  );
}

/** Cards side by side when there are several, full width when there's one. */
function Strip({ children }: { children: React.ReactElement[] }) {
  const styles = useStyles();
  if (children.length === 1) return children[0]!;
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.bleed} contentContainerStyle={styles.list}>
      {children.map((c) => <View key={c.key} style={styles.card}>{c}</View>)}
    </ScrollView>
  );
}

/** At the top of Home: the challenges you're in. */
export function MyChallenges({ list, onChange }: { list: ChallengeList; onChange: () => void | Promise<void> }) {
  const mine = list.challenges.filter((c) => c.joined);
  if (mine.length === 0) return null;
  return <Strip>{mine.map((c) => <MyChallenge key={c.id} challenge={c} today={list.today} onChange={onChange} />)}</Strip>;
}

/** Between posts on Home: challenges to join, your gyms' first. */
export function OpenChallenges({ challenges }: { challenges: ChallengeCard[] }) {
  return (
    <View style={{ gap: space.sm, paddingBottom: space.xl }}>
      <Text variant="heading" accessibilityRole="header">Join a challenge</Text>
      <Strip>{challenges.map((c) => <ChallengeRow key={c.id} challenge={c} showGym />)}</Strip>
    </View>
  );
}

const useStyles = themed((colors) => ({
  mine: { flexGrow: 1, gap: space.md, backgroundColor: colors.block, borderRadius: radii.lg, padding: space.lg },
  open: { flexGrow: 1, gap: space.md, backgroundColor: colors.soft, borderRadius: radii.lg, padding: space.lg },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  bleed: { marginHorizontal: -space.lg },
  list: { paddingHorizontal: space.lg, gap: space.sm },
  card: { width: 304 },
}));
