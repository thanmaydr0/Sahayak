import AsyncStorage from '@react-native-async-storage/async-storage';

import { cleanPageContext, type ScholarshipProfile } from '@/lib/scholarships';
import { supabase } from '@/lib/supabase';

export type ChecklistCategory = 'document' | 'eligibility' | 'account_prep' | 'action_step';

export type ChecklistItem = {
  id: string;
  category: ChecklistCategory;
  title: string;
  details: string;
  how_to_obtain: string;
  mandatory: boolean;
};

export type OpportunityChecklist = {
  title: string;
  organization: string;
  overview: string;
  estimated_prep_time: string;
  checklist_items: ChecklistItem[];
  common_mistakes: string[];
  verified_source_urls: string[];
  cached?: boolean;
  checked_at?: string;
};

function cacheKey(officialUrl: string) {
  return `sahayak:checklist-cache:v1:${officialUrl.replace(/[^a-z0-9]/gi, '_').slice(0, 120)}`;
}

export function buildStudentChecklistContext(profile: ScholarshipProfile | null): string {
  if (!profile) return '';
  const bits = [
    profile.domicile_state && `state=${profile.domicile_state}`,
    profile.education_level && `level=${profile.education_level}`,
    profile.academic_branch && `branch=${profile.academic_branch}`,
    profile.gender_eligibility && `gender=${profile.gender_eligibility}`,
    (profile.family_context?.includes('only_child') || profile.family_context?.includes('single_girl_child')) && 'only_child=true',
    profile.social_category && `category=${profile.social_category}`,
  ].filter(Boolean);
  return cleanPageContext(bits.join(', '), 400);
}

export async function fetchDeepChecklist(params: {
  title: string;
  organization: string;
  kind: string;
  officialUrl: string;
  applicationUrl?: string | null;
  guidelineUrl?: string | null;
  faqUrl?: string | null;
  summary?: string | null;
  profile: ScholarshipProfile | null;
  forceRefresh?: boolean;
}): Promise<OpportunityChecklist> {
  const key = cacheKey(params.officialUrl);
  if (!params.forceRefresh) {
    const rawCached = await AsyncStorage.getItem(key);
    if (rawCached) {
      try {
        const parsed = JSON.parse(rawCached) as { expiresAt: number; data: OpportunityChecklist };
        if (parsed.expiresAt > Date.now() && parsed.data?.checklist_items?.length) {
          return { ...parsed.data, cached: true };
        }
      } catch {
        // Ignore stale local cache.
      }
    }
  }

  const { data, error } = await supabase.functions.invoke<OpportunityChecklist & { error?: string }>('opportunity-checklist', {
    body: {
      title: params.title,
      organization: params.organization,
      kind: params.kind,
      official_url: params.officialUrl,
      application_url: params.applicationUrl || null,
      guideline_url: params.guidelineUrl || null,
      faq_url: params.faqUrl || null,
      summary: params.summary || '',
      student_context: buildStudentChecklistContext(params.profile),
      force_refresh: Boolean(params.forceRefresh),
    },
  });

  if (error || data?.error || !Array.isArray(data?.checklist_items)) {
    throw new Error(data?.error || 'Could not extract deep requirements right now. Check connection and retry.');
  }

  await AsyncStorage.setItem(
    key,
    JSON.stringify({ expiresAt: Date.now() + 24 * 60 * 60_000, data }),
  ).catch(() => undefined);

  return data;
}
