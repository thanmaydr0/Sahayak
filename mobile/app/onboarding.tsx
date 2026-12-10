import { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Redirect, useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AnimatedProgressBar, FadeSlideIn, ScalePressable } from '@/components/ui/Motion';
import { ThemeTogglePill } from '@/components/ui/ThemeTogglePill';
import { cardShadow, radii } from '@/constants/theme';
import { useAuth } from '@/contexts/AuthContext';
import { useTheme } from '@/contexts/ThemeContext';
import {
  defaultNotificationPrefs,
  formatHourLabel,
  getNotificationPrefs,
  requestAndRegisterNotifications,
  saveNotificationPrefs,
  type NotificationPrefs,
} from '@/lib/notifications';
import {
  ACADEMIC_BRANCH_OPTIONS,
  emptyScholarshipProfile,
  getScholarshipProfile,
  indianStatesAndUnionTerritories,
  INTEREST_DOMAIN_OPTIONS,
  routeForPrimaryFocus,
  saveScholarshipProfile,
  type InterestDomain,
  type PrimaryFocus,
  type ScholarshipProfile,
} from '@/lib/scholarships';

type Option<T extends string> = { value: T; label: string };

const educationOptions: Option<NonNullable<ScholarshipProfile['education_level']>>[] = [
  { value: 'school', label: 'School' },
  { value: 'diploma', label: 'Diploma' },
  { value: 'undergraduate', label: 'Undergraduate (BE/BTech/BA/BSc)' },
  { value: 'postgraduate', label: 'Postgraduate (ME/MTech/MBA/MSc)' },
  { value: 'doctoral', label: 'Doctoral / PhD' },
  { value: 'vocational', label: 'Vocational / ITI' },
  { value: 'other', label: 'Other' },
];

const incomeOptions: Option<NonNullable<ScholarshipProfile['household_income_band']>>[] = [
  { value: 'up_to_1_lakh', label: 'Up to ₹1L' },
  { value: '1_to_2_5_lakh', label: '₹1L–₹2.5L' },
  { value: '2_5_to_4_5_lakh', label: '₹2.5L–₹4.5L' },
  { value: '4_5_to_8_lakh', label: '₹4.5L–₹8L' },
  { value: 'above_8_lakh', label: 'Above ₹8L' },
  { value: 'prefer_not_to_say', label: 'Prefer not to say' },
];

const categoryOptions: Option<NonNullable<ScholarshipProfile['social_category']>>[] = [
  { value: 'sc', label: 'SC' },
  { value: 'st', label: 'ST' },
  { value: 'obc', label: 'OBC' },
  { value: 'ebc', label: 'EBC' },
  { value: 'dnt', label: 'DNT' },
  { value: 'ews', label: 'EWS' },
  { value: 'general', label: 'General / Other' },
  { value: 'prefer_not_to_say', label: 'Prefer not to say' },
];

const extraFamilyOptions: Option<string>[] = [
  { value: 'single_parent', label: 'Single-parent household' },
  { value: 'orphan_or_guardian_supported', label: 'Orphan or guardian-supported' },
  { value: 'parent_police_or_armed_forces', label: 'Parent in police / armed forces' },
  { value: 'parent_beedi_worker', label: 'Parent in beedi work' },
  { value: 'parent_cine_worker', label: 'Parent in cine industry' },
  { value: 'parent_mine_worker', label: 'Parent in mining' },
  { value: 'north_east_resident', label: 'North Eastern state resident' },
];

const abroadCountries = ['Germany', 'United Kingdom', 'United States', 'Europe (Erasmus)', 'Japan', 'Canada', 'Australia'];

function ChoiceField<T extends string>({
  label,
  options,
  value,
  onChange,
  optional,
  helper,
}: {
  label: string;
  options: Option<T>[];
  value: T | '';
  onChange: (value: T) => void;
  optional?: boolean;
  helper?: string;
}) {
  const { colors } = useTheme();
  return (
    <View style={styles.field}>
      <Text style={[styles.fieldLabel, { color: colors.ink }]}>
        {label}
        {optional ? <Text style={[styles.optional, { color: colors.muted }]}> · optional</Text> : null}
      </Text>
      {helper ? <Text style={[styles.helperInline, { color: colors.muted }]}>{helper}</Text> : null}
      <View style={styles.options}>
        {options.map((option) => {
          const selected = value === option.value;
          return (
            <ScalePressable
              key={option.value}
              accessibilityRole="button"
              accessibilityState={{ selected }}
              onPress={() => onChange(option.value)}
              pressScale={0.95}
              style={[
                styles.option,
                {
                  backgroundColor: selected ? colors.primarySoft : colors.inputBg,
                  borderColor: selected ? colors.primary : colors.line,
                },
              ]}
            >
              <Text
                style={[
                  styles.optionText,
                  { color: selected ? colors.primary : colors.inkSecondary },
                  selected && styles.optionTextSelected,
                ]}
              >
                {selected ? '✓ ' : ''}
                {option.label}
              </Text>
            </ScalePressable>
          );
        })}
      </View>
    </View>
  );
}

