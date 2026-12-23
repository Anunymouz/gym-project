import { useCallback, useEffect, useState } from 'react';
import { FlatList, RefreshControl, View } from 'react-native';
import { router } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { TrainerCard as Card } from '@bgym/shared';
import { Header, IconButton } from '@/components/header';
import { CalendarCheckIcon, WifiSlashIcon } from '@/components/icons';
import { Skeleton } from '@/components/motion/skeleton';
import { PhotoHero } from '@/components/photo-hero';
import { useTabBarSpace } from '@/components/tab-bar';
import { TrainerPortrait } from '@/components/trainers/trainer-card';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { Text } from '@/components/ui/text';
import { trainersApi } from '@/lib/api';
import { radii, space, useColors } from '@/theme';

/** Personal trainers: at the member's gyms first, then others, the best rated first in each. */
export default function Trainers() {
  const colors = useColors();
  const tabSpace = useTabBarSpace();
  const [trainers, setTrainers] = useState<Card[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const load = useCallback(() => trainersApi.list().then((t) => { setTrainers(t); setError(null); }, (e: unknown) => setError(e instanceof Error ? e.message : 'Couldn’t load trainers.')), []);
  useEffect(() => {
    void load();
  }, [load]);
  const mine = trainers?.filter((t) => t.atMyGym).length ?? 0;

  return (
    <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: colors.background }}>
      <FlatList
        data={trainers ?? []}
        keyExtractor={(t) => t.id}
        contentContainerStyle={{ paddingHorizontal: space.lg, paddingTop: space.sm, paddingBottom: tabSpace + space.md, gap: space.lg }}
        ListHeaderComponent={
          <View style={{ gap: space.md }}>
            <Header title="Trainers" right={<IconButton label="My bookings" onPress={() => router.push('/bookings')}><CalendarCheckIcon size={25} color={colors.text} /></IconButton>} />
            {!trainers && !error && [0, 1, 2].map((i) => <Skeleton key={i} height={380} radius={radii.lg} />)}
            {error && <EmptyState icon={<WifiSlashIcon size={28} color={colors.flare} weight="duotone" />} title="Couldn’t load trainers" body={error} action={<Button title="Try again" variant="dark" onPress={() => void load()} />} />}
            {trainers?.length === 0 && (
              <PhotoHero source={require('@/assets/images/photos/trainers.jpg')} title="Trainers are on their way" body="Gyms are adding their coaches. Check back soon to book single sessions or coaching packages." height={360} />
            )}
          </View>
        }
        renderItem={({ item, index }) => (
          <View style={{ gap: space.md }}>
            {(index === 0 || index === mine) && <Text variant="heading" accessibilityRole="header" style={{ marginTop: index ? space.md : 0 }}>{index < mine ? 'At your gym' : mine ? 'More trainers' : 'Top rated'}</Text>}
            <TrainerPortrait trainer={item} />
          </View>
        )}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); void load().finally(() => setRefreshing(false)); }} tintColor={colors.flare} />}
        showsVerticalScrollIndicator={false}
      />
    </SafeAreaView>
  );
}
