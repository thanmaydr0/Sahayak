import AsyncStorage from '@react-native-async-storage/async-storage';

import { supabase } from '@/lib/supabase';

export type AgeBand = 'under_18' | '18_plus';
export type EducationLevel = 'school' | 'diploma' | 'undergraduate' | 'postgraduate' | 'doctoral' | 'vocational' | 'other';
export type InterestDomain =
  | 'scholarships'
  | 'govt_internships'
  | 'private_opportunities'
  | 'higher_studies'
  | 'healthcare'
  | 'sports'
  | 'domain_news';

export type PrimaryFocus =
  | InterestDomain
  | 'assistant'
  | 'counselor';

export type AcademicBranch =
  | 'cse_it'
  | 'ece_eee'
  | 'civil_arch'
  | 'mechanical'
  | 'biotech_med'
  | 'commerce_mgmt'
  | 'arts_humanities'
  | 'science_general'
  | 'other';

export type DegreeYear = 'school' | 'diploma' | 'ug_1_2' | 'ug_final' | 'pg_masters' | 'phd';
export type SportsLevel = 'none' | 'district' | 'state' | 'national' | 'international';

export const ACADEMIC_BRANCH_OPTIONS: Array<{ value: AcademicBranch; label: string; shortLabel: string }> = [
  { value: 'cse_it', label: 'CSE · AI · Software / IT', shortLabel: 'CSE & AI' },
  { value: 'ece_eee', label: 'ECE · Embedded · VLSI / EEE', shortLabel: 'ECE & Hardware' },
  { value: 'civil_arch', label: 'Civil · Architecture · Infra', shortLabel: 'Civil & Arch' },
  { value: 'mechanical', label: 'Mechanical · Robotics · EV', shortLabel: 'Mechanical' },
  { value: 'biotech_med', label: 'Biotech · Nursing · Pharma / Med', shortLabel: 'Bio & Med' },
  { value: 'commerce_mgmt', label: 'Commerce · MBA · Finance', shortLabel: 'Commerce' },
  { value: 'arts_humanities', label: 'Arts · Law · Design · Policy', shortLabel: 'Arts & Policy' },
  { value: 'science_general', label: 'Pure Sciences · Math · Physics', shortLabel: 'Sciences' },
  { value: 'other', label: 'Other / General', shortLabel: 'General' },
];

export const INTEREST_DOMAIN_OPTIONS: Array<{
  value: InterestDomain;
  label: string;
  tagline: string;
  badge: string;
}> = [
  { value: 'scholarships', label: 'Scholarships', tagline: 'Central, state, women & single-child aid', badge: 'Aid' },
  { value: 'govt_internships', label: 'Govt Internships', tagline: 'AICTE, PM Internship, MeitY & NITI', badge: 'Govt' },
  { value: 'private_opportunities', label: 'Startups & Jobs', tagline: 'Tech/core startups & early-career roles', badge: 'Careers' },
  { value: 'higher_studies', label: 'Abroad & Masters', tagline: 'DAAD, Chevening, Erasmus & Fulbright', badge: 'Global' },
  { value: 'healthcare', label: 'Healthcare Schemes', tagline: 'PM-JAY, ABHA health locker & student cover', badge: 'Health' },
  { value: 'sports', label: 'Sports Grants', tagline: 'Khelo India, SAI & medal incentives', badge: 'Sports' },
  { value: 'domain_news', label: 'Branch Tech News', tagline: 'AI launches, tools & market shifts', badge: 'Pulse' },
];

export function routeForPrimaryFocus(focus: PrimaryFocus | '' | undefined): '/(tabs)/scholarships' | '/(tabs)/assistant' | '/(tabs)/voice' | '/news' {
  switch (focus) {
    case 'domain_news':
      return '/news';
    case 'healthcare':
    case 'sports':
    case 'assistant':
      return '/(tabs)/assistant';
    case 'counselor':
      return '/(tabs)/voice';
    default:
      return '/(tabs)/scholarships';
  }
}

