import { View } from 'react-native';
import type { Rating } from '@bgym/shared';
import { StarIcon } from '@/components/icons';
import { Text } from '@/components/ui/text';
import { useColors } from '@/theme';

export const ratingLabel = (r: Rating) => `Rated ${r.average} out of 5 from ${r.count} ${r.count === 1 ? 'review' : 'reviews'}`;

/** ★ 4.7 (12), for cards and page headers. Nothing until there's a first review. */
export function RatingBadge({ rating, words, onDark }: { rating: Rating | null; words?: boolean; /** On a photo. */ onDark?: boolean }) {
  const colors = useColors();
  if (!rating) return null;
  return (
    <View accessible accessibilityLabel={ratingLabel(rating)} style={{ flexDirection: 'row', alignItems: 'center', gap: 3 }}>
      <StarIcon size={14} color={colors.star} weight="fill" />
      <Text variant="smallBold" style={onDark && { color: colors.white }}>{rating.average.toFixed(1)}</Text>
      <Text variant="small" muted style={onDark && { color: colors.onDarkMuted }}>{words ? `· ${rating.count} ${rating.count === 1 ? 'review' : 'reviews'}` : `(${rating.count})`}</Text>
    </View>
  );
}

/** Five stars, `value` of them filled. */
export function Stars({ value, size = 15 }: { value: number; size?: number }) {
  const colors = useColors();
  return (
    <View accessible accessibilityLabel={`${value} out of 5 stars`} style={{ flexDirection: 'row', gap: 1 }}>
      {[1, 2, 3, 4, 5].map((n) => (
        <StarIcon key={n} size={size} color={n <= Math.round(value) ? colors.star : colors.outline} weight={n <= Math.round(value) ? 'fill' : 'regular'} />
      ))}
    </View>
  );
}
