import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import * as Haptics from 'expo-haptics';
import { LinearGradient } from 'expo-linear-gradient';
import { router, useLocalSearchParams } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import Animated, { FadeIn } from 'react-native-reanimated';
import { formatGhs, pesewas, planPeriodLabel, type CheckoutResponse, type GymDetail } from '@bgym/shared';
import { GymCover } from '@/components/gym-cover';
import { Header } from '@/components/header';
import { CreditCardIcon, DeviceMobileIcon, ShieldCheckIcon } from '@/components/icons';
import { OrbitLoader } from '@/components/motion/orbit-loader';
import { Skeleton } from '@/components/motion/skeleton';
import { Button } from '@/components/ui/button';
import { Screen } from '@/components/ui/screen';
import { Text } from '@/components/ui/text';
import { DevPaymentSheet } from '@/components/payment/dev-payment-sheet';
import { fetchGym, membershipsApi } from '@/lib/api';
import { useSession } from '@/lib/session';
import { space, themed, useColors } from '@/theme';

type Phase = 'review' | 'starting' | 'awaiting' | 'confirming' | 'failed';

export default function Checkout() {
  const colors = useColors();
  const styles = useStyles();
  const { planId, gym: slug } = useLocalSearchParams<{ planId: string; gym: string }>();
  const { user } = useSession();
  const [gym, setGym] = useState<GymDetail | null>(null);
  const [phase, setPhase] = useState<Phase>('review');
  const [error, setError] = useState<string | null>(null);
  const [devPayment, setDevPayment] = useState<CheckoutResponse | null>(null);

  useEffect(() => {
    fetchGym(slug).then(setGym).catch((e: unknown) => setError(e instanceof Error ? e.message : 'Something went wrong'));
  }, [slug]);
  const plan = gym?.plans.find((p) => p.id === planId);

  /** Polls until the payment is confirmed by the server (webhook), then opens the membership. */
  async function waitForConfirmation(reference: string) {
    setPhase('confirming');
    for (let i = 0; i < 30; i++) {
      const s = await membershipsApi.paymentStatus(reference).catch(() => null);
      if (s?.status === 'success' && s.membershipId) {
        void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
        router.replace({ pathname: '/membership/[id]', params: { id: s.membershipId, welcome: '1' } });
        return;
      }
      if (s?.status === 'failed') break;
      await new Promise((r) => setTimeout(r, 2000));
    }
    setPhase('failed');
    setError("We haven't received confirmation of your payment yet. If you were charged, your membership will appear in Me → My memberships shortly.");
  }

  async function pay() {
    if (!plan) return;
    setError(null);
    setPhase('starting');
    try {
      const checkout = await membershipsApi.checkout(plan.id);
      if (checkout.provider === 'dev') {
        setDevPayment(checkout);
        setPhase('awaiting');
        return;
      }
      setPhase('awaiting');
      await WebBrowser.openAuthSessionAsync(checkout.authorizationUrl!, 'bgym://payments/complete');
      await waitForConfirmation(checkout.reference);
    } catch (e) {
      setPhase('failed');
      setError(e instanceof Error ? e.message : 'Something went wrong');
    }
  }

  async function approveDevPayment() {
    if (!devPayment) return;
    setDevPayment(null);
    try {
      await membershipsApi.simulatePayment(devPayment.reference);
      await waitForConfirmation(devPayment.reference);
    } catch (e) {
      setPhase('failed');
      setError(e instanceof Error ? e.message : 'Something went wrong');
    }
  }

  const busy = phase === 'starting' || phase === 'awaiting' || phase === 'confirming';

  return (
    <Screen scroll edges={['top', 'bottom']} style={{ flexGrow: 1, gap: space.xl }}>
      <Header back title="Checkout" />

      {!gym && !error && <Skeleton height={220} radius={0} style={{ marginHorizontal: -space.lg, width: 'auto' }} />}
      {gym && plan && (
        <Animated.View entering={FadeIn.duration(300)} style={styles.bleed}>
          <GymCover uri={gym.coverUrl} height={220} name={gym.name} />
          <LinearGradient colors={['rgba(0,0,0,0)', 'rgba(0,0,0,0.8)']} locations={[0.2, 1]} style={[StyleSheet.absoluteFill, styles.onPhoto]}>
            <Text variant="title" style={{ color: colors.white }}>{gym.name}</Text>
            <Text style={{ color: colors.white }}>{plan.name} membership, {planPeriodLabel(plan.durationDays)}</Text>
          </LinearGradient>
        </Animated.View>
      )}

      <View>
        <Text variant="heading">How you’ll pay</Text>
        <View style={styles.method}>
          <DeviceMobileIcon size={26} color={colors.text} />
          <View style={{ flex: 1 }}>
            <Text variant="bodyBold">Mobile Money</Text>
            <Text variant="small" muted>MTN MoMo, Telecel Cash or AT Money. Approve the prompt on your phone.</Text>
          </View>
        </View>
        <View style={styles.method}>
          <CreditCardIcon size={26} color={colors.text} />
          <View style={{ flex: 1 }}>
            <Text variant="bodyBold">Debit or credit card</Text>
            <Text variant="small" muted>Visa, Mastercard and Verve</Text>
          </View>
        </View>
        <Text variant="small" muted style={{ marginTop: space.md }}>You’ll choose on Paystack’s secure payment page. BGYM never sees your card or MoMo PIN.</Text>
      </View>

      <View style={{ marginTop: 'auto', gap: space.sm }}>
        {phase === 'confirming' && (
          <Animated.View entering={FadeIn} style={styles.confirming}>
            <OrbitLoader size={36} />
            <Text variant="bodyBold">Confirming your payment…</Text>
          </Animated.View>
        )}
        {error && <Text variant="smallBold" style={{ color: phase === 'failed' ? colors.danger : colors.text }} accessibilityRole="alert">{error}</Text>}
        {plan && (
          <>
            <View style={styles.totalRow}>
              <View>
                <Text variant="heading">Total</Text>
                <Text variant="small" muted>You pay once. It won’t renew by itself.</Text>
              </View>
              <Text variant="display">{formatGhs(pesewas(plan.pricePesewas))}</Text>
            </View>
            <Button title={`Pay ${formatGhs(pesewas(plan.pricePesewas))}`} loading={busy} onPress={() => void pay()} />
          </>
        )}
        <View style={styles.secure}>
          <ShieldCheckIcon size={16} color={colors.success} weight="fill" />
          <Text variant="small" muted>Secured by Paystack</Text>
        </View>
      </View>

      <DevPaymentSheet
        checkout={devPayment}
        email={user?.email ?? ''}
        onApprove={() => void approveDevPayment()}
        onCancel={() => {
          setDevPayment(null);
          setPhase('review');
        }}
      />
    </Screen>
  );
}

const useStyles = themed((colors) => ({
  bleed: { marginHorizontal: -space.lg },
  onPhoto: { justifyContent: 'flex-end', padding: space.lg },
  method: { flexDirection: 'row', alignItems: 'center', gap: space.lg, paddingVertical: space.lg, borderBottomWidth: 1, borderBottomColor: colors.border },
  confirming: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  totalRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  secure: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 },
}));