export type ScholarshipProfile = {
  age_band: AgeBand | '';
  domicile_state: string;
  district: string;
  education_level: EducationLevel | '';
  school_class: string;
  course_name: string;
  course_year: number | null;
  academic_year: string;
  application_type: 'fresh' | 'renewal';
  admission_year: number | null;
  admission_route: 'first_year' | 'lateral_entry' | 'other' | 'not_sure' | '';
  study_mode: 'regular' | 'distance' | 'part_time' | 'online' | 'unknown' | '';
  institution_name: string;
  institution_type: 'government' | 'government_aided' | 'private' | 'unknown' | '';
  institution_recognition: 'recognized' | 'not_recognized' | 'not_sure' | '';
  prior_marks_band: 'below_50' | '50_to_59' | '60_to_74' | '75_or_more' | 'not_sure' | '';
  board_top_percentile: 'yes' | 'no' | 'not_sure' | '';
  household_income_band: 'up_to_1_lakh' | '1_to_2_5_lakh' | '2_5_to_4_5_lakh' | '4_5_to_8_lakh' | 'above_8_lakh' | 'prefer_not_to_say' | '';
  social_category: 'sc' | 'st' | 'obc' | 'ebc' | 'dnt' | 'ews' | 'general' | 'prefer_not_to_say' | '';
  minority_community: 'none' | 'muslim' | 'christian' | 'sikh' | 'buddhist' | 'jain' | 'zoroastrian' | 'prefer_not_to_say' | '';
  gender_eligibility: 'woman_or_girl' | 'man_or_boy' | 'another_identity' | 'prefer_not_to_say' | '';
  disability_band: 'none' | 'below_40_percent' | '40_to_59_percent' | '60_percent_or_more' | 'prefer_not_to_say' | '';
  hosteller: 'yes' | 'no' | 'prefer_not_to_say' | '';
  has_other_scholarship: 'yes' | 'no' | 'prefer_not_to_say' | '';
  family_context: string[];
  family_girl_count: 'one' | 'two' | 'three_or_more' | 'prefer_not_to_say' | '';
  entrance_exam: string;
  interest_domains: InterestDomain[];
  primary_focus: PrimaryFocus;
  academic_branch: AcademicBranch | '';
  degree_year: DegreeYear | '';
  target_abroad: boolean;
  preferred_countries: string[];
  sports_level: SportsLevel | '';
  discovery_consent_at?: string;
  completed_at?: string;
};

export type EligibilityRule = {
  field: keyof ScholarshipProfile | string;
  operator: string;
  value: unknown;
  explanation: string;
};

export type ScholarshipProgram = {
  id: string;
  slug: string;
  source_id: string;
  name: string;
  authority: string;
  summary: string;
  ai_summary: string | null;
  academic_year: string;
  coverage: 'central' | 'state' | 'institution' | 'other';
  states: string[];
  application_status: 'open' | 'closed' | 'upcoming' | 'unknown';
  opens_at: string | null;
  closes_at: string | null;
  application_url: string | null;
  official_url: string;
  guideline_url: string | null;
  faq_url: string | null;
  eligibility_rules: { all?: EligibilityRule[]; any?: EligibilityRule[][] };
  criteria_status: 'verified' | 'needs_review' | 'outdated' | 'unavailable';
  criteria_version: string | null;
  source_checked_at: string;
  criteria_reviewed_at: string | null;
  next_review_at: string | null;
  source_trust?: 'official_government' | 'official_institution' | 'third_party';
  source_host?: string;
  benefit_amount?: string | null;
  eligibility_summary?: string | null;
  required_documents?: string[];
};

export type ResolvedProgramLinks = {
  primaryUrl: string;
  primaryLabel: string;
  nspApplyUrl: string | null;
  guidelineUrl: string | null;
  faqUrl: string | null;
};

export type MatchStatus = 'likely_candidate' | 'possible' | 'not_eligible' | 'closed' | 'needs_review';
export type ScholarshipMatch = {
  program: ScholarshipProgram;
  status: MatchStatus;
  reasons: string[];
  unknowns: string[];
};

export const indianStatesAndUnionTerritories = [
  'Andhra Pradesh', 'Arunachal Pradesh', 'Assam', 'Bihar', 'Chhattisgarh', 'Goa', 'Gujarat', 'Haryana',
  'Himachal Pradesh', 'Jharkhand', 'Karnataka', 'Kerala', 'Madhya Pradesh', 'Maharashtra', 'Manipur',
  'Meghalaya', 'Mizoram', 'Nagaland', 'Odisha', 'Punjab', 'Rajasthan', 'Sikkim', 'Tamil Nadu',
  'Telangana', 'Tripura', 'Uttar Pradesh', 'Uttarakhand', 'West Bengal', 'Andaman and Nicobar Islands',
  'Chandigarh', 'Dadra and Nagar Haveli and Daman and Diu', 'Delhi', 'Jammu and Kashmir', 'Ladakh',
  'Lakshadweep', 'Puducherry',
];

