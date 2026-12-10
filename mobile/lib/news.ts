import { supabase } from '@/lib/supabase';
import type { AcademicBranch, InterestDomain } from '@/lib/scholarships';

export type NewsDomainSlug =
  | 'cse_it'
  | 'ece_eee'
  | 'civil_arch'
  | 'mechanical'
  | 'biotech_med'
  | 'healthcare'
  | 'sports'
  | 'scholarships_policy'
  | 'startups_careers'
  | 'abroad_admissions';

export type DomainNewsItem = {
  id: string;
  source_name: string;
  canonical_url: string;
  title: string;
  domain_slug: NewsDomainSlug;
  category_tag: string;
  raw_excerpt: string | null;
  student_summary: string;
  why_it_matters: string | null;
  published_at: string;
  fetched_at: string;
};

export const NEWS_DOMAIN_LABELS: Record<NewsDomainSlug, string> = {
  cse_it: 'CSE · AI & Dev',
  ece_eee: 'ECE · Chips & IoT',
  civil_arch: 'Civil & Arch Tools',
  mechanical: 'Mechanical & EV',
  biotech_med: 'Bio & MedTech',
  healthcare: 'Healthcare & Policy',
  sports: 'Sports & Athletes',
  scholarships_policy: 'Scholarships & UGC',
  startups_careers: 'Startups & Hiring',
  abroad_admissions: 'Masters Abroad',
};

export const NEWS_CATEGORY_LABELS: Record<string, string> = {
  ai_launch: 'AI Launch',
  software_tool: 'New Software / Dev',
  hardware_chip: 'Hardware / Chip',
  design_infra_tool: 'Arch & Infra Tool',
  industry_trend: 'Market Trend',
  policy_notice: 'Govt Notice',
  internship_drive: 'Hiring / Intern',
  research_breakthrough: 'Research',
};

export function targetNewsDomainsForStudent(
  branch: AcademicBranch | '' | undefined,
  interests: InterestDomain[] | undefined,
): NewsDomainSlug[] {
  const set = new Set<NewsDomainSlug>();
  if (branch && branch !== 'other' && branch !== 'commerce_mgmt' && branch !== 'arts_humanities' && branch !== 'science_general') {
    set.add(branch as NewsDomainSlug);
  } else {
    set.add('cse_it');
  }
  if (interests?.includes('healthcare')) set.add('healthcare');
  if (interests?.includes('sports')) set.add('sports');
  if (interests?.includes('scholarships')) set.add('scholarships_policy');
  if (interests?.includes('private_opportunities') || interests?.includes('govt_internships')) {
    set.add('startups_careers');
  }
  if (interests?.includes('higher_studies')) set.add('abroad_admissions');
  return Array.from(set);
}

export async function listDomainNews(options: {
  domains?: NewsDomainSlug[];
  limit?: number;
} = {}): Promise<DomainNewsItem[]> {
  let query = supabase
    .from('domain_news_items')
    .select('id, source_name, canonical_url, title, domain_slug, category_tag, raw_excerpt, student_summary, why_it_matters, published_at, fetched_at')
    .order('published_at', { ascending: false })
    .limit(options.limit ?? 40);

  if (options.domains?.length) {
    query = query.in('domain_slug', options.domains);
  }

  const { data, error } = await query;
  if (error) {
    throw new Error('Could not load domain news right now.');
  }
  return (data ?? []) as DomainNewsItem[];
}

export async function listSavedNewsIds(userId: string): Promise<Set<string>> {
  const { data, error } = await supabase
    .from('user_news_bookmarks')
    .select('news_id')
    .eq('user_id', userId);
  if (error || !data) return new Set();
  return new Set(data.map((row) => String(row.news_id)));
}

export async function toggleNewsBookmark(userId: string, newsId: string, save: boolean): Promise<void> {
  if (save) {
    const { error } = await supabase
      .from('user_news_bookmarks')
      .upsert({ user_id: userId, news_id: newsId }, { onConflict: 'user_id,news_id' });
    if (error) throw new Error('Could not save headline.');
  } else {
    const { error } = await supabase
      .from('user_news_bookmarks')
      .delete()
      .eq('user_id', userId)
      .eq('news_id', newsId);
    if (error) throw new Error('Could not remove saved headline.');
  }
}

export async function refreshDomainNewsIfDue(domainSlug: NewsDomainSlug | 'all' = 'all'): Promise<number> {
  try {
    const { data, error } = await supabase.functions.invoke<{ ingested?: number }>('news-ingest', {
      body: { domain_slug: domainSlug },
    });
    if (error) return 0;
    return data?.ingested ?? 0;
  } catch {
    return 0;
  }
}
