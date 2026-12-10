-- Reviewed public knowledge records and persisted actions for the first workflow.
alter table public.cases
  add column source_ids text[] not null default '{}'
  check (cardinality(source_ids) <= 10);

create table public.official_sources (
  source_id text primary key check (source_id ~ '^[a-z0-9-]{2,80}$'),
  title text not null check (char_length(title) between 1 and 180),
  authority text not null check (char_length(authority) between 1 and 120),
  canonical_url text not null unique check (
    canonical_url ~ '^https://([a-z0-9-]+\.)*(scholarships\.gov\.in|pfms\.nic\.in|pgportal\.gov\.in)(/|$)'
  ),
  summary text not null check (char_length(summary) between 1 and 1200),
  status text not null default 'approved' check (status in ('approved', 'stale', 'superseded', 'blocked')),
  retrieved_at timestamptz not null,
  review_due_at timestamptz not null,
  created_at timestamptz not null default now()
);

create table public.source_claims (
  claim_id text primary key check (claim_id ~ '^[a-z0-9-]{2,100}$'),
  source_id text not null references public.official_sources(source_id) on delete restrict,
  claim_text text not null check (char_length(claim_text) between 1 and 600),
  citation_location text not null check (char_length(citation_location) between 1 and 240),
  review_status text not null default 'approved' check (review_status in ('approved', 'needs_review', 'rejected')),
  retrieved_at timestamptz not null,
  review_due_at timestamptz not null,
  created_at timestamptz not null default now()
);

create table public.guidance_procedures (
  procedure_id text primary key check (procedure_id ~ '^[a-z0-9-]{2,100}$'),
  title text not null check (char_length(title) between 1 and 180),
  introduction text not null check (char_length(introduction) between 1 and 1200),
  steps jsonb not null check (jsonb_typeof(steps) = 'array' and jsonb_array_length(steps) between 1 and 10),
  source_ids text[] not null check (cardinality(source_ids) between 1 and 10),
  status text not null default 'approved' check (status in ('approved', 'needs_review', 'retired')),
  retrieved_at timestamptz not null,
  review_due_at timestamptz not null,
  created_at timestamptz not null default now()
);

create table public.case_actions (
  id uuid primary key default gen_random_uuid(),
  case_id uuid not null,
  owner_id uuid not null references auth.users(id) on delete cascade,
  position smallint not null check (position between 1 and 10),
  title text not null check (char_length(btrim(title)) between 1 and 160),
  instructions text not null check (char_length(btrim(instructions)) between 1 and 600),
  condition text not null default 'Always' check (char_length(condition) <= 240),
  source_ids text[] not null default '{}',
  status text not null default 'pending' check (status in ('pending', 'completed')),
  due_at timestamptz,
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (case_id, position),
  constraint case_actions_case_owner_fk foreign key (case_id, owner_id)
    references public.cases(id, owner_id) on delete cascade,
  check (cardinality(source_ids) <= 10),
  check ((status = 'completed') = (completed_at is not null))
);

create index case_actions_owner_case_position_idx on public.case_actions(owner_id, case_id, position);

alter table public.official_sources enable row level security;
alter table public.source_claims enable row level security;
alter table public.guidance_procedures enable row level security;
alter table public.case_actions enable row level security;

revoke all on public.official_sources, public.source_claims, public.guidance_procedures from public, anon, authenticated;
grant select on public.official_sources, public.source_claims, public.guidance_procedures to anon, authenticated;
grant all on public.official_sources, public.source_claims, public.guidance_procedures to service_role;
grant select, insert, update, delete on public.case_actions to authenticated;

create policy "Current approved official sources are readable"
  on public.official_sources for select to anon, authenticated
  using (status = 'approved' and review_due_at > now());

create policy "Current approved source claims are readable"
  on public.source_claims for select to anon, authenticated
  using (
    review_status = 'approved'
    and review_due_at > now()
    and exists (
      select 1 from public.official_sources s
      where s.source_id = source_claims.source_id
        and s.status = 'approved'
        and s.review_due_at > now()
    )
  );

create policy "Current approved procedures are readable"
  on public.guidance_procedures for select to anon, authenticated
  using (
    status = 'approved'
    and review_due_at > now()
    and not exists (
      select 1 from pg_catalog.unnest(source_ids) as procedure_source(source_id)
      where not exists (
        select 1 from public.official_sources s
        where s.source_id = procedure_source.source_id
          and s.status = 'approved'
          and s.review_due_at > now()
      )
    )
  );

create policy "Users can read their case actions"
  on public.case_actions for select to authenticated
  using ((select auth.uid()) = owner_id);

create policy "Users can create actions for their cases"
  on public.case_actions for insert to authenticated
  with check (
    (select auth.uid()) = owner_id
    and exists (select 1 from public.cases c where c.id = case_id and c.owner_id = (select auth.uid()))
  );

create policy "Users can update their case actions"
  on public.case_actions for update to authenticated
  using ((select auth.uid()) = owner_id)
  with check (
    (select auth.uid()) = owner_id
    and exists (select 1 from public.cases c where c.id = case_id and c.owner_id = (select auth.uid()))
  );

