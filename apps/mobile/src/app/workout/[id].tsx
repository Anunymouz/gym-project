import { useCallback, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { WORKOUT_GOALS, WORKOUT_LEVELS, type WorkoutDetail } from '@bgym/shared';
import { GlassButton } from '@/components/glass-button';
import { ArrowLeftIcon, LockSimpleIcon, PlayIcon, WifiSlashIcon } from '@/components/icons';
import { Skeleton } from '@/components/motion/skeleton';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { Text } from '@/components/ui/text';
import { stepSummary } from '@/components/workouts/step-summary';
import { workoutsApi } from '@/lib/api';
import { fonts, radii, space, themed, useColors } from '@/theme';

/** A workout: what it's for, the moves in order, and Start (or how to unlock it). */
export default function WorkoutScreen() {
  const colors = useColors();
  const styles = useStyles();
  const { id } = useLocalSearchParams<{ id: string }>();
  const insets = useSafeAreaInsets();
  const [w, setW] = useState<WorkoutDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(() => workoutsApi.detail(id).then(setW, (e: unknown) => setError(e instanceof Error ? e.message : 'Couldn’t load this workout.')), [id]);
  // Reload on focus so "done" counts are fresh after finishing it.
  useFocusEffect(useCallback(() => void load(), [load]));

  if (error) {
    return (
      <View style={[styles.screen, { paddingTop: insets.top + 60, padding: space.lg }]}>
        <EmptyState icon={<WifiSlashIcon size={28} color={colors.flare} weight="duotone" />} title="Workout not available" body={error} action={<Button title="Back" variant="dark" onPress={() => router.back()} />} />
      </View>
    );
  }

  return (
    <View style={styles.screen}>
      <ScrollView contentContainerStyle={{ paddingBottom: 150 }} showsVerticalScrollIndicator={false}>
        {w ? (
          <View style={styles.hero}>
            <Image source={w.coverUrl ? { uri: w.coverUrl } : undefined} style={StyleSheet.absoluteFill} contentFit="cover" transition={250} accessibilityIgnoresInvertColors />
            <LinearGradient colors={['rgba(0,0,0,0.25)', 'rgba(0,0,0,0.2)', 'rgba(0,0,0,0.92)']} locations={[0, 0.4, 1]} style={StyleSheet.absoluteFill} />
            <View style={styles.heroText}>
              <Text variant="small" style={{ color: colors.white }}>{WORKOUT_GOALS[w.goal]}</Text>
              <Text variant="display" style={{ color: colors.white }}>{w.title}</Text>
            </View>
          </View>
        ) : (
          <Skeleton height={340} radius={0} />
        )}

        <View style={styles.body}>
          {w ? (
            <>
              <Text variant="bodyBold">{WORKOUT_LEVELS[w.level]}, about {w.durationMin} min, {w.equipment.length ? w.equipment.join(', ').toLowerCase() : 'no equipment'}</Text>
              {w.description && <Text style={{ color: colors.text }}>{w.description}</Text>}
              {w.locked && (
                <View style={styles.locked}>
                  <LockSimpleIcon size={20} color={colors.flare} weight="bold" />
                  <Text style={{ flex: 1 }}>Join any gym on BGYM to unlock this workout, with step-by-step guidance and demos for every move.</Text>
                </View>
              )}
              <Text variant="heading" style={{ marginTop: space.sm }}>{w.steps.length} exercises</Text>
              <View>
                {w.steps.map((s, i) => {
                  const thumb = s.exercise.media?.thumbUrl ?? (s.exercise.media?.type !== 'video' ? s.exercise.media?.url : null);
                  return (
                    <Animated.View key={`${s.exercise.id}-${i}`} entering={FadeInDown.delay(60 + Math.min(i, 8) * 40).duration(340)} style={styles.step}>
                      {thumb ? (
                        <Image source={{ uri: thumb }} style={styles.thumb} contentFit="cover" transition={200} />
                      ) : (
                        <View style={[styles.thumb, styles.number]}><Text style={styles.numberText}>{i + 1}</Text></View>
                      )}
                      <View style={{ flex: 1, gap: 2 }}>
                        <Text variant="bodyBold" numberOfLines={1}>{s.exercise.name}</Text>
                        <Text variant="small" muted numberOfLines={1}>{stepSummary(s)}</Text>
                      </View>
                    </Animated.View>
                  );
                })}
              </View>
            </>
          ) : (
            [0, 1, 2, 3].map((i) => <Skeleton key={i} height={i === 0 ? 40 : 64} radius={radii.md} />)
          )}
        </View>
      </ScrollView>

      <View style={[styles.topBar, { top: insets.top + 8 }]} pointerEvents="box-none">
        <GlassButton label="Back" onPress={() => router.back()}><ArrowLeftIcon size={20} color={colors.text} /></GlassButton>
      </View>

      {w && (
        <View style={[styles.footer, { paddingBottom: insets.bottom + space.md }]}>
          {w.locked ? (
            <Button title="Find a gym to unlock" icon={<LockSimpleIcon size={18} color={colors.onFlare} weight="bold" />} onPress={() => router.navigate('/gyms')} />
          ) : (
            <Button title={w.doneCount ? 'Start again' : 'Start workout'} icon={<PlayIcon size={18} color={colors.onFlare} weight="fill" />} onPress={() => router.push({ pathname: '/workout/play/[id]', params: { id: w.id } })} />
          )}
          {w.doneCount > 0 && <Text variant="small" muted style={{ textAlign: 'center' }}>You’ve done this {w.doneCount === 1 ? 'once' : `${w.doneCount} times`}.</Text>}
        </View>
      )}
    </View>
  );
}

const useStyles = themed((colors) => ({
  screen: { flex: 1, backgroundColor: colors.background },
  hero: { height: 340, backgroundColor: colors.block, justifyContent: 'flex-end' },
  heroText: { padding: space.lg, gap: 4 },
  body: { padding: space.lg, gap: space.md },
  locked: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  step: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: space.md, borderBottomWidth: 1, borderBottomColor: colors.border },
  thumb: { width: 64, height: 64, borderRadius: radii.md, backgroundColor: colors.soft },
  number: { alignItems: 'center', justifyContent: 'center', backgroundColor: colors.soft },
  numberText: { fontFamily: fonts.heading, fontSize: 18, color: colors.text },
  topBar: { position: 'absolute', left: space.lg, right: space.lg, flexDirection: 'row' },
  footer: { position: 'absolute', left: 0, right: 0, bottom: 0, gap: 6, backgroundColor: colors.background, borderTopWidth: 1, borderTopColor: colors.border, paddingHorizontal: space.lg, paddingTop: space.md },
}));
