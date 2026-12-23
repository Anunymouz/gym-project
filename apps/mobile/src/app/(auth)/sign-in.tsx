import { useCallback, useState } from 'react';
import { Alert, KeyboardAvoidingView, Platform, ScrollView, StyleSheet, TextInput, useWindowDimensions, View } from 'react-native';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { router, useFocusEffect } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import Animated, { useAnimatedStyle, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { brand, emailSchema } from '@bgym/shared';
import { AppleMark, GoogleMark } from '@/components/brand/social-marks';
import { Wordmark } from '@/components/brand/wordmark';
import { Button } from '@/components/ui/button';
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
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  // The photo makes room for the keyboard, so the email and its button stay in view.
  const [typing, setTyping] = useState(false);
  const photoHeight = typing ? insets.top + 110 : Math.min(height * 0.46, 420);
  const photoStyle = useAnimatedStyle(() => ({ height: withTiming(photoHeight, { duration: 250 }) }));
  // Light status bar over the photo; not on the next screen, while this one waits behind it.
  const [focused, setFocused] = useState(true);
  useFocusEffect(useCallback(() => { setFocused(true); return () => setFocused(false); }, []));

  const comingSoon = (provider: string) =>
    Alert.alert(`${provider} sign-in`, `${provider} sign-in is coming soon. Use your email for now.`);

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
    <KeyboardAvoidingView style={styles.root} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      {focused && <StatusBar style="light" />}
      <ScrollView contentContainerStyle={styles.page} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false} bounces={false}>
        <Animated.View style={[styles.photo, photoStyle]}>
          <Image source={require('@/assets/images/photos/feed.jpg')} style={StyleSheet.absoluteFill} contentFit="cover" contentPosition="top" accessibilityIgnoresInvertColors />
          <LinearGradient colors={['rgba(0,0,0,0.35)', 'rgba(0,0,0,0)', 'rgba(0,0,0,0.85)']} locations={[0, 0.35, 1]} style={StyleSheet.absoluteFill} />
          <View style={[styles.logo, { top: insets.top + space.md }]}><Wordmark height={26} onDark /></View>
          {!typing && <Text variant="display" accessibilityRole="header" style={{ color: colors.white }}>{brand.tagline}</Text>}
        </Animated.View>

        <View style={[styles.form, { paddingBottom: insets.bottom + space.lg }]}>
          <Text variant="heading" nativeID="email-label">Sign in or create your account</Text>
          <TextInput
            accessibilityLabelledBy="email-label"
            accessibilityLabel="Your email"
            value={email}
            onChangeText={(v) => { setEmail(v); setError(null); }}
            onFocus={() => setTyping(true)}
            onBlur={() => setTyping(false)}
            onSubmitEditing={() => void continueWithEmail()}
            placeholder="Your email"
            placeholderTextColor={colors.textMuted}
            autoCapitalize="none"
            autoCorrect={false}
            autoComplete="email"
            keyboardType="email-address"
            textContentType="emailAddress"
            returnKeyType="send"
            style={[styles.input, error && { borderColor: colors.danger }]}
          />
          {error && <Text variant="smallBold" style={{ color: colors.danger }} accessibilityLiveRegion="polite">{error}</Text>}
          <Button title="Continue" loading={sending} onPress={() => void continueWithEmail()} />

          <Text variant="small" muted style={styles.center}>or</Text>

          <Button title="Continue with Apple" variant="dark" icon={<AppleMark size={18} color={colors.onInk} />} onPress={() => comingSoon('Apple')} />
          <Button title="Continue with Google" variant="secondary" icon={<GoogleMark size={19} />} onPress={() => comingSoon('Google')} />

          <Text variant="small" muted style={[styles.center, { marginTop: 'auto', paddingTop: space.sm }]}>
            By continuing you agree to the Terms and Privacy Policy.
          </Text>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const useStyles = themed((colors) => ({
  root: { flex: 1, backgroundColor: colors.background },
  page: { flexGrow: 1 },
  photo: { backgroundColor: colors.block, justifyContent: 'flex-end', padding: space.lg, overflow: 'hidden' },
  logo: { position: 'absolute', left: space.lg },
  form: { flex: 1, padding: space.lg, gap: space.md },
  center: { textAlign: 'center' },
  input: { height: 52, borderRadius: radii.md, borderWidth: 1.5, borderColor: colors.soft, backgroundColor: colors.soft, paddingHorizontal: space.lg, fontFamily: fonts.medium, fontSize: 16, color: colors.text },
}));
