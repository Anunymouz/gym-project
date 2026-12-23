import { useCallback, useEffect, useState } from 'react';
import { Pressable, RefreshControl, SectionList, View } from 'react-native';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { WorkoutHistoryItem } from '@bgym/shared';
import { Header } from '@/components/header';
import { TimerIcon } from '@/components/icons';
import { Skeleton } from '@/components/motion/skeleton';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { Text } from '@/components/ui/text';
import { workoutsApi } from '@/lib/api';
import { radii, space, themed, useColors } from '@/theme';

const TZ = 'Africa/Accra';
const EFFORT = ['Easy', 'Steady', 'Hard', 'Very hard', 'All out'];
const month = (iso: string) => new Date(iso).toLocaleDateString('en-GB', { month: 'long', year: 'numeric', timeZone: TZ });
const day = (iso: string) => new Date(iso).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: TZ });
const time = (iso: string) => new Date(iso).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: TZ });
const minutes = (sec: number) => (sec < 60 ? `${sec} s` : `${Math.round(sec / 60)} min`);

/** Workouts → History: every finished workout, newest first, by month. */
export default function WorkoutHistory() {
  const colors = useColors();
  const styles = useStyles();
  const [items, setItems] = useState<WorkoutHistoryItem[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const load = useCallback(() => workoutsApi.history().then((h) => { setItems(h); setError(null); }, (e: unknown) => setError(e instanceof Error ? e.message : 'Couldn’t load your history.')), []);
  useEffect(() => {
    void load();
  }, [load]);

  const sections: { title: string; data: WorkoutHistoryItem[] }[] = [];
  for (const it of items ?? []) {
    const m = month(it.completedAt);
    if (sections.at(-1)?.title !== m) sections.push({ title: m, data: [] });
    sections.at(-1)!.data.push(it);
  }

  return (
    <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: colors.background }}>
      <SectionList
        sections={sections}
        keyExtractor={(it) => it.id}
        stickySectionHeadersEnabled={false}
        contentContainerStyle={{ paddingHorizontal: space.lg, paddingTop: space.sm, paddingBottom: space.xxl }}
        ListHeaderComponent={
          <View style={{ gap: space.md, marginBottom: space.sm }}>
            <Header title="Workout history" back />
            {!items && !error && [0, 1, 2].map((i) => <Skeleton key={i} height={84} radius={radii.lg} />)}
            {error && !items && <EmptyState icon={<TimerIcon size={28} color={colors.flare} weight="duotone" />} title="Couldn’t load your history" body={error} action={<Button title="Try again" variant="dark" onPress={() => void load()} />} />}
            {items?.length === 0 && <EmptyState icon={<TimerIcon size={28} color={colors.flare} weight="duotone" />} title="No workouts yet" body="Finish a workout and it shows up here, with your time and how it felt." action={<Button title="Pick a workout" onPress={() => router.navigate('/workouts')} />} />}
          </View>
        }
        renderSectionHeader={({ section }) => <Text variant="heading" accessibilityRole="header" style={{ marginTop: space.lg }}>{section.title}</Text>}
        renderItem={({ item, index }) => (
          <Animated.View entering={FadeInDown.delay(Math.min(index, 6) * 40).duration(320)}>
            <Pressable accessibilityRole="button" accessibilityLabel={`${item.workout.title}, ${day(item.completedAt)}, ${minutes(item.durationSec)}`} onPress={() => router.push({ pathname: '/workout/[id]', params: { id: item.workout.id } })} style={({ pressed }) => [styles.row, pressed && { opacity: 0.85 }]}>
              <Image source={item.workout.coverUrl ? { uri: item.workout.coverUrl } : undefined} style={styles.cover} contentFit="cover" transition={200} />
              <View style={{ flex: 1, gap: 3 }}>
                <Text variant="bodyBold" numberOfLines={1}>{item.workout.title}</Text>
                <Text variant="small">{minutes(item.durationSec)}, {item.exercisesCompleted} of {item.exercisesTotal} exercises{item.effort ? `, ${EFFORT[item.effort - 1]!.toLowerCase()}` : ''}</Text>
                <Text variant="small" muted>{day(item.completedAt)}, {time(item.completedAt)}</Text>
              </View>
            </Pressable>
          </Animated.View>
        )}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); void load().finally(() => setRefreshing(false)); }} tintColor={colors.flare} />}
        showsVerticalScrollIndicator={false}
      />
    </SafeAreaView>
  );
}

const useStyles = themed((colors) => ({
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: space.md, borderBottomWidth: 1, borderBottomColor: colors.border },
  cover: { width: 80, height: 80, borderRadius: radii.md, backgroundColor: colors.soft },
}));