export const emptyScholarshipProfile = (): ScholarshipProfile => ({
  // Require an explicit age choice before profile data can leave the device.
  age_band: '',
  domicile_state: '',
  district: '',
  education_level: '',
  school_class: '',
  course_name: '',
  course_year: null,
  academic_year: '2026-27',
  application_type: 'fresh',
  admission_year: null,
  admission_route: '',
  study_mode: '',
  institution_name: '',
  institution_type: '',
  institution_recognition: '',
  prior_marks_band: '',
  board_top_percentile: '',
  household_income_band: '',
  social_category: '',
  minority_community: '',
  gender_eligibility: '',
  disability_band: '',
  hosteller: '',
  has_other_scholarship: '',
  family_context: [],
  family_girl_count: '',
  entrance_exam: '',
  interest_domains: ['scholarships'],
  primary_focus: 'scholarships',
  academic_branch: '',
  degree_year: '',
  target_abroad: false,
  preferred_countries: [],
  sports_level: '',
});

function localProfileKey(userId: string) {
  return `sahayak:student-scholarship-profile:${userId}`;
}

export async function getScholarshipProfile(userId: string): Promise<ScholarshipProfile | null> {
  const local = await AsyncStorage.getItem(localProfileKey(userId));
  if (local) {
    try {
      return JSON.parse(local) as ScholarshipProfile;
    } catch {
      await AsyncStorage.removeItem(localProfileKey(userId));
    }
  }

  const { data, error } = await supabase
    .from('student_scholarship_profiles')
    .select('*')
    .eq('user_id', userId)
    .maybeSingle();
  if (error) throw new Error('Your student profile could not be loaded. Check your connection and try again.');
  if (!data) return null;
  const {
    adult_attested,
    discovery_consent_at,
    user_id: _userId,
    profile_version: _profileVersion,
    completed_at: _completedAt,
    created_at: _createdAt,
    updated_at: _updatedAt,
    ...profile
  } = data as Record<string, unknown>;
  if (adult_attested !== true) return null;
  return {
    ...emptyScholarshipProfile(),
    ...profile,
    age_band: '18_plus',
    discovery_consent_at: String(discovery_consent_at ?? ''),
  } as ScholarshipProfile;
}

export async function saveScholarshipProfile(
  userId: string,
  profile: ScholarshipProfile,
  options: { removeRemoteAdultProfile?: boolean } = {},
): Promise<void> {
  const completedAt = new Date().toISOString();
  if (profile.age_band !== '18_plus') {
    if (options.removeRemoteAdultProfile) {
      const { error } = await supabase.from('student_scholarship_profiles').delete().eq('user_id', userId);
      if (error) throw new Error('Your previous adult profile could not be removed from your account. Check your connection and try again.');
    }
    await AsyncStorage.setItem(localProfileKey(userId), JSON.stringify({ ...profile, completed_at: completedAt }));
    return;
  }

  const { age_band: _ageBand, discovery_consent_at: _consentAt, completed_at: _completedAt, ...fields } = profile;
  const payload: Record<string, unknown> = { ...fields };
  for (const field of [
    'school_class', 'admission_route', 'study_mode', 'institution_type', 'institution_recognition',
    'prior_marks_band', 'board_top_percentile', 'minority_community', 'gender_eligibility',
    'disability_band', 'hosteller', 'has_other_scholarship', 'family_girl_count',
    'academic_branch', 'degree_year', 'sports_level',
  ]) {
    if (payload[field] === '') payload[field] = null;
  }
  if (!Array.isArray(payload.interest_domains) || (payload.interest_domains as unknown[]).length === 0) {
    payload.interest_domains = ['scholarships'];
  }
  if (!payload.primary_focus) payload.primary_focus = 'scholarships';

  const { error } = await supabase.from('student_scholarship_profiles').upsert({
    ...payload,
    user_id: userId,
    adult_attested: true,
    discovery_consent_at: profile.discovery_consent_at || completedAt,
    completed_at: completedAt,
    updated_at: completedAt,
  }, { onConflict: 'user_id' });
  if (error) throw new Error('Your profile could not be saved securely. Check your connection and try again.');
  await AsyncStorage.removeItem(localProfileKey(userId));
}

