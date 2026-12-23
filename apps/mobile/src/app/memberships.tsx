import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import Animated, { FadeInDown } from 'react-native-reanimated';
import type { MembershipSummary } from '@bgym/shared';
import { Header } from '@/components/header';
import { CaretRightIcon, MapPinIcon, QrCodeIcon } from '@/components/icons';
import { Skeleton } from '@/components/motion/skeleton';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { Screen } from '@/components/ui/screen';
import { Text } from '@/components/ui/text';
import { membershipsApi } from '@/lib/api';
import { radii, space, themed, useColors } from '@/theme';

const fmt = (iso: string) => new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });

type Item = MembershipSummary & { upcoming: boolean };
const open = (m: Item) => router.push({ pathname: '/membership/[id]', params: { id: m.id } });

/** Me → My memberships: the gyms you can walk into now, then the ones that have ended. */
export default function Memberships() {
  const colors = useColors();
  const [items, setItems] = useState<Item[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    membershipsApi
      .list()
      .then((list) => {
        const now = Date.now();
        setItems(list.map((m) => ({ ...m, upcoming: m.status === 'active' && Date.parse(m.startsAt) > now })));
      })
      .catch((e: unknown) => setError(e instanceof Error ? e.message : 'Something went wrong'));
  }, []);

  const current = (items ?? []).filter((m) => m.status !== 'expired');
  const ended = (items ?? []).filter((m) => m.status === 'expired');

  return (
    <Screen scroll edges={['top', 'bottom']} style={{ gap: space.lg }}>
      <Header back title="My memberships" />
      {!items && !error && <Skeleton height={300} radius={radii.lg} />}
      {error && <Text variant="smallBold" style={{ color: colors.danger }}>{error}</Text>}
      {items?.length === 0 && (
        <EmptyState
          icon={<MapPinIcon size={28} color={colors.flare} weight="duotone" />}
          title="No memberships yet"
          body="Join a gym near you and your check-in code will live here."
          action={<View style={{ alignSelf: 'stretch', marginTop: space.sm }}><Button title="Find a gym" onPress={() => router.navigate('/gyms')} /></View>}
        />
      )}
      {current.map((m, i) => (
        <Animated.View key={m.id} entering={FadeInDown.delay(i * 60).duration(350)}>
          <GymPass membership={m} />
        </Animated.View>
      ))}
      {ended.length > 0 && (
        <View>
          <Text variant="heading" accessibilityRole="header">Ended</Text>
          {ended.map((m) => <EndedRow key={m.id} membership={m} />)}
        </View>
      )}
    </Screen>
  );
}

/** A gym you belong to: its photo and name, and the way to your check-in code. */
function GymPass({ membership: m }: { membership: Item }) {
  const colors = useColors();
  const styles = useStyles();
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={`${m.gym.name}, ${m.plan.name}. ${m.upcoming ? `Starts ${fmt(m.startsAt)}` : `Until ${fmt(m.endsAt)}. Show check-in code`}`} onPress={() => open(m)} style={({ pressed }) => [styles.pass, pressed && { opacity: 0.92 }]}>
      <Image source={m.gym.coverUrl ? { uri: m.gym.coverUrl } : undefined} style={StyleSheet.absoluteFill} contentFit="cover" transition={200} />
      <LinearGradient colors={['rgba(0,0,0,0.1)', 'rgba(0,0,0,0.88)']} locations={[0.2, 1]} style={StyleSheet.absoluteFill} />
      <Text variant="title" style={{ color: colors.white }} numberOfLines={2}>{m.gym.name}</Text>
      <Text style={{ color: colors.white }}>{m.plan.name}, {m.upcoming ? `starts ${fmt(m.startsAt)}` : `until ${fmt(m.endsAt)}`}</Text>
      {!m.upcoming && (
        <View style={styles.code}>
          <QrCodeIcon size={22} color={colors.onFlare} />
          <Text variant="bodyBold" style={{ color: colors.onFlare }}>Show check-in code</Text>
        </View>
      )}
    </Pressable>
  );
}

function EndedRow({ membership: m }: { membership: Item }) {
  const colors = useColors();
  const styles = useStyles();
  return (
    <Pressable accessibilityRole="button" onPress={() => open(m)} style={({ pressed }) => [styles.row, pressed && { opacity: 0.7 }]}>
      <Image source={m.gym.coverUrl ? { uri: m.gym.coverUrl } : undefined} style={styles.thumb} contentFit="cover" />
      <View style={{ flex: 1, gap: 2 }}>
        <Text variant="bodyBold">{m.gym.name}</Text>
        <Text variant="small" muted>{m.plan.name}, ended {fmt(m.endsAt)}</Text>
      </View>
      <CaretRightIcon size={18} color={colors.textMuted} />
    </Pressable>
  );
}

const useStyles = themed((colors) => ({
  pass: { minHeight: 300, borderRadius: radii.lg, overflow: 'hidden', backgroundColor: colors.block, justifyContent: 'flex-end', padding: space.lg, gap: 2 },
  code: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: space.sm, minHeight: 50, borderRadius: radii.md, backgroundColor: colors.flare, marginTop: space.md },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: space.md, borderBottomWidth: 1, borderBottomColor: colors.border },
  thumb: { width: 64, height: 64, borderRadius: radii.md, backgroundColor: colors.soft },
}));
