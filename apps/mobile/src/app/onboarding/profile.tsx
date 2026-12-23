import { useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, TextInput, View } from 'react-native';
import { Redirect } from 'expo-router';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { FITNESS_GOALS, updateProfileSchema } from '@bgym/shared';
import { AvatarEditor } from '@/components/profile/avatar-editor';
import { NameFields } from '@/components/profile/name-fields';
import { Button } from '@/components/ui/button';
import { Screen } from '@/components/ui/screen';
import { Text } from '@/components/ui/text';
import { homeFor } from '@/lib/routes';
import { useSession } from '@/lib/session';
import { fonts, radii, space, themed, useColors } from '@/theme';

export default function ProfileStep() {
  const colors = useColors();
  const styles = useStyles();
  const { status, user, saveProfile } = useSession();
  const [name, setName] = useState({ firstName: user?.firstName ?? '', lastName: user?.lastName ?? '' });
  const [goal, setGoal] = useState<string | null>(user?.goal ?? null);
  const [phone, setPhone] = useState(user?.phone ?? '');
  const [errors, setErrors] = useState<{ firstName?: string; lastName?: string; phone?: string; form?: string }>({});
  const [saving, setSaving] = useState(false);

  if (status !== 'needsProfile') return <Redirect href={homeFor(status)} />;

  async function save() {
    const parsed = updateProfileSchema.safeParse({ ...name, goal, phone: phone.trim() });
    if (!parsed.success) {
      const next: typeof errors = {};
      for (const issue of parsed.error.issues) {
        const field = issue.path[0];
        const key = field === 'phone' || field === 'firstName' || field === 'lastName' ? field : 'form';
        next[key] ??= issue.message;
      }
      return setErrors(next);
    }
    setErrors({});
    setSaving(true);
    try {
      await saveProfile(parsed.data);
    } catch (e) {
      setErrors({ form: e instanceof Error ? e.message : 'Something went wrong' });
      setSaving(false);
    }
  }

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <Screen scroll edges={['top', 'bottom']} style={{ flexGrow: 1, gap: space.xl }}>
        <Animated.View entering={FadeInDown.duration(450)} style={styles.head}>
          <AvatarEditor size={88} firstName={name.firstName} lastName={name.lastName} onError={(m) => setErrors((e) => ({ ...e, form: m ?? undefined }))} />
          <Text variant="display" accessibilityRole="header">What’s your name?</Text>
          <Text muted>Your gyms, trainers and the community will see it. You can add a photo too.</Text>
        </Animated.View>

        <Animated.View entering={FadeInDown.delay(80).duration(450)}>
          <NameFields firstName={name.firstName} lastName={name.lastName} onChange={(n) => { setErrors((e) => ({ ...e, ...(n.firstName !== name.firstName && { firstName: undefined }), ...(n.lastName !== name.lastName && { lastName: undefined }) })); setName(n); }} errors={errors} autoFocus />
        </Animated.View>

        <Animated.View entering={FadeInDown.delay(160).duration(450)} style={{ gap: space.sm }}>
          <Text variant="heading">What’s your main goal? <Text variant="small" muted>(optional)</Text></Text>
          <View style={styles.goals} accessibilityRole="radiogroup">
            {FITNESS_GOALS.map((g) => (
              <GoalChip key={g.id} label={g.label} selected={goal === g.id} onPress={() => setGoal(goal === g.id ? null : g.id)} />
            ))}
          </View>
        </Animated.View>

        <Animated.View entering={FadeInDown.delay(240).duration(450)} style={{ gap: space.sm }}>
          <Text variant="smallBold" nativeID="phone-label">Mobile Money number <Text variant="small" muted>(optional)</Text></Text>
          <View style={[styles.phoneRow, errors.phone && styles.inputError]}>
            <TextInput
              accessibilityLabelledBy="phone-label"
              value={phone}
              onChangeText={setPhone}
              placeholder="024 123 4567"
              placeholderTextColor={colors.textMuted}
              keyboardType="phone-pad"
              autoComplete="tel"
              textContentType="telephoneNumber"
              maxLength={16}
              style={styles.phoneInput}
            />
          </View>
          {errors.phone ? (
            <Text variant="smallBold" style={styles.error}>{errors.phone}</Text>
          ) : (
            <Text variant="small" muted>Makes MoMo checkout and store delivery faster. Never shown to gyms.</Text>
          )}
        </Animated.View>

        <View style={{ marginTop: 'auto', gap: space.sm }}>
          {errors.form && <Text variant="smallBold" style={styles.error}>{errors.form}</Text>}
          <Button title="Continue" loading={saving} onPress={() => void save()} />
        </View>
      </Screen>
    </KeyboardAvoidingView>
  );
}

function GoalChip({ label, selected, onPress }: { label: string; selected: boolean; onPress: () => void }) {
  const colors = useColors();
  const styles = useStyles();
  return (
    <Pressable accessibilityRole="radio" accessibilityState={{ checked: selected }} onPress={onPress} style={[styles.goal, selected && styles.goalOn]}>
      <Text variant="bodyBold" style={selected && { color: colors.onInk }}>{label}</Text>
    </Pressable>
  );
}

const useStyles = themed((colors) => ({
  head: { gap: space.sm, marginTop: space.md, alignItems: 'flex-start' },
  inputError: { borderColor: colors.danger },
  error: { color: colors.danger },
  goals: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  goal: { minHeight: 46, justifyContent: 'center', paddingHorizontal: 16, borderRadius: radii.md, borderWidth: 1.5, borderColor: colors.outline },
  goalOn: { backgroundColor: colors.ink, borderColor: colors.ink },
  phoneRow: { height: 52, borderRadius: radii.md, borderWidth: 1.5, borderColor: colors.soft, backgroundColor: colors.soft, flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 14 },
  phoneInput: { flex: 1, height: '100%', fontFamily: fonts.medium, fontSize: 16, color: colors.text },
}));