export async function listScholarshipPrograms(): Promise<ScholarshipProgram[]> {
  const { data, error } = await supabase
    .from('scholarship_programs')
    .select('*')
    .eq('is_published', true)
    .order('closes_at', { ascending: true, nullsFirst: false });
  if (error) throw new Error('Scholarship listings could not be loaded. Check your connection and try again.');
  return (data ?? []) as ScholarshipProgram[];
}

const NSP_APPLICATION_FORM_URL = 'https://scholarships.gov.in/ApplicationForm/';

const curatedSchemeUrls: Record<string, { officialUrl: string; applicationUrl?: string; usesNsp?: boolean }> = {
  'pm-scholarship-martyred-police-wards': { officialUrl: 'https://www.myscheme.gov.in/schemes/pmss', usesNsp: true },
  'pm-scholarship-capf-assam-rifles': { officialUrl: 'https://www.myscheme.gov.in/schemes/pmss-wcapfar', usesNsp: true },
  'aicte-swanath-degree': { officialUrl: 'https://aicte.gov.in/schemes/students-development-schemes/Swanath/General-Instructions', usesNsp: true },
  'aicte-swanath-diploma': { officialUrl: 'https://www.myscheme.gov.in/schemes/ai-sw', usesNsp: true },
  'pm-usp-jk-ladakh': { officialUrl: 'https://www.aicte-jk-scholarship-gov.in/', applicationUrl: 'https://www.aicte-jk-scholarship-gov.in/' },
  'aicte-pragati-degree': { officialUrl: 'https://aicte.gov.in/schemes/students-development-schemes/Pragati/General-Instructions', usesNsp: true },
  'aicte-pragati-diploma': { officialUrl: 'https://www.myscheme.gov.in/schemes/psgs-dip', usesNsp: true },
  'aicte-saksham-degree': { officialUrl: 'https://aicte.gov.in/schemes/students-development-schemes/Saksham/General-Instructions', usesNsp: true },
  'aicte-saksham-diploma': { officialUrl: 'https://www.myscheme.gov.in/schemes/sak-dip', usesNsp: true },
  'ishan-uday-ner': { officialUrl: 'https://www.myscheme.gov.in/schemes/iuss-ner', usesNsp: true },
  'ugc-national-pg-scholarship': { officialUrl: 'https://www.ugc.gov.in/Scholarships', usesNsp: true },
  'labour-wards-post-matric': { officialUrl: 'https://www.labour.gov.in/', usesNsp: true },
  'labour-wards-pre-matric': { officialUrl: 'https://www.labour.gov.in/', usesNsp: true },
  'pm-yasasvi-school': { officialUrl: 'https://www.myscheme.gov.in/schemes/pm-yasasvitcceobcebcdnts', usesNsp: true },
  'pm-yasasvi-college': { officialUrl: 'https://www.myscheme.gov.in/schemes/pm-yasasvitccedbcebcdnts', usesNsp: true },
  'isi-stipend': { officialUrl: 'https://admission.isical.ac.in/', applicationUrl: 'https://admission.isical.ac.in/' },
  'icar-nts-ug': { officialUrl: 'https://icar.org.in/', usesNsp: true },
  'icar-postgraduate-scholarship': { officialUrl: 'https://icar.org.in/', usesNsp: true },
  'icar-nts-pg': { officialUrl: 'https://icar.org.in/', usesNsp: true },
  'icar-jrf-srf': { officialUrl: 'https://icar.org.in/', usesNsp: true },
  'top-class-sc': { officialUrl: 'https://www.myscheme.gov.in/schemes/tcescs', usesNsp: true },
  'free-coaching-sc-obc': { officialUrl: 'https://www.myscheme.gov.in/schemes/fc-sc-obc', usesNsp: true },
  'disability-pre-matric': { officialUrl: 'https://depwd.gov.in/', usesNsp: true },
  'disability-post-matric': { officialUrl: 'https://www.myscheme.gov.in/schemes/pmsswd', usesNsp: true },
  'disability-top-class': { officialUrl: 'https://www.myscheme.gov.in/schemes/top-class-education-for-students-with-disabilities', usesNsp: true },
  nmmss: { officialUrl: 'https://www.myscheme.gov.in/schemes/nmmss', usesNsp: true },
  'pm-usp-csss': { officialUrl: 'https://www.myscheme.gov.in/schemes/pm-usp', usesNsp: true },
  'tribal-higher-education-scholarship': { officialUrl: 'https://www.myscheme.gov.in/schemes/nfshes-st', usesNsp: true },
  'nec-merit-scholarship-ner': { officialUrl: 'https://www.education.gov.in/scholarships', usesNsp: true },
  'pm-scholarship-railway-wards': { officialUrl: 'https://www.myscheme.gov.in/schemes/pmss-rpf', usesNsp: true },
};

