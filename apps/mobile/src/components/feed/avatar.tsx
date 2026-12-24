import { View } from 'react-native';
import { Image } from 'expo-image';
import type { ContentAuthor } from '@bgym/shared';
import { Text } from '@/components/ui/text';
import { fonts, plateFor, themed, useColors } from '@/theme';

const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join('') || 'B';

/** A gym's cover or a member's photo (or initials), optionally with a story ring. */
export function Avatar({
  author,
  gym,
  size = 40,
  ring,
}: {
  author: ContentAuthor;
  /** Needed for a gym's own posts and stories. */
  gym?: { name: string; coverUrl: string | null } | null;
  size?: number;
  /** "new" = unseen story (orange ring), "seen" = thin grey ring. */
  ring?: 'new' | 'seen';
}) {
  const colors = useColors();
  const styles = useStyles();
  const uri = author.kind === 'gym' ? gym?.coverUrl : author.avatarUrl;
  const name = author.kind === 'gym' ? (gym?.name ?? 'Gym') : author.name;
  const plate = plateFor(author.kind === 'gym' ? name : author.id);
  const inner = (
    <View style={[styles.inner, { width: size, height: size, borderRadius: size / 2 }, !uri && { backgroundColor: plate.bg }]}>
      {uri ? (
        <Image source={{ uri }} style={{ width: size, height: size }} contentFit="cover" />
      ) : (
        <Text maxFontSizeMultiplier={1} style={{ color: plate.fg, fontSize: size * 0.42, lineHeight: size * 0.52, fontFamily: fonts.heading }}>{initials(name)}</Text>
      )}
    </View>
  );
  if (!ring) return inner;
  const outer = size + 10;
  return (
    <View style={{ width: outer, height: outer, borderRadius: outer / 2, borderWidth: ring === 'new' ? 2.5 : 1.5, borderColor: ring === 'new' ? colors.flare : colors.outline, alignItems: 'center', justifyContent: 'center' }}>
      {inner}
    </View>
  );
}

const useStyles = themed((colors) => ({
  inner: { overflow: 'hidden', backgroundColor: colors.block, alignItems: 'center', justifyContent: 'center' },
}));
