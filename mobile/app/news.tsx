import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Linking,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';

import { FadeSlideIn, ScalePressable, SkeletonCard } from '@/components/ui/Motion';
import { cardShadow, radii } from '@/constants/theme';
import { useAuth } from '@/contexts/AuthContext';
import { useTheme } from '@/contexts/ThemeContext';
import {
  listDomainNews,
  listSavedNewsIds,
  NEWS_CATEGORY_LABELS,
  NEWS_DOMAIN_LABELS,
  refreshDomainNewsIfDue,
  targetNewsDomainsForStudent,
  toggleNewsBookmark,
  type DomainNewsItem,
  type NewsDomainSlug,
} from '@/lib/news';
import { getScholarshipProfile, type ScholarshipProfile } from '@/lib/scholarships';

const ALL_DOMAINS: NewsDomainSlug[] = [
  'cse_it',
  'ece_eee',
  'civil_arch',
  'mechanical',
  'biotech_med',
  'healthcare',
  'sports',
  'startups_careers',
  'abroad_admissions',
  'scholarships_policy',
];

function relativeTime(isoDate: string): string {
  const diffMs = Date.now() - new Date(isoDate).getTime();
  const hrs = Math.max(0, Math.floor(diffMs / 3_600_000));
  if (hrs < 1) return 'Just now';
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  return `${days}d ago`;
}