export function isGenericNspLandingUrl(value: string | null | undefined): boolean {
  if (!value) return true;
  try {
    const parsed = new URL(value);
    const host = parsed.hostname.toLowerCase().replace(/^www\./, '');
    const path = parsed.pathname.toLowerCase().replace(/\/+$/, '');
    if (host !== 'scholarships.gov.in' && host !== 'nsp.gov.in') return false;
    return path === '' || path === '/students' || path === '/all-scholarships' || path === '/applicationform' || path === '/otrapplication';
  } catch {
    return false;
  }
}

export function resolveProgramLinks(program: ScholarshipProgram): ResolvedProgramLinks {
  const override = curatedSchemeUrls[program.slug];
  const dbAppUrl = program.application_url && !isGenericNspLandingUrl(program.application_url) ? program.application_url : null;
  const dbOfficialUrl = program.official_url && !isGenericNspLandingUrl(program.official_url) ? program.official_url : null;
  const guidelineUrl = program.guideline_url && !/not_available\.pdf$/i.test(program.guideline_url)
    ? program.guideline_url
    : null;
  const faqUrl = program.faq_url && !/not_available\.pdf$/i.test(program.faq_url)
    ? program.faq_url
    : null;

  const specificAppUrl = dbAppUrl || override?.applicationUrl || null;
  const specificOfficialUrl = dbOfficialUrl || override?.officialUrl || guidelineUrl || program.official_url;
  const primaryUrl = specificAppUrl || specificOfficialUrl;
  const primaryLabel = specificAppUrl ? 'Open application ↗' : 'Open scheme page ↗';
  const usesNsp = Boolean(override?.usesNsp || (program.source_id === 'nsp-india' && !specificAppUrl));
  const nspApplyUrl = usesNsp && primaryUrl !== NSP_APPLICATION_FORM_URL ? NSP_APPLICATION_FORM_URL : null;

  return {
    primaryUrl,
    primaryLabel,
    nspApplyUrl,
    guidelineUrl,
    faqUrl,
  };
}

export async function discoverScholarships(
  state: string,
  academicYear: string,
  refresh = false,
  options: { educationLevel?: string; courseName?: string } = {},
): Promise<{ programs: ScholarshipProgram[]; cached: boolean; checkedAt?: string; detail?: string }> {
  const safeCourse = options.courseName
    ? options.courseName.replace(/[^a-zA-Z0-9.\s&/-]/g, ' ').replace(/\b\d{4,}\b/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 48)
    : undefined;
  const { data, error } = await supabase.functions.invoke<{
    results?: ScholarshipProgram[];
    cached?: boolean;
    checked_at?: string;
    detail?: string;
  }>('scholarship-discover', {
    body: {
      state,
      academic_year: academicYear,
      refresh,
      ...(options.educationLevel ? { education_level: options.educationLevel } : {}),
      ...(safeCourse ? { course_name: safeCourse } : {}),
    },
  });
  if (error) throw new Error('Live web discovery is unavailable. Check the Firecrawl and Groq service setup, then try again.');
  if (!Array.isArray(data?.results)) throw new Error('Live discovery returned an invalid result. Try again later.');
  return { programs: data.results, cached: Boolean(data.cached), checkedAt: data.checked_at, detail: data.detail };
}

function todayInIndia() {
  return new Date(Date.now() + 330 * 60 * 1000).toISOString().slice(0, 10);
}

function currentApplicationState(program: ScholarshipProgram): ScholarshipProgram['application_status'] {
  if (program.closes_at && program.closes_at < todayInIndia()) return 'closed';
  if (program.opens_at && program.opens_at > todayInIndia()) return 'upcoming';
  return program.application_status;
}

const incomeBands: Record<Exclude<ScholarshipProfile['household_income_band'], ''>, [number, number]> = {
  up_to_1_lakh: [0, 100000],
  '1_to_2_5_lakh': [100001, 250000],
  '2_5_to_4_5_lakh': [250001, 450000],
  '4_5_to_8_lakh': [450001, 800000],
  above_8_lakh: [800001, Number.POSITIVE_INFINITY],
  prefer_not_to_say: [0, Number.POSITIVE_INFINITY],
};

