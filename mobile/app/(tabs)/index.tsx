import AsyncStorage from '@react-native-async-storage/async-storage';
import { useCallback, useState } from 'react';
import { Image, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';

import { CaseCard } from '@/components/CaseCard';
import { FadeSlideIn, HeroGlowBackdrop, ScalePressable, SkeletonCard } from '@/components/ui/Motion';
import { PulseVoiceOrb } from '@/components/ui/PulseVoiceOrb';
import { ThemeTogglePill } from '@/components/ui/ThemeTogglePill';
import { cardShadow, radii } from '@/constants/theme';
import { useAuth } from '@/contexts/AuthContext';
import { useTheme } from '@/contexts/ThemeContext';
import { CitizenCase, listCases } from '@/lib/cases';
import {
  listDomainNews,
  NEWS_DOMAIN_LABELS,
  targetNewsDomainsForStudent,
  type DomainNewsItem,
} from '@/lib/news';
import {
  ACADEMIC_BRANCH_OPTIONS,
  getScholarshipProfile,
  type ScholarshipProfile,
} from '@/lib/scholarships';

const SPEAK_TIP_KEY = 'sahayak:speak-coachmark-dismissed:v1';

export default function HomeScreen() {
  const router = useRouter();
  const { session } = useAuth();
  const { colors, isDark } = useTheme();
  const userId = session?.user.id;

  const [profile, setProfile] = useState<ScholarshipProfile | null>(null);
  const [cases, setCases] = useState<CitizenCase[]>([]);
  const [newsPreview, setNewsPreview] = useState<DomainNewsItem[]>([]);
  const [showSpeakTip, setShowSpeakTip] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useFocusEffect(useCallback(() => {
    let active = true;
    setLoading(true);
    Promise.all([
      listCases(),
      userId ? getScholarshipProfile(userId) : Promise.resolve(null),
      AsyncStorage.getItem(SPEAK_TIP_KEY),
    ])
      .then(async ([items, studentProfile, tipSeen]) => {
        if (!active) return;
        setCases(items);
        setProfile(studentProfile);
        setShowSpeakTip(tipSeen !== '1');
        setError('');

        const domains = targetNewsDomainsForStudent(
          studentProfile?.academic_branch,
          studentProfile?.interest_domains,
        );
        const headlines = await listDomainNews({ domains, limit: 4 }).catch(() => []);
        if (active) setNewsPreview(headlines);
      })
      .catch(() => {
        if (active) setError('Your dashboard could not finish syncing. Pull down or retry shortly.');
      })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [userId]));

  async function dismissSpeakTip() {
    setShowSpeakTip(false);
    await AsyncStorage.setItem(SPEAK_TIP_KEY, '1').catch(() => undefined);
  }

  const metadataName = session?.user.user_metadata?.display_name;
  const firstName = typeof metadataName === 'string' && metadataName.trim()
    ? metadataName.trim().split(/\s+/)[0]
    : 'there';

  const branchLabel = ACADEMIC_BRANCH_OPTIONS.find((b) => b.value === profile?.academic_branch)?.shortLabel;

  return (
    <SafeAreaView edges={['top']} style={[styles.safeArea, { backgroundColor: colors.background }]}>
      <ScrollView contentContainerStyle={styles.content}>
        <FadeSlideIn delay={0}>
          <View style={styles.header}>
            <View style={styles.headerLeft}>
              <View style={styles.brandPill}>
                <Image
                  accessibilityLabel="Sahayak mark"
                  source={require('@/assets/images/icon.png')}
                  style={styles.brandMiniLogo}
                />
                <Text style={[styles.brand, { color: colors.primary }]}>SAHAYAK</Text>
              </View>
              <Text style={[styles.greeting, { color: colors.ink }]}>Good to see you, {firstName}.</Text>
            </View>
            <View style={styles.headerRight}>
              <ThemeTogglePill compact />
              <ScalePressable
                accessibilityLabel="Open profile"
                onPress={() => router.push('/(tabs)/profile')}
                pressScale={0.92}
                style={[styles.mark, { backgroundColor: colors.primarySoft, borderColor: colors.primaryBorder }]}
              >
                <Text style={[styles.markText, { color: colors.primary }]}>
                  {firstName === 'there' ? 'S' : firstName.slice(0, 1).toUpperCase()}
                </Text>
              </ScalePressable>
            </View>
          </View>
        </FadeSlideIn>

        {showSpeakTip ? (
          <FadeSlideIn delay={20}>
            <View style={[styles.coachCard, { backgroundColor: colors.primarySoft, borderColor: colors.primaryBorder }]}>
              <View style={styles.coachCopy}>
                <Text style={[styles.coachTitle, { color: colors.primary }]}>
                  Meet Speak — your always-on voice copilot
                </Text>
                <Text style={[styles.coachBody, { color: colors.inkSecondary }]}>
                  Tap the glowing Speak button in the bottom dock anytime (or inside any web portal) for live guidance on scholarships, internships, and Master&apos;s abroad.
                </Text>
              </View>
              <ScalePressable onPress={() => void dismissSpeakTip()} style={styles.coachDismiss}>
                <Text style={[styles.coachDismissText, { color: colors.primary }]}>Got it</Text>
              </ScalePressable>
            </View>
          </FadeSlideIn>
        ) : null}

        <FadeSlideIn delay={55}>
          <View
            style={[
              styles.hero,
              cardShadow(colors, isDark),
              { backgroundColor: colors.heroBg, borderColor: colors.heroBorder },
            ]}
          >
            <HeroGlowBackdrop />
            <View style={[styles.heroBadge, { backgroundColor: colors.heroSurface }]}>
              <Text style={[styles.heroBadgeText, { color: colors.heroSubtext }]}>
                {profile?.academic_year ?? '2026–27'}{branchLabel ? ` · ${branchLabel.toUpperCase()}` : ' · STUDENT HUB'}
              </Text>
            </View>
            <Text style={[styles.heroTitle, { color: colors.heroText }]}>
              Opportunities & clarity{'\n'}tailored to you.
            </Text>
            <Text style={[styles.heroBody, { color: colors.heroSubtext }]}>
              Explore verified scholarships, govt & startup internships, foreign Master&apos;s, healthcare, sports, and daily branch news.
            </Text>
            <View style={styles.heroButtons}>
              <ScalePressable
                onPress={() => router.push('/(tabs)/scholarships')}
                style={[styles.heroButton, { backgroundColor: colors.accent }]}
              >
                <Text style={[styles.heroButtonText, { color: colors.accentInk }]}>Explore Hub ↗</Text>
              </ScalePressable>
              <ScalePressable
                onPress={() => router.push('/news')}
                style={[styles.secondaryButton, { borderColor: 'rgba(255,255,255,0.28)' }]}
              >
                <Text style={[styles.secondaryButtonText, { color: colors.heroText }]}>Domain News</Text>
              </ScalePressable>
            </View>
          </View>
        </FadeSlideIn>

        <FadeSlideIn delay={85}>
          <ScrollView contentContainerStyle={styles.quickTrackRow} horizontal showsHorizontalScrollIndicator={false}>
            {[
              { id: 'saved', label: '★ Saved Wishlist' },
              { id: 'govt_internship', label: 'Govt Internships' },
              { id: 'private_opportunity', label: 'Startups & Jobs' },
              { id: 'higher_studies', label: 'Masters Abroad' },
              { id: 'health_sports', label: 'Health & Sports' },
            ].map((track) => (
              <ScalePressable
                key={track.id}
                onPress={() => router.push({ pathname: '/(tabs)/scholarships', params: { segment: track.id } })}
                style={[styles.trackChip, { backgroundColor: colors.surface, borderColor: colors.line }]}
              >
                <Text style={[styles.trackChipText, { color: colors.ink }]}>{track.label} →</Text>
              </ScalePressable>
            ))}
          </ScrollView>
        </FadeSlideIn>

        <FadeSlideIn delay={115}>
          <View style={styles.bentoRow}>
            <ScalePressable
              containerStyle={styles.bentoFlex}
              onPress={() => router.push('/(tabs)/voice')}
              style={[
                styles.bentoCard,
                cardShadow(colors, isDark),
                { backgroundColor: colors.surface, borderColor: colors.primaryBorder },
              ]}
            >
              <View style={styles.bentoTop}>
                <PulseVoiceOrb size={36} state="listening" />
                <View style={[styles.bentoPill, { backgroundColor: colors.primarySoft }]}>
                  <Text style={[styles.bentoPillText, { color: colors.primary }]}>Personal voice</Text>
                </View>
              </View>
              <Text style={[styles.bentoTitle, { color: colors.ink }]}>Speak Live</Text>
              <Text style={[styles.bentoSub, { color: colors.muted }]}>
                Natural voice Q&amp;A with live matched results
              </Text>
            </ScalePressable>

            <ScalePressable
              containerStyle={styles.bentoFlex}
              onPress={() => router.push('/(tabs)/assistant')}
              style={[
                styles.bentoCard,
                cardShadow(colors, isDark),
                { backgroundColor: colors.surface, borderColor: colors.line },
              ]}
            >
              <View style={styles.bentoTop}>
                <View style={[styles.bentoIcon, { backgroundColor: colors.accentSoft }]}>
                  <Text style={[styles.bentoGlyph, { color: colors.warning }]}>✳</Text>
                </View>
                <View style={[styles.bentoPill, { backgroundColor: colors.surfaceMuted }]}>
                  <Text style={[styles.bentoPillText, { color: colors.muted }]}>All domains</Text>
                </View>
              </View>
              <Text style={[styles.bentoTitle, { color: colors.ink }]}>Ask Sahayak</Text>
              <Text style={[styles.bentoSub, { color: colors.muted }]}>
                Payment delays, healthcare, sports & branch Q&A
              </Text>
            </ScalePressable>
          </View>
        </FadeSlideIn>

        <FadeSlideIn delay={145}>
          <View style={styles.sectionHeader}>
            <View>
              <Text style={[styles.sectionTitle, { color: colors.ink }]}>
                Domain Pulse{branchLabel ? ` · ${branchLabel}` : ''}
              </Text>
              <Text style={[styles.sectionSubtitle, { color: colors.muted }]}>
                Daily curated releases, tools & market shifts
              </Text>
            </View>
            <Pressable onPress={() => router.push('/news')}>
              <Text style={[styles.viewAll, { color: colors.primary }]}>Open feed →</Text>
            </Pressable>
          </View>

          {newsPreview.length ? (
            <ScrollView contentContainerStyle={styles.newsScroll} horizontal showsHorizontalScrollIndicator={false}>
              {newsPreview.map((item) => (
                <ScalePressable
                  key={item.id}
                  onPress={() => router.push('/news')}
                  style={[
                    styles.newsMiniCard,
                    cardShadow(colors, isDark),
                    { backgroundColor: colors.surface, borderColor: colors.line },
                  ]}
                >
                  <Text style={[styles.newsMiniDomain, { color: colors.primary }]} numberOfLines={1}>
                    {NEWS_DOMAIN_LABELS[item.domain_slug]}
                  </Text>
                  <Text style={[styles.newsMiniTitle, { color: colors.ink }]} numberOfLines={2}>
                    {item.title}
                  </Text>
                  <Text style={[styles.newsMiniSummary, { color: colors.muted }]} numberOfLines={2}>
                    {item.student_summary}
                  </Text>
                </ScalePressable>
              ))}
            </ScrollView>
          ) : (
            <ScalePressable
              onPress={() => router.push('/news')}
              style={[styles.emptyNewsCard, { backgroundColor: colors.surface, borderColor: colors.line }]}
            >
              <Text style={[styles.emptyNewsTitle, { color: colors.ink }]}>
                Open {branchLabel || 'Domain'} Pulse Feed →
              </Text>
              <Text style={[styles.emptyNewsSub, { color: colors.muted }]}>
                Tap to sync fresh RSS software releases, hardware updates & student alerts.
              </Text>
            </ScalePressable>
          )}
        </FadeSlideIn>

        <FadeSlideIn delay={175}>
          <View style={[styles.sectionHeader, styles.casesHeaderMargin]}>
            <View>
              <Text style={[styles.sectionTitle, { color: colors.ink }]}>Your cases</Text>
              <Text style={[styles.sectionSubtitle, { color: colors.muted }]}>
                {cases.length
                  ? `${cases.length} saved ${cases.length === 1 ? 'case' : 'cases'}`
                  : 'Track action checklists here'}
              </Text>
            </View>
            <Pressable onPress={() => router.push('/(tabs)/cases')}>
              <Text style={[styles.viewAll, { color: colors.primary }]}>View all →</Text>
            </Pressable>
          </View>
        </FadeSlideIn>

        {loading ? (
          <>
            <SkeletonCard lines={2} />
            <SkeletonCard lines={2} />
          </>
        ) : null}

        {error ? <Text style={[styles.error, { color: colors.danger }]}>{error}</Text> : null}

        {!loading && !error && cases.length === 0 ? (
          <FadeSlideIn delay={200}>
            <View
              style={[
                styles.emptyCard,
                cardShadow(colors, isDark),
                { backgroundColor: colors.surface, borderColor: colors.line },
              ]}
            >
              <View style={[styles.emptyIconWrap, { backgroundColor: colors.primarySoft }]}>
                <Text style={[styles.emptyIcon, { color: colors.primary }]}>＋</Text>
              </View>
              <Text style={[styles.emptyTitle, { color: colors.ink }]}>Start with one question or case</Text>
              <Text style={[styles.emptyBody, { color: colors.muted }]}>
                Save action plans from Ask or track delayed scholarship steps cleanly.
              </Text>
              <ScalePressable
                onPress={() => router.push('/cases/new')}
                style={[styles.emptyAction, { backgroundColor: colors.primarySoft }]}
              >
                <Text style={[styles.emptyLink, { color: colors.primary }]}>Create your first case →</Text>
              </ScalePressable>
            </View>
          </FadeSlideIn>
        ) : null}

        {!loading && !error
          ? cases.slice(0, 2).map((item, idx) => (
              <FadeSlideIn key={item.id} delay={190 + idx * 60}>
                <CaseCard
                  item={item}
                  onPress={() => router.push({ pathname: '/cases/[id]', params: { id: item.id } })}
                />
              </FadeSlideIn>
            ))
          : null}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1 },
  content: { paddingHorizontal: 18, paddingBottom: 42, paddingTop: 12 },
  header: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between', marginBottom: 16 },
  headerLeft: { flex: 1, paddingRight: 10 },
  headerRight: { alignItems: 'center', flexDirection: 'row', gap: 8 },
  brandPill: { alignItems: 'center', flexDirection: 'row', gap: 6 },
  brandMiniLogo: { borderRadius: 6, height: 18, width: 18 },
  brand: { fontSize: 10, fontWeight: '800', letterSpacing: 1.7 },
  greeting: { fontSize: 21, fontWeight: '800', letterSpacing: -0.3, marginTop: 4 },
  mark: { alignItems: 'center', borderRadius: 18, borderWidth: 1, height: 38, justifyContent: 'center', width: 38 },
  markText: { fontSize: 16, fontWeight: '800' },
  coachCard: { alignItems: 'center', borderRadius: 16, borderWidth: 1, flexDirection: 'row', gap: 10, marginBottom: 14, padding: 12 },
  coachCopy: { flex: 1 },
  coachTitle: { fontSize: 12, fontWeight: '800' },
  coachBody: { fontSize: 11, lineHeight: 16, marginTop: 2 },
  coachDismiss: { paddingHorizontal: 8, paddingVertical: 6 },
  coachDismissText: { fontSize: 11, fontWeight: '800' },
  hero: { borderRadius: 26, borderWidth: 1, marginBottom: 12, overflow: 'hidden', padding: 21, position: 'relative' },
  heroBadge: { alignSelf: 'flex-start', borderRadius: radii.pill, paddingHorizontal: 10, paddingVertical: 5 },
  heroBadgeText: { fontSize: 9, fontWeight: '800', letterSpacing: 1.1 },
  heroTitle: { fontSize: 28, fontWeight: '800', letterSpacing: -0.6, lineHeight: 34, marginTop: 14 },
  heroBody: { fontSize: 13, lineHeight: 19, marginTop: 9, maxWidth: 320 },
  heroButtons: { flexDirection: 'row', flexWrap: 'wrap', gap: 9, marginTop: 18 },
  heroButton: { borderRadius: 13, paddingHorizontal: 15, paddingVertical: 12 },
  heroButtonText: { fontSize: 13, fontWeight: '800' },
  secondaryButton: { borderRadius: 13, borderWidth: 1, paddingHorizontal: 15, paddingVertical: 12 },
  secondaryButtonText: { fontSize: 13, fontWeight: '700' },
  quickTrackRow: { gap: 8, marginBottom: 14 },
  trackChip: { borderRadius: radii.pill, borderWidth: 1, paddingHorizontal: 13, paddingVertical: 8 },
  trackChipText: { fontSize: 11, fontWeight: '800' },
  bentoRow: { flexDirection: 'row', gap: 11, marginBottom: 22 },
  bentoFlex: { flex: 1 },
  bentoCard: { borderRadius: 20, borderWidth: 1, minHeight: 124, padding: 14 },
  bentoTop: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between', marginBottom: 12 },
  bentoIcon: { alignItems: 'center', borderRadius: 18, height: 36, justifyContent: 'center', width: 36 },
  bentoGlyph: { fontSize: 17, fontWeight: '800' },
  bentoPill: { borderRadius: radii.pill, paddingHorizontal: 8, paddingVertical: 4 },
  bentoPillText: { fontSize: 9, fontWeight: '800' },
  bentoTitle: { fontSize: 15, fontWeight: '800' },
  bentoSub: { fontSize: 11, lineHeight: 16, marginTop: 4 },
  sectionHeader: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between', marginBottom: 11 },
  casesHeaderMargin: { marginTop: 22 },
  sectionTitle: { fontSize: 18, fontWeight: '800' },
  sectionSubtitle: { fontSize: 12, marginTop: 2 },
  viewAll: { fontSize: 12, fontWeight: '800' },
  newsScroll: { gap: 10 },
  newsMiniCard: { borderRadius: 18, borderWidth: 1, padding: 14, width: 236 },
  newsMiniDomain: { fontSize: 10, fontWeight: '800' },
  newsMiniTitle: { fontSize: 14, fontWeight: '800', lineHeight: 19, marginTop: 6 },
  newsMiniSummary: { fontSize: 11, lineHeight: 16, marginTop: 6 },
  emptyNewsCard: { borderRadius: 16, borderWidth: 1, padding: 14 },
  emptyNewsTitle: { fontSize: 13, fontWeight: '800' },
  emptyNewsSub: { fontSize: 11, lineHeight: 16, marginTop: 3 },
  emptyCard: { alignItems: 'center', borderRadius: radii.card, borderWidth: 1, marginTop: 6, padding: 22 },
  emptyIconWrap: { alignItems: 'center', borderRadius: 22, height: 44, justifyContent: 'center', width: 44 },
  emptyIcon: { fontSize: 22, fontWeight: '700' },
  emptyTitle: { fontSize: 16, fontWeight: '800', marginTop: 12 },
  emptyBody: { fontSize: 12, lineHeight: 18, marginTop: 6, textAlign: 'center' },
  emptyAction: { borderRadius: 12, marginTop: 14, paddingHorizontal: 14, paddingVertical: 10 },
  emptyLink: { fontSize: 12, fontWeight: '800' },
  error: { fontSize: 12, lineHeight: 18, marginTop: 8 },
});
