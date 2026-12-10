import {
  cleanPageContext,
  discoverScholarships,
  resolveProgramLinks,
  type ScholarshipMatch,
  type ScholarshipProfile,
} from '@/lib/scholarships';
import { supabase } from '@/lib/supabase';

export type CounselorScheme = {
  name: string;
  authority: string;
  official_url: string;
  application_url: string | null;
  guideline_url: string | null;
  exact_benefit: string;
  exact_deadline: string;
  eligibility_details: string;
  required_documents: string[];
  application_steps: string[];
  caveats: string;
};

export type CounselorResearchResult = {
  counselorBrief: string;
  schemes: CounselorScheme[];
  cached: boolean;
  sourceCount: number;
};

const SMALL_TALK_ONLY = /^(hi|hello|hey|ok|okay|yes|no|yeah|nope|thanks|thank you|bye|good|great|sure|repeat|pardon|what|huh)[.!? ]*$/i;

export function buildBaselineDossiers(matches: ScholarshipMatch[]): CounselorScheme[] {
  return matches
    .filter((item) => item.status !== 'closed')
    .slice(0, 8)
    .map(({ program, reasons, unknowns }) => {
      const links = resolveProgramLinks(program);
      return {
        name: program.name,
        authority: program.authority,
        official_url: links.primaryUrl,
        application_url: links.nspApplyUrl,
        guideline_url: links.guidelineUrl,
        exact_benefit: program.benefit_amount || 'Check official scheme notice for exact award amount',
        exact_deadline: program.closes_at || 'Confirm live closing date on official portal',
        eligibility_details: program.eligibility_summary
          || reasons.join('; ')
          || program.ai_summary
          || program.summary,
        required_documents: program.required_documents?.length ? program.required_documents : [],
        application_steps: links.nspApplyUrl
          ? ['Review eligibility on official scheme page', 'Complete One Time Registration (OTR) on NSP', 'Submit application via NSP ApplicationForm']
          : ['Review eligibility and guidelines on official scheme page', 'Prepare required documents and submit on the scheme portal'],
        caveats: unknowns[0] || program.criteria_version || 'Verify current cycle rules on the official page.',
      };
    });
}

export function mergeCounselorSchemes(
  preferred: CounselorScheme[],
  existing: CounselorScheme[],
): CounselorScheme[] {
  const seen = new Set<string>();
  const out: CounselorScheme[] = [];
  for (const item of [...preferred, ...existing]) {
    const key = item.name.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
    if (!key || seen.has(key)) continue;
    seen.add(key);
    out.push(item);
    if (out.length >= 14) break;
  }
  return out;
}

export function shouldAutoResearchTranscript(utterance: string, alreadyResearchedQueries: Set<string>): string | null {
  const cleaned = cleanPageContext(utterance, 160);
  if (cleaned.length < 12 || SMALL_TALK_ONLY.test(cleaned)) return null;
  const hasResearchSignal = /(scholarship|fellowship|stipend|scheme|eligib|document|certificate|deadline|last date|amount|how much|how to apply|portal|compare|nsp|ssp|mahadbt|pragati|saksham|swanath|ishan|yasasvi|nmmss|vidyasiri|reliance|tata|post.?matric|pre.?matric|state|central|college|course|b\.?tech|medical|nursing|diploma|pg|phd|obc|sc|st|ews|minority|girl|only child|single child|disability|intern|internship|startup|job|abroad|master|ms |daad|chevening|erasmus|fulbright|mext|health|ayushman|pm-?jay|abha|sport|khelo|sai|cse|ece|civil)/i.test(cleaned);
  if (!hasResearchSignal) return null;
  const key = cleaned.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  if (alreadyResearchedQueries.has(key)) return null;
  return cleaned;
}

