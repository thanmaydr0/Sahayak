import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Linking,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AnimatedProgressBar, FadeSlideIn, ScalePressable, SkeletonCard } from '@/components/ui/Motion';
import { cardShadow, radii } from '@/constants/theme';
import { useAuth } from '@/contexts/AuthContext';
import { useTheme } from '@/contexts/ThemeContext';
import {
  fetchDeepChecklist,
  type ChecklistCategory,
  type OpportunityChecklist,
} from '@/lib/checklists';
import type { OpportunityKind } from '@/lib/opportunities';
import { getScholarshipProfile, type ScholarshipProfile } from '@/lib/scholarships';
import {
  listSavedOpportunities,
  makeWishlistKey,
  saveToWishlist,
  updateWishlistChecklistProgress,
} from '@/lib/wishlist';

const CATEGORY_LABELS: Record<ChecklistCategory, string> = {
  document: 'Document',
  eligibility: 'Eligibility Check',
  account_prep: 'Account Setup',
  action_step: 'Action Step',
};

function firstParam(value: string | string[] | undefined): string {
  return Array.isArray(value) ? (value[0] ?? '') : (value ?? '');
}

export default function PrepareChecklistScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{
    title?: string | string[];
    organization?: string | string[];
    kind?: string | string[];
    officialUrl?: string | string[];
    applicationUrl?: string | string[];
    guidelineUrl?: string | string[];
    faqUrl?: string | string[];
    summary?: string | string[];
    benefit?: string | string[];
    deadline?: string | string[];
  }>();

  const { session } = useAuth();
  const { colors, isDark } = useTheme();
  const userId = session?.user.id;

  const title = firstParam(params.title) || 'Opportunity Preparation';
  const organization = firstParam(params.organization) || 'Issuing authority';
  const kind = (firstParam(params.kind) || 'scholarship') as OpportunityKind;
  const officialUrl = firstParam(params.officialUrl) || 'https://scholarships.gov.in/';
  const applicationUrl = firstParam(params.applicationUrl);
  const guidelineUrl = firstParam(params.guidelineUrl);
  const faqUrl = firstParam(params.faqUrl);
  const summary = firstParam(params.summary);
  const benefit = firstParam(params.benefit);
  const deadline = firstParam(params.deadline);
  const itemKey = useMemo(() => makeWishlistKey(officialUrl, title), [officialUrl, title]);

  const [profile, setProfile] = useState<ScholarshipProfile | null>(null);
  const [checklist, setChecklist] = useState<OpportunityChecklist | null>(null);
  const [checkedIds, setCheckedIds] = useState<string[]>([]);
  const [isSaved, setIsSaved] = useState(false);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');

  const fetchChecklistSnapshot = useCallback(async (forceRefresh: boolean) => {
    const [loadedProfile, savedList] = await Promise.all([
      userId ? getScholarshipProfile(userId).catch(() => null) : Promise.resolve(null),
      userId ? listSavedOpportunities(userId).catch(() => []) : Promise.resolve([]),
    ]);
    const existingSaved = savedList.find((x) => x.item_key === itemKey);
    const savedChecked = existingSaved?.checked_item_ids || [];

    if (existingSaved && !forceRefresh && existingSaved.checklist_json?.checklist_items?.length) {
      return {
        profile: loadedProfile,
        saved: true,
        checkedIds: savedChecked,
        checklist: existingSaved.checklist_json,
      };
    }

    const generated = await fetchDeepChecklist({
      title,
      organization,
      kind,
      officialUrl,
      applicationUrl: applicationUrl || null,
      guidelineUrl: guidelineUrl || null,
      faqUrl: faqUrl || null,
      summary,
      profile: loadedProfile,
      forceRefresh,
    });

    if (existingSaved && userId) {
      await updateWishlistChecklistProgress(userId, itemKey, generated, savedChecked);
    }

    return {
      profile: loadedProfile,
      saved: Boolean(existingSaved),
      checkedIds: savedChecked,
      checklist: generated,
    };
  }, [applicationUrl, faqUrl, guidelineUrl, itemKey, kind, officialUrl, organization, summary, title, userId]);

  useEffect(() => {
    let active = true;
    void fetchChecklistSnapshot(false)
      .then((snap) => {
        if (!active) return;
        setProfile(snap.profile);
        setIsSaved(snap.saved);
        setCheckedIds(snap.checkedIds);
        setChecklist(snap.checklist);
        setError('');
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : 'Could not build requirements checklist.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, [fetchChecklistSnapshot]);

  const items = checklist?.checklist_items ?? [];
  const mandatoryItems = items.filter((item) => item.mandatory);
  const checkedSet = new Set(checkedIds);
  const mandatoryReadyCount = mandatoryItems.filter((item) => checkedSet.has(item.id)).length;
  const totalMandatoryCount = mandatoryItems.length;
  const allMandatoryReady = totalMandatoryCount > 0 && mandatoryReadyCount === totalMandatoryCount;
  const progress = totalMandatoryCount > 0 ? mandatoryReadyCount / totalMandatoryCount : 0;

  async function toggleCheck(id: string) {
    const next = checkedSet.has(id)
      ? checkedIds.filter((x) => x !== id)
      : [...checkedIds, id];
    setCheckedIds(next);
    if (isSaved && userId) {
      await updateWishlistChecklistProgress(userId, itemKey, checklist, next);
    }
  }

  async function handleSaveWishlist() {
    if (!userId) return;
    await saveToWishlist(userId, {
      item_key: itemKey,
      item_kind: kind,
      title,
      organization,
      summary: summary || checklist?.overview || null,
      benefit_or_stipend: benefit || null,
      deadline_date: /^\d{4}-\d{2}-\d{2}$/.test(deadline) ? deadline : null,
      official_url: officialUrl,
      application_url: applicationUrl || null,
      guideline_url: guidelineUrl || null,
      checklist_json: checklist,
      checked_item_ids: checkedIds,
    });
    setIsSaved(true);
  }

  async function handleDeepRefresh() {
    setRefreshing(true);
    try {
      const snap = await fetchChecklistSnapshot(true);
      setProfile(snap.profile);
      setIsSaved(snap.saved);
      setCheckedIds(snap.checkedIds);
      setChecklist(snap.checklist);
      setError('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Refresh failed.');
    } finally {
      setRefreshing(false);
    }
  }

  const targetApplyUrl = applicationUrl || officialUrl;

  function openInAppBrowser() {
    if (!allMandatoryReady) return;
    router.push({
      pathname: '/browser',
      params: {
        url: targetApplyUrl,
        title,
        programName: title,
        authority: organization,
        deadline,
        programSummary: checklist?.overview || summary,
      },
    });
  }

  async function openExternalBrowser() {
    if (!allMandatoryReady) return;
    await Linking.openURL(targetApplyUrl);
  }

  return (
    <SafeAreaView edges={['top', 'bottom']} style={[styles.safeArea, { backgroundColor: colors.background }]}>
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.topBar}>
          <ScalePressable onPress={() => router.back()} style={styles.backBtn}>
            <Text style={[styles.backText, { color: colors.primary }]}>← Back</Text>
          </ScalePressable>
          <View style={styles.topActions}>
            <ScalePressable
              onPress={() => void handleSaveWishlist()}
              style={[styles.pillBtn, { backgroundColor: isSaved ? colors.primarySoft : colors.surface, borderColor: isSaved ? colors.primary : colors.line }]}
            >
              <Text style={[styles.pillText, { color: isSaved ? colors.primary : colors.ink }]}>
                {isSaved ? '★ Saved' : '☆ Save'}
              </Text>
            </ScalePressable>
            <ScalePressable
              disabled={refreshing || loading}
              onPress={() => void handleDeepRefresh()}
              style={[styles.pillBtn, { backgroundColor: colors.surface, borderColor: colors.line }]}
            >
              {refreshing ? (
                <ActivityIndicator color={colors.primary} size="small" />
              ) : (
                <Text style={[styles.pillText, { color: colors.primary }]}>Re-scrape ↻</Text>
              )}
            </ScalePressable>
          </View>
        </View>

        <FadeSlideIn delay={0}>
          <Text style={[styles.eyebrow, { color: colors.primary }]}>PRE-APPLICATION REQUIREMENTS GATE</Text>
          <Text style={[styles.title, { color: colors.ink }]}>{title}</Text>
          <Text style={[styles.org, { color: colors.muted }]}>
            {organization}{benefit ? ` · ${benefit}` : ''}
          </Text>
        </FadeSlideIn>

        {loading ? (
          <FadeSlideIn delay={40}>
            <View style={[styles.loadingBanner, { backgroundColor: colors.primarySoft, borderColor: colors.primaryBorder }]}>
              <ActivityIndicator color={colors.primary} />
              <View style={styles.flex}>
                <Text style={[styles.loadingTitle, { color: colors.primary }]}>
                  Deep-scraping official portal & guidelines…
                </Text>
                <Text style={[styles.loadingSub, { color: colors.inkSecondary }]}>
                  AI is inspecting requirements, documents & eligibility clauses{profile?.domicile_state ? ` for ${profile.domicile_state}` : ''}.
                </Text>
              </View>
            </View>
            <SkeletonCard lines={4} />
            <SkeletonCard lines={4} />
          </FadeSlideIn>
        ) : null}

        {error ? (
          <View style={[styles.errorBox, { backgroundColor: colors.dangerSoft, borderColor: colors.dangerBorder }]}>
            <Text style={[styles.errorText, { color: colors.danger }]}>{error}</Text>
            <ScalePressable
              onPress={() => { setLoading(true); void handleDeepRefresh().finally(() => setLoading(false)); }}
              style={[styles.retryBtn, { backgroundColor: colors.surface }]}
            >
              <Text style={[styles.retryText, { color: colors.primary }]}>Retry Deep Scan</Text>
            </ScalePressable>
          </View>
        ) : null}

        {!loading && checklist ? (
          <>
            <FadeSlideIn delay={40}>
              <View
                style={[
                  styles.progressCard,
                  cardShadow(colors, isDark),
                  { backgroundColor: colors.surface, borderColor: colors.line },
                ]}
              >
                <View style={styles.progressTopRow}>
                  <Text style={[styles.progressLabel, { color: colors.ink }]}>
                    Mandatory items ready: {mandatoryReadyCount}/{totalMandatoryCount}
                  </Text>
                  <Text style={[styles.prepTime, { color: colors.primary }]}>
                    {checklist.estimated_prep_time}
                  </Text>
                </View>
                <AnimatedProgressBar height={8} progress={progress} />
                <Text style={[styles.overviewText, { color: colors.inkSecondary }]}>{checklist.overview}</Text>
              </View>
            </FadeSlideIn>

            <FadeSlideIn delay={75}>
              <Text style={[styles.sectionTitle, { color: colors.ink }]}>
                Tick off every requirement before applying
              </Text>
              {checklist.checklist_items.map((item) => {
                const checked = checkedSet.has(item.id);
                return (
                  <ScalePressable
                    key={item.id}
                    onPress={() => void toggleCheck(item.id)}
                    pressScale={0.98}
                    style={[
                      styles.checkCard,
                      {
                        backgroundColor: checked ? colors.primarySoft : colors.surface,
                        borderColor: checked ? colors.primary : colors.line,
                      },
                    ]}
                  >
                    <View
                      style={[
                        styles.checkbox,
                        {
                          backgroundColor: checked ? colors.primary : 'transparent',
                          borderColor: checked ? colors.primary : colors.lineStrong,
                        },
                      ]}
                    >
                      <Text style={[styles.checkmark, { color: colors.onPrimary }]}>{checked ? '✓' : ''}</Text>
                    </View>
                    <View style={styles.flex}>
                      <View style={styles.badgeRow}>
                        <Text style={[styles.catBadge, { color: colors.primary }]}>
                          {CATEGORY_LABELS[item.category]}
                        </Text>
                        <Text
                          style={[
                            styles.reqBadge,
                            { color: item.mandatory ? colors.warning : colors.muted },
                          ]}
                        >
                          {item.mandatory ? 'REQUIRED' : 'OPTIONAL'}
                        </Text>
                      </View>
                      <Text style={[styles.itemTitle, { color: colors.ink }]}>{item.title}</Text>
                      <Text style={[styles.itemDetails, { color: colors.inkSecondary }]}>{item.details}</Text>
                      <Text style={[styles.howToText, { color: colors.muted }]}>
                        How to get: {item.how_to_obtain}
                      </Text>
                    </View>
                  </ScalePressable>
                );
              })}
            </FadeSlideIn>

            {checklist.common_mistakes.length ? (
              <FadeSlideIn delay={110}>
                <View style={[styles.mistakesCard, { backgroundColor: colors.warningSoft, borderColor: colors.warningBorder }]}>
                  <Text style={[styles.mistakesTitle, { color: colors.warning }]}>Avoid these rejection mistakes</Text>
                  {checklist.common_mistakes.map((mistake) => (
                    <Text key={mistake} style={[styles.mistakeItem, { color: colors.warningText }]}>
                      • {mistake}
                    </Text>
                  ))}
                </View>
              </FadeSlideIn>
            ) : null}

            <FadeSlideIn delay={135}>
              <View
                style={[
                  styles.gateCard,
                  cardShadow(colors, isDark),
                  {
                    backgroundColor: colors.surface,
                    borderColor: allMandatoryReady ? colors.primary : colors.line,
                  },
                ]}
              >
                <Text style={[styles.gateTitle, { color: allMandatoryReady ? colors.primary : colors.ink }]}>
                  {allMandatoryReady
                    ? '✓ Checklist satisfied — Ready to apply!'
                    : `Gather ${totalMandatoryCount - mandatoryReadyCount} more required item${totalMandatoryCount - mandatoryReadyCount === 1 ? '' : 's'} to unlock apply`}
                </Text>
                <Text style={[styles.gateSub, { color: colors.muted }]}>
                  {allMandatoryReady
                    ? 'Open the portal cleanly inside Sahayak or launch in your external browser.'
                    : 'Still missing certificates? Save this to your Wishlist, gather what is needed, and come back cleanly with your ticks preserved.'}
                </Text>

                {!isSaved && !allMandatoryReady ? (
                  <ScalePressable
                    onPress={() => void handleSaveWishlist()}
                    style={[styles.saveGateBtn, { backgroundColor: colors.primarySoft, borderColor: colors.primaryBorder }]}
                  >
                    <Text style={[styles.saveGateBtnText, { color: colors.primary }]}>
                      ☆ Save checklist & gather docs later
                    </Text>
                  </ScalePressable>
                ) : null}

                <View style={styles.applyActionsRow}>
                  <ScalePressable
                    disabled={!allMandatoryReady}
                    onPress={openInAppBrowser}
                    style={[
                      styles.applyBtn,
                      { backgroundColor: allMandatoryReady ? colors.primary : colors.surfaceMuted },
                    ]}
                  >
                    <Text style={[styles.applyBtnText, { color: allMandatoryReady ? colors.onPrimary : colors.muted }]}>
                      In-App Browser →
                    </Text>
                  </ScalePressable>
                  <ScalePressable
                    disabled={!allMandatoryReady}
                    onPress={() => void openExternalBrowser()}
                    style={[
                      styles.extBtn,
                      {
                        backgroundColor: colors.surfaceMuted,
                        borderColor: allMandatoryReady ? colors.primaryBorder : colors.line,
                      },
                    ]}
                  >
                    <Text style={[styles.extBtnText, { color: allMandatoryReady ? colors.primary : colors.muted }]}>
                      External Browser ↗
                    </Text>
                  </ScalePressable>
                </View>

                <Text style={[styles.sourceUrls, { color: colors.muted }]}>
                  Sources inspected: {checklist.verified_source_urls.join(' · ')}
                </Text>
              </View>
            </FadeSlideIn>
          </>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1 },
  flex: { flex: 1 },
  content: { padding: 18, paddingBottom: 42 },
  topBar: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between', marginBottom: 14 },
  backBtn: { paddingVertical: 6 },
  backText: { fontSize: 13, fontWeight: '800' },
  topActions: { flexDirection: 'row', gap: 8 },
  pillBtn: { borderRadius: radii.pill, borderWidth: 1, paddingHorizontal: 12, paddingVertical: 7 },
  pillText: { fontSize: 11, fontWeight: '800' },
  eyebrow: { fontSize: 10, fontWeight: '800', letterSpacing: 1.4 },
  title: { fontSize: 23, fontWeight: '800', letterSpacing: -0.4, marginTop: 4 },
  org: { fontSize: 12, fontWeight: '600', marginTop: 4 },
  loadingBanner: { alignItems: 'center', borderRadius: 16, borderWidth: 1, flexDirection: 'row', gap: 12, marginVertical: 14, padding: 14 },
  loadingTitle: { fontSize: 13, fontWeight: '800' },
  loadingSub: { fontSize: 11, lineHeight: 16, marginTop: 3 },
  errorBox: { borderRadius: 14, borderWidth: 1, marginTop: 14, padding: 14 },
  errorText: { fontSize: 12 },
  retryBtn: { alignSelf: 'flex-start', borderRadius: 10, marginTop: 10, paddingHorizontal: 12, paddingVertical: 8 },
  retryText: { fontSize: 11, fontWeight: '800' },
  progressCard: { borderRadius: 20, borderWidth: 1, marginTop: 14, padding: 16 },
  progressTopRow: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between', marginBottom: 10 },
  progressLabel: { fontSize: 13, fontWeight: '800' },
  prepTime: { fontSize: 11, fontWeight: '800' },
  overviewText: { fontSize: 12, lineHeight: 18, marginTop: 12 },
  sectionTitle: { fontSize: 16, fontWeight: '800', marginBottom: 10, marginTop: 18 },
  checkCard: { alignItems: 'flex-start', borderRadius: 16, borderWidth: 1, flexDirection: 'row', gap: 12, marginBottom: 9, padding: 13 },
  checkbox: { alignItems: 'center', borderRadius: 7, borderWidth: 1.5, height: 22, justifyContent: 'center', marginTop: 2, width: 22 },
  checkmark: { fontSize: 13, fontWeight: '900' },
  badgeRow: { alignItems: 'center', flexDirection: 'row', gap: 8 },
  catBadge: { fontSize: 9, fontWeight: '800', letterSpacing: 0.7, textTransform: 'uppercase' },
  reqBadge: { fontSize: 9, fontWeight: '800', letterSpacing: 0.6 },
  itemTitle: { fontSize: 14, fontWeight: '800', marginTop: 3 },
  itemDetails: { fontSize: 12, lineHeight: 17, marginTop: 3 },
  howToText: { fontSize: 11, lineHeight: 16, marginTop: 5 },
  mistakesCard: { borderRadius: 16, borderWidth: 1, marginTop: 10, padding: 14 },
  mistakesTitle: { fontSize: 12, fontWeight: '800', marginBottom: 5 },
  mistakeItem: { fontSize: 11, lineHeight: 17, marginTop: 2 },
  gateCard: { borderRadius: 20, borderWidth: 1.5, marginTop: 16, padding: 16 },
  gateTitle: { fontSize: 15, fontWeight: '800' },
  gateSub: { fontSize: 12, lineHeight: 17, marginTop: 5 },
  saveGateBtn: { alignItems: 'center', borderRadius: 12, borderWidth: 1, marginTop: 12, paddingVertical: 10 },
  saveGateBtnText: { fontSize: 12, fontWeight: '800' },
  applyActionsRow: { flexDirection: 'row', gap: 8, marginTop: 14 },
  applyBtn: { alignItems: 'center', borderRadius: 12, flex: 1, justifyContent: 'center', minHeight: 46, paddingHorizontal: 12 },
  applyBtnText: { fontSize: 12, fontWeight: '800' },
  extBtn: { alignItems: 'center', borderRadius: 12, borderWidth: 1, flex: 1, justifyContent: 'center', minHeight: 46, paddingHorizontal: 12 },
  extBtnText: { fontSize: 12, fontWeight: '800' },
  sourceUrls: { fontSize: 10, lineHeight: 14, marginTop: 12 },
});
