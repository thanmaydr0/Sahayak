import { supabase } from '@/lib/supabase';
import type { ScholarshipProfile } from '@/lib/scholarships';

export type OpportunityKind =
  | 'scholarship'
  | 'govt_internship'
  | 'private_opportunity'
  | 'higher_studies'
  | 'healthcare_scheme'
  | 'sports_grant';

export type OpportunityFilterKind = 'all' | OpportunityKind;

export type OpportunityProgram = {
  id: string;
  slug: string;
  title: string;
  organization: string;
  opportunity_kind: OpportunityKind;
  summary: string;
  domain_tags: string[];
  country: string;
  location_mode: string;
  degree_targets: string[];
  gender_focus: string;
  only_child_bonus: boolean;
  stipend_or_grant_text: string | null;
  application_status: 'open' | 'upcoming' | 'closed' | 'rolling' | string;
  deadline_date: string | null;
  is_rolling: boolean;
  official_url: string;
  source_trust: 'govt_official' | 'university_official' | 'verified_company' | 'aggregator' | string;
  eligibility_summary: string | null;
  required_docs: string[];
  last_verified_at: string;
  match_reasons?: string[];
  score?: number;
};

export const OPPORTUNITY_KIND_LABELS: Record<OpportunityKind, string> = {
  scholarship: 'Scholarship',
  govt_internship: 'Govt Internship',
  private_opportunity: 'Startup & Job',
  higher_studies: 'Masters Abroad',
  healthcare_scheme: 'Healthcare',
  sports_grant: 'Sports Grant',
};

export const OPPORTUNITY_TRUST_LABELS: Record<string, string> = {
  govt_official: 'Official Government Portal',
  university_official: 'University / Foundation Official',
  verified_company: 'Verified Company Careers',
  aggregator: 'Curated Board · Verify Listing',
};

export async function listCuratedOpportunities(kind: OpportunityFilterKind = 'all'): Promise<OpportunityProgram[]> {
  let query = supabase
    .from('opportunity_programs')
    .select('*')
    .eq('is_published', true)
    .order('last_verified_at', { ascending: false })
    .limit(60);

  if (kind !== 'all') {
    query = query.eq('opportunity_kind', kind);
  }

  const { data, error } = await query;
  if (error) {
    throw new Error('Could not load expanded opportunities right now.');
  }
  return (data ?? []) as OpportunityProgram[];
}

export async function discoverOpportunities(params: {
  kind: OpportunityFilterKind;
  profile: ScholarshipProfile | null;
  query?: string;
  refresh?: boolean;
}): Promise<{ results: OpportunityProgram[]; cached: boolean; checkedAt?: string }> {
  const { kind, profile, query, refresh = false } = params;
  const onlyChild = Boolean(
    profile?.family_context?.includes('only_child') || profile?.family_context?.includes('single_girl_child'),
  );

  try {
    const { data, error } = await supabase.functions.invoke<{
      results?: OpportunityProgram[];
      cached?: boolean;
      checked_at?: string;
    }>('opportunity-discover', {
      body: {
        kind,
        branch: profile?.academic_branch || '',
        education_level: profile?.education_level || '',
        gender_eligibility: profile?.gender_eligibility || '',
        only_child: onlyChild,
        preferred_countries: profile?.preferred_countries || [],
        query: query?.trim() || '',
        refresh,
      },
    });
    if (!error && Array.isArray(data?.results)) {
      return { results: data.results, cached: Boolean(data.cached), checkedAt: data.checked_at };
    }
  } catch {
    // Fall back cleanly to direct DB read if edge function is not yet deployed.
  }

  const fallback = await listCuratedOpportunities(kind);
  return { results: fallback, cached: false };
}
