import { useCallback, useState } from 'react';
import { Alert, Pressable, View } from 'react-native';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import type { ChallengeDetail, ChallengeLeader } from '@bgym/shared';
import { Tally } from '@/components/challenges/tally';
import { TrainedButton } from '@/components/challenges/trained-button';
import { Avatar } from '@/components/feed/avatar';
import { Header } from '@/components/header';
import { TrophyIcon, WifiSlashIcon } from '@/components/icons';
import { Skeleton } from '@/components/motion/skeleton';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { Screen } from '@/components/ui/screen';
import { Text } from '@/components/ui/text';
import { challengesApi } from '@/lib/api';
import { challengeDates, challengeTime, goalText, peopleText } from '@/lib/challenges';
import { openPerson } from '@/lib/follows';
import { fonts, radii, space, themed, useColors } from '@/theme';

/** A gym's challenge: your tally, how it works, and who's ahead. */
export default function Challenge() {
  const colors = useColors();
  const styles = useStyles();
  const { id } = useLocalSearchParams<{ id: string }>();
  const [detail, setDetail] = useState<ChallengeDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const load = useCallback(() => challengesApi.one(id).then((d) => { setDetail(d); setError(null); }, (e: unknown) => setError(e instanceof Error ? e.message : 'Couldn’t load this challenge.')), [id]);
  useFocusEffect(useCallback(() => void load(), [load]));

  const join = async (on: boolean) => {
    setBusy(true);
    try {
      setDetail(await challengesApi.join(id, on));
    } catch (e) {
      Alert.alert(on ? 'Couldn’t join' : 'Couldn’t leave', e instanceof Error ? e.message : 'Try again.');
    } finally {
      setBusy(false);
    }
  };
  const leave = () =>
    Alert.alert('Leave this challenge?', 'You’ll come off the leaderboard. The days you trained are kept, so you can join again while it’s running.', [
      { text: 'Stay', style: 'cancel' },
      { text: 'Leave', style: 'destructive', onPress: () => void join(false) },
    ]);

  if (!detail) {
    return (
      <Screen scroll>
        <Header title="Challenge" back />
        {error ? (
          <EmptyState icon={<WifiSlashIcon size={28} color={colors.flare} weight="duotone" />} title="Couldn’t load this challenge" body={error} action={<Button title="Try again" variant="dark" onPress={() => void load()} />} />
        ) : (
          [260, 60, 60].map((h, i) => <Skeleton key={i} height={h} radius={radii.lg} />)
        )}
      </Screen>
    );
  }

  const { challenge: c, today, leaders, me } = detail;
  const done = c.joined && c.myDays >= c.goalDays;
  const share = () => router.push({ pathname: '/compose', params: { mode: 'post', gym: c.gym.id, text: `I finished ${c.title} at ${c.gym.name}: ${c.myDays} days trained.` } });

  return (
    <Screen scroll edges={['top', 'bottom']} style={{ gap: space.xl }}>
      <View>
        <Header title={c.title} back />
        <Pressable accessibilityRole="link" hitSlop={8} onPress={() => router.push({ pathname: '/gym/[slug]', params: { slug: c.gym.slug } })} style={{ alignSelf: 'flex-start', marginLeft: 50 }}>
          <Text style={{ color: colors.link, fontFamily: fonts.semibold }}>{c.gym.name}</Text>
        </Pressable>
      </View>

      <View style={styles.panel}>
        {c.joined ? (
          <View style={styles.count}>
            <Text maxFontSizeMultiplier={1.1} style={styles.number}>{c.myDays}</Text>
            <Text style={{ flex: 1, color: colors.white }}>of {c.goalDays} days{'\n'}trained</Text>
            {me && <View style={{ alignItems: 'flex-end' }}><Text variant="heading" style={{ color: colors.white }}>#{me.place}</Text><Text variant="small" style={{ color: colors.onDarkMuted }}>of {c.people}</Text></View>}
          </View>
        ) : (
          <Text variant="display" style={{ color: colors.white }}>{goalText(c)}</Text>
        )}
        <Tally goal={c.goalDays} done={c.myDays} color={colors.flare} rest="rgba(255,255,255,0.3)" />
        <Text variant="small" style={{ color: colors.onDarkMuted }}>{challengeDates(c)}. {c.phase === 'live' ? `${challengeTime(c)}.` : c.phase === 'ended' ? 'It’s over.' : 'Not started yet.'}</Text>
        {!c.joined && c.phase !== 'ended' && (
          <View style={{ gap: space.sm }}>
            <Button title="Join the challenge" loading={busy} onPress={() => void join(true)} />
            <Text variant="small" style={{ color: colors.onDarkMuted }}>Your name and days show on the leaderboard. You don’t need a membership.</Text>
          </View>
        )}
        {c.joined && c.phase === 'live' && <TrainedButton today={today} onDark onChange={load} />}
        {done && <Button title="Share that you finished" variant={today.trained || c.phase === 'ended' ? 'primary' : 'black'} onPress={share} />}
      </View>

      {c.prize && (
        <View style={styles.prize}>
          <TrophyIcon size={28} color={colors.star} weight="fill" />
          <View style={{ flex: 1 }}>
            <Text variant="bodyBold">{c.prize}</Text>
            <Text variant="small" muted>Prize from {c.gym.name}. They choose who gets it and hand it over.</Text>
          </View>
        </View>
      )}
      {c.details && <Text>{c.details}</Text>}
      <View style={{ gap: 2 }}>
        <Text variant="heading">What counts</Text>
        <Text>A BGYM workout, a check-in at a gym, or tapping “I trained today”. Each day counts once.</Text>
      </View>

      <View>
        <View style={styles.head}>
          <Text variant="heading" accessibilityRole="header" style={{ flex: 1 }}>Leaderboard</Text>
          <Text variant="small" muted>{peopleText(c.people)}</Text>
        </View>
        {leaders.length === 0 && c.phase !== 'ended' && <Text muted>Nobody has joined yet. Go first.</Text>}
        {leaders.map((l) => <LeaderRow key={l.person.id} leader={l} />)}
        {me && !leaders.some((l) => l.person.mine) && <LeaderRow leader={me} />}
      </View>

      {c.joined && c.phase !== 'ended' && (
        <Pressable accessibilityRole="button" disabled={busy} onPress={leave} hitSlop={8} style={{ alignSelf: 'center', minHeight: 44, justifyContent: 'center' }}>
          <Text variant="smallBold" style={{ color: colors.danger }}>Leave the challenge</Text>
        </Pressable>
      )}
    </Screen>
  );
}

function LeaderRow({ leader: { place, days, person: p } }: { leader: ChallengeLeader }) {
  const styles = useStyles();
  return (
    <Pressable accessibilityRole="link" accessibilityLabel={`${p.name}, place ${place}, ${days} days`} onPress={() => openPerson(p.id)} style={[styles.leader, p.mine && styles.me]}>
      <Text maxFontSizeMultiplier={1.2} style={styles.place}>{place}</Text>
      <Avatar author={{ kind: 'member', ...p }} size={40} />
      <Text variant={p.mine ? 'bodyBold' : 'body'} numberOfLines={1} style={{ flex: 1 }}>{p.name}{p.mine ? ' (you)' : ''}</Text>
      <Text variant="bodyBold">{days} {days === 1 ? 'day' : 'days'}</Text>
    </Pressable>
  );
}

const useStyles = themed((colors) => ({
  panel: { gap: space.lg, backgroundColor: colors.block, borderRadius: radii.xl, padding: space.lg },
  count: { flexDirection: 'row', alignItems: 'flex-end', gap: space.md },
  number: { fontFamily: fonts.display, fontSize: 84, lineHeight: 84, marginBottom: -10, color: colors.white },
  prize: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  head: { flexDirection: 'row', alignItems: 'baseline', marginBottom: space.xs },
  leader: { flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: 60, borderBottomWidth: 1, borderBottomColor: colors.border },
  me: { backgroundColor: colors.flareSoft, marginHorizontal: -space.lg, paddingHorizontal: space.lg },
  place: { width: 34, fontFamily: fonts.display, fontSize: 28, lineHeight: 32, color: colors.text },
}));
