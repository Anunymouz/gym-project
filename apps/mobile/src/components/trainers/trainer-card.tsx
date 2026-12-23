import { Pressable, StyleSheet, View } from 'react-native';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import { formatGhs, pesewas, type TrainerCard as Card } from '@bgym/shared';
import { RatingBadge, ratingLabel } from '@/components/reviews/stars';
import { Text } from '@/components/ui/text';
import { radii, space, themed, useColors } from '@/theme';

const price = (t: Card) => formatGhs(pesewas(t.fromPesewas));
const labelFor = (t: Card) => `${t.name}, trainer at ${t.gym.name}, from ${price(t)} a session${t.rating ? `. ${ratingLabel(t.rating)}` : ''}`;
const open = (t: Card) => router.push({ pathname: '/trainer/[id]', params: { id: t.id } });

/** A tall photo with the trainer's name on it, for the trainers at your gym. */
export function TrainerPortrait({ trainer: t, width }: { trainer: Card; width: number }) {
  const colors = useColors();
  const styles = useStyles();
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={labelFor(t)} onPress={() => open(t)} style={({ pressed }) => [styles.portrait, { width, height: width * 1.28 }, pressed && { opacity: 0.92 }]}>
      <Image source={t.photoUrl ? { uri: t.photoUrl } : undefined} style={StyleSheet.absoluteFill} contentFit="cover" transition={200} />
      <LinearGradient colors={['rgba(0,0,0,0)', 'rgba(0,0,0,0.85)']} locations={[0.45, 1]} style={StyleSheet.absoluteFill} />
      <Text variant="title" style={{ color: colors.white }} numberOfLines={2}>{t.name}</Text>
      <Text variant="small" style={{ color: colors.white }} numberOfLines={1}>{t.specialties.slice(0, 3).join(', ')}</Text>
      <View style={styles.portraitFoot}>
        <Text variant="small" style={{ color: colors.white, flex: 1 }}>from <Text variant="heading" style={{ color: colors.white }}>{price(t)}</Text></Text>
        <RatingBadge rating={t.rating} onDark />
      </View>
    </Pressable>
  );
}

/** A trainer in a list: photo, name, gym, what they coach and the lowest price per session. */
export function TrainerRow({ trainer: t, showGym = true }: { trainer: Card; showGym?: boolean }) {
  const styles = useStyles();
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={labelFor(t)} onPress={() => open(t)} style={({ pressed }) => [styles.row, pressed && { opacity: 0.7 }]}>
      <Image source={t.photoUrl ? { uri: t.photoUrl } : undefined} style={styles.photo} contentFit="cover" transition={200} />
      <View style={{ flex: 1, gap: 2 }}>
        <Text variant="heading" numberOfLines={2}>{t.name}</Text>
        {showGym && <Text variant="small" muted numberOfLines={1}>{t.gym.name}</Text>}
        <Text variant="small" numberOfLines={2}>{t.specialties.slice(0, 3).join(', ')}</Text>
        <View style={styles.rowFoot}>
          <Text variant="small" muted>from <Text variant="bodyBold">{price(t)}</Text></Text>
          <RatingBadge rating={t.rating} />
        </View>
      </View>
    </Pressable>
  );
}

const useStyles = themed((colors) => ({
  portrait: { borderRadius: radii.lg, overflow: 'hidden', backgroundColor: colors.block, justifyContent: 'flex-end', padding: space.lg },
  portraitFoot: { flexDirection: 'row', alignItems: 'center', gap: space.sm, marginTop: space.sm },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.lg },
  photo: { width: 104, height: 128, borderRadius: radii.md, backgroundColor: colors.soft },
  rowFoot: { flexDirection: 'row', alignItems: 'center', gap: space.md, marginTop: 4 },
}));
