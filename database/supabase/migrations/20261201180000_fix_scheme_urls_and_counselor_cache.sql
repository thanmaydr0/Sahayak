-- Replace the dead/generic NSP /Students URL across curated schemes with verified
-- scheme-specific official pages, and add service-role-only counselor research cache.

update public.scholarship_programs
set
  application_url = case slug
    when 'pm-usp-jk-ladakh' then 'https://www.aicte-jk-scholarship-gov.in/'
    when 'isi-stipend' then 'https://admission.isical.ac.in/'
    else null
  end,
  official_url = case slug
    when 'pm-scholarship-martyred-police-wards' then 'https://www.myscheme.gov.in/schemes/pmss'
    when 'pm-scholarship-capf-assam-rifles' then 'https://www.myscheme.gov.in/schemes/pmss-wcapfar'
    when 'aicte-swanath-degree' then 'https://aicte.gov.in/schemes/students-development-schemes/Swanath/General-Instructions'
    when 'aicte-swanath-diploma' then 'https://www.myscheme.gov.in/schemes/ai-sw'
    when 'pm-usp-jk-ladakh' then 'https://www.aicte-jk-scholarship-gov.in/'
    when 'aicte-pragati-degree' then 'https://aicte.gov.in/schemes/students-development-schemes/Pragati/General-Instructions'
    when 'aicte-pragati-diploma' then 'https://www.myscheme.gov.in/schemes/psgs-dip'
    when 'aicte-saksham-degree' then 'https://aicte.gov.in/schemes/students-development-schemes/Saksham/General-Instructions'
    when 'aicte-saksham-diploma' then 'https://www.myscheme.gov.in/schemes/sak-dip'
    when 'ishan-uday-ner' then 'https://www.myscheme.gov.in/schemes/iuss-ner'
    when 'ugc-national-pg-scholarship' then 'https://www.ugc.gov.in/Scholarships'
    when 'labour-wards-post-matric' then 'https://www.labour.gov.in/'
    when 'labour-wards-pre-matric' then 'https://www.labour.gov.in/'
    when 'pm-yasasvi-school' then 'https://www.myscheme.gov.in/schemes/pm-yasasvitcceobcebcdnts'
    when 'pm-yasasvi-college' then 'https://www.myscheme.gov.in/schemes/pm-yasasvitccedbcebcdnts'
    when 'isi-stipend' then 'https://admission.isical.ac.in/'
    when 'icar-nts-ug' then 'https://icar.org.in/'
    when 'icar-postgraduate-scholarship' then 'https://icar.org.in/'
    when 'icar-nts-pg' then 'https://icar.org.in/'
    when 'icar-jrf-srf' then 'https://icar.org.in/'
    when 'top-class-sc' then 'https://www.myscheme.gov.in/schemes/tcescs'
    when 'free-coaching-sc-obc' then 'https://www.myscheme.gov.in/schemes/fc-sc-obc'
    when 'disability-pre-matric' then 'https://depwd.gov.in/'
    when 'disability-post-matric' then 'https://www.myscheme.gov.in/schemes/pmsswd'
    when 'disability-top-class' then 'https://www.myscheme.gov.in/schemes/top-class-education-for-students-with-disabilities'
    when 'nmmss' then 'https://www.myscheme.gov.in/schemes/nmmss'
    when 'pm-usp-csss' then 'https://www.myscheme.gov.in/schemes/pm-usp'
    when 'tribal-higher-education-scholarship' then 'https://www.myscheme.gov.in/schemes/nfshes-st'
    when 'nec-merit-scholarship-ner' then 'https://www.education.gov.in/scholarships'
    when 'pm-scholarship-railway-wards' then 'https://www.myscheme.gov.in/schemes/pmss-rpf'
    else official_url
  end,
  faq_url = case
    when faq_url like '%not_available.pdf' then null
    else faq_url
  end,
  updated_at = now()
where source_id = 'nsp-india';

create table if not exists public.scholarship_counselor_cache (
  cache_key text primary key check (char_length(cache_key) between 2 and 180),
  mode text not null check (mode in ('briefing', 'research')),
  payload jsonb not null default '{}'::jsonb check (jsonb_typeof(payload) = 'object'),
  source_count integer not null default 0 check (source_count between 0 and 100),
  checked_at timestamptz not null default now(),
  expires_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.scholarship_counselor_cache enable row level security;
revoke all on public.scholarship_counselor_cache from anon, authenticated;
grant all on public.scholarship_counselor_cache to service_role;
