-- Persistent Wishlist (saved_opportunities) with document/eligibility checklist
-- tracking, plus global AI deep-scraped checklist cache (opportunity_checklist_cache).

create table if not exists public.saved_opportunities (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  item_key text not null check (char_length(item_key) between 2 and 180),
  item_kind text not null default 'scholarship' check (
    item_kind in (
      'scholarship',
      'govt_internship',
      'private_opportunity',
      'higher_studies',
      'healthcare_scheme',
      'sports_grant'
    )
  ),
  title text not null check (char_length(title) between 2 and 240),
  organization text not null default 'Issuing authority' check (char_length(organization) between 1 and 180),
  summary text,
  benefit_or_stipend text,
  deadline_date date,
  official_url text not null check (official_url ~ '^https://'),
  application_url text check (application_url is null or application_url ~ '^https://'),
  guideline_url text check (guideline_url is null or guideline_url ~ '^https://'),
  checklist_json jsonb,
  checked_item_ids text[] not null default '{}',
  notes text check (notes is null or char_length(notes) <= 1000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, item_key)
);

create index if not exists saved_opportunities_user_updated_idx
  on public.saved_opportunities (user_id, updated_at desc);

alter table public.saved_opportunities enable row level security;

create policy "Users can read own saved opportunities"
  on public.saved_opportunities for select to authenticated
  using ((select auth.uid()) = user_id);

create policy "Users can save opportunities"
  on public.saved_opportunities for insert to authenticated
  with check ((select auth.uid()) = user_id);

create policy "Users can update own saved opportunities"
  on public.saved_opportunities for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

create policy "Users can delete own saved opportunities"
  on public.saved_opportunities for delete to authenticated
  using ((select auth.uid()) = user_id);

grant select, insert, update, delete on public.saved_opportunities to authenticated;
grant all on public.saved_opportunities to service_role;

create table if not exists public.opportunity_checklist_cache (
  url_hash text primary key check (char_length(url_hash) between 8 and 128),
  official_url text not null check (official_url ~ '^https://'),
  title text not null check (char_length(title) between 1 and 240),
  checklist_json jsonb not null check (jsonb_typeof(checklist_json) = 'object'),
  source_urls text[] not null default '{}',
  checked_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '7 days',
  updated_at timestamptz not null default now()
);

alter table public.opportunity_checklist_cache enable row level security;
revoke all on public.opportunity_checklist_cache from anon, authenticated;
grant all on public.opportunity_checklist_cache to service_role;
