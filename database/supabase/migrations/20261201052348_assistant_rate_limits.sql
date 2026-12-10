create table if not exists public.assistant_rate_limits (
  user_id uuid not null references auth.users(id) on delete cascade,
  window_start timestamptz not null,
  request_count integer not null default 0 check (request_count >= 0),
  primary key (user_id, window_start)
);

alter table public.assistant_rate_limits enable row level security;
revoke all on table public.assistant_rate_limits from public, anon, authenticated;
grant select, insert, update, delete on table public.assistant_rate_limits to service_role;

create or replace function public.consume_assistant_request()
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  current_user_id uuid := auth.uid();
  current_window timestamptz := pg_catalog.date_trunc('day', pg_catalog.now());
  consumed boolean;
begin
  if current_user_id is null then
    raise exception 'Authentication required' using errcode = '28000';
  end if;

  insert into public.assistant_rate_limits as limits (user_id, window_start, request_count)
  values (current_user_id, current_window, 1)
  on conflict (user_id, window_start) do update
    set request_count = limits.request_count + 1
    where limits.request_count < 40
  returning true into consumed;

  return coalesce(consumed, false);
end;
$$;

revoke all on function public.consume_assistant_request() from public, anon, authenticated;
grant execute on function public.consume_assistant_request() to authenticated;