function TextField({
  label,
  value,
  onChangeText,
  placeholder,
  optional,
}: {
  label: string;
  value: string;
  onChangeText: (value: string) => void;
  placeholder: string;
  optional?: boolean;
}) {
  const { colors } = useTheme();
  return (
    <View style={styles.field}>
      <Text style={[styles.fieldLabel, { color: colors.ink }]}>
        {label}
        {optional ? <Text style={[styles.optional, { color: colors.muted }]}> · optional</Text> : null}
      </Text>
      <TextInput
        accessibilityLabel={label}
        maxLength={180}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={colors.muted}
        style={[
          styles.input,
          { backgroundColor: colors.inputBg, borderColor: colors.line, color: colors.ink },
        ]}
        value={value}
      />
    </View>
  );
}

const stepTitles = ['Interests & basics', 'Eligibility & study', 'Daily digest & start'];

export default function StudentOnboardingScreen() {
  const router = useRouter();
  const { session, isLoading } = useAuth();
  const { colors, isDark } = useTheme();
  const [profile, setProfile] = useState<ScholarshipProfile>(emptyScholarshipProfile);
  const [notifPrefs, setNotifPrefs] = useState<NotificationPrefs>(defaultNotificationPrefs);
  const [step, setStep] = useState(0);
  const [stateFilter, setStateFilter] = useState('');
  const [showMoreCriteria, setShowMoreCriteria] = useState(false);
  const [consent, setConsent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [profileLoading, setProfileLoading] = useState(true);
  const [profileLoadError, setProfileLoadError] = useState('');
  const [reloadKey, setReloadKey] = useState(0);
  const [existingProfile, setExistingProfile] = useState<ScholarshipProfile | null>(null);
  const userId = session?.user.id;

  useEffect(() => {
    if (!userId) return;
    let active = true;
    Promise.all([getScholarshipProfile(userId), getNotificationPrefs(userId)])
      .then(([savedProfile, savedNotifs]) => {
        if (!active) return;
        setExistingProfile(savedProfile);
        setNotifPrefs(savedNotifs);
        if (savedProfile) {
          setProfile({ ...emptyScholarshipProfile(), ...savedProfile });
          setConsent(Boolean(savedProfile.discovery_consent_at));
        }
      })
      .catch(() => {
        if (active) {
          setProfileLoadError(
            'Your saved profile could not be loaded. Retry before editing so existing details are not overwritten.',
          );
        }
      })
      .finally(() => {
        if (active) setProfileLoading(false);
      });
    return () => { active = false; };
  }, [userId, reloadKey]);

  const filteredStates = useMemo(() => {
    const q = stateFilter.trim().toLowerCase();
    if (!q) return indianStatesAndUnionTerritories;
    return indianStatesAndUnionTerritories.filter(
      (state) => state.toLowerCase().includes(q) || state === profile.domicile_state,
    );
  }, [profile.domicile_state, stateFilter]);

  const isOnlyChild = profile.family_context.includes('only_child')
    || profile.family_context.includes('single_girl_child');

  const canContinue = useMemo(() => {
    if (profileLoading || profileLoadError) return false;
    if (step === 0) {
      return Boolean(
        profile.interest_domains.length >= 1
          && profile.gender_eligibility
          && profile.age_band
          && profile.domicile_state,
      );
    }
    if (step === 1) {
      return Boolean(
        profile.education_level
          && profile.household_income_band
          && profile.social_category
          && (profile.education_level !== 'school' || profile.school_class),
      );
    }
    return consent;
  }, [step, profile, consent, profileLoading, profileLoadError]);

  if (isLoading) {
    return (
      <View style={[styles.loadingScreen, { backgroundColor: colors.background }]}>
        <ActivityIndicator color={colors.primary} size="large" />
      </View>
    );
  }
  if (!isLoading && !session) return <Redirect href="/sign-in" />;

  function setField<K extends keyof ScholarshipProfile>(key: K, value: ScholarshipProfile[K]) {
    setProfile((current) => ({ ...current, [key]: value }));
  }

  function toggleInterest(domain: InterestDomain) {
    setProfile((current) => {
      const exists = current.interest_domains.includes(domain);
      const next = exists
        ? current.interest_domains.filter((item) => item !== domain)
        : [...current.interest_domains, domain];
      if (next.length === 0) return current;
      const primaryStillValid = next.includes(current.primary_focus as InterestDomain)
        || current.primary_focus === 'counselor'
        || current.primary_focus === 'assistant';
      return {
        ...current,
        interest_domains: next,
        primary_focus: primaryStillValid ? current.primary_focus : next[0],
        target_abroad: next.includes('higher_studies'),
      };
    });
  }

  function setGenderAndSyncOnlyChild(gender: NonNullable<ScholarshipProfile['gender_eligibility']>) {
    setProfile((current) => {
      const hasOnly = current.family_context.includes('only_child') || current.family_context.includes('single_girl_child');
      let nextFamily = current.family_context.filter((f) => f !== 'single_girl_child');
      if (hasOnly) {
        if (!nextFamily.includes('only_child')) nextFamily.push('only_child');
        if (gender === 'woman_or_girl') nextFamily.push('single_girl_child');
      }
      return {
        ...current,
        gender_eligibility: gender,
        family_context: nextFamily,
      };
    });
  }

  function toggleOnlyChild() {
    setProfile((current) => {
      const currentlyOn = current.family_context.includes('only_child')
        || current.family_context.includes('single_girl_child');
      const cleaned = current.family_context.filter((item) => item !== 'only_child' && item !== 'single_girl_child');
      if (currentlyOn) {
        return { ...current, family_context: cleaned };
      }
      const nextFamily = [...cleaned, 'only_child'];
      if (current.gender_eligibility === 'woman_or_girl') {
        nextFamily.push('single_girl_child');
      }
      return {
        ...current,
        family_context: nextFamily,
        family_girl_count: current.gender_eligibility === 'woman_or_girl' && !current.family_girl_count
          ? 'one'
          : current.family_girl_count,
      };
    });
  }

  function toggleFamily(value: string) {
    setProfile((current) => ({
      ...current,
      family_context: current.family_context.includes(value)
        ? current.family_context.filter((item) => item !== value)
        : [...current.family_context, value],
    }));
  }

  function toggleCountry(country: string) {
    setProfile((current) => ({
      ...current,
      preferred_countries: current.preferred_countries.includes(country)
        ? current.preferred_countries.filter((c) => c !== country)
        : [...current.preferred_countries, country].slice(0, 6),
    }));
  }

  async function finish() {
    if (!session || !canContinue) return;
    setBusy(true);
    setError('');
    try {
      const completedProfile: ScholarshipProfile = {
        ...profile,
        target_abroad: profile.interest_domains.includes('higher_studies') || profile.preferred_countries.length > 0,
        discovery_consent_at: new Date().toISOString(),
      };
      await saveScholarshipProfile(session.user.id, completedProfile, {
        removeRemoteAdultProfile: existingProfile?.age_band === '18_plus' && profile.age_band !== '18_plus',
      });

      if (profile.age_band === '18_plus') {
        if (notifPrefs.digest_enabled) {
          await requestAndRegisterNotifications(session.user.id, notifPrefs).catch(() => null);
        } else {
          await saveNotificationPrefs(session.user.id, notifPrefs).catch(() => null);
        }
      }

      router.replace(routeForPrimaryFocus(completedProfile.primary_focus));
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : 'Your student profile could not be saved.');
    } finally {
      setBusy(false);
    }
  }

  const landingOptions: Option<PrimaryFocus>[] = [
    ...INTEREST_DOMAIN_OPTIONS
      .filter((d) => profile.interest_domains.includes(d.value))
      .map((d) => ({ value: d.value as PrimaryFocus, label: d.label })),
    { value: 'counselor', label: 'Live Voice Counselor' },
    { value: 'assistant', label: 'Ask AI Q&A' },
  ];

  return (
    <SafeAreaView edges={['top', 'bottom']} style={[styles.safeArea, { backgroundColor: colors.background }]}>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <View style={styles.topBar}>
          <Text style={[styles.brand, { color: colors.primary }]}>SAHAYAK · PERSONALIZATION</Text>
          <ThemeTogglePill compact />
        </View>

        <FadeSlideIn delay={0}>
          <Text style={[styles.title, { color: colors.ink }]}>Tailor Sahayak to you</Text>
          <Text style={[styles.subtitle, { color: colors.muted }]}>
            Pick what you care about first — scholarships, internships, foreign Master&apos;s, healthcare, sports, or daily branch news.
          </Text>
        </FadeSlideIn>

        <View style={styles.progressSection}>
          <AnimatedProgressBar height={6} progress={(step + 1) / stepTitles.length} />
          <View style={styles.stepMetaRow}>
            <Text style={[styles.stepLabel, { color: colors.primary }]}>
              STEP {step + 1} OF {stepTitles.length} · {stepTitles[step].toUpperCase()}
            </Text>
            <Text style={[styles.stepPct, { color: colors.muted }]}>
              {Math.round(((step + 1) / stepTitles.length) * 100)}%
            </Text>
          </View>
        </View>

        {step === 0 ? (
          <FadeSlideIn delay={40}>
            <View
              style={[
                styles.card,
                { backgroundColor: colors.surface, borderColor: colors.line },
                cardShadow(colors, isDark),
              ]}
            >
              <View style={styles.field}>
                <Text style={[styles.fieldLabel, { color: colors.ink }]}>
                  1. Which areas are you interested in?
                </Text>
                <Text style={[styles.helperInline, { color: colors.muted }]}>
                  Tap one or more — your Home, Explore hub, News feed, and daily digest adapt automatically.
                </Text>
                <View style={styles.domainGrid}>
                  {INTEREST_DOMAIN_OPTIONS.map((item) => {
                    const selected = profile.interest_domains.includes(item.value);
                    return (
                      <ScalePressable
                        key={item.value}
                        onPress={() => toggleInterest(item.value)}
                        pressScale={0.96}
                        style={[
                          styles.domainCard,
                          {
                            backgroundColor: selected ? colors.primarySoft : colors.inputBg,
                            borderColor: selected ? colors.primary : colors.line,
                          },
                        ]}
                      >
                        <View style={styles.domainTopRow}>
                          <Text style={[styles.domainBadge, { color: selected ? colors.primary : colors.muted }]}>
                            {selected ? '✓ ' : ''}{item.badge.toUpperCase()}
                          </Text>
                        </View>
                        <Text style={[styles.domainTitle, { color: colors.ink }]}>{item.label}</Text>
                        <Text style={[styles.domainTagline, { color: colors.muted }]} numberOfLines={2}>
                          {item.tagline}
                        </Text>
                      </ScalePressable>
                    );
                  })}
                </View>
              </View>

              <ChoiceField
                helper="After saving, we will open directly to this area."
                label="Take me straight to"
                onChange={(value) => setField('primary_focus', value)}
                options={landingOptions}
                value={profile.primary_focus}
              />

              <ChoiceField
                helper="Many fellowships and AICTE Pragati / Single Girl Child grants filter strictly by gender."
                label="Gender eligibility"
                onChange={setGenderAndSyncOnlyChild}
                options={[
                  { value: 'woman_or_girl', label: 'Woman / girl' },
                  { value: 'man_or_boy', label: 'Man / boy' },
                  { value: 'another_identity', label: 'Another identity' },
                  { value: 'prefer_not_to_say', label: 'Prefer not to say' },
                ]}
                value={profile.gender_eligibility}
              />

              <ChoiceField
                helper="Powers relevant internships, foreign Master's tracks & branch news (CSE, ECE, Civil, etc.)."
                label="Stream or academic branch"
                onChange={(value) => setField('academic_branch', value)}
                optional
                options={ACADEMIC_BRANCH_OPTIONS.map((b) => ({ value: b.value, label: b.shortLabel }))}
                value={profile.academic_branch}
              />

              <ChoiceField
                label="Are you 18 or older?"
                onChange={(value) => { setField('age_band', value); setConsent(false); }}
                options={[
                  { value: '18_plus', label: 'Yes, 18 or older' },
                  { value: 'under_18', label: 'No, under 18' },
                ]}
                value={profile.age_band}
              />

              <Text style={[styles.fieldLabel, { color: colors.ink }]}>Domicile state or union territory</Text>
              <TextInput
                onChangeText={setStateFilter}
                placeholder="Search state (e.g. Karnataka, Maharashtra, Delhi)…"
                placeholderTextColor={colors.muted}
                style={[
                  styles.filterInput,
                  { backgroundColor: colors.inputBg, borderColor: colors.line, color: colors.ink },
                ]}
                value={stateFilter}
              />
              <View style={styles.options}>
                {filteredStates.slice(0, stateFilter.trim() ? 36 : 14).map((state) => {
                  const selected = profile.domicile_state === state;
                  return (
                    <ScalePressable
                      key={state}
                      onPress={() => setField('domicile_state', state)}
                      pressScale={0.95}
                      style={[
                        styles.option,
                        {
                          backgroundColor: selected ? colors.primarySoft : colors.inputBg,
                          borderColor: selected ? colors.primary : colors.line,
                        },
                      ]}
                    >
                      <Text
                        style={[
                          styles.optionText,
                          { color: selected ? colors.primary : colors.inkSecondary },
                          selected && styles.optionTextSelected,
                        ]}
                      >
                        {selected ? '✓ ' : ''}{state}
                      </Text>
                    </ScalePressable>
                  );
                })}
                {!stateFilter.trim() && filteredStates.length > 14 ? (
                  <Text style={[styles.helperInline, { color: colors.muted }]}>
                    Type above to filter all 36 states & UTs.
                  </Text>
                ) : null}
              </View>
            </View>
          </FadeSlideIn>
        ) : null}

        {step === 1 ? (
          <FadeSlideIn delay={40}>
            <View
              style={[
                styles.card,
                { backgroundColor: colors.surface, borderColor: colors.line },
                cardShadow(colors, isDark),
              ]}
            >
              <ChoiceField
                label="What are you studying now?"
                onChange={(value) => setField('education_level', value)}
                options={educationOptions}
                value={profile.education_level}
              />

              {profile.education_level === 'school' ? (
                <ChoiceField
                  label="Current class"
                  onChange={(value) => setField('school_class', value)}
                  options={['1-5', '6-8', '9', '10', '11', '12'].map((value) => ({
                    value,
                    label: value === '1-5' ? 'Classes 1–5' : value === '6-8' ? 'Classes 6–8' : `Class ${value}`,
                  }))}
                  value={profile.school_class}
                />
              ) : (
                <TextField
                  label="Course or degree name"
                  onChangeText={(value) => setField('course_name', value)}
                  optional
                  placeholder="For example: B.E. CSE, B.Tech ECE, M.Sc., Diploma Civil"
                  value={profile.course_name}
                />
              )}

              <ChoiceField
                label="Approximate annual household income"
                onChange={(value) => setField('household_income_band', value)}
                options={incomeOptions}
                value={profile.household_income_band}
              />

              <ChoiceField
                label="Social category"
                onChange={(value) => setField('social_category', value)}
                options={categoryOptions}
                value={profile.social_category}
              />

              <View style={styles.field}>
                <Text style={[styles.fieldLabel, { color: colors.ink }]}>
                  Only child / Single child status
                </Text>
                <Text style={[styles.helperInline, { color: colors.muted }]}>
                  Highlights CBSE Merit, UGC Indira Gandhi / Savitribai Single Girl Child & only-child grants.
                </Text>
                <ScalePressable
                  accessibilityRole="switch"
                  accessibilityState={{ checked: isOnlyChild }}
                  onPress={toggleOnlyChild}
                  style={[
                    styles.onlyChildCard,
                    {
                      backgroundColor: isOnlyChild ? colors.primarySoft : colors.inputBg,
                      borderColor: isOnlyChild ? colors.primary : colors.line,
                    },
                  ]}
                >
                  <View style={styles.flex}>
                    <Text style={[styles.onlyChildTitle, { color: isOnlyChild ? colors.primary : colors.ink }]}>
                      {isOnlyChild
                        ? profile.gender_eligibility === 'woman_or_girl'
                          ? '✓ Single Girl Child / Only Child active'
                          : '✓ Only Child priority active'
                        : 'I am an only child in my family'}
                    </Text>
                    <Text style={[styles.onlyChildSub, { color: colors.muted }]}>
                      Tap to automatically surface single-child & girl-child scholarships
                    </Text>
                  </View>
                  <View
                    style={[
                      styles.checkbox,
                      {
                        backgroundColor: isOnlyChild ? colors.primary : 'transparent',
                        borderColor: isOnlyChild ? colors.primary : colors.lineStrong,
                      },
                    ]}
                  >
                    <Text style={[styles.checkmark, { color: colors.onPrimary }]}>{isOnlyChild ? '✓' : ''}</Text>
                  </View>
                </ScalePressable>
              </View>

              {profile.interest_domains.includes('higher_studies') ? (
                <View style={styles.field}>
                  <Text style={[styles.fieldLabel, { color: colors.ink }]}>
                    Target countries for Master&apos;s / Higher studies
                    <Text style={[styles.optional, { color: colors.muted }]}> · optional</Text>
                  </Text>
                  <View style={styles.options}>
                    {abroadCountries.map((country) => {
                      const selected = profile.preferred_countries.includes(country);
                      return (
                        <ScalePressable
                          key={country}
                          onPress={() => toggleCountry(country)}
                          pressScale={0.95}
                          style={[
                            styles.option,
                            {
                              backgroundColor: selected ? colors.primarySoft : colors.inputBg,
                              borderColor: selected ? colors.primary : colors.line,
                            },
                          ]}
                        >
                          <Text
                            style={[
                              styles.optionText,
                              { color: selected ? colors.primary : colors.inkSecondary },
                              selected && styles.optionTextSelected,
                            ]}
                          >
                            {selected ? '✓ ' : ''}{country}
                          </Text>
                        </ScalePressable>
                      );
                    })}
                  </View>
                </View>
              ) : null}

              {profile.interest_domains.includes('sports') ? (
                <ChoiceField
                  label="Highest sports representation level"
                  onChange={(value) => setField('sports_level', value)}
                  optional
                  options={[
                    { value: 'district', label: 'District / College' },
                    { value: 'state', label: 'State' },
                    { value: 'national', label: 'National / Khelo India' },
                    { value: 'international', label: 'International' },
                    { value: 'none', label: 'Recreational' },
                  ]}
                  value={profile.sports_level}
                />
              ) : null}

              <ScalePressable
                onPress={() => setShowMoreCriteria((prev) => !prev)}
                style={[styles.expandRow, { backgroundColor: colors.surfaceMuted, borderColor: colors.line }]}
              >
                <Text style={[styles.expandText, { color: colors.ink }]}>
                  {showMoreCriteria ? '▾ Hide detailed scheme criteria' : '▸ Fine-tune marks, minority, disability & special family filters'}
                </Text>
              </ScalePressable>

              {showMoreCriteria ? (
                <View style={styles.gapTop}>
                  <ChoiceField
                    label="Application type"
                    onChange={(value) => setField('application_type', value)}
                    options={[
                      { value: 'fresh', label: 'Fresh applicant' },
                      { value: 'renewal', label: 'Renewal' },
                    ]}
                    value={profile.application_type}
                  />
                  <ChoiceField
                    label="Previous marks"
                    onChange={(value) => setField('prior_marks_band', value)}
                    optional
                    options={[
                      { value: 'below_50', label: '<50%' },
                      { value: '50_to_59', label: '50–59%' },
                      { value: '60_to_74', label: '60–74%' },
                      { value: '75_or_more', label: '75%+' },
                    ]}
                    value={profile.prior_marks_band}
                  />
                  <ChoiceField
                    label="Disability range"
                    onChange={(value) => setField('disability_band', value)}
                    optional
                    options={[
                      { value: 'none', label: 'None' },
                      { value: '40_to_59_percent', label: '40–59%' },
                      { value: '60_percent_or_more', label: '60%+' },
                    ]}
                    value={profile.disability_band}
                  />
                  <ChoiceField
                    label="Minority community"
                    onChange={(value) => setField('minority_community', value)}
                    optional
                    options={[
                      { value: 'none', label: 'None' },
                      { value: 'muslim', label: 'Muslim' },
                      { value: 'christian', label: 'Christian' },
                      { value: 'sikh', label: 'Sikh' },
                      { value: 'buddhist', label: 'Buddhist' },
                      { value: 'jain', label: 'Jain' },
                      { value: 'zoroastrian', label: 'Parsi' },
                    ]}
                    value={profile.minority_community}
                  />
                  <View style={styles.field}>
                    <Text style={[styles.fieldLabel, { color: colors.ink }]}>
                      Special family categories <Text style={[styles.optional, { color: colors.muted }]}>· optional</Text>
                    </Text>
                    <View style={styles.options}>
                      {extraFamilyOptions.map((option) => {
                        const selected = profile.family_context.includes(option.value);
                        return (
                          <ScalePressable
                            key={option.value}
                            onPress={() => toggleFamily(option.value)}
                            pressScale={0.95}
                            style={[
                              styles.option,
                              {
                                backgroundColor: selected ? colors.primarySoft : colors.inputBg,
                                borderColor: selected ? colors.primary : colors.line,
                              },
                            ]}
                          >
                            <Text style={[styles.optionText, { color: selected ? colors.primary : colors.inkSecondary }]}>
                              {selected ? '✓ ' : ''}{option.label}
                            </Text>
                          </ScalePressable>
                        );
                      })}
                    </View>
                  </View>
                </View>
              ) : null}
            </View>
          </FadeSlideIn>
        ) : null}

        {step === 2 ? (
          <FadeSlideIn delay={40}>
            <View
              style={[
                styles.card,
                { backgroundColor: colors.surface, borderColor: colors.line },
                cardShadow(colors, isDark),
              ]}
            >
              <Text style={[styles.fieldLabel, { color: colors.ink }]}>Your Personalized Sahayak Setup</Text>
              <View style={[styles.summaryBox, { backgroundColor: colors.surfaceMuted, borderColor: colors.line }]}>
                <Text style={[styles.summaryLine, { color: colors.ink }]}>
                  • Tracks: <Text style={styles.bold}>{profile.interest_domains.map((d) => INTEREST_DOMAIN_OPTIONS.find((x) => x.value === d)?.label || d).join(', ')}</Text>
                </Text>
                <Text style={[styles.summaryLine, { color: colors.ink }]}>
                  • Branch: <Text style={styles.bold}>{ACADEMIC_BRANCH_OPTIONS.find((b) => b.value === profile.academic_branch)?.label || 'All student streams'}</Text>
                </Text>
                <Text style={[styles.summaryLine, { color: colors.ink }]}>
                  • State & Identity: <Text style={styles.bold}>{profile.domicile_state || 'India'}{isOnlyChild ? ' · Only child priority' : ''}</Text>
                </Text>
                <Text style={[styles.summaryLine, { color: colors.primary }]}>
                  • Tip: Tap the raised Speak button in the bottom dock anytime for live voice help!
                </Text>
              </View>

              <View style={[styles.field, styles.gapTop]}>
                <Text style={[styles.fieldLabel, { color: colors.ink }]}>Daily Domain Digest & Deadline Alerts</Text>
                <Text style={[styles.helperInline, { color: colors.muted }]}>
                  Get one concise daily brief matching your branch updates & closing scholarship/internship dates.
                </Text>
                <ScalePressable
                  onPress={() => setNotifPrefs((prev) => ({ ...prev, digest_enabled: !prev.digest_enabled }))}
                  style={[
                    styles.onlyChildCard,
                    {
                      backgroundColor: notifPrefs.digest_enabled ? colors.primarySoft : colors.inputBg,
                      borderColor: notifPrefs.digest_enabled ? colors.primary : colors.line,
                    },
                  ]}
                >
                  <View style={styles.flex}>
                    <Text style={[styles.onlyChildTitle, { color: notifPrefs.digest_enabled ? colors.primary : colors.ink }]}>
                      {notifPrefs.digest_enabled ? '✓ Daily Digest enabled' : 'Enable Daily Digest notifications'}
                    </Text>
                    <Text style={[styles.onlyChildSub, { color: colors.muted }]}>
                      Scheduled around {formatHourLabel(notifPrefs.digest_hour_local)} in your timezone
                    </Text>
                  </View>
                  <View
                    style={[
                      styles.checkbox,
                      {
                        backgroundColor: notifPrefs.digest_enabled ? colors.primary : 'transparent',
                        borderColor: notifPrefs.digest_enabled ? colors.primary : colors.lineStrong,
                      },
                    ]}
                  >
                    <Text style={[styles.checkmark, { color: colors.onPrimary }]}>{notifPrefs.digest_enabled ? '✓' : ''}</Text>
                  </View>
                </ScalePressable>

                {notifPrefs.digest_enabled ? (
                  <View style={styles.options}>
                    {[8, 13, 19].map((hour) => {
                      const active = notifPrefs.digest_hour_local === hour;
                      return (
                        <ScalePressable
                          key={hour}
                          onPress={() => setNotifPrefs((prev) => ({ ...prev, digest_hour_local: hour }))}
                          style={[
                            styles.option,
                            {
                              backgroundColor: active ? colors.primarySoft : colors.inputBg,
                              borderColor: active ? colors.primary : colors.line,
                            },
                          ]}
                        >
                          <Text style={[styles.optionText, { color: active ? colors.primary : colors.inkSecondary }]}>
                            {formatHourLabel(hour)}
                          </Text>
                        </ScalePressable>
                      );
                    })}
                  </View>
                ) : null}
              </View>

              <View style={[styles.privacyBox, { backgroundColor: colors.surfaceMuted, borderColor: colors.line }]}>
                <Text style={[styles.privacyTitle, { color: colors.ink }]}>Privacy promise</Text>
                <Text style={[styles.privacyText, { color: colors.muted }]}>
                  Sahayak never collects Aadhaar, bank numbers, passwords, or OTPs. Opportunities and news link directly to issuing sites so you verify final criteria before applying.
                </Text>
              </View>

              <ScalePressable
                accessibilityRole="checkbox"
                accessibilityState={{ checked: consent }}
                onPress={() => setConsent(!consent)}
                pressScale={0.98}
                style={[styles.consentRow, { borderColor: consent ? colors.primary : colors.line }]}
              >
                <View
                  style={[
                    styles.checkbox,
                    {
                      backgroundColor: consent ? colors.primary : 'transparent',
                      borderColor: consent ? colors.primary : colors.lineStrong,
                    },
                  ]}
                >
                  <Text style={[styles.checkmark, { color: colors.onPrimary }]}>{consent ? '✓' : ''}</Text>
                </View>
                <Text style={[styles.consentText, { color: colors.ink }]}>
                  {profile.age_band === 'under_18'
                    ? 'I understand this under-18 profile stays strictly on this device to match scholarships locally.'
                    : 'I agree to save my student profile to my private Sahayak account for personalized matching & news.'}
                </Text>
              </ScalePressable>
            </View>
          </FadeSlideIn>
        ) : null}

        {profileLoading ? <ActivityIndicator color={colors.primary} style={styles.loading} /> : null}
        {profileLoadError ? (
          <View style={[styles.errorBox, { backgroundColor: colors.surface, borderColor: colors.dangerBorder }]}>
            <Text accessibilityRole="alert" style={[styles.error, { color: colors.danger }]}>{profileLoadError}</Text>
            <ScalePressable
              onPress={() => { setProfileLoadError(''); setProfileLoading(true); setReloadKey((k) => k + 1); }}
              style={[styles.retryButton, { backgroundColor: colors.primarySoft }]}
            >
              <Text style={[styles.retryText, { color: colors.primary }]}>Retry loading profile</Text>
            </ScalePressable>
          </View>
        ) : null}
        {error ? <Text accessibilityRole="alert" style={[styles.error, { color: colors.danger }]}>{error}</Text> : null}

        <View style={styles.buttons}>
          {step > 0 ? (
            <ScalePressable
              disabled={busy}
              onPress={() => setStep((current) => current - 1)}
              style={[styles.backButton, { backgroundColor: colors.surface, borderColor: colors.line }]}
            >
              <Text style={[styles.backText, { color: colors.ink }]}>← Back</Text>
            </ScalePressable>
          ) : null}
          <ScalePressable
            containerStyle={styles.flex}
            disabled={busy || !canContinue}
            onPress={() => (step < stepTitles.length - 1 ? setStep((current) => current + 1) : void finish())}
            style={[
              styles.continueButton,
              { backgroundColor: canContinue ? colors.primary : colors.surfaceMuted },
            ]}
          >
            {busy ? (
              <ActivityIndicator color={colors.onPrimary} />
            ) : (
              <Text style={[styles.continueText, { color: canContinue ? colors.onPrimary : colors.muted }]}>
                {step === stepTitles.length - 1 ? 'Save & launch Sahayak →' : 'Continue →'}
              </Text>
            )}
          </ScalePressable>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1 },
  flex: { flex: 1 },
  loadingScreen: { alignItems: 'center', flex: 1, justifyContent: 'center' },
  loading: { marginVertical: 14 },
  content: { padding: 20, paddingBottom: 38 },
  topBar: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between', marginBottom: 14 },
  brand: { fontSize: 10, fontWeight: '800', letterSpacing: 1.5 },
  title: { fontSize: 27, fontWeight: '800', letterSpacing: -0.5 },
  subtitle: { fontSize: 13, lineHeight: 19, marginTop: 6 },
  progressSection: { marginBottom: 14, marginTop: 18 },
  stepMetaRow: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between', marginTop: 8 },
  stepLabel: { fontSize: 10, fontWeight: '800', letterSpacing: 1 },
  stepPct: { fontSize: 11, fontWeight: '700' },
  card: { borderRadius: radii.card, borderWidth: 1, padding: 17 },
  field: { marginBottom: 18 },
  gapTop: { marginTop: 14 },
  fieldLabel: { fontSize: 13, fontWeight: '800', lineHeight: 19 },
  optional: { fontSize: 11, fontWeight: '500' },
  helperInline: { fontSize: 11, lineHeight: 16, marginTop: 4 },
  domainGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 10 },
  domainCard: { borderRadius: 14, borderWidth: 1, padding: 11, width: '48.5%' },
  domainTopRow: { flexDirection: 'row', justifyContent: 'space-between' },
  domainBadge: { fontSize: 9, fontWeight: '800', letterSpacing: 0.7 },
  domainTitle: { fontSize: 13, fontWeight: '800', marginTop: 4 },
  domainTagline: { fontSize: 10, lineHeight: 14, marginTop: 3 },
  onlyChildCard: {
    alignItems: 'center',
    borderRadius: 14,
    borderWidth: 1,
    flexDirection: 'row',
    gap: 10,
    marginTop: 10,
    padding: 13,
  },
  onlyChildTitle: { fontSize: 13, fontWeight: '800' },
  onlyChildSub: { fontSize: 11, lineHeight: 16, marginTop: 2 },
  expandRow: { borderRadius: 12, borderWidth: 1, padding: 12 },
  expandText: { fontSize: 12, fontWeight: '700' },
  filterInput: { borderRadius: 12, borderWidth: 1, fontSize: 13, height: 42, marginTop: 9, paddingHorizontal: 12 },
  options: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 10 },
  option: { borderRadius: 12, borderWidth: 1, paddingHorizontal: 12, paddingVertical: 9 },
  optionText: { fontSize: 12, fontWeight: '600' },
  optionTextSelected: { fontWeight: '800' },
  input: { borderRadius: radii.control, borderWidth: 1, fontSize: 14, height: 48, marginTop: 8, paddingHorizontal: 13 },
  summaryBox: { borderRadius: 14, borderWidth: 1, gap: 6, marginTop: 8, padding: 13 },
  summaryLine: { fontSize: 12, lineHeight: 17 },
  bold: { fontWeight: '800' },
  privacyBox: { borderRadius: 14, borderWidth: 1, marginTop: 4, padding: 13 },
  privacyTitle: { fontSize: 12, fontWeight: '800' },
  privacyText: { fontSize: 11, lineHeight: 17, marginTop: 5 },
  consentRow: { alignItems: 'flex-start', borderRadius: 14, borderWidth: 1, flexDirection: 'row', gap: 11, marginTop: 16, padding: 12 },
  checkbox: { alignItems: 'center', borderRadius: 7, borderWidth: 1.5, height: 22, justifyContent: 'center', width: 22 },
  checkmark: { fontSize: 13, fontWeight: '900' },
  consentText: { flex: 1, fontSize: 12, lineHeight: 18 },
  error: { fontSize: 12, lineHeight: 18, marginTop: 12 },
  errorBox: { borderRadius: 14, borderWidth: 1, marginTop: 12, padding: 14 },
  retryButton: { alignSelf: 'flex-start', borderRadius: 10, marginTop: 10, paddingHorizontal: 12, paddingVertical: 8 },
  retryText: { fontSize: 11, fontWeight: '800' },
  buttons: { flexDirection: 'row', gap: 10, marginTop: 16 },
  backButton: { alignItems: 'center', borderRadius: radii.control, borderWidth: 1, height: 50, justifyContent: 'center', paddingHorizontal: 20 },
  backText: { fontSize: 13, fontWeight: '800' },
  continueButton: { alignItems: 'center', borderRadius: radii.control, height: 50, justifyContent: 'center' },
  continueText: { fontSize: 14, fontWeight: '800' },
});
