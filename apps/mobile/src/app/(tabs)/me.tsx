import { useCallback, useState, type ComponentType } from 'react';
import { Pressable, View } from 'react-native';
import { router, useFocusEffect, type Href } from 'expo-router';
import type { IconProps } from 'phosphor-react-native';
import type { MembershipSummary, PersonProfile } from '@bgym/shared';
import { Header } from '@/components/header';
import { BellIcon, CalendarCheckIcon, CaretRightIcon, CircleHalfIcon, LockSimpleIcon, MapPinIcon, PackageIcon, PencilSimpleIcon, ProhibitIcon, QrCodeIcon, ReceiptIcon } from '@/components/icons';
import { SmallPass } from '@/components/membership/live-pass';
import { UserAvatar } from '@/components/profile/avatar-editor';
import { Button } from '@/components/ui/button';
import { Screen } from '@/components/ui/screen';
import { Text } from '@/components/ui/text';
import { membershipsApi, peopleApi } from '@/lib/api';
import { openPerson } from '@/lib/follows';
import { useSession } from '@/lib/session';
import { fonts, radii, space, themed, useColors, useTheme } from '@/theme';
import { THEME_LABELS } from '../appearance';

const DAY = 86_400_000;
type Row = { label: string; Icon: ComponentType<IconProps>; href: Href; value?: string };
type Pass = MembershipSummary & { daysLeft: number };

export default function Me() {
  const styles = useStyles();
  const { choice } = useTheme();
  const { user, area, signOut } = useSession();
  const [profile, setProfile] = useState<PersonProfile | null>(null);
  const [pass, setPass] = useState<Pass | null>(null);
  const [focused, setFocused] = useState(false);
  const id = user?.id;

  useFocusEffect(
    useCallback(() => {
      setFocused(true); // the code only refreshes while this screen is open
      if (id) void peopleApi.profile(id).then(setProfile, () => undefined);
      void membershipsApi.list().then(
        (all) => {
          const now = Date.now();
          const current = all.filter((m) => m.status === 'active' && Date.parse(m.startsAt) <= now).sort((a, b) => Date.parse(b.endsAt) - Date.parse(a.endsAt))[0];
          setPass(current ? { ...current, daysLeft: Math.max(0, Math.ceil((Date.parse(current.endsAt) - now) / DAY)) } : null);
        },
        () => undefined,
      );
      return () => setFocused(false);
    }, [id]),
  );

  const yours: Row[] = [
    { label: 'Memberships', Icon: QrCodeIcon, href: '/memberships' },
    { label: 'Bookings', Icon: CalendarCheckIcon, href: '/bookings' },
    { label: 'Orders', Icon: PackageIcon, href: '/orders' },
    { label: 'Payments and receipts', Icon: ReceiptIcon, href: '/receipts' },
  ];
  const settings: Row[] = [
    { label: 'Edit profile', Icon: PencilSimpleIcon, href: '/profile' },
    { label: 'Notifications', Icon: BellIcon, href: '/notifications' },
    { label: 'Appearance', Icon: CircleHalfIcon, href: '/appearance', value: THEME_LABELS[choice] },
    { label: 'Privacy', Icon: LockSimpleIcon, href: '/privacy' },
    { label: 'Search area', Icon: MapPinIcon, href: { pathname: '/onboarding/location', params: { edit: '1' } }, value: area ? `${area.label}, ${area.radiusKm} km` : undefined },
    { label: 'Blocked people', Icon: ProhibitIcon, href: '/blocked' },
  ];

  return (
    <Screen scroll tabs>
      <Header title="Me" />
      <Pressable accessibilityRole="button" accessibilityLabel={`${user?.name ?? 'Your profile'}. Open your profile`} onPress={() => id && openPerson(id)} style={({ pressed }) => [styles.profile, pressed && { opacity: 0.7 }]}>
        <UserAvatar size={76} />
        <View style={{ flex: 1, gap: 2 }}>
          <Text variant="heading" style={{ fontSize: 27, lineHeight: 32 }} numberOfLines={1}>{user?.name ?? 'Add your name'}</Text>
          {profile && (
            <View style={styles.counts}>
              <Count n={profile.posts} label={profile.posts === 1 ? 'post' : 'posts'} />
              <Count n={profile.followers} label={profile.followers === 1 ? 'follower' : 'followers'} />
              <Count n={profile.following} label="following" />
            </View>
          )}
        </View>
      </Pressable>
      {pass && <PassCard pass={pass} on={focused} />}
      <Rows rows={yours} />
      <View style={styles.line} />
      <Rows rows={settings} />
      <Button title="Sign out" variant="secondary" onPress={() => void signOut()} />
    </Screen>
  );
}

