import { useCallback, useEffect, useState } from 'react';
import { FlatList, RefreshControl, ScrollView, useWindowDimensions, View } from 'react-native';
import { router } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { TrainerCard as Card } from '@bgym/shared';
import { Header, IconButton } from '@/components/header';
import { CalendarCheckIcon, WifiSlashIcon } from '@/components/icons';
import { Skeleton } from '@/components/motion/skeleton';
import { PhotoHero } from '@/components/photo-hero';
import { useTabBarSpace } from '@/components/tab-bar';
import { TrainerPortrait, TrainerRow } from '@/components/trainers/trainer-card';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { Text } from '@/components/ui/text';
import { trainersApi } from '@/lib/api';
import { radii, space, useColors } from '@/theme';

/** Personal trainers: at the member's gyms first, then others. */
export default function Trainers() {
  const colors = useColors();
  const tabSpace = useTabBarSpace();
  const { width } = useWindowDimensions();
  const [trainers, setTrainers] = useState<Card[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const load = useCallback(() => trainersApi.list().then((t) => { setTrainers(t); setError(null); }, (e: unknown) => setError(e instanceof Error ? e.message : 'Couldn’t load trainers.')), []);
  useEffect(() => {
    void load();
  }, [load]);
  const mine = trainers?.filter((t) => t.atMyGym) ?? [];
  const others = trainers?.filter((t) => !t.atMyGym) ?? [];
  // One trainer fills the width; with more, the next one peeks in to show the row scrolls.
  const inner = Math.min(width, 640) - space.lg * 2;
  const portrait = mine.length === 1 ? Math.min(inner, 420) : Math.min(inner * 0.76, 320);

  return (
    <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: colors.background }}>
      <FlatList
        data={others}
        keyExtractor={(t) => t.id}
        contentContainerStyle={{ paddingHorizontal: space.lg, paddingTop: space.sm, paddingBottom: tabSpace + space.md, gap: space.lg }}
        ListHeaderComponent={
          <View style={{ gap: space.md }}>
            <Header title="Trainers" right={<IconButton label="My bookings" onPress={() => router.push('/bookings')}><CalendarCheckIcon size={25} color={colors.text} /></IconButton>} />
            {!trainers && !error && [0, 1, 2].map((i) => <Skeleton key={i} height={128} radius={radii.md} />)}
            {error && <EmptyState icon={<WifiSlashIcon size={28} color={colors.flare} weight="duotone" />} title="Couldn’t load trainers" body={error} action={<Button title="Try again" variant="dark" onPress={() => void load()} />} />}
            {trainers?.length === 0 && (
              <PhotoHero source={require('@/assets/images/photos/trainers.jpg')} title="Trainers are on their way" body="Gyms are adding their coaches. Check back soon to book single sessions or coaching packages." height={360} />
            )}
            {mine.length > 0 && (
              <>
                <Text variant="heading" accessibilityRole="header">At your gym</Text>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} snapToInterval={portrait + space.md} decelerationRate="fast" style={{ marginHorizontal: -space.lg }} contentContainerStyle={{ paddingHorizontal: space.lg, gap: space.md }}>
                  {mine.map((t) => <TrainerPortrait key={t.id} trainer={t} width={portrait} />)}
                </ScrollView>
              </>
            )}
            {others.length > 0 && <Text variant="heading" accessibilityRole="header" style={{ marginTop: mine.length ? space.md : 0 }}>{mine.length ? 'More trainers' : 'Trainers near you'}</Text>}
          </View>
        }
        renderItem={({ item }) => <TrainerRow trainer={item} />}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); void load().finally(() => setRefreshing(false)); }} tintColor={colors.flare} />}
        showsVerticalScrollIndicator={false}
      />
    </SafeAreaView>
  );
}
