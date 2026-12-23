import { useCallback, useState } from 'react';
import { FlatList, Pressable, RefreshControl, ScrollView, View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';
import { WORKOUT_GOALS, type WorkoutGoal, type WorkoutsHome } from '@bgym/shared';
import { Header, IconButton } from '@/components/header';
import { ClockCounterClockwiseIcon, WifiSlashIcon } from '@/components/icons';
import { Skeleton } from '@/components/motion/skeleton';
import { PhotoHero } from '@/components/photo-hero';
import { useTabBarSpace } from '@/components/tab-bar';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { Text } from '@/components/ui/text';
import { BAR_HOLDS, Barbell } from '@/components/workouts/barbell';
import { WorkoutHero, WorkoutRow } from '@/components/workouts/workout-card';
import { workoutsApi } from '@/lib/api';
import { fonts, radii, space, themed, useColors } from '@/theme';

/** Guided workouts: a few free for everyone, the full library with any gym membership. */
export default function Workouts() {
  const colors = useColors();
  const styles = useStyles();
  const tabSpace = useTabBarSpace();
  const [home, setHome] = useState<WorkoutsHome | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [goal, setGoal] = useState<WorkoutGoal | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const load = useCallback(() => workoutsApi.home().then((h) => { setHome(h); setError(null); }, (e: unknown) => setError(e instanceof Error ? e.message : 'Couldn’t load workouts.')), []);
  // Reload on focus so a just-finished workout shows in the stats.
  useFocusEffect(useCallback(() => void load(), [load]));

  const goals = [...new Set(home?.workouts.map((w) => w.goal))];
  // The big one: a workout you can start now, the least done first. It isn't repeated in the full list.
  const featured = home?.workouts.filter((w) => !w.locked).sort((a, b) => a.doneCount - b.doneCount)[0];
  const shown = home?.workouts.filter((w) => (goal ? w.goal === goal : w.id !== featured?.id)) ?? [];
  const lockedCount = home?.workouts.filter((w) => w.locked).length ?? 0;

  return (
    <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: colors.background }}>
      <FlatList
        data={shown}
        keyExtractor={(w) => w.id}
        contentContainerStyle={{ paddingHorizontal: space.lg, paddingTop: space.sm, paddingBottom: tabSpace + space.md, gap: space.md }}
        ListHeaderComponent={
          <View style={{ gap: space.md }}>
            <Header title="Workouts" right={<IconButton label="Workout history" onPress={() => router.push('/workout-history')}><ClockCounterClockwiseIcon size={25} color={colors.text} /></IconButton>} />
            {!home && !error && (
              <>
                <Skeleton height={190} radius={radii.lg} />
                {[0, 1].map((i) => <Skeleton key={i} height={84} radius={radii.md} />)}
              </>
            )}
            {error && !home && <EmptyState icon={<WifiSlashIcon size={28} color={colors.flare} weight="duotone" />} title="Couldn’t load workouts" body={error} action={<Button title="Try again" variant="dark" onPress={() => void load()} />} />}
            {home && <Week stats={home.stats} />}
            {featured && <View style={styles.bleed}><WorkoutHero workout={featured} /></View>}
            {home && !home.unlocked && lockedCount > 0 && (
              <Animated.View entering={FadeInDown.delay(80).duration(400)} style={styles.unlock}>
                <View style={{ gap: 2 }}>
                  <Text variant="heading" style={{ color: colors.white }}>Unlock {lockedCount} more workouts</Text>
                  <Text variant="small" style={{ color: colors.onDarkMuted }}>Join any gym on BGYM and the whole library is yours, with demos for every move.</Text>
                </View>
                <Button title="Find a gym" onPress={() => router.navigate('/gyms')} />
              </Animated.View>
            )}
            {goals.length > 1 && (
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filters} style={styles.bleed}>
                {[null, ...goals].map((g) => (
                  <Pressable key={g ?? 'all'} accessibilityRole="button" accessibilityState={{ selected: goal === g }} onPress={() => setGoal(g)} style={[styles.filter, goal === g && { borderBottomColor: colors.text }]}>
                    <Text style={{ fontFamily: goal === g ? fonts.bold : fonts.regular, color: goal === g ? colors.text : colors.textMuted }}>{g ? WORKOUT_GOALS[g] : 'All'}</Text>
                  </Pressable>
                ))}
              </ScrollView>
            )}
            {home?.workouts.length === 0 && <PhotoHero source={require('@/assets/images/photos/workouts.jpg')} title="Workouts are on their way" body="The BGYM team is putting the library together. Check back soon." height={340} />}
          </View>
        }
        renderItem={({ item, index }) => (
          <Animated.View entering={FadeInDown.delay(Math.min(index, 5) * 60).duration(380)}>
            <WorkoutRow workout={item} />
          </Animated.View>
        )}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); void load().finally(() => setRefreshing(false)); }} tintColor={colors.flare} />}
        showsVerticalScrollIndicator={false}
      />
    </SafeAreaView>
  );
}

/** The week so far: a bar that gets a pair of plates for each finished workout. */
function Week({ stats }: { stats: WorkoutsHome['stats'] }) {
  const styles = useStyles();
  return (
    <Animated.View entering={FadeInDown.duration(400)}>
      <View style={styles.week}>
        <Text maxFontSizeMultiplier={1.1} style={styles.count}>{stats.thisWeek}</Text>
        <Text style={{ flex: 1 }}>{stats.thisWeek === 1 ? 'workout' : 'workouts'}{'\n'}this week</Text>
        {stats.streakDays > 0 && (
          <View style={{ alignItems: 'flex-end' }}>
            <Text variant="heading">{stats.streakDays} {stats.streakDays === 1 ? 'day' : 'days'}</Text>
            <Text variant="small" muted>in a row</Text>
          </View>
        )}
      </View>
      <Barbell pairs={stats.thisWeek} />
      <Text variant="small" muted>{stats.thisWeek >= BAR_HOLDS ? 'The bar is full. Strong week.' : 'Each workout loads another pair of plates.'}</Text>
    </Animated.View>
  );
}

const useStyles = themed((colors) => ({
  week: { flexDirection: 'row', alignItems: 'flex-end', gap: space.md },
  count: { fontFamily: fonts.display, fontSize: 92, lineHeight: 92, marginBottom: -10, color: colors.text },
  bleed: { marginHorizontal: -space.lg },
  unlock: { gap: space.md, backgroundColor: colors.block, borderRadius: radii.lg, padding: space.lg },
  filters: { paddingHorizontal: space.lg, gap: space.xl },
  filter: { minHeight: 44, justifyContent: 'center', borderBottomWidth: 2.5, borderBottomColor: 'transparent' },
}));
