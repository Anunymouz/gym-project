import { useCallback, useState } from 'react';
import { Alert, Linking, Pressable, View } from 'react-native';
import { Image } from 'expo-image';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { formatGhs, ORDER_STATUS_LABELS, pesewas, type OrderStatus, type OrderSummary } from '@bgym/shared';
import { Header } from '@/components/header';
import { PhoneIcon } from '@/components/icons';
import { Skeleton } from '@/components/motion/skeleton';
import { Screen } from '@/components/ui/screen';
import { Text } from '@/components/ui/text';
import { storeApi } from '@/lib/api';
import { radii, space, themed, useColors } from '@/theme';
import { statusColor } from './index';

const ghs = (p: number) => formatGhs(pesewas(p));
const when = (iso: string) => new Date(iso).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'Africa/Accra' });
const STEPS: OrderStatus[] = ['paid', 'preparing', 'ready_for_pickup', 'out_for_delivery', 'delivered'];

/** One order: where it is, who's bringing it, what's in it. */
export default function OrderScreen() {
  const colors = useColors();
  const styles = useStyles();
  const { id } = useLocalSearchParams<{ id: string }>();
  const [o, setO] = useState<OrderSummary | null>(null);
  useFocusEffect(useCallback(() => void storeApi.order(id).then(setO, () => undefined), [id]));

  const cancel = () =>
    Alert.alert(`Cancel ${o?.number}?`, 'You’ll get a full refund to the account you paid with.', [
      { text: 'Keep it', style: 'cancel' },
      { text: 'Cancel order', style: 'destructive', onPress: () => void storeApi.cancelOrder(id).then(setO, (e: unknown) => Alert.alert('Couldn’t cancel', e instanceof Error ? e.message : 'Try again.')) },
    ]);

  if (!o) return <Screen scroll edges={['top', 'bottom']}><Header back title="Order" /><Skeleton height={240} radius={radii.lg} /></Screen>;
  const stopped = ['cancelled', 'refunded', 'delivery_failed'].includes(o.status);
  const reached = new Set(o.events.map((e) => e.status));
  const at = (s: OrderStatus) => o.events.find((e) => e.status === s)?.at;

  return (
    <Screen scroll edges={['top', 'bottom']} style={{ gap: space.xl }}>
      <Header back title={o.number} />
      <View style={{ gap: space.md }}>
        <Text variant="display" style={{ color: statusColor(colors)[o.status] }}>{ORDER_STATUS_LABELS[o.status]}</Text>
        {o.refundDue && <Text variant="small" muted>Your refund is on its way to the account you paid with (usually within a few days).</Text>}
        {!stopped && (
          <View>
            {STEPS.map((s, i) => {
              const done = reached.has(s);
              return (
                <View key={s} style={{ flexDirection: 'row', gap: space.md }}>
                  <View style={{ alignItems: 'center' }}>
                    <View style={[styles.dot, done && styles.dotDone]} />
                    {i < STEPS.length - 1 && <View style={[styles.lineV, reached.has(STEPS[i + 1]!) && { backgroundColor: colors.success }]} />}
                  </View>
                  <View style={{ paddingBottom: space.md, flex: 1 }}>
                    <Text variant={done ? 'bodyBold' : 'body'} muted={!done}>{ORDER_STATUS_LABELS[s]}</Text>
                    {at(s) && <Text variant="small" muted>{when(at(s)!)}</Text>}
                  </View>
                </View>
              );
            })}
          </View>
        )}
        {o.delivery?.courierName && (
          <View style={styles.rider}>
            <View style={{ flex: 1 }}>
              <Text variant="small" muted>Your rider</Text>
              <Text variant="heading">{o.delivery.courierName}</Text>
            </View>
            {o.delivery.courierPhone && (
              <Pressable accessibilityRole="button" accessibilityLabel={`Call ${o.delivery.courierName}`} onPress={() => void Linking.openURL(`tel:${o.delivery!.courierPhone}`)} style={styles.call}>
                <PhoneIcon size={20} color={colors.onFlare} weight="fill" />
              </Pressable>
            )}
          </View>
        )}
      </View>

      <View>
        <Text variant="heading">From {o.seller}</Text>
        {o.items.map((i, n) => (
          <View key={n} style={styles.item}>
            <Image source={i.thumbUrl ? { uri: i.thumbUrl } : undefined} style={styles.thumb} contentFit="cover" />
            <View style={{ flex: 1 }}>
              <Text><Text variant="bodyBold">{i.quantity} ×</Text> {i.title}</Text>
              {o.status === 'delivered' && (
                <Pressable accessibilityRole="button" accessibilityLabel={`Review ${i.title}`} hitSlop={10} onPress={() => router.push({ pathname: '/review/[type]/[id]', params: { type: 'product', id: i.productId } })} style={{ alignSelf: 'flex-start', paddingVertical: 4 }}>
                  <Text variant="smallBold" style={{ color: colors.flareText }}>Review it</Text>
                </Pressable>
              )}
            </View>
            <Text variant="bodyBold">{ghs(i.unitPricePesewas * i.quantity)}</Text>
          </View>
        ))}
        <View style={[styles.row, { paddingTop: space.md }]}><Text muted>Items</Text><Text>{ghs(o.subtotalPesewas)}</Text></View>
        <View style={styles.row}><Text muted>Delivery</Text><Text>{ghs(o.deliveryFeePesewas)}</Text></View>
        <View style={styles.row}><Text variant="bodyBold">Total</Text><Text variant="heading">{ghs(o.totalPesewas)}</Text></View>
      </View>

      <View style={{ gap: 2 }}>
        <Text variant="heading">Delivering to</Text>
        <Text>{o.address.addressText}{o.address.landmark ? `, ${o.address.landmark}` : ''}</Text>
        <Text muted>{o.address.contactPhone}</Text>
      </View>

      {o.status === 'paid' && (
        <Pressable accessibilityRole="button" onPress={cancel} style={{ alignSelf: 'center', padding: space.sm }}>
          <Text variant="bodyBold" style={{ color: colors.danger }}>Cancel order</Text>
        </Pressable>
      )}
    </Screen>
  );
}

const useStyles = themed((colors) => ({
  dot: { width: 16, height: 16, borderRadius: 8, borderWidth: 2, borderColor: colors.outline, marginTop: 3 },
  dotDone: { borderColor: colors.success, backgroundColor: colors.success },
  lineV: { width: 2, flex: 1, backgroundColor: colors.border, marginVertical: 2 },
  rider: { flexDirection: 'row', alignItems: 'center', gap: space.md, borderTopWidth: 1, borderBottomWidth: 1, borderColor: colors.border, paddingVertical: space.md },
  call: { width: 46, height: 46, borderRadius: 23, backgroundColor: colors.flare, alignItems: 'center', justifyContent: 'center' },
  item: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: space.md, borderBottomWidth: 1, borderBottomColor: colors.border },
  thumb: { width: 64, height: 64, borderRadius: radii.md, backgroundColor: colors.soft },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 3 },
}));
