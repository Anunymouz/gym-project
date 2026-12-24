import { useCallback, useState } from 'react';
import { Pressable, RefreshControl, View } from 'react-native';
import { Image } from 'expo-image';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { formatGhs, ORDER_STATUS_LABELS, pesewas, type OrderSummary } from '@bgym/shared';
import { Header } from '@/components/header';
import { CaretRightIcon, CheckCircleIcon, ReceiptIcon } from '@/components/icons';
import { Skeleton } from '@/components/motion/skeleton';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { Screen } from '@/components/ui/screen';
import { Text } from '@/components/ui/text';
import { storeApi } from '@/lib/api';
import { type Colors, radii, space, themed, useColors } from '@/theme';

export const statusColor = (colors: Colors): Record<OrderSummary['status'], string> => ({
  pending_payment: colors.textMuted, paid: colors.link, preparing: colors.link, ready_for_pickup: colors.link, out_for_delivery: colors.flareText, delivered: colors.success, delivery_failed: colors.danger, cancelled: colors.danger, refunded: colors.danger,
});

const day = (iso: string) => new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'Africa/Accra' });
const FINISHED: OrderSummary['status'][] = ['delivered', 'cancelled', 'refunded'];

/** Me → My orders: what's still coming, then what's finished. */
export default function Orders() {
  const colors = useColors();
  const [failed, setFailed] = useState(false);
  const { placed } = useLocalSearchParams<{ placed?: string }>();
  const [orders, setOrders] = useState<OrderSummary[] | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const load = useCallback(() => storeApi.orders().then((list) => { setOrders(list); setFailed(false); }, () => setFailed(true)), []);
  useFocusEffect(useCallback(() => void load(), [load]));

  const current = (orders ?? []).filter((o) => !FINISHED.includes(o.status));
  const past = (orders ?? []).filter((o) => FINISHED.includes(o.status));

  return (
    <Screen scroll edges={['top', 'bottom']} style={{ gap: space.lg }} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); void load().finally(() => setRefreshing(false)); }} tintColor={colors.flare} />}>
      <Header back title="My orders" />
      {placed && (
        <Animated.View entering={FadeInDown} style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
          <CheckCircleIcon size={32} color={colors.success} weight="fill" />
          <View style={{ flex: 1 }}>
            <Text variant="heading">Order placed. Thank you!</Text>
            <Text variant="small" muted>We’ll let you know when it’s on the way.</Text>
          </View>
        </Animated.View>
      )}
      {!orders && !failed && [0, 1].map((i) => <Skeleton key={i} height={96} radius={radii.md} />)}
      {failed && <Text variant="smallBold" style={{ color: colors.danger }}>Couldn’t load your orders. Pull down to try again.</Text>}
      {orders?.length === 0 && <EmptyState icon={<ReceiptIcon size={28} color={colors.flare} weight="duotone" />} title="No orders yet" body="Supplements, equipment and apparel, delivered to you." action={<Button title="Browse the store" onPress={() => router.dismissTo('/store')} />} />}
      {current.length > 0 && <View>{current.map((o) => <OrderRow key={o.id} order={o} />)}</View>}
      {past.length > 0 && (
        <View>
          <Text variant="heading" accessibilityRole="header">Past orders</Text>
          {past.map((o) => <OrderRow key={o.id} order={o} />)}
        </View>
      )}
    </Screen>
  );
}

function OrderRow({ order: o }: { order: OrderSummary }) {
  const colors = useColors();
  const styles = useStyles();
  const [first] = o.items;
  const more = o.items.length - 1;
  const finished = FINISHED.includes(o.status);
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={`Order ${o.number}, ${ORDER_STATUS_LABELS[o.status]}, ${o.items.map((i) => i.title).join(', ')}`} onPress={() => router.push({ pathname: '/orders/[id]', params: { id: o.id } })} style={({ pressed }) => [styles.row, pressed && { opacity: 0.7 }]}>
      <Image source={first?.thumbUrl ? { uri: first.thumbUrl } : undefined} style={finished ? styles.thumb : styles.thumbBig} contentFit="cover" transition={200} />
      <View style={{ flex: 1, gap: 2 }}>
        <Text variant={finished ? 'smallBold' : 'heading'} style={{ color: statusColor(colors)[o.status] }}>{ORDER_STATUS_LABELS[o.status]}</Text>
        <Text variant="bodyBold" numberOfLines={1}>{first?.title}</Text>
        <Text variant="small" muted>{more > 0 && `and ${more} more, `}{day(o.createdAt)}, {formatGhs(pesewas(o.totalPesewas))}</Text>
      </View>
      <CaretRightIcon size={18} color={colors.textMuted} />
    </Pressable>
  );
}

const useStyles = themed((colors) => ({
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: space.md, borderBottomWidth: 1, borderBottomColor: colors.border },
  thumb: { width: 64, height: 64, borderRadius: radii.md, backgroundColor: colors.soft },
  thumbBig: { width: 96, height: 96, borderRadius: radii.md, backgroundColor: colors.soft },
}));
