import { Pressable, StyleSheet, View } from 'react-native';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import { WORKOUT_LEVELS, type WorkoutCard as Card } from '@bgym/shared';
import { CheckCircleIcon, LockSimpleIcon, PlayIcon } from '@/components/icons';
import { Text } from '@/components/ui/text';
import { radii, space, themed, useColors } from '@/theme';

const labelFor = (w: Card) => `${w.title}, ${WORKOUT_LEVELS[w.level]}, about ${w.durationMin} minutes, ${w.exerciseCount} exercises${w.locked ? ', locked' : w.isFree ? ', free' : ''}`;
const open = (w: Card) => router.push({ pathname: '/workout/[id]', params: { id: w.id } });

/** The workout to do next, from edge to edge. */
export function WorkoutHero({ workout: w }: { workout: Card }) {
  const colors = useColors();
  const styles = useStyles();
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={labelFor(w)} onPress={() => open(w)} style={({ pressed }) => [styles.hero, pressed && { opacity: 0.92 }]}>
      <Image source={w.coverUrl ? { uri: w.coverUrl } : undefined} style={StyleSheet.absoluteFill} contentFit="cover" transition={250} accessibilityIgnoresInvertColors />
      <LinearGradient colors={['rgba(0,0,0,0)', 'rgba(0,0,0,0.8)']} locations={[0.35, 1]} style={StyleSheet.absoluteFill} />
      <View style={{ flex: 1 }}>
        <Text variant="display" style={{ color: colors.white }} numberOfLines={2}>{w.title}</Text>
        <Text style={{ color: colors.white }}>{WORKOUT_LEVELS[w.level]}, {w.durationMin} min, {w.exerciseCount} exercises</Text>
      </View>
      <View style={styles.play}><PlayIcon size={24} color={colors.onFlare} weight="fill" /></View>
    </Pressable>
  );
}

/** A workout in the library: small photo, name, level, length and whether it's free or locked. */
export function WorkoutRow({ workout: w }: { workout: Card }) {
  const colors = useColors();
  const styles = useStyles();
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={labelFor(w)} onPress={() => open(w)} style={({ pressed }) => [styles.row, pressed && { opacity: 0.7 }]}>
      <Image source={w.coverUrl ? { uri: w.coverUrl } : undefined} style={styles.thumb} contentFit="cover" transition={250} accessibilityIgnoresInvertColors />
      <View style={{ flex: 1 }}>
        <Text variant="heading" numberOfLines={2}>{w.title}</Text>
        <Text variant="small" muted>{WORKOUT_LEVELS[w.level]}, {w.durationMin} min</Text>
        {w.doneCount > 0 && (
          <View style={styles.done}>
            <CheckCircleIcon size={14} color={colors.success} weight="fill" />
            <Text variant="small" style={{ color: colors.success }}>Done {w.doneCount} {w.doneCount === 1 ? 'time' : 'times'}</Text>
          </View>
        )}
      </View>
      {w.locked ? <LockSimpleIcon size={20} color={colors.textMuted} /> : w.isFree ? <Text variant="smallBold">Free</Text> : null}
    </Pressable>
  );
}

const useStyles = themed((colors) => ({
  hero: { height: 230, flexDirection: 'row', alignItems: 'flex-end', gap: space.md, padding: space.lg, backgroundColor: colors.block },
  play: { width: 56, height: 56, borderRadius: 28, backgroundColor: colors.flare, alignItems: 'center', justifyContent: 'center' },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.lg },
  thumb: { width: 88, height: 74, borderRadius: radii.sm, backgroundColor: colors.soft },
  done: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 2 },
}));