create policy "Users can delete their case actions"
  on public.case_actions for delete to authenticated
  using ((select auth.uid()) = owner_id);

insert into public.official_sources (source_id, title, authority, canonical_url, summary, status, retrieved_at, review_due_at)
values
  ('nsp-students', 'Students | National Scholarship Portal', 'National Scholarship Portal / Ministry of Electronics and Information Technology', 'https://scholarships.gov.in/Students', 'The student page provides sign-in to check fresh and renewal application status for academic year 2024-25 onward and links payment tracking to PFMS.', 'approved', now(), now() + interval '30 days'),
  ('nsp-public-directory', 'Public | National Scholarship Portal', 'National Scholarship Portal / Ministry of Electronics and Information Technology', 'https://scholarships.gov.in/Public', 'The public page lists scheme-wise and district-wise nodal officers and a grievance-registration route.', 'approved', now(), now() + interval '30 days'),
  ('nsp-helpdesk', 'NSP Helpdesk', 'National Scholarship Portal / National Informatics Centre', 'https://scholarships.gov.in/nsphelpdesk', 'The helpdesk page lists NSP and PFMS contact channels. Recheck current hours and contact details on the official page.', 'approved', now(), now() + interval '30 days'),
  ('cpgrams-home', 'CPGRAMS', 'Department of Administrative Reforms and Public Grievances / National Informatics Centre', 'https://pgportal.gov.in/', 'CPGRAMS accepts public grievances about government service delivery and describes tracking and appeal features; users must check applicability and exclusions.', 'approved', now(), now() + interval '30 days');

insert into public.source_claims (claim_id, source_id, claim_text, citation_location, review_status, retrieved_at, review_due_at)
values
  ('nsp-check-status-2024-onward', 'nsp-students', 'Students can sign in to NSP to check fresh and renewal scholarship application status for academic year 2024-25 onward.', 'Students > Apply For Scholarship', 'approved', now(), now() + interval '30 days'),
  ('nsp-links-pfms-tracking', 'nsp-students', 'NSP directs students to the PFMS portal to track scholarship disbursement status.', 'Students > Track Your Payment', 'approved', now(), now() + interval '30 days'),
  ('nsp-lists-nodal-officers', 'nsp-public-directory', 'NSP provides scheme-wise and district-wise nodal-officer directories.', 'Public > Nodal Officers', 'approved', now(), now() + interval '30 days'),
  ('nsp-lists-helpdesk', 'nsp-helpdesk', 'NSP lists NSP and PFMS helpdesk contact channels; check the live page for current details.', 'NSP Helpdesk', 'approved', now(), now() + interval '30 days'),
  ('cpgrams-service-grievance', 'cpgrams-home', 'CPGRAMS accepts public grievances related to government service delivery and describes grievance tracking and appeal facilities.', 'About CPGRAMS', 'approved', now(), now() + interval '30 days');

insert into public.guidance_procedures (procedure_id, title, introduction, steps, source_ids, status, retrieved_at, review_due_at)
values (
  'delayed-scholarship-payment-nsp',
  'Scholarship payment delay: confirm the route and follow the status',
  'This guidance applies when the scholarship is handled through the National Scholarship Portal. It helps you check the official status and find the responsible contact; Sahayak cannot see or change your application or payment status.',
  '[
    {"title":"Identify the scheme and academic year","instructions":"Write down the scheme name, academic year, and the official portal where you applied. Do not enter Aadhaar, bank details, OTPs, passwords, or application identifiers in Sahayak.","condition":"Always","source_ids":["nsp-students"]},
    {"title":"Check the application status on NSP","instructions":"If you applied through NSP, sign in on the official portal yourself and note the latest status and its date. NSP says students can check Fresh and Renewal status for academic year 2024-25 onward.","condition":"For applications handled through NSP","source_ids":["nsp-students"]},
    {"title":"Check payment tracking through PFMS","instructions":"For an NSP-listed scholarship, open the Track Your Payment link from NSP to PFMS. Enter any required details only on the government portal; Sahayak does not receive or verify your payment status.","condition":"If the application has reached payment processing","source_ids":["nsp-students"]},
    {"title":"Contact the responsible scheme or institute officer","instructions":"If the application is pending verification or the route is unclear, use NSP’s scheme-wise or district-wise nodal-officer directory to identify the appropriate official contact. No processing deadline is assumed here.","condition":"If status is pending or unclear","source_ids":["nsp-public-directory"]},
    {"title":"Use the official helpdesk if tracking fails","instructions":"Use the current contact details shown on the NSP helpdesk page for NSP or PFMS technical/payment-tracking issues. Never share passwords or OTPs with anyone, including Sahayak.","condition":"If a portal or payment-tracking issue persists","source_ids":["nsp-helpdesk"]},
    {"title":"Consider a public grievance only if it fits your case","instructions":"If the scheme’s own route has not resolved a government service-delivery grievance, review CPGRAMS coverage and exclusions before lodging. Sahayak does not submit a grievance or predict its outcome.","condition":"Optional escalation after checking applicability","source_ids":["cpgrams-home"]}
  ]'::jsonb,
  array['nsp-students','nsp-public-directory','nsp-helpdesk','cpgrams-home'],
  'approved', now(), now() + interval '30 days'
);