const Count = ({ n, label }: { n: number; label: string }) => (
  <Text variant="small" muted><Text variant="smallBold">{n}</Text> {label}</Text>
);

/** The membership to show at the front desk. */
function PassCard({ pass, on }: { pass: Pass; on: boolean }) {
  const colors = useColors();
  const styles = useStyles();
  const { scheme } = useTheme();
  const open = () => router.push({ pathname: '/membership/[id]', params: { id: pass.id } });
  const ink = scheme === 'dark' ? colors.onFlare : colors.white;
  const until = new Date(pass.endsAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'long' });
  return (
    <View style={styles.pass}>
      <View>
        <Text variant="heading" style={{ color: ink }} numberOfLines={1}>{pass.gym.name}</Text>
        <Text variant="small" style={{ color: ink }}>{pass.plan.name}, until {until}</Text>
      </View>
      <View style={{ flexDirection: 'row', gap: space.lg }}>
        <Pressable accessibilityRole="button" accessibilityLabel="Your check-in code. Open it full size" onPress={open}>
          <SmallPass membershipId={pass.id} size={136} on={on} />
        </Pressable>
        <View style={{ flex: 1, justifyContent: 'space-between', gap: space.sm }}>
          <View>
            <Text maxFontSizeMultiplier={1.1} style={[styles.days, { color: ink }]}>{pass.daysLeft}</Text>
            <Text style={{ color: ink }}>{pass.daysLeft === 1 ? 'day left' : 'days left'}</Text>
          </View>
          <Pressable accessibilityRole="button" onPress={open} style={({ pressed }) => [styles.show, pressed && { opacity: 0.85 }]}>
            <Text variant="bodyBold" style={{ color: scheme === 'dark' ? colors.white : colors.onFlare }}>Show at the desk</Text>
          </Pressable>
        </View>
      </View>
    </View>
  );
}

function Rows({ rows }: { rows: Row[] }) {
  const colors = useColors();
  const styles = useStyles();
  return (
    <View>
      {rows.map(({ label, Icon, href, value }) => (
        <Pressable key={label} accessibilityRole="button" accessibilityLabel={value ? `${label}, ${value}` : label} onPress={() => router.push(href)} style={({ pressed }) => [styles.row, pressed && { opacity: 0.6 }]}>
          <Icon size={24} color={colors.text} />
          <Text style={styles.rowLabel}>{label}</Text>
          {value && <Text muted numberOfLines={1} style={styles.value}>{value}</Text>}
          <CaretRightIcon size={18} color={colors.textMuted} />
        </Pressable>
      ))}
    </View>
  );
}

const useStyles = themed((colors, scheme) => ({
  profile: { flexDirection: 'row', alignItems: 'center', gap: space.lg },
  counts: { flexDirection: 'row', flexWrap: 'wrap', columnGap: space.md },
  pass: { gap: space.lg, backgroundColor: scheme === 'dark' ? colors.flare : colors.block, borderRadius: radii.xl, padding: space.lg, marginTop: space.sm },
  days: { fontFamily: fonts.display, fontSize: 64, lineHeight: 66 },
  show: { minHeight: 46, borderRadius: radii.md, backgroundColor: scheme === 'dark' ? colors.onFlare : colors.flare, alignItems: 'center', justifyContent: 'center', paddingHorizontal: space.sm },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.lg, minHeight: 54 },
  rowLabel: { fontFamily: fonts.medium, fontSize: 16, flexGrow: 1 },
  value: { flexShrink: 1 },
  line: { height: 1, backgroundColor: colors.border },
}));
