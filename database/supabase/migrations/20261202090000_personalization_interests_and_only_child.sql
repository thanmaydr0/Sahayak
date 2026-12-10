-- Promote gender, only-child / single-girl-child, academic branch, and user interest
-- domains onto the student profile so onboarding routes directly to relevant hubs.

alter table public.student_scholarship_profiles
  drop constraint if exists student_scholarship_profiles_family_context_check;

alter table public.student_scholarship_profiles
  add constraint student_scholarship_profiles_family_context_check
    check (
      family_context <@ array[
        'orphan_or_guardian_supported',
        'single_parent',
        'parent_beedi_worker',
        'parent_cine_worker',
        'parent_mine_worker',
        'parent_police_or_armed_forces',
        'single_girl_child',
        'only_child',
        'north_east_resident'
      ]::text[]
    );

alter table public.student_scholarship_profiles
  add column if not exists interest_domains text[] not null default array['scholarships']::text[],
  add column if not exists primary_focus text not null default 'scholarships',
  add column if not exists academic_branch text,
  add column if not exists degree_year text,
  add column if not exists target_abroad boolean not null default false,
  add column if not exists preferred_countries text[] not null default '{}',
  add column if not exists sports_level text;

alter table public.student_scholarship_profiles
  drop constraint if exists student_profiles_interest_domains_check;

alter table public.student_scholarship_profiles
  add constraint student_profiles_interest_domains_check
    check (
      cardinality(interest_domains) >= 1
      and interest_domains <@ array[
        'scholarships',
        'govt_internships',
        'private_opportunities',
        'higher_studies',
        'healthcare',
        'sports',
        'domain_news'
      ]::text[]
    );

alter table public.student_scholarship_profiles
  drop constraint if exists student_profiles_primary_focus_check;

alter table public.student_scholarship_profiles
  add constraint student_profiles_primary_focus_check
    check (
      primary_focus in (
        'scholarships',
        'govt_internships',
        'private_opportunities',
        'higher_studies',
        'healthcare',
        'sports',
        'domain_news',
        'assistant',
        'counselor'
      )
    );

alter table public.student_scholarship_profiles
  drop constraint if exists student_profiles_academic_branch_check;

alter table public.student_scholarship_profiles
  add constraint student_profiles_academic_branch_check
    check (
      academic_branch is null
      or academic_branch in (
        'cse_it',
        'ece_eee',
        'civil_arch',
        'mechanical',
        'biotech_med',
        'commerce_mgmt',
        'arts_humanities',
        'science_general',
        'other'
      )
    );

alter table public.student_scholarship_profiles
  drop constraint if exists student_profiles_degree_year_check;

alter table public.student_scholarship_profiles
  add constraint student_profiles_degree_year_check
    check (
      degree_year is null
      or degree_year in ('school', 'diploma', 'ug_1_2', 'ug_final', 'pg_masters', 'phd')
    );

alter table public.student_scholarship_profiles
  drop constraint if exists student_profiles_preferred_countries_check;

alter table public.student_scholarship_profiles
  add constraint student_profiles_preferred_countries_check
    check (cardinality(preferred_countries) <= 10);

alter table public.student_scholarship_profiles
  drop constraint if exists student_profiles_sports_level_check;

alter table public.student_scholarship_profiles
  add constraint student_profiles_sports_level_check
    check (
      sports_level is null
      or sports_level in ('none', 'district', 'state', 'national', 'international')
    );

-- Ensure Single Girl Child / Only Child scholarships exist in curated scholarship_programs too.
insert into public.scholarship_programs
  (slug, source_id, name, authority, summary, academic_year, coverage, application_status, opens_at, closes_at,
   application_url, official_url, guideline_url, faq_url, eligibility_rules, criteria_status, criteria_version,
   source_checked_at, next_review_at, is_published)
values
  (
    'ugc-single-girl-child-pg',
    'nsp-india',
    'Savitribai Jyotirao Phule Fellowship / Indira Gandhi PG Scholarship for Single Girl Child',
    'University Grants Commission (UGC)',
    'Supports single girl child students admitted to full-time first-year postgraduate non-professional courses across recognised universities/colleges. Confirm age and programme criteria on UGC / NSP.',
    '2026-27',
    'central',
    'open',
    '2026-08-01',
    '2026-12-31',
    'https://scholarships.gov.in/ApplicationForm/',
    'https://www.ugc.gov.in/Scholarships',
    null,
    null,
    '{"all":[{"field":"gender_eligibility","operator":"in","value":["woman_or_girl"],"explanation":"For girl / woman students."},{"field":"education_level","operator":"in","value":["postgraduate"],"explanation":"Supports full-time postgraduate degree study."},{"field":"family_context","operator":"contains_any","value":["single_girl_child","only_child"],"explanation":"Specifically intended for an only child / single girl child."}],"any":[]}'::jsonb,
    'needs_review',
    '2026-27 UGC cycle check',
    now(),
    now() + interval '14 days',
    true
  ),
  (
    'cbse-single-girl-child-merit',
    'nsp-india',
    'CBSE Merit Scholarship Scheme for Single Girl Child (Class X Pass)',
    'Central Board of Secondary Education (CBSE)',
    'Supports meritorious single girl child students who passed CBSE Class 10 and are pursuing Classes 11–12 in affiliated schools. Confirm tuition ceiling and mark threshold on CBSE portal.',
    '2026-27',
    'central',
    'open',
    '2026-09-01',
    '2026-12-31',
    'https://www.cbse.gov.in/cbsenew/scholar.html',
    'https://www.cbse.gov.in/cbsenew/scholar.html',
    null,
    null,
    '{"all":[{"field":"gender_eligibility","operator":"in","value":["woman_or_girl"],"explanation":"For girl students."},{"field":"education_level","operator":"in","value":["school"],"explanation":"Supports Classes 11 and 12 after Class 10."},{"field":"family_context","operator":"contains_any","value":["single_girl_child","only_child"],"explanation":"Only child / single girl child priority."}],"any":[]}'::jsonb,
    'needs_review',
    '2026-27 CBSE cycle check',
    now(),
    now() + interval '14 days',
    true
  )
on conflict (slug) do update set
  official_url = excluded.official_url,
  application_url = excluded.application_url,
  eligibility_rules = excluded.eligibility_rules,
  is_published = true,
  updated_at = now();
