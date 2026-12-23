import { useEffect, useState } from 'react';
import { View } from 'react-native';
import Animated, { Easing, FadeIn, cancelAnimation, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { PASS_REFRESH_SECONDS } from '@bgym/shared';
import { OrbitLoader } from '@/components/motion/orbit-loader';
import { Text } from '@/components/ui/text';
import { membershipsApi } from '@/lib/api';
import { radii, space, themed, useColors } from '@/theme';
import { QrCode } from './qr-code';

/**
 * The member's check-in code. A new signed pass is fetched every 30 seconds (each is valid for 60),
 * so a screenshot stops working almost immediately. Nothing is fetched while `on` is false.
 */
function usePass(membershipId: string, on = true) {
  const [token, setToken] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tick, setTick] = useState(0);
  useEffect(() => {
    if (!on) return;
    let cancelled = false;
    membershipsApi
      .pass(membershipId)
      .then((p) => {
        if (cancelled) return;
        setToken(p.token);
        setError(null);
      })
      .catch((e: unknown) => {
        if (cancelled) return;
        setToken(null); // the old code is about to stop working
        setError(e instanceof Error ? e.message : 'Could not load your pass');
      });
    const timer = setTimeout(() => setTick((t) => t + 1), PASS_REFRESH_SECONDS * 1000);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [membershipId, on, tick]);
  return { token, error };
}

/** The full pass, with a bar that shows the time until the next code. */
export function LivePass({ membershipId, size = 220 }: { membershipId: string; size?: number }) {
  const colors = useColors();
  const styles = useStyles();
  const { token, error } = usePass(membershipId);
  const progress = useSharedValue(1);
  useEffect(() => {
    if (!token) return;
    progress.value = 1;
    progress.value = withTiming(0, { duration: PASS_REFRESH_SECONDS * 1000, easing: Easing.linear });
    return () => cancelAnimation(progress);
  }, [token, progress]);

  const bar = useAnimatedStyle(() => ({ width: `${progress.value * 100}%` }));

  return (
    <View style={styles.wrap}>
      <View style={[styles.qr, { width: size + 24, height: size + 24 }]}>
        {token ? (
          <Animated.View key={token} entering={FadeIn.duration(250)}>
            <QrCode value={token} size={size} />
          </Animated.View>
        ) : error ? (
          <Text variant="smallBold" style={{ color: colors.danger, textAlign: 'center' }}>{error}</Text>
        ) : (
          <OrbitLoader size={56} />
        )}
      </View>
      <View style={styles.track}>
        <Animated.View style={[styles.fill, bar]} />
      </View>
      <Text variant="small" muted style={{ textAlign: 'center' }}>The code changes every {PASS_REFRESH_SECONDS} seconds, so screenshots won’t work</Text>
    </View>
  );
}

/** Just the code, for the card on Me. */
export function SmallPass({ membershipId, size, on }: { membershipId: string; size: number; on: boolean }) {
  const styles = useStyles();
  const { token, error } = usePass(membershipId, on);
  return (
    <View style={[styles.small, { width: size, height: size }]}>
      {token ? <QrCode value={token} size={size - 12} /> : error ? <Text variant="small" style={{ color: '#5F6063', textAlign: 'center' }}>Tap to load your code</Text> : <OrbitLoader size={40} color="#121212" />}
    </View>
  );
}

const useStyles = themed((colors) => ({
  wrap: { alignItems: 'center', gap: space.sm },
  qr: { borderRadius: radii.lg, backgroundColor: colors.white, alignItems: 'center', justifyContent: 'center' },
  small: { borderRadius: radii.md, backgroundColor: colors.white, padding: 6, alignItems: 'center', justifyContent: 'center' },
  track: { width: 180, height: 4, borderRadius: 2, backgroundColor: colors.border, overflow: 'hidden' },
  fill: { height: '100%', backgroundColor: colors.flare },
}));
