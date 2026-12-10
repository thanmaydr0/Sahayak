import { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Linking, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';

import { FadeSlideIn, HeroGlowBackdrop, ScalePressable, SkeletonCard } from '@/components/ui/Motion';
import { cardShadow, radii } from '@/constants/theme';
import { useAuth } from '@/contexts/AuthContext';
import { useTheme } from '@/contexts/ThemeContext';
import {
  discoverOpportunities,
  OPPORTUNITY_KIND_LABELS,
  OPPORTUNITY_TRUST_LABELS,
  type OpportunityFilterKind,
  type OpportunityKind,
  type OpportunityProgram,
} from '@/lib/opportunities';
import {
  ACADEMIC_BRANCH_OPTIONS,
  discoverScholarships,
  getScholarshipProfile,
  listScholarshipPrograms,
  matchScholarships,
  resolveProgramLinks,
  type PrimaryFocus,
  type ScholarshipMatch,
  type ScholarshipProfile,
} from '@/lib/scholarships';
import {
  listSavedOpportunities,
  makeWishlistKey,
  removeFromWishlist,
  saveToWishlist,
  type SavedOpportunity,
} from '@/lib/wishlist';

type ExploreSegment = 'scholarship' | 'govt_internship' | 'private_opportunity' | 'higher_studies' | 'health_sports' | 'saved';

const SEGMENTS: { id: ExploreSegment; label: string }[] = [
  { id: 'scholarship', label: 'Scholarships' },
  { id: 'govt_internship', label: 'Govt Interns' },
  { id: 'private_opportunity', label: 'Startups & Jobs' },
  { id: 'higher_studies', label: 'Abroad Masters' },
  { id: 'health_sports', label: 'Health & Sports' },
  { id: 'saved', label: 'Saved Wishlist' },
];

const matchLabels: Record<ScholarshipMatch['status'], string> = {
  likely_candidate: 'Likely fit · verify on portal',
  possible: 'Possible fit',
  not_eligible: 'Does not match listed rules',
  closed: 'Applications closed',
  needs_review: 'Eligibility needs review',
};

function focusToSegment(focus: PrimaryFocus | undefined): ExploreSegment {
  if (focus === 'govt_internships') return 'govt_internship';
  if (focus === 'private_opportunities') return 'private_opportunity';
  if (focus === 'higher_studies') return 'higher_studies';
  if (focus === 'healthcare' || focus === 'sports') return 'health_sports';
  return 'scholarship';
}

function formatDate(value: string | null) {
  if (!value) return 'Rolling / check portal';
  return new Date(`${value}T00:00:00`).toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

export default function ExploreHubScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ segment?: string | string[] }>();
  const paramSegment = Array.isArray(params.segment) ? params.segment[0] : params.segment;
  const { session } = useAuth();
  const { colors, isDark } = useTheme();
  const userId = session?.user.id;

  const [manualSegment, setManualSegment] = useState<{ forParam: string | undefined; segment: ExploreSegment } | null>(null);

  const [profile, setProfile] = useState<ScholarshipProfile | null>(null);
  const [matches, setMatches] = useState<ScholarshipMatch[]>([]);
  const [opportunities, setOpportunities] = useState<OpportunityProgram[]>([]);
  const [savedItems, setSavedItems] = useState<SavedOpportunity[]>([]);
  const [loadedOppKey, setLoadedOppKey] = useState('');
  const [loading, setLoading] = useState(true);
  const [oppRefreshing, setOppRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [query, setQuery] = useState('');
  const [searchFocused, setSearchFocused] = useState(false);
  const [filterMode, setFilterMode] = useState<'active' | 'likely' | 'all'>('active');
  const [refreshingDiscovery, setRefreshingDiscovery] = useState(false);
  const [discoveryMessage, setDiscoveryMessage] = useState('Checking state portals and live schemes…');

  const validParamSegment = SEGMENTS.some((s) => s.id === paramSegment) ? (paramSegment as ExploreSegment) : null;
  const segment: ExploreSegment = manualSegment && manualSegment.forParam === paramSegment
    ? manualSegment.segment
    : validParamSegment ?? focusToSegment(profile?.primary_focus);

  function setSegment(nextSegment: ExploreSegment) {
    setManualSegment({ forParam: paramSegment, segment: nextSegment });
  }

  const savedKeysSet = useMemo(() => new Set(savedItems.map((s) => s.item_key)), [savedItems]);

  useFocusEffect(useCallback(() => {
    let active = true;
    if (!userId) return () => { active = false; };
    setLoading(true);
    setDiscoveryMessage('Checking state portals and live web schemes…');
    Promise.all([getScholarshipProfile(userId), listScholarshipPrograms(), listSavedOpportunities(userId)])
      .then(async ([studentProfile, programs, wishlist]) => {
        if (!active) return;
        setProfile(studentProfile);
        setSavedItems(wishlist);
        if (!studentProfile) {
          setMatches([]);
          setError('Complete your student profile to see personalized matches.');
          return;
        }

        let livePrograms: Awaited<ReturnType<typeof discoverScholarships>>['programs'] = [];
        if (studentProfile.domicile_state) {
          try {
            const discovery = await discoverScholarships(
              studentProfile.domicile_state,
              studentProfile.academic_year,
              false,
              {
                educationLevel: studentProfile.education_level,
                courseName: studentProfile.course_name || studentProfile.academic_branch,
              },
            );
            if (!active) return;
            livePrograms = discovery.programs;
            const knownNames = new Set(programs.map((program) => program.name.trim().toLowerCase()));
            const addedCount = livePrograms.filter((program) => !knownNames.has(program.name.trim().toLowerCase())).length;
            setDiscoveryMessage(
              discovery.detail
                || `${discovery.cached ? 'Saved live search' : 'Live web search'} · ${livePrograms.length} leads · ${addedCount} new · checked ${discovery.checkedAt ? formatDate(discovery.checkedAt.slice(0, 10)) : 'just now'}`,
            );
          } catch {
            if (!active) return;
            setDiscoveryMessage('Showing curated catalogue & matched tracks.');
          }
        } else {
          setDiscoveryMessage('Add your domicile state to discover state scholarships.');
        }

        const knownNames = new Set(programs.map((program) => program.name.trim().toLowerCase()));
        const newLeads = livePrograms.filter((program) => !knownNames.has(program.name.trim().toLowerCase()));
        setMatches(matchScholarships([...programs, ...newLeads], studentProfile));
        setError('');
      })
      .catch((loadError) => {
        if (active) setError(loadError instanceof Error ? loadError.message : 'Opportunities could not be loaded.');
      })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [userId]));

  const currentOppKey = `${segment}:${profile?.academic_branch || ''}:${query.trim().toLowerCase()}`;
  const oppLoading = segment !== 'scholarship' && segment !== 'saved' && (oppRefreshing || loadedOppKey !== currentOppKey);

  const fetchSegmentItems = useCallback(async (targetSegment: ExploreSegment, refresh: boolean) => {
    if (targetSegment === 'scholarship' || targetSegment === 'saved') return [] as OpportunityProgram[];
    if (targetSegment === 'health_sports') {
      const [health, sports] = await Promise.all([
        discoverOpportunities({ kind: 'healthcare_scheme', profile, query, refresh }),
        discoverOpportunities({ kind: 'sports_grant', profile, query, refresh }),
      ]);
      return [...health.results, ...sports.results];
    }
    const kind: OpportunityFilterKind = targetSegment;
    const res = await discoverOpportunities({ kind, profile, query, refresh });
    return res.results;
  }, [profile, query]);

  useEffect(() => {
    if (segment === 'scholarship' || segment === 'saved') return;
    let active = true;
    void fetchSegmentItems(segment, false)
      .then((rows) => {
        if (!active) return;
        setOpportunities(rows);
        setLoadedOppKey(currentOppKey);
      })
      .catch(() => {
        if (active) setLoadedOppKey(currentOppKey);
      });
    return () => { active = false; };
  }, [currentOppKey, fetchSegmentItems, segment]);

  const shownMatches = useMemo(() => matches.filter((match) => {
    const q = query.trim().toLowerCase();
    const includesQuery = !q || `${match.program.name} ${match.program.authority} ${match.program.benefit_amount || ''}`.toLowerCase().includes(q);
    if (!includesQuery) return false;
    if (filterMode === 'likely') return match.status === 'likely_candidate';
    if (filterMode === 'active') return match.status !== 'closed';
    return true;
  }), [filterMode, matches, query]);

  const shownOpportunities = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return opportunities;
    return opportunities.filter((item) =>
      `${item.title} ${item.organization} ${item.summary} ${item.country} ${item.stipend_or_grant_text || ''}`
        .toLowerCase()
        .includes(q),
    );
  }, [opportunities, query]);

  const shownSaved = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return savedItems;
    return savedItems.filter((item) =>
      `${item.title} ${item.organization} ${item.summary || ''} ${item.benefit_or_stipend || ''}`
        .toLowerCase()
        .includes(q),
    );
  }, [savedItems, query]);

  const openCount = matches.filter((item) => item.status !== 'closed').length;
  const branchShort = ACADEMIC_BRANCH_OPTIONS.find((b) => b.value === profile?.academic_branch)?.shortLabel;

  function openPrepareChecklist(payload: {
    title: string;
    organization: string;
    kind: OpportunityKind;
    officialUrl: string;
    applicationUrl?: string | null;
    guidelineUrl?: string | null;
    faqUrl?: string | null;
    summary?: string | null;
    benefit?: string | null;
    deadline?: string | null;
  }) {
    router.push({
      pathname: '/prepare',
      params: {
        title: payload.title,
        organization: payload.organization,
        kind: payload.kind,
        officialUrl: payload.officialUrl,
        applicationUrl: payload.applicationUrl || '',
        guidelineUrl: payload.guidelineUrl || '',
        faqUrl: payload.faqUrl || '',
        summary: (payload.summary || '').slice(0, 600),
        benefit: payload.benefit || '',
        deadline: payload.deadline || '',
      },
    });
  }

  async function toggleWishlist(payload: {
    title: string;
    organization: string;
    kind: OpportunityKind;
    officialUrl: string;
    applicationUrl?: string | null;
    guidelineUrl?: string | null;
    summary?: string | null;
    benefit?: string | null;
    deadline?: string | null;
  }) {
    if (!userId) return;
    const key = makeWishlistKey(payload.officialUrl, payload.title);
    if (savedKeysSet.has(key)) {
      setSavedItems((prev) => prev.filter((item) => item.item_key !== key));
      await removeFromWishlist(userId, key);
    } else {
      const saved = await saveToWishlist(userId, {
        item_key: key,
        item_kind: payload.kind,
        title: payload.title,
        organization: payload.organization,
        official_url: payload.officialUrl,
        application_url: payload.applicationUrl || null,
        guideline_url: payload.guidelineUrl || null,
        summary: payload.summary || null,
        benefit_or_stipend: payload.benefit || null,
        deadline_date: payload.deadline && /^\d{4}-\d{2}-\d{2}$/.test(payload.deadline) ? payload.deadline : null,
      });
      setSavedItems((prev) => [saved, ...prev.filter((item) => item.item_key !== key)]);
    }
  }

  async function refreshCurrentTab() {
    if (refreshingDiscovery) return;
    setRefreshingDiscovery(true);
    try {
      if (segment === 'saved' && userId) {
        setSavedItems(await listSavedOpportunities(userId));
      } else if (segment === 'scholarship') {
        if (!profile?.domicile_state) return;
        const result = await discoverScholarships(
          profile.domicile_state,
          profile.academic_year,
          true,
          {
            educationLevel: profile.education_level,
            courseName: profile.course_name || profile.academic_branch,
          },
        );
        const curatedOnly = matches.map((match) => match.program).filter((program) => program.source_id !== 'live-web-discovery');
        const knownNames = new Set(curatedOnly.map((program) => program.name.trim().toLowerCase()));
        const newLeads = result.programs.filter((program) => !knownNames.has(program.name.trim().toLowerCase()));
        setMatches(matchScholarships([...curatedOnly, ...newLeads], profile));
        setDiscoveryMessage(
          result.detail
            || `${result.cached ? 'Saved live search' : 'Live web search'} · ${result.programs.length} leads · ${newLeads.length} new`,
        );
      } else {
        setOppRefreshing(true);
        try {
          const rows = await fetchSegmentItems(segment, true);
          setOpportunities(rows);
          setLoadedOppKey(currentOppKey);
        } finally {
          setOppRefreshing(false);
        }
      }
    } catch {
      setDiscoveryMessage('Live web search is unavailable right now. Showing curated listings.');
    } finally {
      setRefreshingDiscovery(false);
    }
  }

  return (
    <SafeAreaView edges={['top']} style={[styles.safeArea, { backgroundColor: colors.background }]}>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <FadeSlideIn delay={0}>
          <View style={styles.headerRow}>
            <View style={styles.headerText}>
              <Text style={[styles.eyebrow, { color: colors.primary }]}>MULTI-DOMAIN EXPLORER</Text>
              <Text style={[styles.title, { color: colors.ink }]}>Opportunities Hub</Text>
            </View>
            <ScalePressable
              onPress={() => router.push('/onboarding')}
              style={[styles.editButton, { backgroundColor: colors.primarySoft, borderColor: colors.primaryBorder }]}
            >
              <Text style={[styles.editText, { color: colors.primary }]}>Edit profile</Text>
            </ScalePressable>
          </View>
        </FadeSlideIn>

        <FadeSlideIn delay={35}>
          <ScrollView contentContainerStyle={styles.segmentScroll} horizontal showsHorizontalScrollIndicator={false}>
            {SEGMENTS.map((seg) => {
              const active = segment === seg.id;
              const label = seg.id === 'saved' ? `★ Saved (${savedItems.length})` : seg.label;
              return (
                <ScalePressable
                  key={seg.id}
                  onPress={() => setSegment(seg.id)}
                  pressScale={0.95}
                  style={[
                    styles.segmentPill,
                    {
                      backgroundColor: active ? colors.primary : colors.surface,
                      borderColor: active ? colors.primary : colors.line,
                    },
                  ]}
                >
                  <Text style={[styles.segmentText, { color: active ? colors.onPrimary : colors.inkSecondary }]}>
                    {label}
                  </Text>
                </ScalePressable>
              );
            })}
          </ScrollView>
        </FadeSlideIn>

        <FadeSlideIn delay={60}>
          <View
            style={[
              styles.hero,
              cardShadow(colors, isDark),
              { backgroundColor: colors.heroBg, borderColor: colors.heroBorder },
            ]}
          >
            <HeroGlowBackdrop />
            <Text style={[styles.heroEyebrow, { color: colors.heroSubtext }]}>
              {profile?.academic_year ?? '2026-27'} · {profile?.domicile_state ? profile.domicile_state.toUpperCase() : 'INDIA'}
              {branchShort ? ` · ${branchShort.toUpperCase()}` : ''}
            </Text>
            <Text style={[styles.heroTitle, { color: colors.heroText }]}>
              {segment === 'saved'
                ? `${shownSaved.length} saved item${shownSaved.length === 1 ? '' : 's'} in wishlist`
                : segment === 'scholarship'
                  ? (loading ? 'Checking scholarships…' : `${openCount} scholarships to review`)
                  : (oppLoading ? 'Gathering opportunities…' : `${shownOpportunities.length} matched ${SEGMENTS.find((s) => s.id === segment)?.label.toLowerCase()}`)}
            </Text>
            <Text style={[styles.heroBody, { color: colors.heroSubtext }]}>
              {segment === 'saved'
                ? 'Gather required certificates at your pace — your AI checklist ticks stay saved here.'
                : 'Every item unlocks a deep AI requirements checklist before applying in-app or externally.'}
            </Text>
            <View style={[styles.discoveryRow, { borderTopColor: 'rgba(255,255,255,0.18)' }]}>
              <Text style={[styles.discoveryStatus, { color: colors.heroSubtext }]}>
                {segment === 'scholarship' ? discoveryMessage : 'Deep checklist + External Browser ↗ available on every card'}
              </Text>
              <ScalePressable
                accessibilityRole="button"
                disabled={refreshingDiscovery}
                onPress={() => void refreshCurrentTab()}
                style={[styles.discoveryButton, { backgroundColor: colors.accent }]}
              >
                {refreshingDiscovery ? (
                  <ActivityIndicator color={colors.accentInk} size="small" />
                ) : (
                  <Text style={[styles.discoveryButtonText, { color: colors.accentInk }]}>Refresh ↻</Text>
                )}
              </ScalePressable>
            </View>
          </View>
        </FadeSlideIn>

        <FadeSlideIn delay={95}>
          <View
            style={[
              styles.searchBox,
              {
                backgroundColor: colors.surface,
                borderColor: searchFocused ? colors.primary : colors.line,
              },
            ]}
          >
            <Text style={[styles.searchIcon, { color: colors.primary }]}>⌕</Text>
            <TextInput
              accessibilityLabel="Search opportunities"
              onBlur={() => setSearchFocused(false)}
              onChangeText={setQuery}
              onFocus={() => setSearchFocused(true)}
              placeholder={
                segment === 'saved'
                  ? 'Filter saved scholarships or internships…'
                  : segment === 'scholarship'
                    ? 'Search scholarship, ministry, single child…'
                    : 'Filter by skill, company, country, or stipend…'
              }
              placeholderTextColor={colors.muted}
              style={[styles.searchInput, { color: colors.ink }]}
              value={query}
            />
            {query ? (
              <Pressable onPress={() => setQuery('')} style={styles.clearBtn}>
                <Text style={[styles.clearBtnText, { color: colors.muted }]}>✕</Text>
              </Pressable>
            ) : null}
          </View>

          {segment === 'scholarship' ? (
            <View style={styles.filterRow}>
              {[
                { id: 'active' as const, label: 'Open / active' },
                { id: 'likely' as const, label: 'Likely fit' },
                { id: 'all' as const, label: 'Include closed' },
              ].map((chip) => {
                const active = filterMode === chip.id;
                return (
                  <ScalePressable
                    key={chip.id}
                    onPress={() => setFilterMode(chip.id)}
                    pressScale={0.95}
                    style={[
                      styles.filter,
                      {
                        backgroundColor: active ? colors.primarySoft : colors.surface,
                        borderColor: active ? colors.primary : colors.line,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.filterText,
                        { color: active ? colors.primary : colors.muted },
                        active && styles.filterTextActive,
                      ]}
                    >
                      {chip.label}
                    </Text>
                  </ScalePressable>
                );
              })}
            </View>
          ) : null}
        </FadeSlideIn>

        {(segment === 'scholarship' ? loading : oppLoading) ? (
          <>
            <SkeletonCard lines={4} />
            <SkeletonCard lines={4} />
          </>
        ) : null}

        {error && segment === 'scholarship' ? (
          <View style={[styles.emptyCard, { backgroundColor: colors.surface, borderColor: colors.line }]}>
            <Text style={[styles.emptyTitle, { color: colors.ink }]}>{error}</Text>
            {!profile ? (
              <ScalePressable
                onPress={() => router.push('/onboarding')}
                style={[styles.retryButton, { backgroundColor: colors.primary }]}
              >
                <Text style={[styles.retryText, { color: colors.onPrimary }]}>Complete student profile</Text>
              </ScalePressable>
            ) : null}
          </View>
        ) : null}

        {segment === 'saved' && !loading && shownSaved.length === 0 ? (
          <View style={[styles.emptyCard, { backgroundColor: colors.surface, borderColor: colors.line }]}>
            <Text style={[styles.emptyTitle, { color: colors.ink }]}>Your wishlist is empty</Text>
            <Text style={[styles.emptySub, { color: colors.muted }]}>
              Tap ☆ Save on any scholarship, internship, or Master&apos;s fellowship to keep it here and track document readiness.
            </Text>
          </View>
        ) : null}

        {segment === 'saved' && shownSaved.map((item, idx) => {
          const totalMandatory = (item.checklist_json?.checklist_items ?? []).filter((x) => x.mandatory).length;
          const doneMandatory = (item.checklist_json?.checklist_items ?? []).filter(
            (x) => x.mandatory && item.checked_item_ids.includes(x.id),
          ).length;

          return (
            <FadeSlideIn key={item.item_key} delay={Math.min(idx, 5) * 35}>
              <View
                style={[
                  styles.programCard,
                  cardShadow(colors, isDark),
                  { backgroundColor: colors.surface, borderColor: colors.line },
                ]}
              >
                <View style={styles.statusRow}>
                  <View style={[styles.statusPill, { backgroundColor: colors.primarySoft }]}>
                    <Text style={[styles.statusText, { color: colors.primary }]}>
                      {OPPORTUNITY_KIND_LABELS[item.item_kind] || item.item_kind}
                    </Text>
                  </View>
                  <ScalePressable
                    onPress={() => userId && void removeFromWishlist(userId, item.item_key).then(() =>
                      setSavedItems((prev) => prev.filter((x) => x.item_key !== item.item_key)),
                    )}
                    style={[styles.saveBadge, { backgroundColor: colors.surfaceMuted }]}
                  >
                    <Text style={[styles.saveBadgeText, { color: colors.primary }]}>★ Saved</Text>
                  </ScalePressable>
                </View>

                <Text style={[styles.programTitle, { color: colors.ink }]}>{item.title}</Text>
                <Text style={[styles.authority, { color: colors.primary }]}>{item.organization}</Text>
                {item.benefit_or_stipend ? (
                  <View style={[styles.benefitBadge, { backgroundColor: colors.accentSoft }]}>
                    <Text style={[styles.benefitBadgeText, { color: colors.warningText }]}>{item.benefit_or_stipend}</Text>
                  </View>
                ) : null}
                {item.summary ? (
                  <Text style={[styles.summary, { color: colors.inkSecondary }]}>{item.summary}</Text>
                ) : null}
                {totalMandatory > 0 ? (
                  <Text style={[styles.reason, { color: colors.primary, marginTop: 8 }]}>
                    Checklist progress: {doneMandatory}/{totalMandatory} required items ready
                  </Text>
                ) : null}

                <View style={styles.cardActions}>
                  <ScalePressable
                    onPress={() => openPrepareChecklist({
                      title: item.title,
                      organization: item.organization,
                      kind: item.item_kind,
                      officialUrl: item.official_url,
                      applicationUrl: item.application_url,
                      guidelineUrl: item.guideline_url,
                      summary: item.summary,
                      benefit: item.benefit_or_stipend,
                      deadline: item.deadline_date,
                    })}
                    style={[styles.primaryAction, { backgroundColor: colors.primary }]}
                  >
                    <Text style={[styles.primaryActionText, { color: colors.onPrimary }]}>
                      Open Checklist & Apply →
                    </Text>
                  </ScalePressable>
                  <ScalePressable
                    onPress={() => void Linking.openURL(item.application_url || item.official_url)}
                    style={[styles.secondaryAction, { backgroundColor: colors.surfaceMuted }]}
                  >
                    <Text style={[styles.secondaryActionText, { color: colors.ink }]}>External ↗</Text>
                  </ScalePressable>
                </View>
              </View>
            </FadeSlideIn>
          );
        })}

        {segment === 'scholarship' && !loading && !error && shownMatches.map((match, index) => {
          const links = resolveProgramLinks(match.program);
          const itemKey = makeWishlistKey(links.primaryUrl, match.program.name);
          const isSaved = savedKeysSet.has(itemKey);
          const badgeTone = match.status === 'closed'
            ? { bg: colors.surfaceMuted, fg: colors.muted }
            : match.status === 'likely_candidate'
              ? { bg: colors.primarySoft, fg: colors.primary }
              : { bg: colors.warningSoft, fg: colors.warning };

          return (
            <FadeSlideIn key={match.program.id} delay={Math.min(index, 6) * 40}>
              <View
                style={[
                  styles.programCard,
                  cardShadow(colors, isDark),
                  { backgroundColor: colors.surface, borderColor: colors.line },
                ]}
              >
                <View style={styles.statusRow}>
                  <View style={[styles.statusPill, { backgroundColor: badgeTone.bg }]}>
                    <Text style={[styles.statusText, { color: badgeTone.fg }]}>{matchLabels[match.status]}</Text>
                  </View>
                  <ScalePressable
                    onPress={() => void toggleWishlist({
                      title: match.program.name,
                      organization: match.program.authority,
                      kind: 'scholarship',
                      officialUrl: links.primaryUrl,
                      applicationUrl: links.nspApplyUrl,
                      guidelineUrl: links.guidelineUrl,
                      summary: match.program.ai_summary || match.program.summary,
                      benefit: match.program.benefit_amount,
                      deadline: match.program.closes_at,
                    })}
                    style={[styles.saveBadge, { backgroundColor: colors.surfaceMuted }]}
                  >
                    <Text style={[styles.saveBadgeText, { color: isSaved ? colors.primary : colors.muted }]}>
                      {isSaved ? '★ Saved' : '☆ Save'}
                    </Text>
                  </ScalePressable>
                </View>

                <Text style={[styles.programTitle, { color: colors.ink }]}>{match.program.name}</Text>
                <Text style={[styles.authority, { color: colors.primary }]}>{match.program.authority}</Text>

                {match.program.benefit_amount ? (
                  <View style={[styles.benefitBadge, { backgroundColor: colors.primarySoft }]}>
                    <Text style={[styles.benefitBadgeText, { color: colors.primary }]}>
                      Benefit: {match.program.benefit_amount}
                    </Text>
                  </View>
                ) : null}

                <Text style={[styles.summary, { color: colors.inkSecondary }]}>
                  {match.program.ai_summary || match.program.summary}
                </Text>

                <View style={[styles.dateRow, { borderColor: colors.line }]}>
                  <Text style={[styles.dateLabel, { color: colors.muted }]}>
                    {match.status === 'closed' ? 'Application closed' : 'Apply by'}
                  </Text>
                  <Text style={[styles.dateValue, { color: colors.ink }]}>{formatDate(match.program.closes_at)}</Text>
                </View>

                {match.reasons.length > 0 ? (
                  <View style={styles.reasonList}>
                    {match.reasons.slice(0, 3).map((reason) => (
                      <Text key={reason} style={[styles.reason, { color: colors.primary }]}>✓ {reason}</Text>
                    ))}
                  </View>
                ) : null}

                <View style={styles.cardActions}>
                  <ScalePressable
                    onPress={() => openPrepareChecklist({
                      title: match.program.name,
                      organization: match.program.authority,
                      kind: 'scholarship',
                      officialUrl: links.primaryUrl,
                      applicationUrl: links.nspApplyUrl,
                      guidelineUrl: links.guidelineUrl,
                      faqUrl: links.faqUrl,
                      summary: match.program.ai_summary || match.program.summary,
                      benefit: match.program.benefit_amount,
                      deadline: match.program.closes_at,
                    })}
                    style={[styles.primaryAction, { backgroundColor: colors.primary }]}
                  >
                    <Text style={[styles.primaryActionText, { color: colors.onPrimary }]}>Checklist & Apply →</Text>
                  </ScalePressable>
                  <ScalePressable
                    onPress={() => void Linking.openURL(links.nspApplyUrl || links.primaryUrl)}
                    style={[styles.secondaryAction, { backgroundColor: colors.surfaceMuted }]}
                  >
                    <Text style={[styles.secondaryActionText, { color: colors.ink }]}>External ↗</Text>
                  </ScalePressable>
                  {links.guidelineUrl ? (
                    <ScalePressable
                      onPress={() => router.push({
                        pathname: '/browser',
                        params: {
                          url: links.guidelineUrl!,
                          title: `${match.program.name} guidelines`,
                          programName: match.program.name,
                          authority: match.program.authority,
                        },
                      })}
                      style={[styles.secondaryAction, { backgroundColor: colors.primarySoft }]}
                    >
                      <Text style={[styles.secondaryActionText, { color: colors.primary }]}>Guidelines</Text>
                    </ScalePressable>
                  ) : null}
                </View>
              </View>
            </FadeSlideIn>
          );
        })}

        {segment !== 'scholarship' && segment !== 'saved' && !oppLoading && shownOpportunities.map((item, index) => {
          const itemKey = makeWishlistKey(item.official_url, item.title);
          const isSaved = savedKeysSet.has(itemKey);

          return (
            <FadeSlideIn key={item.id} delay={Math.min(index, 6) * 40}>
              <View
                style={[
                  styles.programCard,
                  cardShadow(colors, isDark),
                  { backgroundColor: colors.surface, borderColor: colors.line },
                ]}
              >
                <View style={styles.statusRow}>
                  <View style={[styles.statusPill, { backgroundColor: colors.primarySoft }]}>
                    <Text style={[styles.statusText, { color: colors.primary }]}>
                      {OPPORTUNITY_KIND_LABELS[item.opportunity_kind] || item.opportunity_kind}
                      {item.country !== 'India' ? ` · ${item.country}` : ` · ${item.location_mode}`}
                    </Text>
                  </View>
                  <ScalePressable
                    onPress={() => void toggleWishlist({
                      title: item.title,
                      organization: item.organization,
                      kind: item.opportunity_kind,
                      officialUrl: item.official_url,
                      summary: item.eligibility_summary || item.summary,
                      benefit: item.stipend_or_grant_text,
                      deadline: item.deadline_date,
                    })}
                    style={[styles.saveBadge, { backgroundColor: colors.surfaceMuted }]}
                  >
                    <Text style={[styles.saveBadgeText, { color: isSaved ? colors.primary : colors.muted }]}>
                      {isSaved ? '★ Saved' : '☆ Save'}
                    </Text>
                  </ScalePressable>
                </View>

                <Text style={[styles.programTitle, { color: colors.ink }]}>{item.title}</Text>
                <Text style={[styles.authority, { color: colors.primary }]}>{item.organization}</Text>

                {item.stipend_or_grant_text ? (
                  <View style={[styles.benefitBadge, { backgroundColor: colors.accentSoft }]}>
                    <Text style={[styles.benefitBadgeText, { color: colors.warningText }]}>
                      {item.stipend_or_grant_text}
                    </Text>
                  </View>
                ) : null}

                <Text style={[styles.summary, { color: colors.inkSecondary }]}>{item.summary}</Text>

                {item.eligibility_summary ? (
                  <View style={[styles.unknownBox, { backgroundColor: colors.surfaceMuted, borderColor: colors.line }]}>
                    <Text style={[styles.unknownTitle, { color: colors.ink }]}>Eligibility snapshot</Text>
                    <Text style={[styles.unknownText, { color: colors.muted }]}>{item.eligibility_summary}</Text>
                  </View>
                ) : null}

                {item.match_reasons?.length ? (
                  <View style={styles.reasonList}>
                    {item.match_reasons.map((r) => (
                      <Text key={r} style={[styles.reason, { color: colors.primary }]}>✓ {r}</Text>
                    ))}
                  </View>
                ) : null}

                <View style={styles.cardActions}>
                  <ScalePressable
                    onPress={() => openPrepareChecklist({
                      title: item.title,
                      organization: item.organization,
                      kind: item.opportunity_kind,
                      officialUrl: item.official_url,
                      summary: `${item.eligibility_summary || item.summary} Required docs: ${item.required_docs.join(', ')}`,
                      benefit: item.stipend_or_grant_text,
                      deadline: item.deadline_date,
                    })}
                    style={[styles.primaryAction, { backgroundColor: colors.primary }]}
                  >
                    <Text style={[styles.primaryActionText, { color: colors.onPrimary }]}>Checklist & Apply →</Text>
                  </ScalePressable>
                  <ScalePressable
                    onPress={() => void Linking.openURL(item.official_url)}
                    style={[styles.secondaryAction, { backgroundColor: colors.surfaceMuted }]}
                  >
                    <Text style={[styles.secondaryActionText, { color: colors.ink }]}>External ↗</Text>
                  </ScalePressable>
                  <ScalePressable
                    onPress={() => router.push({
                      pathname: '/(tabs)/voice',
                      params: { initialPrompt: `Explain eligibility and required prep for ${item.title}` },
                    })}
                    style={[styles.secondaryAction, { backgroundColor: colors.primarySoft }]}
                  >
                    <Text style={[styles.secondaryActionText, { color: colors.primary }]}>🎙 Voice</Text>
                  </ScalePressable>
                </View>

                <Text style={[styles.sourceNote, { color: colors.muted }]}>
                  {OPPORTUNITY_TRUST_LABELS[item.source_trust] || 'Catalogue source'} · deadline {formatDate(item.deadline_date)}
                </Text>
              </View>
            </FadeSlideIn>
          );
        })}

        <Text style={[styles.footer, { color: colors.muted }]}>
          Every opportunity opens a verified requirements checklist gate before launch, plus External Browser redirection anytime.
        </Text>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1 },
  content: { padding: 18, paddingBottom: 42 },
  headerRow: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between', marginBottom: 12 },
  headerText: { flex: 1 },
  eyebrow: { fontSize: 10, fontWeight: '800', letterSpacing: 1.4 },
  title: { fontSize: 26, fontWeight: '800', letterSpacing: -0.4, marginTop: 4 },
  editButton: { borderRadius: 12, borderWidth: 1, paddingHorizontal: 12, paddingVertical: 9 },
  editText: { fontSize: 11, fontWeight: '800' },
  segmentScroll: { gap: 7, marginBottom: 13 },
  segmentPill: { borderRadius: radii.pill, borderWidth: 1, paddingHorizontal: 14, paddingVertical: 9 },
  segmentText: { fontSize: 12, fontWeight: '800' },
  hero: { borderRadius: 22, borderWidth: 1, marginBottom: 14, overflow: 'hidden', padding: 18, position: 'relative' },
  heroEyebrow: { fontSize: 9, fontWeight: '800', letterSpacing: 1.1 },
  heroTitle: { fontSize: 21, fontWeight: '800', marginTop: 8 },
  heroBody: { fontSize: 12, lineHeight: 17, marginTop: 6 },
  discoveryRow: { alignItems: 'center', borderTopWidth: 1, flexDirection: 'row', gap: 10, marginTop: 13, paddingTop: 11 },
  discoveryStatus: { flex: 1, fontSize: 10, lineHeight: 14 },
  discoveryButton: { alignItems: 'center', borderRadius: 10, justifyContent: 'center', minHeight: 32, minWidth: 74, paddingHorizontal: 11 },
  discoveryButtonText: { fontSize: 10, fontWeight: '800' },
  searchBox: { alignItems: 'center', borderRadius: 14, borderWidth: 1, flexDirection: 'row', height: 48, paddingHorizontal: 13, marginBottom: 10 },
  searchIcon: { fontSize: 21, marginRight: 8 },
  searchInput: { flex: 1, fontSize: 13, height: '100%' },
  clearBtn: { padding: 6 },
  clearBtnText: { fontSize: 13, fontWeight: '800' },
  filterRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 7, marginBottom: 12 },
  filter: { borderRadius: 999, borderWidth: 1, paddingHorizontal: 12, paddingVertical: 8 },
  filterText: { fontSize: 11, fontWeight: '700' },
  filterTextActive: { fontWeight: '800' },
  emptyCard: { alignItems: 'center', borderRadius: radii.card, borderWidth: 1, padding: 22 },
  emptyTitle: { fontSize: 14, fontWeight: '800', textAlign: 'center' },
  emptySub: { fontSize: 12, lineHeight: 18, marginTop: 6, textAlign: 'center' },
  retryButton: { borderRadius: 11, marginTop: 13, paddingHorizontal: 14, paddingVertical: 10 },
  retryText: { fontSize: 12, fontWeight: '800' },
  programCard: { borderRadius: 20, borderWidth: 1, marginBottom: 12, padding: 16 },
  statusRow: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between' },
  statusPill: { borderRadius: 999, maxWidth: '72%', paddingHorizontal: 10, paddingVertical: 5 },
  statusText: { fontSize: 10, fontWeight: '800' },
  saveBadge: { borderRadius: radii.pill, paddingHorizontal: 10, paddingVertical: 5 },
  saveBadgeText: { fontSize: 11, fontWeight: '800' },
  programTitle: { fontSize: 16, fontWeight: '800', lineHeight: 22, marginTop: 11 },
  authority: { fontSize: 11, fontWeight: '700', marginTop: 4 },
  benefitBadge: { alignSelf: 'flex-start', borderRadius: 9, marginTop: 8, paddingHorizontal: 9, paddingVertical: 5 },
  benefitBadgeText: { fontSize: 11, fontWeight: '800' },
  summary: { fontSize: 12, lineHeight: 18, marginTop: 8 },
  dateRow: { alignItems: 'center', borderBottomWidth: 1, borderTopWidth: 1, flexDirection: 'row', justifyContent: 'space-between', marginTop: 12, paddingVertical: 9 },
  dateLabel: { fontSize: 11 },
  dateValue: { fontSize: 11, fontWeight: '800' },
  reasonList: { gap: 5, marginTop: 10 },
  reason: { fontSize: 11, fontWeight: '700', lineHeight: 16 },
  unknownBox: { borderRadius: 13, borderWidth: 1, marginTop: 10, padding: 11 },
  unknownTitle: { fontSize: 11, fontWeight: '800' },
  unknownText: { fontSize: 11, lineHeight: 16, marginTop: 4 },
  cardActions: { flexDirection: 'row', flexWrap: 'wrap', gap: 7, marginTop: 13 },
  primaryAction: { alignItems: 'center', borderRadius: 12, justifyContent: 'center', minHeight: 39, paddingHorizontal: 13 },
  primaryActionText: { fontSize: 11, fontWeight: '800' },
  secondaryAction: { alignItems: 'center', borderRadius: 12, justifyContent: 'center', minHeight: 39, paddingHorizontal: 12 },
  secondaryActionText: { fontSize: 11, fontWeight: '800' },
  sourceNote: { fontSize: 10, lineHeight: 14, marginTop: 10 },
  footer: { fontSize: 10, lineHeight: 15, marginHorizontal: 4, marginTop: 6 },
});
