-- Daily personalized digest & deadline alert notification preferences and dedup logs.

create table if not exists public.user_notification_prefs (
  user_id uuid primary key references auth.users(id) on delete cascade,
  expo_push_token text check (expo_push_token is null or char_length(expo_push_token) between 12 and 240),
  platform text check (platform is null or platform in ('android', 'ios', 'web')),
  timezone text not null default 'Asia/Kolkata' check (char_length(timezone) between 2 and 64),
  digest_enabled boolean not null default true,
  digest_hour_local smallint not null default 8 check (digest_hour_local between 0 and 23),
  deadline_alerts_enabled boolean not null default true,
  breaking_domain_alerts boolean not null default false,
  last_digest_sent_on date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.notification_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  notification_kind text not null check (notification_kind in ('daily_digest', 'deadline_alert', 'domain_alert')),
  title text not null check (char_length(title) between 1 and 180),
  body text not null check (char_length(body) between 1 and 600),
  payload jsonb not null default '{}'::jsonb check (jsonb_typeof(payload) = 'object'),
  sent_on_local_date date not null default current_date,
  delivery_status text not null default 'sent' check (delivery_status in ('sent', 'skipped', 'failed')),
  error_message text check (error_message is null or char_length(error_message) <= 400),
  created_at timestamptz not null default now()
);

create unique index if not exists notification_logs_daily_dedupe_idx
  on public.notification_logs (user_id, notification_kind, sent_on_local_date)
  where notification_kind = 'daily_digest';

create index if not exists user_notification_prefs_schedule_idx
  on public.user_notification_prefs (digest_enabled, digest_hour_local)
  where expo_push_token is not null;

alter table public.user_notification_prefs enable row level security;
alter table public.notification_logs enable row level security;

create policy "Users can read own notification prefs"
  on public.user_notification_prefs for select to authenticated
  using ((select auth.uid()) = user_id);

create policy "Users can insert own notification prefs"
  on public.user_notification_prefs for insert to authenticated
  with check ((select auth.uid()) = user_id);

create policy "Users can update own notification prefs"
  on public.user_notification_prefs for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

create policy "Users can read own notification logs"
  on public.notification_logs for select to authenticated
  using ((select auth.uid()) = user_id);

grant select, insert, update on public.user_notification_prefs to authenticated;
grant select on public.notification_logs to authenticated;
grant all on public.user_notification_prefs, public.notification_logs to service_role;
