-- Core profile and citizen case tables for the Sahayak MVP.
-- All citizen-owned rows are protected by owner-scoped RLS policies.

create table public.user_profiles (
  user_id uuid primary key references auth.users (id) on delete cascade,
  display_name text check (display_name is null or char_length(display_name) <= 120),
  preferred_language text not null default 'en'
    check (preferred_language in ('en', 'hi', 'kn')),
  state_code text check (state_code is null or char_length(state_code) <= 8),
  district text check (district is null or char_length(district) <= 120),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.cases (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users (id) on delete cascade,
  title text not null check (char_length(btrim(title)) between 1 and 160),
  summary text check (summary is null or char_length(summary) <= 4000),
  domain text not null default 'other'
    check (domain in ('scheme', 'rights', 'public_service', 'grievance', 'other')),
  status text not null default 'active'
    check (status in ('draft', 'active', 'waiting', 'resolved', 'closed')),
  state_code text check (state_code is null or char_length(state_code) <= 8),
  district text check (district is null or char_length(district) <= 120),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint cases_id_owner_unique unique (id, owner_id)
);

create table public.case_events (
  id uuid primary key default gen_random_uuid(),
  case_id uuid not null,
  owner_id uuid not null references auth.users (id) on delete cascade,
  event_type text not null
    check (event_type in (
      'case_created',
      'status_changed',
      'action_completed',
      'note_added',
      'portal_navigation',
      'reminder_set'
    )),
  actor_kind text not null
    check (actor_kind in ('user_confirmed', 'system_observed', 'assistant_generated')),
  summary text not null check (char_length(btrim(summary)) between 1 and 500),
  metadata jsonb not null default '{}'::jsonb
    check (jsonb_typeof(metadata) = 'object'),
  occurred_at timestamptz not null default now(),
  constraint case_events_case_owner_fk
    foreign key (case_id, owner_id)
    references public.cases (id, owner_id)
    on delete cascade
);

create index cases_owner_updated_idx on public.cases (owner_id, updated_at desc);
create index case_events_owner_case_time_idx on public.case_events (owner_id, case_id, occurred_at desc);

alter table public.user_profiles enable row level security;
alter table public.cases enable row level security;
alter table public.case_events enable row level security;

grant usage on schema public to authenticated;
grant select, insert, update on public.user_profiles to authenticated;
grant select, insert, update, delete on public.cases to authenticated;
grant select, insert on public.case_events to authenticated;

create policy "Profiles are readable by their owner"
  on public.user_profiles for select to authenticated
  using ((select auth.uid()) = user_id);

create policy "Users can create their own profile"
  on public.user_profiles for insert to authenticated
  with check ((select auth.uid()) = user_id);

create policy "Users can update their own profile"
  on public.user_profiles for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

create policy "Users can read their own cases"
  on public.cases for select to authenticated
  using ((select auth.uid()) = owner_id);

create policy "Users can create their own cases"
  on public.cases for insert to authenticated
  with check ((select auth.uid()) = owner_id);

create policy "Users can update their own cases"
  on public.cases for update to authenticated
  using ((select auth.uid()) = owner_id)
  with check ((select auth.uid()) = owner_id);

create policy "Users can delete their own cases"
  on public.cases for delete to authenticated
  using ((select auth.uid()) = owner_id);

create policy "Users can read their own case events"
  on public.case_events for select to authenticated
  using ((select auth.uid()) = owner_id);

create policy "Users can append events to their own cases"
  on public.case_events for insert to authenticated
  with check ((select auth.uid()) = owner_id);

comment on table public.case_events is
  'Append-only citizen timeline. Portal navigation events record navigation only and do not imply form submission or government status verification.';
