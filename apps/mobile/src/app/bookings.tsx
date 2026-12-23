import { useCallback, useEffect, useState } from 'react';
import { Alert, Linking, Pressable, RefreshControl, StyleSheet, View } from 'react-native';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import type { MyBooking, MyPackage } from '@bgym/shared';
import { Header } from '@/components/header';
import { CalendarCheckIcon } from '@/components/icons';
import { Skeleton } from '@/components/motion/skeleton';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { Screen } from '@/components/ui/screen';
import { Text } from '@/components/ui/text';
import { trainersApi } from '@/lib/api';
import { type Colors, radii, space, themed, useColors } from '@/theme';

const TZ = 'Africa/Accra';
const when = (iso: string) => new Date(iso).toLocaleString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hour12: false, timeZone: TZ });
const shortDate = (iso: string) => new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: TZ });

const time = (iso: string) => new Date(iso).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: TZ });
const dateKey = (ms: number) => new Date(ms).toLocaleDateString('en-CA', { timeZone: TZ });
/** "Today, 18:00", "Tomorrow, 07:00" or "Sat 9 Jan, 08:00". */
const soon = (iso: string, now: number) => {
  const key = dateKey(Date.parse(iso));
  const day = key === dateKey(now) ? 'Today' : key === dateKey(now + 86_400_000) ? 'Tomorrow' : new Date(iso).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: TZ }).replace(',', '');
  return `${day}, ${time(iso)}`;
};

/** Cancelling now is free (before the trainer's notice period starts). */
const stillFree = (until: string) => Date.now() <= Date.parse(until);

const statuses = (colors: Colors): Record<MyBooking['status'], { label: string; color: string }> => ({
  pending: { label: 'Awaiting payment', color: colors.flareText },
  confirmed: { label: 'Confirmed', color: colors.success },
  completed: { label: 'Completed', color: colors.textMuted },
  no_show: { label: 'Missed', color: colors.danger },
  cancelled: { label: 'Cancelled', color: colors.danger },
});

/** Me → My bookings: upcoming sessions (cancel), packages, and history. */
export default function Bookings() {
  const colors = useColors();
  const [bookings, setBookings] = useState<MyBooking[] | null>(null);
  const [packages, setPackages] = useState<MyPackage[]>([]);
  const [failed, setFailed] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [now] = useState(() => Date.now());
  const load = useCallback(
    () =>
      Promise.all([trainersApi.myBookings(), trainersApi.myPackages()]).then(
        ([b, p]) => {
          setBookings(b);
          setPackages(p);
          setFailed(false);
        },
        () => setFailed(true),
      ),
    [],
  );
  useEffect(() => {
    void load();
  }, [load]);

  const upcoming = (bookings ?? []).filter((b) => (b.status === 'confirmed' || b.status === 'pending') && Date.parse(b.endsAt) > now).sort((a, b) => a.startsAt.localeCompare(b.startsAt));
  const past = (bookings ?? []).filter((b) => !upcoming.includes(b));

  const cancel = (b: MyBooking) => {
    const free = stillFree(b.freeCancelUntil);
    const outcome = free ? (b.paidWith === 'package' ? 'The session goes back on your package.' : 'You’ll get a full refund to the account you paid with.') : `It’s less than the trainer’s notice period, so ${b.paidWith === 'package' ? 'the session still counts' : 'it won’t be refunded'}.`;
    Alert.alert('Cancel this session?', `${when(b.startsAt)} with ${b.trainer.name}. ${outcome}`, [
      { text: 'Keep it', style: 'cancel' },
      {
        text: 'Cancel session',
        style: 'destructive',
        onPress: () => void trainersApi.cancel(b.id).then((updated) => setBookings((l) => l?.map((x) => (x.id === b.id ? updated : x)) ?? null), (e: unknown) => Alert.alert('Couldn’t cancel', e instanceof Error ? e.message : 'Try again.')),
      },
    ]);
  };

  const [next, ...later] = upcoming;

  return (
    <Screen scroll edges={['top', 'bottom']} style={{ gap: space.xl }} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); void load().finally(() => setRefreshing(false)); }} tintColor={colors.flare} />}>
      <Header back title="My bookings" />
      {!bookings && !failed && <Skeleton height={340} radius={radii.lg} />}
      {failed && <Text variant="smallBold" style={{ color: colors.danger }}>Couldn’t load your bookings. Pull down to try again.</Text>}

      {bookings && bookings.length === 0 && packages.length === 0 && (
        <EmptyState icon={<CalendarCheckIcon size={28} color={colors.flare} weight="duotone" />} title="No sessions yet" body="Book a personal trainer for a single session or a coaching package." action={<Button title="Find a trainer" onPress={() => router.navigate('/trainers')} />} />
      )}

      {next && <NextSession booking={next} now={now} onCancel={() => cancel(next)} />}
      {later.length > 0 && (
        <View>
          <Text variant="heading" accessibilityRole="header">Coming up</Text>
          {later.map((b) => <BookingRow key={b.id} booking={b} title={soon(b.startsAt, now)} onCancel={() => cancel(b)} />)}
        </View>
      )}
      {packages.length > 0 && (
        <View>
          <Text variant="heading" accessibilityRole="header">Your packages</Text>
          {packages.map((p) => <PackageRow key={p.id} pkg={p} />)}
        </View>
      )}
      {past.length > 0 && (
        <View>
          <Text variant="heading" accessibilityRole="header">Past sessions</Text>
          {past.map((b) => <BookingRow key={b.id} booking={b} title={when(b.startsAt)} />)}
        </View>
      )}
    </Screen>
  );
}

