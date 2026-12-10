-- Shared, profile-free cache for live scholarship discovery. The cache key
-- includes only the selected domicile state and academic year.
create table if not exists public.scholarship_discovery_cache (
  domicile_state text not null check (char_length(domicile_state) between 2 and 80),
  academic_year text not null check (academic_year ~ '^20[0-9]{2}-[0-9]{2}$'),
  results jsonb not null default '[]'::jsonb check (jsonb_typeof(results) = 'array'),
  source_count integer not null default 0 check (source_count between 0 and 100),
  last_attempt_at timestamptz,
  checked_at timestamptz,
  expires_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (domicile_state, academic_year)
);

alter table public.scholarship_discovery_cache enable row level security;
revoke all on public.scholarship_discovery_cache from anon, authenticated;
grant all on public.scholarship_discovery_cache to service_role;
