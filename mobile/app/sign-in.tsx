import { useState } from 'react';
import {
  ActivityIndicator,
  Image,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Redirect, useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';

import { FadeSlideIn, HeroGlowBackdrop, ScalePressable } from '@/components/ui/Motion';
import { ThemeTogglePill } from '@/components/ui/ThemeTogglePill';
import { cardShadow, radii } from '@/constants/theme';
import { useAuth } from '@/contexts/AuthContext';
import { useTheme } from '@/contexts/ThemeContext';

export default function SignInScreen() {
  const router = useRouter();
  const { session, isLoading, signIn, signUp } = useAuth();
  const { colors, isDark } = useTheme();
  const [isCreatingAccount, setIsCreatingAccount] = useState(false);
  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [focusedField, setFocusedField] = useState<'name' | 'email' | 'password' | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  if (!isLoading && session) return <Redirect href="/(tabs)" />;

  async function submit() {
    setError('');
    setNotice('');
    if (!email.trim() || !password) return setError('Enter your email and password to continue.');
    if (isCreatingAccount && !displayName.trim()) return setError('Add your name to create an account.');
    setBusy(true);
    try {
      if (isCreatingAccount) {
        const hasSession = await signUp(displayName, email.trim(), password);
        if (hasSession) router.replace('/(tabs)');
        else {
          setIsCreatingAccount(false);
          setNotice('Check your email for a confirmation link, then sign in here.');
        }
      } else {
        await signIn(email.trim(), password);
        router.replace('/(tabs)');
      }
    } catch (submitError) {
      setError(submitError instanceof Error ? submitError.message : 'Could not complete sign in.');
    } finally {
      setBusy(false);
    }
  }

  const inputStyle = (name: 'name' | 'email' | 'password') => [
    styles.input,
    {
      backgroundColor: colors.inputBg,
      borderColor: focusedField === name ? colors.primary : colors.line,
      color: colors.ink,
    },
  ];

  return (
    <SafeAreaView edges={['top', 'bottom']} style={[styles.safeArea, { backgroundColor: colors.background }]}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.flex}>
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <FadeSlideIn delay={0}>
            <View style={styles.topRow}>
              <View style={styles.brandRow}>
                <Image
                  accessibilityLabel="Sahayak logo"
                  source={require('@/assets/images/icon.png')}
                  style={[styles.brandLogo, { borderColor: colors.primaryBorder }]}
                />
                <Text style={[styles.brandName, { color: colors.ink }]}>SAHAYAK</Text>
              </View>
              <ThemeTogglePill />
            </View>
          </FadeSlideIn>

          <FadeSlideIn delay={60}>
            <View
              style={[
                styles.heroBanner,
                { backgroundColor: colors.heroBg, borderColor: colors.heroBorder },
                cardShadow(colors, isDark),
              ]}
            >
              <HeroGlowBackdrop />
              <View style={[styles.pillBadge, { backgroundColor: colors.heroSurface }]}>
                <Text style={[styles.pillBadgeText, { color: colors.heroSubtext }]}>
                  PERSONAL SCHOLARSHIP COPILOT
                </Text>
              </View>
              <Text style={[styles.title, { color: colors.heroText }]}>
                Make the next step{'\n'}crystal clear.
              </Text>
              <Text style={[styles.subtitle, { color: colors.heroSubtext }]}>
                Discover matched scholarships, get live portal guidance, and track documents cleanly in one private workspace.
              </Text>
            </View>
          </FadeSlideIn>

          <FadeSlideIn delay={130}>
            <View
              style={[
                styles.formCard,
                { backgroundColor: colors.surface, borderColor: colors.line },
                cardShadow(colors, isDark),
              ]}
            >
              <View style={[styles.modeSwitch, { backgroundColor: colors.surfaceMuted, borderColor: colors.line }]}>
                <ScalePressable
                  containerStyle={styles.modeFlex}
                  onPress={() => { setError(''); setNotice(''); setIsCreatingAccount(false); }}
                  style={[styles.modeOption, !isCreatingAccount && { backgroundColor: colors.surface }]}
                >
                  <Text style={[styles.modeText, { color: !isCreatingAccount ? colors.ink : colors.muted }]}>
                    Sign in
                  </Text>
                </ScalePressable>
                <ScalePressable
                  containerStyle={styles.modeFlex}
                  onPress={() => { setError(''); setNotice(''); setIsCreatingAccount(true); }}
                  style={[styles.modeOption, isCreatingAccount && { backgroundColor: colors.surface }]}
                >
                  <Text style={[styles.modeText, { color: isCreatingAccount ? colors.ink : colors.muted }]}>
                    Create account
                  </Text>
                </ScalePressable>
              </View>

              <Text style={[styles.formTitle, { color: colors.ink }]}>
                {isCreatingAccount ? 'Start your workspace' : 'Welcome back'}
              </Text>
              <Text style={[styles.formSubtitle, { color: colors.muted }]}>
                {isCreatingAccount
                  ? 'Save your profile, cases, and verified portal plans privately.'
                  : 'Sign in to resume your scholarship search and cases.'}
              </Text>

              {isCreatingAccount ? (
                <View style={styles.fieldGroup}>
                  <Text style={[styles.fieldLabel, { color: colors.inkSecondary }]}>Full name</Text>
                  <TextInput
                    autoCapitalize="words"
                    autoComplete="name"
                    onBlur={() => setFocusedField(null)}
                    onChangeText={setDisplayName}
                    onFocus={() => setFocusedField('name')}
                    placeholder="Your name"
                    placeholderTextColor={colors.muted}
                    style={inputStyle('name')}
                    value={displayName}
                  />
                </View>
              ) : null}

              <View style={styles.fieldGroup}>
                <Text style={[styles.fieldLabel, { color: colors.inkSecondary }]}>Email</Text>
                <TextInput
                  autoCapitalize="none"
                  autoComplete="email"
                  autoCorrect={false}
                  keyboardType="email-address"
                  onBlur={() => setFocusedField(null)}
                  onChangeText={setEmail}
                  onFocus={() => setFocusedField('email')}
                  placeholder="student@example.com"
                  placeholderTextColor={colors.muted}
                  style={inputStyle('email')}
                  value={email}
                />
              </View>

              <View style={styles.fieldGroup}>
                <Text style={[styles.fieldLabel, { color: colors.inkSecondary }]}>Password</Text>
                <View
                  style={[
                    styles.passwordWrap,
                    {
                      backgroundColor: colors.inputBg,
                      borderColor: focusedField === 'password' ? colors.primary : colors.line,
                    },
                  ]}
                >
                  <TextInput
                    autoCapitalize="none"
                    autoComplete={isCreatingAccount ? 'new-password' : 'password'}
                    onBlur={() => setFocusedField(null)}
                    onChangeText={setPassword}
                    onFocus={() => setFocusedField('password')}
                    placeholder="Enter password"
                    placeholderTextColor={colors.muted}
                    secureTextEntry={!showPassword}
                    style={[styles.passwordInput, { color: colors.ink }]}
                    value={password}
                  />
                  <Pressable onPress={() => setShowPassword((prev) => !prev)} style={styles.showBtn}>
                    <Text style={[styles.showBtnText, { color: colors.primary }]}>
                      {showPassword ? 'Hide' : 'Show'}
                    </Text>
                  </Pressable>
                </View>
              </View>

              {error ? (
                <View style={[styles.alertBox, { backgroundColor: colors.dangerSoft, borderColor: colors.dangerBorder }]}>
                  <Text accessibilityRole="alert" style={[styles.error, { color: colors.danger }]}>{error}</Text>
                </View>
              ) : null}
              {notice ? (
                <View style={[styles.alertBox, { backgroundColor: colors.primarySoft, borderColor: colors.primaryBorder }]}>
                  <Text style={[styles.notice, { color: colors.primary }]}>{notice}</Text>
                </View>
              ) : null}

              <ScalePressable
                disabled={busy || isLoading}
                onPress={submit}
                style={[styles.primaryButton, { backgroundColor: colors.primary }]}
              >
                {busy ? (
                  <ActivityIndicator color={colors.onPrimary} />
                ) : (
                  <Text style={[styles.primaryButtonText, { color: colors.onPrimary }]}>
                    {isCreatingAccount ? 'Create private account →' : 'Sign in to Sahayak →'}
                  </Text>
                )}
              </ScalePressable>
            </View>
          </FadeSlideIn>

          <FadeSlideIn delay={200}>
            <View style={[styles.privacyNote, { backgroundColor: colors.surfaceMuted, borderColor: colors.line }]}>
              <Text style={[styles.privacyIcon, { color: colors.primary }]}>✳</Text>
              <Text style={[styles.privacyText, { color: colors.muted }]}>
                Your profile and case timeline remain private under row-level security. Sahayak clearly separates confirmed rules from leads needing review.
              </Text>
            </View>
          </FadeSlideIn>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1 },
  flex: { flex: 1 },
  content: { flexGrow: 1, paddingHorizontal: 20, paddingTop: 14, paddingBottom: 32 },
  topRow: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between', marginBottom: 18 },
  brandRow: { alignItems: 'center', flexDirection: 'row', gap: 10 },
  brandLogo: { borderRadius: 12, borderWidth: 1, height: 36, width: 36 },
  brandName: { fontSize: 12, fontWeight: '800', letterSpacing: 1.8 },
  heroBanner: {
    borderRadius: 26,
    borderWidth: 1,
    marginBottom: 18,
    overflow: 'hidden',
    padding: 22,
    position: 'relative',
  },
  pillBadge: { alignSelf: 'flex-start', borderRadius: radii.pill, paddingHorizontal: 10, paddingVertical: 5 },
  pillBadgeText: { fontSize: 9, fontWeight: '800', letterSpacing: 1.1 },
  title: { fontSize: 31, fontWeight: '800', letterSpacing: -0.6, lineHeight: 37, marginTop: 16 },
  subtitle: { fontSize: 13, lineHeight: 20, marginTop: 9 },
  formCard: { borderRadius: radii.card, borderWidth: 1, padding: 18 },
  modeSwitch: { borderRadius: 12, borderWidth: 1, flexDirection: 'row', gap: 4, marginBottom: 18, padding: 4 },
  modeFlex: { flex: 1 },
  modeOption: { alignItems: 'center', borderRadius: 9, paddingVertical: 9 },
  modeText: { fontSize: 12, fontWeight: '800' },
  formTitle: { fontSize: 20, fontWeight: '800' },
  formSubtitle: { fontSize: 12, lineHeight: 18, marginBottom: 14, marginTop: 4 },
  fieldGroup: { marginTop: 11 },
  fieldLabel: { fontSize: 11, fontWeight: '800', marginBottom: 6 },
  input: { borderRadius: radii.control, borderWidth: 1, fontSize: 15, height: 50, paddingHorizontal: 14 },
  passwordWrap: { alignItems: 'center', borderRadius: radii.control, borderWidth: 1, flexDirection: 'row', height: 50, paddingLeft: 14, paddingRight: 8 },
  passwordInput: { flex: 1, fontSize: 15, height: '100%' },
  showBtn: { paddingHorizontal: 10, paddingVertical: 8 },
  showBtnText: { fontSize: 11, fontWeight: '800' },
  alertBox: { borderRadius: 12, borderWidth: 1, marginTop: 14, padding: 11 },
  error: { fontSize: 12, lineHeight: 18 },
  notice: { fontSize: 12, lineHeight: 18 },
  primaryButton: { alignItems: 'center', borderRadius: radii.control, height: 52, justifyContent: 'center', marginTop: 18 },
  primaryButtonText: { fontSize: 14, fontWeight: '800' },
  privacyNote: { alignItems: 'flex-start', borderRadius: 16, borderWidth: 1, flexDirection: 'row', gap: 10, marginTop: 18, padding: 14 },
  privacyIcon: { fontSize: 16, marginTop: 1 },
  privacyText: { flex: 1, fontSize: 11, lineHeight: 17 },
});