/** The next session: the trainer's photo with the day and time on it, then where to go. */
function NextSession({ booking: b, now, onCancel }: { booking: MyBooking; now: number; onCancel: () => void }) {
  const colors = useColors();
  const styles = useStyles();
  return (
    <View style={{ gap: space.md }}>
      <View style={styles.next}>
        <Image source={b.trainer.photoUrl ? { uri: b.trainer.photoUrl } : undefined} style={StyleSheet.absoluteFill} contentFit="cover" transition={200} />
        <LinearGradient colors={['rgba(0,0,0,0)', 'rgba(0,0,0,0.88)']} locations={[0.35, 1]} style={StyleSheet.absoluteFill} />
        <Text variant="display" style={{ color: colors.white }}>{soon(b.startsAt, now)}</Text>
        <Text variant="bodyBold" style={{ color: colors.white }}>with {b.trainer.name}</Text>
      </View>
      <View style={{ gap: 2 }}>
        <Text variant="bodyBold">{b.gym.name}</Text>
        <Text variant="small" muted>{b.gym.addressText}</Text>
        <Text variant="small" muted>{b.status === 'pending' ? 'Awaiting payment' : b.paidWith === 'package' ? 'Confirmed, from your package' : 'Confirmed and paid'}</Text>
      </View>
      <View style={{ flexDirection: 'row', gap: space.sm }}>
        {b.trainer.phone && <View style={{ flex: 1 }}><Button title="Call" accessibilityLabel={`Call ${b.trainer.name}`} variant="dark" onPress={() => void Linking.openURL(`tel:${b.trainer.phone}`)} /></View>}
        <View style={{ flex: 1 }}><Button title="Cancel session" variant="secondary" onPress={onCancel} /></View>
      </View>
    </View>
  );
}

function BookingRow({ booking: b, title, onCancel }: { booking: MyBooking; title: string; onCancel?: () => void }) {
  const colors = useColors();
  const styles = useStyles();
  const status = statuses(colors)[b.status];
  const canReview = !onCancel && (b.status === 'completed' || b.status === 'confirmed');
  return (
    <View style={styles.row}>
      <Image source={b.trainer.photoUrl ? { uri: b.trainer.photoUrl } : undefined} style={styles.photo} contentFit="cover" />
      <View style={{ flex: 1, gap: 2 }}>
        <Text variant="bodyBold">{title}</Text>
        <Text variant="small">{b.trainer.name}</Text>
        <Text variant="small" muted>{b.gym.name}</Text>
        <Text variant="smallBold" style={{ color: status.color }}>{b.status === 'cancelled' && b.cancelledBy === 'trainer' ? 'Cancelled by trainer' : status.label}{b.refundDue && ', refunded'}</Text>
      </View>
      <View style={styles.links}>
        {onCancel && b.trainer.phone && <TextLink label="Call" hint={`Call ${b.trainer.name}`} onPress={() => void Linking.openURL(`tel:${b.trainer.phone}`)} />}
        {onCancel && <TextLink label="Cancel" hint={`Cancel ${title}`} color={colors.danger} onPress={onCancel} />}
        {canReview && <TextLink label="Review" hint={`Review ${b.trainer.name}`} color={colors.flareText} onPress={() => router.push({ pathname: '/review/[type]/[id]', params: { type: 'trainer', id: b.trainer.id } })} />}
      </View>
    </View>
  );
}

function TextLink({ label, hint, color, onPress }: { label: string; hint: string; color?: string; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={hint} onPress={onPress} style={{ minHeight: 44, minWidth: 44, alignItems: 'flex-end', justifyContent: 'center' }}>
      <Text variant="bodyBold" style={color ? { color } : undefined}>{label}</Text>
    </Pressable>
  );
}

/** A coaching package: one bar per session, filled for the ones left. */
function PackageRow({ pkg: p }: { pkg: MyPackage }) {
  const colors = useColors();
  const styles = useStyles();
  return (
    <View style={styles.row}>
      <View style={{ flex: 1, gap: 2 }}>
        <Text variant="bodyBold">{p.name}</Text>
        <Text variant="small">{p.trainer.name}</Text>
        <View style={styles.bars}>
          {Array.from({ length: p.sessionsCount }, (_, i) => <View key={i} style={[styles.bar, i < p.sessionsRemaining && { backgroundColor: colors.flare }]} />)}
        </View>
        <Text variant="small" muted>{p.sessionsRemaining} of {p.sessionsCount} sessions left, use by {shortDate(p.endsAt)}</Text>
      </View>
      {p.sessionsRemaining > 0 && <TextLink label="Book" hint={`Book a session with ${p.trainer.name}`} color={colors.flareText} onPress={() => router.push({ pathname: '/book/[trainerId]', params: { trainerId: p.trainer.id } })} />}
    </View>
  );
}

const useStyles = themed((colors) => ({
  next: { aspectRatio: 1.1, borderRadius: radii.lg, overflow: 'hidden', backgroundColor: colors.block, justifyContent: 'flex-end', padding: space.lg },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: space.md, borderBottomWidth: 1, borderBottomColor: colors.border },
  photo: { width: 64, height: 80, borderRadius: radii.md, backgroundColor: colors.soft },
  links: { alignItems: 'flex-end' },
  bars: { flexDirection: 'row', gap: 3, marginVertical: 6 },
  bar: { flex: 1, height: 6, borderRadius: 3, backgroundColor: colors.soft },
}));
