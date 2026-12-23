import { useState } from 'react';
import { Alert, KeyboardAvoidingView, Platform, TextInput, View } from 'react-native';
import { router } from 'expo-router';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { emailSchema } from '@bgym/shared';
import { Mark } from '@/components/brand/mark';
import { AppleMark, GoogleMark } from '@/components/brand/social-marks';
import { EnvelopeSimpleIcon } from '@/components/icons';
import { Button } from '@/components/ui/button';
import { Screen } from '@/components/ui/screen';
import { Text } from '@/components/ui/text';
import { useSession } from '@/lib/session';
import { fonts, radii, space, themed, useColors } from '@/theme';

export default function SignIn() {
  const colors = useColors();
  const styles = useStyles();
  const { startEmailSignIn } = useSession();
  const [email, setEmail] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);

  const comingSoon = (provider: string) =>
    Alert.alert(`${provider} sign-in`, `${provider} sign-in is connected in Phase 1. Use email for this preview.`);

  async function continueWithEmail() {
    const parsed = emailSchema.safeParse(email);
    if (!parsed.success) return setError(parsed.error.issues[0]?.message ?? 'Enter a valid email address');
    setError(null);
    setSending(true);
    try {
      await startEmailSignIn(parsed.data);
      router.push('/verify');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Something went wrong. Please try again.');
    } finally {
      setSending(false);
    }
  }

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <Screen scroll edges={['top', 'bottom']} style={styles.content}>
        <Animated.View entering={FadeInDown.duration(500)} style={styles.header}>
          <Mark width={112} />
          <Text variant="title" style={styles.center}>Welcome to BGYM</Text>
          <Text muted style={styles.center}>Sign in or create your account</Text>
        </Animated.View>

        <Animated.View entering={FadeInDown.delay(120).duration(450)} style={{ gap: space.md }}>
          <Button title="Continue with Apple" variant="black" icon={<AppleMark size={18} />} onPress={() => comingSoon('Apple')} />
          <Button title="Continue with Google" variant="secondary" icon={<GoogleMark size={19} />} onPress={() => comingSoon('Google')} />
        </Animated.View>

        <View style={styles.divider} accessibilityElementsHidden>
          <View style={styles.rule} />
          <Text variant="small" muted>or</Text>
          <View style={styles.rule} />
        </View>

        <View style={{ gap: space.sm }}>
          <Text variant="smallBold" nativeID="email-label">Email</Text>
          <View style={[styles.field, error && { borderColor: colors.danger }]}>
            <EnvelopeSimpleIcon size={20} color={colors.textMuted} />
            <TextInput
              accessibilityLabelledBy="email-label"
              value={email}
              onChangeText={setEmail}
              onSubmitEditing={() => void continueWithEmail()}
              placeholder="you@example.com"
              placeholderTextColor={colors.textMuted}
              autoCapitalize="none"
              autoCorrect={false}
              autoComplete="email"
              keyboardType="email-address"
              textContentType="emailAddress"
              returnKeyType="send"
              style={styles.input}
            />
          </View>
          {error && <Text variant="smallBold" style={{ color: colors.danger }} accessibilityLiveRegion="polite">{error}</Text>}
        </View>
        <Button title="Continue with email" loading={sending} onPress={() => void continueWithEmail()} />

        <Text variant="small" muted style={[styles.center, { marginTop: 'auto' }]}>
          By continuing you agree to the Terms and Privacy Policy.
        </Text>
      </Screen>
    </KeyboardAvoidingView>
  );
}

const useStyles = themed((colors) => ({
  content: { flexGrow: 1, gap: space.md, paddingTop: space.xl },
  header: { alignItems: 'center', gap: space.sm, marginBottom: space.md },
  center: { textAlign: 'center' },
  divider: { flexDirection: 'row', alignItems: 'center', gap: space.md, marginVertical: space.xs },
  rule: { flex: 1, height: 1, backgroundColor: colors.border },
  field: { height: 52, borderRadius: radii.md, borderWidth: 1.5, borderColor: colors.border, backgroundColor: colors.surface, flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 14 },
  input: { flex: 1, height: '100%', fontFamily: fonts.medium, fontSize: 16, color: colors.text },
}));