export default function DomainNewsScreen() {
  const router = useRouter();
  const { session } = useAuth();
  const { colors, isDark } = useTheme();
  const userId = session?.user.id;

  const [profile, setProfile] = useState<ScholarshipProfile | null>(null);
  const [items, setItems] = useState<DomainNewsItem[]>([]);
  const [savedIds, setSavedIds] = useState<Set<string>>(new Set());
  const [selectedFilter, setSelectedFilter] = useState<'for_you' | 'saved' | NewsDomainSlug>('for_you');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [syncMessage, setSyncMessage] = useState('');
  const [error, setError] = useState('');

  const myDomains = useMemo(
    () => targetNewsDomainsForStudent(profile?.academic_branch, profile?.interest_domains),
    [profile?.academic_branch, profile?.interest_domains],
  );

  const fetchFeedSnapshot = useCallback(async (triggerIngest: boolean) => {
    const [loadedProfile, loadedSaved] = await Promise.all([
      userId ? getScholarshipProfile(userId) : Promise.resolve(null),
      userId ? listSavedNewsIds(userId) : Promise.resolve(new Set<string>()),
    ]);

    let syncNote = '';
    if (triggerIngest) {
      const added = await refreshDomainNewsIfDue('all');
      if (added > 0) {
        syncNote = `Synced ${added} fresh headline${added === 1 ? '' : 's'} from curated RSS feeds.`;
      }
    }

    let news = await listDomainNews({ limit: 80 });
    if (news.length === 0 && !triggerIngest) {
      const added = await refreshDomainNewsIfDue('all');
      if (added > 0) {
        news = await listDomainNews({ limit: 80 });
        syncNote = `Loaded ${news.length} fresh updates from official domain feeds.`;
      }
    }

    return { loadedProfile, loadedSaved, news, syncNote };
  }, [userId]);

  useEffect(() => {
    let active = true;
    void fetchFeedSnapshot(false)
      .then((snap) => {
        if (!active) return;
        setProfile(snap.loadedProfile);
        setSavedIds(snap.loadedSaved);
        setItems(snap.news);
        if (snap.syncNote) setSyncMessage(snap.syncNote);
        setError('');
      })
      .catch((loadErr) => {
        if (active) setError(loadErr instanceof Error ? loadErr.message : 'Could not load domain news.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, [fetchFeedSnapshot]);

  async function onRefresh() {
    setRefreshing(true);
    try {
      const snap = await fetchFeedSnapshot(true);
      setProfile(snap.loadedProfile);
      setSavedIds(snap.loadedSaved);
      setItems(snap.news);
      if (snap.syncNote) setSyncMessage(snap.syncNote);
      setError('');
    } catch (loadErr) {
      setError(loadErr instanceof Error ? loadErr.message : 'Could not refresh domain news.');
    } finally {
      setRefreshing(false);
    }
  }

  async function handleToggleBookmark(newsId: string) {
    if (!userId) return;
    const isSaved = savedIds.has(newsId);
    const next = new Set(savedIds);
    if (isSaved) next.delete(newsId);
    else next.add(newsId);
    setSavedIds(next);
    try {
      await toggleNewsBookmark(userId, newsId, !isSaved);
    } catch {
      // Revert optimistically on network failure.
      setSavedIds(savedIds);
    }
  }

  const shownItems = useMemo(() => {
    if (selectedFilter === 'saved') {
      return items.filter((item) => savedIds.has(item.id));
    }
    if (selectedFilter === 'for_you') {
      const domainSet = new Set(myDomains);
      const matched = items.filter((item) => domainSet.has(item.domain_slug));
      return matched.length ? matched : items;
    }
    return items.filter((item) => item.domain_slug === selectedFilter);
  }, [items, myDomains, savedIds, selectedFilter]);

  function openArticle(item: DomainNewsItem) {
    router.push({
      pathname: '/browser',
      params: {
        url: item.canonical_url,
        title: item.title,
        programName: item.title,
        authority: item.source_name,
        programSummary: `${item.student_summary} ${item.why_it_matters || ''}`.slice(0, 600),
      },
    });
  }

  function discussInVoice(item: DomainNewsItem) {
    const prompt = `Explain this ${NEWS_DOMAIN_LABELS[item.domain_slug]} news for a student and how it affects skills or internships: "${item.title}" — ${item.student_summary}`;
    router.push({
      pathname: '/counselor',
      params: { initialPrompt: prompt.slice(0, 280) },
    });
  }

  return (
    <SafeAreaView edges={['top', 'bottom']} style={[styles.safeArea, { backgroundColor: colors.background }]}>
      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={
          <RefreshControl onRefresh={() => void onRefresh()} refreshing={refreshing} tintColor={colors.primary} />
        }
      >
        <View style={styles.topRow}>
          <ScalePressable onPress={() => router.back()} style={styles.backBtn}>
            <Text style={[styles.backText, { color: colors.primary }]}>← Back</Text>
          </ScalePressable>
          <ScalePressable
            onPress={() => void onRefresh()}
            style={[styles.syncBtn, { backgroundColor: colors.primarySoft, borderColor: colors.primaryBorder }]}
          >
            {refreshing ? (
              <ActivityIndicator color={colors.primary} size="small" />
            ) : (
              <Text style={[styles.syncText, { color: colors.primary }]}>Sync feeds ↻</Text>
            )}
          </ScalePressable>
        </View>

        <FadeSlideIn delay={0}>
          <Text style={[styles.eyebrow, { color: colors.primary }]}>DOMAIN PULSE · RSS-FIRST</Text>
          <Text style={[styles.title, { color: colors.ink }]}>Market & Branch Updates</Text>
          <Text style={[styles.subtitle, { color: colors.muted }]}>
            Curated software releases, hardware/chip launches, AEC/Civil tools, healthcare & sports news summarized once for students.
          </Text>
        </FadeSlideIn>

        <FadeSlideIn delay={40}>
          <ScrollView contentContainerStyle={styles.filterRow} horizontal showsHorizontalScrollIndicator={false}>
            <ScalePressable
              onPress={() => setSelectedFilter('for_you')}
              style={[
                styles.chip,
                {
                  backgroundColor: selectedFilter === 'for_you' ? colors.primarySoft : colors.surface,
                  borderColor: selectedFilter === 'for_you' ? colors.primary : colors.line,
                },
              ]}
            >
              <Text style={[styles.chipText, { color: selectedFilter === 'for_you' ? colors.primary : colors.muted }]}>
                For My Profile
              </Text>
            </ScalePressable>
            <ScalePressable
              onPress={() => setSelectedFilter('saved')}
              style={[
                styles.chip,
                {
                  backgroundColor: selectedFilter === 'saved' ? colors.primarySoft : colors.surface,
                  borderColor: selectedFilter === 'saved' ? colors.primary : colors.line,
                },
              ]}
            >
              <Text style={[styles.chipText, { color: selectedFilter === 'saved' ? colors.primary : colors.muted }]}>
                Saved ({savedIds.size})
              </Text>
            </ScalePressable>
            {ALL_DOMAINS.map((slug) => {
              const active = selectedFilter === slug;
              return (
                <ScalePressable
                  key={slug}
                  onPress={() => setSelectedFilter(slug)}
                  style={[
                    styles.chip,
                    {
                      backgroundColor: active ? colors.primarySoft : colors.surface,
                      borderColor: active ? colors.primary : colors.line,
                    },
                  ]}
                >
                  <Text style={[styles.chipText, { color: active ? colors.primary : colors.muted }]}>
                    {NEWS_DOMAIN_LABELS[slug]}
                  </Text>
                </ScalePressable>
              );
            })}
          </ScrollView>
        </FadeSlideIn>

        {syncMessage ? (
          <View style={[styles.infoBanner, { backgroundColor: colors.primarySoft, borderColor: colors.primaryBorder }]}>
            <Text style={[styles.infoBannerText, { color: colors.primary }]}>{syncMessage}</Text>
          </View>
        ) : null}

        {loading ? (
          <>
            <SkeletonCard lines={3} />
            <SkeletonCard lines={3} />
            <SkeletonCard lines={3} />
          </>
        ) : null}

        {error ? <Text style={[styles.error, { color: colors.danger }]}>{error}</Text> : null}

        {!loading && !error && shownItems.length === 0 ? (
          <View style={[styles.emptyCard, { backgroundColor: colors.surface, borderColor: colors.line }]}>
            <Text style={[styles.emptyTitle, { color: colors.ink }]}>No headlines in this view yet</Text>
            <Text style={[styles.emptySub, { color: colors.muted }]}>
              Tap Sync feeds above to fetch fresh official RSS & blog updates across all domains.
            </Text>
          </View>
        ) : null}

        {!loading && !error
          ? shownItems.map((item, idx) => {
              const isSaved = savedIds.has(item.id);
              return (
                <FadeSlideIn key={item.id} delay={Math.min(idx, 6) * 40}>
                  <View
                    style={[
                      styles.card,
                      cardShadow(colors, isDark),
                      { backgroundColor: colors.surface, borderColor: colors.line },
                    ]}
                  >
                    <View style={styles.cardMetaRow}>
                      <View style={[styles.domainPill, { backgroundColor: colors.primarySoft }]}>
                        <Text style={[styles.domainPillText, { color: colors.primary }]}>
                          {NEWS_DOMAIN_LABELS[item.domain_slug]} · {NEWS_CATEGORY_LABELS[item.category_tag] || 'Update'}
                        </Text>
                      </View>
                      <Text style={[styles.timeText, { color: colors.muted }]}>
                        {relativeTime(item.published_at)}
                      </Text>
                    </View>

                    <Text style={[styles.itemTitle, { color: colors.ink }]}>{item.title}</Text>
                    <Text style={[styles.sourceText, { color: colors.muted }]}>{item.source_name}</Text>

                    <Text style={[styles.summaryText, { color: colors.inkSecondary }]}>
                      {item.student_summary}
                    </Text>

                    {item.why_it_matters ? (
                      <View style={[styles.whyBox, { backgroundColor: colors.surfaceMuted }]}>
                        <Text style={[styles.whyLabel, { color: colors.primary }]}>WHY IT MATTERS FOR YOU</Text>
                        <Text style={[styles.whyText, { color: colors.inkSecondary }]}>{item.why_it_matters}</Text>
                      </View>
                    ) : null}

                    <View style={styles.actionsRow}>
                      <ScalePressable
                        onPress={() => openArticle(item)}
                        style={[styles.primaryBtn, { backgroundColor: colors.primary }]}
                      >
                        <Text style={[styles.primaryBtnText, { color: colors.onPrimary }]}>Read in app →</Text>
                      </ScalePressable>
                      <ScalePressable
                        onPress={() => void Linking.openURL(item.canonical_url)}
                        style={[styles.secondaryBtn, { backgroundColor: colors.surfaceMuted }]}
                      >
                        <Text style={[styles.secondaryBtnText, { color: colors.ink }]}>External ↗</Text>
                      </ScalePressable>
                      <ScalePressable
                        onPress={() => discussInVoice(item)}
                        style={[styles.secondaryBtn, { backgroundColor: colors.primarySoft }]}
                      >
                        <Text style={[styles.secondaryBtnText, { color: colors.primary }]}>🎙 Discuss</Text>
                      </ScalePressable>
                      <ScalePressable
                        onPress={() => void handleToggleBookmark(item.id)}
                        style={[styles.secondaryBtn, { backgroundColor: colors.surfaceMuted }]}
                      >
                        <Text style={[styles.secondaryBtnText, { color: isSaved ? colors.primary : colors.muted }]}>
                          {isSaved ? '★ Saved' : '☆ Save'}
                        </Text>
                      </ScalePressable>
                    </View>
                  </View>
                </FadeSlideIn>
              );
            })
          : null}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1 },
  content: { padding: 18, paddingBottom: 42 },
  topRow: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between', marginBottom: 12 },
  backBtn: { paddingVertical: 6 },
  backText: { fontSize: 13, fontWeight: '800' },
  syncBtn: { borderRadius: radii.pill, borderWidth: 1, minWidth: 94, paddingHorizontal: 12, paddingVertical: 7, alignItems: 'center' },
  syncText: { fontSize: 11, fontWeight: '800' },
  eyebrow: { fontSize: 10, fontWeight: '800', letterSpacing: 1.4 },
  title: { fontSize: 27, fontWeight: '800', letterSpacing: -0.5, marginTop: 4 },
  subtitle: { fontSize: 12, lineHeight: 18, marginTop: 6 },
  filterRow: { gap: 7, marginBottom: 12, marginTop: 14 },
  chip: { borderRadius: radii.pill, borderWidth: 1, paddingHorizontal: 12, paddingVertical: 8 },
  chipText: { fontSize: 11, fontWeight: '800' },
  infoBanner: { borderRadius: 12, borderWidth: 1, marginBottom: 12, padding: 11 },
  infoBannerText: { fontSize: 11, fontWeight: '700' },
  error: { fontSize: 12, marginTop: 10 },
  emptyCard: { alignItems: 'center', borderRadius: radii.card, borderWidth: 1, marginTop: 12, padding: 24 },
  emptyTitle: { fontSize: 15, fontWeight: '800' },
  emptySub: { fontSize: 12, lineHeight: 18, marginTop: 6, textAlign: 'center' },
  card: { borderRadius: 20, borderWidth: 1, marginBottom: 12, padding: 16 },
  cardMetaRow: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between' },
  domainPill: { borderRadius: radii.pill, maxWidth: '78%', paddingHorizontal: 10, paddingVertical: 4 },
  domainPillText: { fontSize: 10, fontWeight: '800' },
  timeText: { fontSize: 10, fontWeight: '700' },
  itemTitle: { fontSize: 16, fontWeight: '800', lineHeight: 22, marginTop: 10 },
  sourceText: { fontSize: 11, fontWeight: '600', marginTop: 3 },
  summaryText: { fontSize: 12, lineHeight: 18, marginTop: 9 },
  whyBox: { borderRadius: 12, marginTop: 10, padding: 10 },
  whyLabel: { fontSize: 9, fontWeight: '800', letterSpacing: 0.9 },
  whyText: { fontSize: 11, lineHeight: 16, marginTop: 3 },
  actionsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 7, marginTop: 13 },
  primaryBtn: { borderRadius: 11, justifyContent: 'center', minHeight: 37, paddingHorizontal: 13 },
  primaryBtnText: { fontSize: 11, fontWeight: '800' },
  secondaryBtn: { borderRadius: 11, justifyContent: 'center', minHeight: 37, paddingHorizontal: 11 },
  secondaryBtnText: { fontSize: 11, fontWeight: '800' },
});
