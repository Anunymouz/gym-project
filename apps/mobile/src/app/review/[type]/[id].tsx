import { useCallback, useEffect, useState } from 'react';
import { Alert, KeyboardAvoidingView, Platform, Pressable, TextInput, View } from 'react-native';
import * as Haptics from 'expo-haptics';
import { Image } from 'expo-image';
import { router, useLocalSearchParams } from 'expo-router';
import { MAX_REVIEW_LENGTH, STAR_LABELS, type MyReview, type ReviewTargetType } from '@bgym/shared';
import { CommunityRules } from '@/components/feed/community-rules';
import { Header } from '@/components/header';
import { StarIcon, WifiSlashIcon } from '@/components/icons';
import { Skeleton } from '@/components/motion/skeleton';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { Screen } from '@/components/ui/screen';
import { Text } from '@/components/ui/text';
import { ApiError, reviewsApi } from '@/lib/api';
import { fonts, radii, space, themed, useColors } from '@/theme';

const STARS = [1, 2, 3, 4, 5] as const;
const HINT: Record<ReviewTargetType, string> = {
  gym: 'Equipment, cleanliness, crowds, staff…',
  trainer: 'How they coach, what you’ve achieved, timekeeping…',
  product: 'Quality, size, how it’s holding up…',
};

/** Write, edit or delete your review of a gym, trainer or product. */
export default function WriteReview() {
  const colors = useColors();
  const styles = useStyles();
  const { type, id } = useLocalSearchParams<{ type: ReviewTargetType; id: string }>();
  const [mine, setMine] = useState<MyReview | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [rating, setRating] = useState(0);
  const [body, setBody] = useState('');
  const [saving, setSaving] = useState(false);
  const [needsRules, setNeedsRules] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(
    () =>
      reviewsApi.mine(type, id).then(
        (m) => {
          setMine(m);
          setRating(m.review?.rating ?? 0);
          setBody(m.review?.body ?? '');
          setLoadError(null);
        },
        (e: unknown) => setLoadError(e instanceof Error ? e.message : 'Something went wrong'),
      ),
    [type, id],
  );
  useEffect(() => {
    void load();
  }, [load]);

  const save = async () => {
    if (!rating) return;
    setSaving(true);
    setError(null);
    try {
      await reviewsApi.save(type, id, { rating, body: body.trim() });
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      router.back();
    } catch (e) {
      if (e instanceof ApiError && e.status === 403 && /community rules first/i.test(e.message)) setNeedsRules(true);
      else setError(e instanceof Error ? e.message : 'Couldn’t save. Try again.');
      setSaving(false);
    }
  };

  const remove = () =>
    Alert.alert('Delete your review?', undefined, [
      { text: 'Keep it', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: () => void reviewsApi.remove(type, id).then(() => router.back(), (e: unknown) => setError(e instanceof Error ? e.message : 'Couldn’t delete. Try again.')) },
    ]);

  if (needsRules) {
    return (
      <Screen scroll edges={['top', 'bottom']}>
        <Header back title="Before you review" />
        <CommunityRules intro="Reviews are public: anyone on BGYM can read them." onAccepted={() => { setNeedsRules(false); void save(); }} />
      </Screen>
    );
  }

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <Screen scroll edges={['top', 'bottom']} style={{ flexGrow: 1, gap: space.xl }}>
        <Header back title={mine?.review ? 'Edit your review' : 'Write a review'} />
        {loadError ? (
          <EmptyState icon={<WifiSlashIcon size={28} color={colors.flare} weight="duotone" />} title="Couldn’t load this" body={loadError} action={<View style={styles.wide}><Button title="Try again" variant="dark" onPress={() => void load()} /></View>} />
        ) : !mine ? (
          <Skeleton height={220} radius={radii.lg} />
        ) : !mine.canReview ? (
          <EmptyState icon={<StarIcon size={28} color={colors.flare} weight="duotone" />} title="You can’t review this" body={mine.reason ?? ''} action={<View style={styles.wide}><Button title="Back" variant="dark" onPress={() => router.back()} /></View>} />
        ) : (
          <>
            <View style={{ alignItems: 'center', gap: space.md }}>
              {mine.target.imageUrl && <Image source={{ uri: mine.target.imageUrl }} style={styles.photo} contentFit="cover" />}
              <Text variant="heading" style={{ textAlign: 'center' }}>How was {mine.target.name}?</Text>
              <View accessibilityRole="radiogroup" accessibilityLabel="Stars" style={{ flexDirection: 'row' }}>
                {STARS.map((n) => (
                  <Pressable key={n} accessibilityRole="radio" accessibilityState={{ checked: rating === n }} accessibilityLabel={`${n} ${n === 1 ? 'star' : 'stars'}: ${STAR_LABELS[n]}`} onPress={() => { void Haptics.selectionAsync(); setRating(n); }} style={styles.star}>
                    <StarIcon size={40} color={n <= rating ? colors.star : colors.outline} weight={n <= rating ? 'fill' : 'regular'} />
                  </Pressable>
                ))}
              </View>
              <Text variant="bodyBold" muted={!rating}>{rating ? STAR_LABELS[rating as (typeof STARS)[number]] : 'Tap to choose your stars'}</Text>
            </View>

            <View style={{ gap: space.sm }}>
              <Text variant="smallBold" nativeID="review-label">Your review <Text variant="small" muted>(optional)</Text></Text>
              <TextInput accessibilityLabelledBy="review-label" value={body} onChangeText={setBody} placeholder={HINT[type]} placeholderTextColor={colors.textMuted} multiline maxLength={MAX_REVIEW_LENGTH} textAlignVertical="top" style={styles.input} />
              <Text variant="small" muted>Everyone on BGYM can read it, with your first name, last initial and photo.</Text>
            </View>

            <View style={{ marginTop: 'auto', gap: space.sm }}>
              {error && <Text variant="smallBold" accessibilityRole="alert" style={{ color: colors.danger }}>{error}</Text>}
              <Button title={mine.review ? 'Save changes' : 'Post review'} disabled={!rating} loading={saving} onPress={() => void save()} />
              {mine.review && (
                <Pressable accessibilityRole="button" onPress={remove} style={styles.delete}><Text variant="bodyBold" style={{ color: colors.danger }}>Delete review</Text></Pressable>
              )}
            </View>
          </>
        )}
      </Screen>
    </KeyboardAvoidingView>
  );
}

const useStyles = themed((colors) => ({
  photo: { width: 84, height: 84, borderRadius: radii.lg, backgroundColor: colors.soft },
  star: { width: 52, height: 52, alignItems: 'center', justifyContent: 'center' },
  input: { minHeight: 140, borderRadius: radii.md, borderWidth: 1.5, borderColor: colors.border, backgroundColor: colors.surface, padding: 14, fontFamily: fonts.regular, fontSize: 16, lineHeight: 23, color: colors.text },
  delete: { alignSelf: 'center', minHeight: 44, justifyContent: 'center', paddingHorizontal: space.md },
  wide: { alignSelf: 'stretch', marginTop: space.sm },
}));