export async function fetchCounselorBriefing(
  profile: ScholarshipProfile,
): Promise<CounselorResearchResult> {
  try {
    const { data, error } = await supabase.functions.invoke<{
      counselor_brief?: string;
      schemes?: CounselorScheme[];
      cached?: boolean;
      source_count?: number;
    }>('scholarship-counselor', {
      body: {
        mode: 'briefing',
        state: profile.domicile_state,
        academic_year: profile.academic_year,
        education_level: profile.education_level,
        course_name: profile.course_name,
      },
    });
    if (!error && Array.isArray(data?.schemes)) {
      return {
        counselorBrief: data.counselor_brief || 'Live scholarship research loaded.',
        schemes: data.schemes,
        cached: Boolean(data.cached),
        sourceCount: data.source_count ?? data.schemes.length,
      };
    }
  } catch {
    // Fall back to scholarship-discover if scholarship-counselor is not deployed yet.
  }

  if (!profile.domicile_state) {
    return { counselorBrief: 'Complete your state in profile for live state research.', schemes: [], cached: false, sourceCount: 0 };
  }

  const fallback = await discoverScholarships(
    profile.domicile_state,
    profile.academic_year,
    false,
    { educationLevel: profile.education_level, courseName: profile.course_name },
  );

  const schemes: CounselorScheme[] = fallback.programs.slice(0, 8).map((program) => {
    const links = resolveProgramLinks(program);
    return {
      name: program.name,
      authority: program.authority,
      official_url: links.primaryUrl,
      application_url: links.nspApplyUrl,
      guideline_url: links.guidelineUrl,
      exact_benefit: program.benefit_amount || 'See official page for award details',
      exact_deadline: program.closes_at || 'Confirm deadline on official portal',
      eligibility_details: program.eligibility_summary || program.ai_summary || program.summary,
      required_documents: program.required_documents ?? [],
      application_steps: ['Open the official scheme page to confirm current rules and apply'],
      caveats: program.criteria_version || 'Verify details on the official portal.',
    };
  });

  return {
    counselorBrief: fallback.detail || `Researched ${schemes.length} live scholarship leads for ${profile.domicile_state}.`,
    schemes,
    cached: fallback.cached,
    sourceCount: schemes.length,
  };
}

export async function researchScholarshipTopic(
  query: string,
  profile: ScholarshipProfile | null,
  knownSchemes: CounselorScheme[],
): Promise<CounselorResearchResult> {
  const safeQuery = cleanPageContext(query, 140);
  const queryWords = safeQuery.toLowerCase().split(/\s+/).filter((w) => w.length >= 4);
  const matchingUrls = knownSchemes
    .filter((scheme) => queryWords.some((word) => scheme.name.toLowerCase().includes(word)))
    .map((scheme) => scheme.official_url)
    .slice(0, 2);

  try {
    const { data, error } = await supabase.functions.invoke<{
      counselor_brief?: string;
      schemes?: CounselorScheme[];
      cached?: boolean;
      source_count?: number;
    }>('scholarship-counselor', {
      body: {
        mode: 'research',
        query: safeQuery,
        state: profile?.domicile_state || 'India',
        academic_year: profile?.academic_year || '2026-27',
        education_level: profile?.education_level || 'undergraduate',
        course_name: profile?.course_name || '',
        target_urls: matchingUrls,
      },
    });
    if (!error && Array.isArray(data?.schemes)) {
      return {
        counselorBrief: data.counselor_brief || `Live research for "${safeQuery}" complete.`,
        schemes: data.schemes,
        cached: Boolean(data.cached),
        sourceCount: data.source_count ?? data.schemes.length,
      };
    }
  } catch {
    // Fall back cleanly to scholarship-summary on matched official URL if scholarship-counselor is unavailable.
  }

  if (matchingUrls[0]) {
    try {
      const { data, error } = await supabase.functions.invoke<{
        title?: string;
        summary?: string;
        key_points?: string[];
        deadline?: string;
        eligibility_note?: string;
      }>('scholarship-summary', { body: { url: matchingUrls[0] } });
      if (!error && data?.summary) {
        return {
          counselorBrief: data.summary,
          schemes: [{
            name: data.title || safeQuery,
            authority: 'Official source',
            official_url: matchingUrls[0],
            application_url: null,
            guideline_url: null,
            exact_benefit: data.key_points?.[0] || 'See source summary',
            exact_deadline: data.deadline || 'Confirm live deadline on portal',
            eligibility_details: data.eligibility_note || data.summary,
            required_documents: [],
            application_steps: data.key_points?.slice(0, 3) || [],
            caveats: 'Verify directly on the official page.',
          }],
          cached: false,
          sourceCount: 1,
        };
      }
    } catch {
      // Ignore fallback failure.
    }
  }

  return {
    counselorBrief: 'No additional live pages could be scraped right now; answering from loaded dossiers.',
    schemes: [],
    cached: false,
    sourceCount: 0,
  };
}

