import { useEffect, useState } from 'react';
import { router } from 'expo-router';
import { FlatList, Pressable, RefreshControl, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { formatGhs, pesewas } from '@bgym/shared';
import { Header, IconButton } from '@/components/header';
import { MagnifyingGlassIcon, MapPinIcon, ShoppingBagIcon, WifiSlashIcon } from '@/components/icons';
import { GymCover } from '@/components/gym-cover';
import { Skeleton } from '@/components/motion/skeleton';
import { useTabBarSpace } from '@/components/tab-bar';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { RatingBadge, ratingLabel } from '@/components/reviews/stars';
import { Text } from '@/components/ui/text';
import { fetchNearbyGyms, type NearbyGym } from '@/lib/api';
import { useSession } from '@/lib/session';
import { fonts, radii, space, themed, useColors } from '@/theme';

type State = { kind: 'loading' } | { kind: 'error'; message: string } | { kind: 'loaded'; gyms: NearbyGym[] };

export default function Gyms() {
  const colors = useColors();
  const styles = useStyles();
  const { area } = useSession();
  const [state, setState] = useState<State>({ kind: 'loading' });
  const [search, setSearch] = useState('');
  const [refreshing, setRefreshing] = useState(false);
  const tabSpace = useTabBarSpace();

  const [attempt, setAttempt] = useState(0);

  // Fetch whenever the search area changes or the person retries / pulls to refresh.
  useEffect(() => {
    if (!area) return;
    let cancelled = false;
    fetchNearbyGyms({ lat: area.lat, lng: area.lng, radiusKm: area.radiusKm })
      .then((gyms) => !cancelled && setState({ kind: 'loaded', gyms }))
      .catch((e: unknown) => !cancelled && setState({ kind: 'error', message: e instanceof Error ? e.message : 'Something went wrong' }))
      .finally(() => !cancelled && setRefreshing(false));
    return () => {
      cancelled = true;
    };
  }, [area, attempt]);

  const retry = () => {
    setState({ kind: 'loading' });
    setAttempt((n) => n + 1);
  };

  const words = search.trim().toLowerCase();
  const matches = (g: NearbyGym) => [g.name, g.addressText, ...g.facilities].some((t) => t.toLowerCase().includes(words));

  const header = (
    <View style={{ gap: space.md, paddingBottom: space.md }}>
      <Header title="Gyms" right={<IconButton label="BGYM Store" onPress={() => router.push('/store')}><ShoppingBagIcon size={25} color={colors.text} /></IconButton>} />
      <View style={styles.search}>
        <MagnifyingGlassIcon size={20} color={colors.textMuted} />
        <TextInput
          accessibilityLabel="Search gyms or areas"
          value={search}
          onChangeText={setSearch}
          placeholder="Search gyms or areas"
          placeholderTextColor={colors.textMuted}
          autoCorrect={false}
          returnKeyType="search"
          clearButtonMode="while-editing"
          style={styles.input}
        />
      </View>
      <Pressable accessibilityRole="button" accessibilityLabel={`Near ${area?.label}, within ${area?.radiusKm} kilometres. Change`} hitSlop={8} onPress={() => router.push({ pathname: '/onboarding/location', params: { edit: '1' } })} style={styles.areaRow}>
        <MapPinIcon size={19} color={colors.flare} weight="fill" />
        <Text variant="bodyBold" numberOfLines={1} style={{ flexShrink: 1 }}>{area?.label}</Text>
        <Text muted>within {area?.radiusKm} km</Text>
      </Pressable>
    </View>
  );

  return (
    <SafeAreaView edges={['top']} style={styles.safe}>
      {state.kind === 'loading' ? (
        <View style={styles.pad}>
          {header}
          {[0, 1].map((i) => (
            <View key={i} style={{ marginBottom: space.xl, gap: space.sm }}>
              <Skeleton height={210} radius={0} style={{ marginHorizontal: -space.lg, width: 'auto' }} />
              <Skeleton width="60%" height={24} />
              <Skeleton width="85%" height={15} />
            </View>
          ))}
        </View>
      ) : state.kind === 'error' ? (
        <View style={styles.pad}>
          {header}
          <EmptyState
            icon={<WifiSlashIcon size={28} color={colors.flare} weight="duotone" />}
            title="Couldn't load gyms"
            body={state.message}
            action={<View style={{ alignSelf: 'stretch', marginTop: space.sm }}><Button title="Try again" variant="dark" onPress={retry} /></View>}
          />
        </View>
      ) : (
        <FlatList
          data={words ? state.gyms.filter(matches) : state.gyms}
          keyboardShouldPersistTaps="handled"
          keyExtractor={(g) => g.id}
          ListHeaderComponent={header}
          contentContainerStyle={[styles.pad, { paddingBottom: tabSpace + space.md }]}
          ItemSeparatorComponent={() => <View style={{ height: space.xl }} />}
          refreshControl={<RefreshControl refreshing={refreshing} tintColor={colors.flare} onRefresh={() => { setRefreshing(true); setAttempt((n) => n + 1); }} />}
          ListEmptyComponent={
            words ? <Text muted style={{ textAlign: 'center', paddingTop: space.xl }}>No gyms match “{search.trim()}”.</Text> : <EmptyState icon={<MapPinIcon size={28} color={colors.flare} weight="duotone" />} title="No gyms in this radius yet" body="Try a bigger radius. New gyms join BGYM every week." />
          }
          renderItem={({ item, index }) => (
            <Animated.View entering={FadeInDown.delay(80 + index * 70).duration(420).springify().damping(18)}>
              <GymCard gym={item} />
            </Animated.View>
          )}
        />
      )}
    </SafeAreaView>
  );
}

function GymCard({ gym }: { gym: NearbyGym }) {
  const styles = useStyles();
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={`${gym.name}, ${gym.distanceKm} kilometres away${gym.rating ? `. ${ratingLabel(gym.rating)}` : ''}`} onPress={() => router.push({ pathname: '/gym/[slug]', params: { slug: gym.slug } })} style={({ pressed }) => pressed && { opacity: 0.9 }}>
      <View style={styles.bleed}><GymCover uri={gym.coverUrl} height={210} name={gym.name} /></View>
      <View style={styles.nameRow}>
        <Text variant="heading" style={{ flex: 1 }}>{gym.name}</Text>
        {gym.fromPricePesewas != null && (
          <>
            <Text variant="small" muted>from</Text>
            <Text variant="heading">{formatGhs(pesewas(gym.fromPricePesewas))}</Text>
          </>
        )}
      </View>
      <Text muted>{gym.addressText}, {gym.distanceKm < 0.1 ? 'right by you' : `${gym.distanceKm} km away`}</Text>
      <View style={styles.facts}>
        <RatingBadge rating={gym.rating} />
        <Text variant="small" muted numberOfLines={1} style={{ flex: 1 }}>{gym.facilities.slice(0, 4).join(', ')}</Text>
      </View>
    </Pressable>
  );
}

const useStyles = themed((colors) => ({
  safe: { flex: 1, backgroundColor: colors.background },
  pad: { paddingHorizontal: space.lg, paddingTop: space.sm },
  search: { height: 48, borderRadius: radii.md, backgroundColor: colors.soft, flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 14 },
  input: { flex: 1, height: '100%', fontFamily: fonts.regular, fontSize: 16, color: colors.text },
  areaRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  bleed: { marginHorizontal: -space.lg },
  nameRow: { flexDirection: 'row', alignItems: 'baseline', gap: 6, marginTop: space.md },
  facts: { flexDirection: 'row', alignItems: 'center', gap: space.md, marginTop: 6 },
}));