function evaluateRule(profile: ScholarshipProfile, rule: EligibilityRule): boolean | null {
  const actual = profile[rule.field as keyof ScholarshipProfile];
  if (actual === undefined || actual === null || actual === '') return null;

  if (rule.operator === 'in') {
    return Array.isArray(rule.value) ? rule.value.includes(actual) : null;
  }
  if (rule.operator === 'contains_any') {
    if (!Array.isArray(actual) || !Array.isArray(rule.value)) return null;
    if (actual.length === 0) return null;
    return rule.value.some((candidate) => actual.includes(candidate));
  }
  if (rule.operator === 'eq') return actual === rule.value;
  if (rule.operator === 'income_at_most') {
    const band = profile.household_income_band;
    if (!band || band === 'prefer_not_to_say') return null;
    const [low, high] = incomeBands[band];
    if (high <= Number(rule.value)) return true;
    if (low > Number(rule.value)) return false;
    return null;
  }
  if (rule.operator === 'min_disability') {
    if (actual === 'none' || actual === 'below_40_percent') return false;
    if (actual === 'prefer_not_to_say') return null;
    return actual === '40_to_59_percent' || actual === '60_percent_or_more' ? Number(rule.value) <= 40 : null;
  }
  if (rule.operator === 'not_none') {
    if (actual === 'none') return false;
    return actual === 'prefer_not_to_say' ? null : true;
  }
  if (rule.operator === 'pragati_entry' || rule.operator === 'aicte_entry') {
    if (profile.course_year === null || !profile.admission_route || profile.admission_route === 'not_sure') return null;
    return (profile.course_year === 1 && profile.admission_route === 'first_year')
      || (profile.course_year === 2 && profile.admission_route === 'lateral_entry');
  }
  return null;
}

function currentMatch(program: ScholarshipProgram, profile: ScholarshipProfile): ScholarshipMatch {
  const applicationStatus = currentApplicationState(program);
  if (applicationStatus === 'closed') {
    return { program, status: 'closed', reasons: ['Student applications are closed for this cycle.'], unknowns: [] };
  }

  const allRules = program.eligibility_rules?.all ?? [];
  const anyGroups = program.eligibility_rules?.any ?? [];
  const failed = allRules.filter((rule) => evaluateRule(profile, rule) === false);
  if (failed.length) {
    return {
      program,
      status: 'not_eligible',
      reasons: failed.map((rule) => rule.explanation),
      unknowns: [],
    };
  }

  const passed = allRules.filter((rule) => evaluateRule(profile, rule) === true);
  const missing = allRules.filter((rule) => evaluateRule(profile, rule) === null);
  if (anyGroups.length) {
    const groupResults = anyGroups.map((group) => group.map((rule) => evaluateRule(profile, rule)));
    const anyPass = groupResults.some((group) => group.every((result) => result === true));
    const anyUncertain = groupResults.some((group) => group.every((result) => result !== false));
    if (!anyPass && !anyUncertain) {
      return { program, status: 'not_eligible', reasons: ['The available profile details do not meet the listed alternatives.'], unknowns: [] };
    }
    if (!anyPass) missing.push(...anyGroups.flat().filter((rule) => evaluateRule(profile, rule) === null));
  }

  const hasVerifiedRules = allRules.length > 0 || anyGroups.length > 0;
  const allKnownAndPass = missing.length === 0 && hasVerifiedRules;
  const status: MatchStatus = applicationStatus === 'upcoming'
    ? 'possible'
    : program.criteria_status === 'verified' && allKnownAndPass
      ? 'likely_candidate'
      : hasVerifiedRules
        ? 'possible'
        : 'needs_review';
  const reasons = passed.map((rule) => rule.explanation);
  if (!hasVerifiedRules) reasons.push('This listing’s eligibility rules have not been reviewed for the current year.');
  if (program.criteria_status !== 'verified' && hasVerifiedRules) reasons.push(`The rule source is marked “${program.criteria_status.replace('_', ' ')}”; confirm it in the official notice.`);
  if (applicationStatus === 'unknown') reasons.push('The live application status has not been confirmed.');
  const unknowns = missing.map((rule) => rule.explanation);
  if (anyGroups.length && !missing.length && status === 'possible') unknowns.push('Confirm the current programme notice and any institute-specific conditions.');
  return { program, status, reasons, unknowns };
}

