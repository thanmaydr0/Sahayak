import { useCallback, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';

import { FadeSlideIn, ScalePressable } from '@/components/ui/Motion';
import { ThemeModeSelector } from '@/components/ui/ThemeTogglePill';
import { cardShadow, radii } from '@/constants/theme';
import { useAuth } from '@/contexts/AuthContext';
import { useTheme } from '@/contexts/ThemeContext';
import {
  defaultNotificationPrefs,
  formatHourLabel,
  getNotificationPrefs,
  requestAndRegisterNotifications,
  saveNotificationPrefs,
  sendTestDigestNow,
  type NotificationPrefs,
} from '@/lib/notifications';
import {
  ACADEMIC_BRANCH_OPTIONS,
  getScholarshipProfile,
  INTEREST_DOMAIN_OPTIONS,
  type ScholarshipProfile,
} from '@/lib/scholarships';

export default function ProfileScreen() {
  const router = useRouter();
  const { session, signOut } = useAuth();
  const { colors, isDark } = useTheme();
  const userId = session?.user.id;

  const [profile, setProfile] = useState<ScholarshipProfile | null>(null);
  const [notifPrefs, setNotifPrefs] = useState<NotificationPrefs>(defaultNotificationPrefs);
  const [notifStatus, setNotifStatus] = useState('');
  const [notifBusy, setNotifBusy] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useFocusEffect(useCallback(() => {
    let active = true;
    if (!userId) return () => { active = false; };
    Promise.all([getScholarshipProfile(userId), getNotificationPrefs(userId)])
      .then(([savedProfile, savedNotifs]) => {
        if (!active) return;
        setProfile(savedProfile);
        setNotifPrefs(savedNotifs);
      })
      .catch(() => undefined);
    return () => { active = false; };
  }, [userId]));

  const displayName = session?.user.user_metadata?.display_name;
  const name = typeof displayName === 'string' && displayName.trim() ? displayName.trim() : 'Student';

  const branchLabel = ACADEMIC_BRANCH_OPTIONS.find((b) => b.value === profile?.academic_branch)?.shortLabel;
  const interestLabels = (profile?.interest_domains ?? [])
    .map((d) => INTEREST_DOMAIN_OPTIONS.find((opt) => opt.value === d)?.label || d);

  async function updateNotifField(partial: Partial<NotificationPrefs>) {
    if (!userId) return;
    const next = { ...notifPrefs, ...partial };
    setNotifPrefs(next);
    setNotifBusy(true);
    try {
      if (next.digest_enabled && !notifPrefs.digest_enabled) {
        const result = await requestAndRegisterNotifications(userId, next);
        setNotifPrefs(result.prefs);
        setNotifStatus(result.statusMessage);
      } else {
        await saveNotificationPrefs(userId, next);
        setNotifStatus(
          next.digest_enabled
            ? `Saved · daily brief around ${formatHourLabel(next.digest_hour_local)}`
            : 'Daily digest paused.',
        );
      }
    } finally {
      setNotifBusy(false);
    }
  }

  async function handleTestDigest() {
    if (!userId) return;
    setNotifBusy(true);
    try {
      const reg = await requestAndRegisterNotifications(userId, { ...notifPrefs, digest_enabled: true });
      setNotifPrefs(reg.prefs);
      const outcome = await sendTestDigestNow();
      setNotifStatus(outcome);
    } catch {
      setNotifStatus('Could not send test alert. Verify notification permission in Android Settings.');
    } finally {
      setNotifBusy(false);
    }
  }

  async function handleSignOut() {
    setBusy(true);
    setError('');
    try {
      await signOut();
      router.replace('/sign-in');
    } catch (signOutError) {
      setError(signOutError instanceof Error ? signOutError.message : 'Could not sign out.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <SafeAreaView edges={['top']} style={[styles.safeArea, { backgroundColor: colors.background }]}>
      <ScrollView contentContainerStyle={styles.content}>
        <FadeSlideIn delay={0}>
          <Text style={[styles.eyebrow, { color: colors.primary }]}>YOUR ACCOUNT</Text>
          <Text style={[styles.title, { color: colors.ink }]}>Profile & Preferences</Text>
        </FadeSlideIn>

        <FadeSlideIn delay={55}>
          <View
            style={[
              styles.profileCard,
              { backgroundColor: colors.surface, borderColor: colors.line },
              cardShadow(colors, isDark),
            ]}
          >
            <View
              style={[
                styles.avatarRing,
                { borderColor: colors.primaryBorder, backgroundColor: colors.primarySoft },
              ]}
            >
              <Text style={[styles.avatarText, { color: colors.primary }]}>
                {name.slice(0, 1).toUpperCase()}
              </Text>
            </View>
            <Text style={[styles.name, { color: colors.ink }]}>{name}</Text>
            <Text style={[styles.email, { color: colors.muted }]}>{session?.user.email}</Text>

            {branchLabel || interestLabels.length ? (
              <View style={styles.tagWrap}>
                {branchLabel ? (
                  <View style={[styles.metaChip, { backgroundColor: colors.accentSoft }]}>
                    <Text style={[styles.metaChipText, { color: colors.warningText }]}>{branchLabel}</Text>
                  </View>
                ) : null}
                {interestLabels.slice(0, 4).map((label) => (
                  <View key={label} style={[styles.metaChip, { backgroundColor: colors.surfaceMuted }]}>
                    <Text style={[styles.metaChipText, { color: colors.inkSecondary }]}>{label}</Text>
                  </View>
                ))}
              </View>
            ) : null}

            <ScalePressable
              onPress={() => router.push('/onboarding')}
              style={[
                styles.editProfileBtn,
                { backgroundColor: colors.primarySoft, borderColor: colors.primaryBorder },
              ]}
            >
              <Text style={[styles.editProfileText, { color: colors.primary }]}>
                Edit interests, branch & eligibility →
              </Text>
            </ScalePressable>
          </View>
        </FadeSlideIn>

        <FadeSlideIn delay={100}>
          <View
            style={[
              styles.card,
              { backgroundColor: colors.surface, borderColor: colors.line },
              cardShadow(colors, isDark),
            ]}
          >
            <View style={styles.cardHeaderRow}>
              <View style={styles.flex}>
                <Text style={[styles.cardTitle, { color: colors.ink }]}>Daily Digest & Deadline Alerts</Text>
                <Text style={[styles.cardSub, { color: colors.muted }]}>
                  Daily headline updates for {branchLabel || 'your branch'} plus closing scholarship & internship deadlines.
                </Text>
              </View>
              <Switch
                disabled={notifBusy}
                onValueChange={(val) => void updateNotifField({ digest_enabled: val })}
                thumbColor={notifPrefs.digest_enabled ? colors.primary : colors.muted}
                trackColor={{ false: colors.line, true: colors.primaryBorder }}
                value={notifPrefs.digest_enabled}
              />
            </View>

            {notifPrefs.digest_enabled ? (
              <>
                <Text style={[styles.subLabel, { color: colors.muted }]}>PREFERRED DAILY TIME</Text>
                <View style={styles.hourRow}>
                  {[8, 13, 19].map((hour) => {
                    const active = notifPrefs.digest_hour_local === hour;
                    return (
                      <ScalePressable
                        key={hour}
                        onPress={() => void updateNotifField({ digest_hour_local: hour })}
                        style={[
                          styles.hourChip,
                          {
                            backgroundColor: active ? colors.primarySoft : colors.inputBg,
                            borderColor: active ? colors.primary : colors.line,
                          },
                        ]}
                      >
                        <Text style={[styles.hourText, { color: active ? colors.primary : colors.inkSecondary }]}>
                          {formatHourLabel(hour)}
                        </Text>
                      </ScalePressable>
                    );
                  })}
                </View>

                <View style={[styles.toggleLine, { borderTopColor: colors.line }]}>
                  <Text style={[styles.toggleLabel, { color: colors.ink }]}>7-day deadline countdown alerts</Text>
                  <Switch
                    disabled={notifBusy}
                    onValueChange={(val) => void updateNotifField({ deadline_alerts_enabled: val })}
                    thumbColor={notifPrefs.deadline_alerts_enabled ? colors.primary : colors.muted}
                    trackColor={{ false: colors.line, true: colors.primaryBorder }}
                    value={notifPrefs.deadline_alerts_enabled}
                  />
                </View>

                <ScalePressable
                  disabled={notifBusy}
                  onPress={() => void handleTestDigest()}
                  style={[styles.testBtn, { backgroundColor: colors.surfaceMuted, borderColor: colors.line }]}
                >
                  <Text style={[styles.testBtnText, { color: colors.primary }]}>
                    {notifBusy ? 'Syncing…' : 'Send Test Digest Notification ↗'}
                  </Text>
                </ScalePressable>
              </>
            ) : null}

            {notifStatus ? <Text style={[styles.notifStatus, { color: colors.primary }]}>{notifStatus}</Text> : null}
          </View>
        </FadeSlideIn>

        <FadeSlideIn delay={140}>
          <View
            style={[
              styles.card,
              { backgroundColor: colors.surface, borderColor: colors.line },
              cardShadow(colors, isDark),
            ]}
          >
            <Text style={[styles.cardTitle, { color: colors.ink }]}>Appearance</Text>
            <Text style={[styles.cardSub, { color: colors.muted }]}>
              Switch instantly between Light, Dark, or your device theme across every screen, modal, and voice studio.
            </Text>
            <View style={styles.selectorWrap}>
              <ThemeModeSelector />
            </View>
          </View>
        </FadeSlideIn>

        <FadeSlideIn delay={180}>
          <View
            style={[
              styles.infoCard,
              { backgroundColor: colors.surfaceMuted, borderColor: colors.line },
            ]}
          >
            <View style={styles.infoHeaderRow}>
              <Text style={[styles.infoTitle, { color: colors.ink }]}>Voice Cost Optimization Active</Text>
              <View style={[styles.badgePill, { backgroundColor: colors.primarySoft }]}>
                <Text style={[styles.badgeText, { color: colors.primary }]}>Free Default</Text>
              </View>
            </View>
            <Text style={[styles.infoText, { color: colors.muted }]}>
              Sahayak defaults to Groq Whisper + Groq Voice so reading, exploring internships, or browsing portals uses 0 ElevenLabs credits. Optional HD Flash and Live Call modes remain 1 tap away inside Voice tools.
            </Text>
          </View>
        </FadeSlideIn>

        <FadeSlideIn delay={210}>
          <View
            style={[
              styles.infoCard,
              { backgroundColor: colors.surfaceMuted, borderColor: colors.line },
            ]}
          >
            <Text style={[styles.infoTitle, { color: colors.ink }]}>Security & RLS Privacy</Text>
            <Text style={[styles.infoText, { color: colors.muted }]}>
              Cases, timelines, notification prefs, and adult profiles are isolated to your account under Supabase row-level security. Typed portal form inputs, OTPs, and Aadhaar numbers never leave your screen.
            </Text>
          </View>
        </FadeSlideIn>

        {error ? <Text accessibilityRole="alert" style={[styles.error, { color: colors.danger }]}>{error}</Text> : null}

        <FadeSlideIn delay={250}>
          <ScalePressable
            disabled={busy}
            onPress={handleSignOut}
            style={[
              styles.signOut,
              { backgroundColor: colors.dangerSoft, borderColor: colors.dangerBorder },
            ]}
          >
            {busy ? (
              <ActivityIndicator color={colors.danger} />
            ) : (
              <Text style={[styles.signOutText, { color: colors.danger }]}>Sign out</Text>
            )}
          </ScalePressable>
          <Text style={[styles.version, { color: colors.muted }]}>Sahayak v1.3 · Multi-Domain Student Copilot</Text>
        </FadeSlideIn>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1 },
  flex: { flex: 1 },
  content: { padding: 20, paddingBottom: 38, paddingTop: 14 },
  eyebrow: { fontSize: 10, fontWeight: '800', letterSpacing: 1.4 },
  title: { fontSize: 28, fontWeight: '800', letterSpacing: -0.5, marginTop: 6 },
  profileCard: {
    alignItems: 'center',
    borderRadius: radii.card,
    borderWidth: 1,
    marginTop: 18,
    padding: 22,
  },
  avatarRing: {
    alignItems: 'center',
    borderRadius: 34,
    borderWidth: 2,
    height: 68,
    justifyContent: 'center',
    width: 68,
  },
  avatarText: { fontSize: 27, fontWeight: '800' },
  name: { fontSize: 19, fontWeight: '800', marginTop: 12 },
  email: { fontSize: 12, marginTop: 3 },
  tagWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, justifyContent: 'center', marginTop: 12 },
  metaChip: { borderRadius: radii.pill, paddingHorizontal: 10, paddingVertical: 4 },
  metaChipText: { fontSize: 10, fontWeight: '800' },
  editProfileBtn: { borderRadius: radii.pill, borderWidth: 1, marginTop: 15, paddingHorizontal: 14, paddingVertical: 8 },
  editProfileText: { fontSize: 12, fontWeight: '800' },
  card: { borderRadius: radii.card, borderWidth: 1, marginTop: 14, padding: 17 },
  cardHeaderRow: { alignItems: 'center', flexDirection: 'row', gap: 10, justifyContent: 'space-between' },
  cardTitle: { fontSize: 15, fontWeight: '800' },
  cardSub: { fontSize: 12, lineHeight: 17, marginTop: 4 },
  subLabel: { fontSize: 9, fontWeight: '800', letterSpacing: 0.9, marginTop: 14 },
  hourRow: { flexDirection: 'row', gap: 8, marginTop: 8 },
  hourChip: { borderRadius: 11, borderWidth: 1, paddingHorizontal: 12, paddingVertical: 8 },
  hourText: { fontSize: 11, fontWeight: '800' },
  toggleLine: { alignItems: 'center', borderTopWidth: 1, flexDirection: 'row', justifyContent: 'space-between', marginTop: 14, paddingTop: 12 },
  toggleLabel: { fontSize: 12, fontWeight: '700' },
  testBtn: { alignItems: 'center', borderRadius: 11, borderWidth: 1, marginTop: 12, paddingVertical: 10 },
  testBtnText: { fontSize: 11, fontWeight: '800' },
  notifStatus: { fontSize: 11, fontWeight: '700', marginTop: 10 },
  selectorWrap: { marginTop: 13 },
  infoCard: { borderRadius: 18, borderWidth: 1, marginTop: 12, padding: 15 },
  infoHeaderRow: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between' },
  infoTitle: { fontSize: 13, fontWeight: '800' },
  badgePill: { borderRadius: radii.pill, paddingHorizontal: 9, paddingVertical: 4 },
  badgeText: { fontSize: 10, fontWeight: '800' },
  infoText: { fontSize: 11, lineHeight: 17, marginTop: 6 },
  error: { fontSize: 12, marginTop: 14 },
  signOut: {
    alignItems: 'center',
    borderRadius: radii.control,
    borderWidth: 1,
    height: 50,
    justifyContent: 'center',
    marginTop: 18,
  },
  signOutText: { fontSize: 13, fontWeight: '800' },
  version: { fontSize: 10, marginTop: 18, textAlign: 'center' },
});