export function formatCounselorPersonaContext(profile: ScholarshipProfile | null): string {
  const parts: string[] = [
    '[SAHAYAK LIVE SCHOLARSHIP COUNSELOR MODE]',
    'Role: You are Sahayak, an expert Indian Scholarship Counselor speaking live with a student.',
    'Precision rules:',
    '- Give concrete, specific, non-generalized answers citing exact scheme names, rupee amounts/stipends, income/marks cut-offs, document checklists, deadlines, and exact portals from your researched dossiers.',
    '- Keep spoken turns natural, warm, and concise (2–4 sentences first, then offer to dive into documents or step-by-step application).',
    '- If multiple scholarships match, rank the top 2–3 best fits first and clearly distinguish State vs Central vs Foundation schemes.',
    '- Never invent deadlines, amounts, or URLs not present in the dossiers; tell the student when a rule must be verified on the official portal.',
    '- Never ask for Aadhaar, bank account numbers, passwords, or OTPs.',
  ];

  if (profile) {
    const facts: string[] = [];
    if (profile.domicile_state) facts.push(`domicile state: ${profile.domicile_state}`);
    if (profile.education_level) facts.push(`education level: ${profile.education_level}`);
    if (profile.school_class) facts.push(`class: ${profile.school_class}`);
    if (profile.course_name) facts.push(`course: ${cleanPageContext(profile.course_name, 80)}`);
    if (profile.course_year) facts.push(`year: ${profile.course_year}`);
    if (profile.application_type) facts.push(`type: ${profile.application_type}`);
    if (profile.study_mode) facts.push(`study mode: ${profile.study_mode}`);
    if (profile.institution_type) facts.push(`institution type: ${profile.institution_type}`);
    if (profile.household_income_band) facts.push(`income band: ${profile.household_income_band}`);
    if (profile.social_category) facts.push(`category: ${profile.social_category}`);
    if (profile.minority_community && profile.minority_community !== 'none') facts.push(`minority: ${profile.minority_community}`);
    if (profile.gender_eligibility) facts.push(`gender: ${profile.gender_eligibility}`);
    if (profile.disability_band && profile.disability_band !== 'none') facts.push(`disability: ${profile.disability_band}`);
    if (profile.hosteller) facts.push(`hosteller: ${profile.hosteller}`);
    if (profile.family_context?.length) facts.push(`family context: ${profile.family_context.join(', ')}`);
    if (profile.academic_branch) facts.push(`branch: ${profile.academic_branch}`);
    if (profile.interest_domains?.length) facts.push(`interests: ${profile.interest_domains.join(', ')}`);
    if (profile.target_abroad && profile.preferred_countries?.length) {
      facts.push(`target countries for higher studies: ${profile.preferred_countries.join(', ')}`);
    }
    if (profile.sports_level && profile.sports_level !== 'none') facts.push(`sports level: ${profile.sports_level}`);
    if (facts.length) {
      parts.push(`Student non-identifying eligibility profile: ${facts.join(' | ')}.`);
    }
  }

  return parts.join('\n').slice(0, 2200);
}

export function formatCounselorDossierContext(
  schemes: CounselorScheme[],
  brief?: string,
  header = '[RESEARCHED SCHOLARSHIP DOSSIERS]',
): string {
  const lines: string[] = [header];
  if (brief) lines.push(`Research brief: ${cleanPageContext(brief, 420)}`);
  for (const scheme of schemes.slice(0, 8)) {
    lines.push(`• ${scheme.name} (${scheme.authority})`);
    lines.push(`  Benefit: ${scheme.exact_benefit} | Deadline: ${scheme.exact_deadline}`);
    lines.push(`  Eligibility: ${cleanPageContext(scheme.eligibility_details, 280)}`);
    if (scheme.required_documents.length) {
      lines.push(`  Docs: ${scheme.required_documents.join(', ')}`);
    }
    if (scheme.application_steps.length) {
      lines.push(`  Steps: ${scheme.application_steps.join(' -> ')}`);
    }
    lines.push(`  Official URL: ${scheme.official_url}${scheme.caveats ? ` | Note: ${scheme.caveats}` : ''}`);
  }
  return lines.join('\n').slice(0, 5200);
}