function relevanceBoost(match: ScholarshipMatch, profile: ScholarshipProfile): number {
  let score = 0;
  const { program } = match;
  const links = resolveProgramLinks(program);
  if (program.coverage === 'state' && profile.domicile_state && program.states.includes(profile.domicile_state)) {
    score += 4;
  }
  if (!isGenericNspLandingUrl(links.primaryUrl)) score += 3;
  if (program.benefit_amount || program.eligibility_summary) score += 2;
  if (program.source_id === 'live-web-discovery' && program.source_trust !== 'third_party') score += 2;
  if ((program.eligibility_rules?.all?.length ?? 0) > 0) score += 1;
  const hasGirlOrOnlyChildRule = (program.eligibility_rules?.all ?? []).some(
    (rule) => rule.field === 'gender_eligibility' || rule.field === 'family_context',
  );
  if (hasGirlOrOnlyChildRule && (profile.gender_eligibility === 'woman_or_girl' || profile.family_context.includes('only_child') || profile.family_context.includes('single_girl_child'))) {
    score += 3;
  }
  return score;
}

export function matchScholarships(programs: ScholarshipProgram[], profile: ScholarshipProfile): ScholarshipMatch[] {
  return programs
    .filter((program) => {
      if (program.coverage === 'state' && program.states.length > 0 && profile.domicile_state) {
        return program.states.some((item) => item.toLowerCase() === profile.domicile_state.toLowerCase());
      }
      return true;
    })
    .map((program) => currentMatch(program, profile))
    .filter((match) => match.status !== 'not_eligible')
    .sort((a, b) => {
      const priority: Record<MatchStatus, number> = { likely_candidate: 0, possible: 1, needs_review: 2, closed: 3, not_eligible: 4 };
      return priority[a.status] - priority[b.status]
        || relevanceBoost(b, profile) - relevanceBoost(a, profile)
        || (a.program.closes_at ?? '9999-12-31').localeCompare(b.program.closes_at ?? '9999-12-31');
    });
}

export function isOfficialGovernmentUrl(value: string): boolean {
  try {
    const parsed = new URL(value);
    const host = parsed.hostname.toLowerCase();
    return parsed.protocol === 'https:'
      && (host === 'scholarships.gov.in' || host.endsWith('.gov.in') || host.endsWith('.nic.in'));
  } catch {
    return false;
  }
}

export function isAllowedScholarshipUrl(value: string): boolean {
  try {
    const parsed = new URL(value);
    const host = parsed.hostname.toLowerCase().replace(/\.$/, '');
    if (parsed.protocol !== 'https:' || parsed.username || parsed.password || !host || !host.includes('.')) return false;
    if (host === 'localhost' || /\.(localhost|local|internal)$/.test(host)) return false;
    if (/^(0|10|127|169\.254|192\.168)\./.test(host)) return false;
    const octets = host.split('.');
    if (octets.length === 4 && octets.every((part) => /^\d{1,3}$/.test(part))) {
      const second = Number(octets[1]);
      if (Number(octets[0]) === 172 && second >= 16 && second <= 31) return false;
    }
    return host !== '[::1]' && !host.startsWith('fe80:') && !host.startsWith('fc') && !host.startsWith('fd');
  } catch {
    return false;
  }
}

export function cleanPageContext(value: string, maxLength = 4500): string {
  return value
    .replace(/\b[0-9]{4}[ -][0-9]{4}[ -][0-9]{4}\b/g, '[number removed]')
    .replace(/\b[0-9]{12}\b/g, '[number removed]')
    .replace(/(?:\+91[\s-]?)?[6-9][0-9]{4}[\s-]?[0-9]{5}\b/g, '[number removed]')
    .replace(/\b[0-9]{10}\b/g, '[number removed]')
    .replace(/\b[A-Z]{5}[0-9]{4}[A-Z]\b/g, '[id removed]')
    .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, '[email removed]')
    .replace(/\b(?:application|registration|roll|account|reference|utr|transaction|ifsc)\s*(?:no\.?|number|id|code)?\s*[:#-]?\s*[A-Z0-9/-]{5,}\b/gi, '[reference removed]')
    .replace(/[\u200B-\u200D\uFEFF]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLength);
}