create function public.create_case_with_actions(
  p_title text,
  p_summary text,
  p_domain text,
  p_state_code text,
  p_district text,
  p_source_ids text[],
  p_actions jsonb
)
returns setof public.cases
language plpgsql
set search_path = ''
as $$
declare
  owner_id uuid := auth.uid();
  created_case public.cases;
  action_item jsonb;
  action_index integer := 0;
  action_source_ids text[];
begin
  if owner_id is null then
    raise exception 'Authentication required' using errcode = '28000';
  end if;
  if p_actions is null or pg_catalog.jsonb_typeof(p_actions) <> 'array' or pg_catalog.jsonb_array_length(p_actions) > 10 then
    raise exception 'Actions must be an array with at most ten items' using errcode = '22023';
  end if;
  if p_source_ids is null or pg_catalog.cardinality(p_source_ids) > 10 then
    raise exception 'Invalid source list' using errcode = '22023';
  end if;
  if exists (
    select 1
    from pg_catalog.unnest(p_source_ids) as requested(source_id)
    left join public.official_sources s on s.source_id = requested.source_id
    where s.source_id is null or s.status <> 'approved' or s.review_due_at <= now()
  ) then
    raise exception 'One or more sources are no longer current' using errcode = '22023';
  end if;

  insert into public.cases (owner_id, title, summary, domain, state_code, district, source_ids)
  values (owner_id, p_title, p_summary, p_domain, p_state_code, p_district, p_source_ids)
  returning * into created_case;

  insert into public.case_events (case_id, owner_id, event_type, actor_kind, summary, metadata)
  values (
    created_case.id,
    owner_id,
    'case_created',
    'user_confirmed',
    'You created this case with a source-linked action plan.',
    pg_catalog.jsonb_build_object('source_ids', p_source_ids)
  );

  for action_item in select value from pg_catalog.jsonb_array_elements(p_actions) as entries(value)
  loop
    action_index := action_index + 1;
    if pg_catalog.jsonb_typeof(action_item) <> 'object'
      or pg_catalog.jsonb_typeof(action_item->'source_ids') <> 'array'
      or pg_catalog.char_length(pg_catalog.btrim(coalesce(action_item->>'title',''))) not between 1 and 160
      or pg_catalog.char_length(pg_catalog.btrim(coalesce(action_item->>'instructions',''))) not between 1 and 600
      or pg_catalog.char_length(coalesce(action_item->>'condition','')) > 240 then
      raise exception 'An action has invalid fields' using errcode = '22023';
    end if;

    select coalesce(pg_catalog.array_agg(source_id), '{}'::text[])
      into action_source_ids
      from pg_catalog.jsonb_array_elements_text(action_item->'source_ids') as sources(source_id);
    if exists (
      select 1
      from pg_catalog.unnest(action_source_ids) as requested(source_id)
      left join public.official_sources s on s.source_id = requested.source_id
      where s.source_id is null or s.status <> 'approved' or s.review_due_at <= now()
    ) then
      raise exception 'An action references a source that is no longer current' using errcode = '22023';
    end if;

    insert into public.case_actions (case_id, owner_id, position, title, instructions, condition, source_ids)
    values (
      created_case.id,
      owner_id,
      action_index,
      action_item->>'title',
      action_item->>'instructions',
      coalesce(action_item->>'condition', 'Always'),
      action_source_ids
    );
  end loop;

  return next created_case;
  return;
end;
$$;

create function public.set_case_action_status(p_action_id uuid, p_completed boolean)
returns setof public.case_actions
language plpgsql
set search_path = ''
as $$
declare
  current_user_id uuid := auth.uid();
  updated_action public.case_actions;
begin
  if current_user_id is null then
    raise exception 'Authentication required' using errcode = '28000';
  end if;
  update public.case_actions
    set status = case when p_completed then 'completed' else 'pending' end,
        completed_at = case when p_completed then now() else null end,
        updated_at = now()
    where id = p_action_id and owner_id = current_user_id
    returning * into updated_action;
  if not found then
    raise exception 'Case action not found' using errcode = 'P0002';
  end if;

  insert into public.case_events (case_id, owner_id, event_type, actor_kind, summary, metadata)
  values (
    updated_action.case_id,
    current_user_id,
    'action_completed',
    'user_confirmed',
    case when p_completed then 'You marked an action complete.' else 'You reopened a case action.' end,
    pg_catalog.jsonb_build_object('case_action_id', updated_action.id)
  );

  update public.cases set updated_at = now()
    where id = updated_action.case_id and owner_id = current_user_id;
  return next updated_action;
  return;
end;
$$;

revoke all on function public.create_case_with_actions(text, text, text, text, text, text[], jsonb) from public, anon;
grant execute on function public.create_case_with_actions(text, text, text, text, text, text[], jsonb) to authenticated;
revoke all on function public.set_case_action_status(uuid, boolean) from public, anon;
grant execute on function public.set_case_action_status(uuid, boolean) to authenticated;
