-- Keep the rate-limit write primitive out of reach of authenticated clients.
revoke all on function public.consume_assistant_request() from public, anon, authenticated, service_role;
drop function if exists public.consume_assistant_request();

create function public.consume_assistant_request(p_user_id uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  current_window timestamptz := pg_catalog.date_trunc('day', pg_catalog.now());
  consumed boolean;
begin
  if p_user_id is null then
    raise exception 'User id is required' using errcode = '22004';
  end if;

  insert into public.assistant_rate_limits as limits (user_id, window_start, request_count)
  values (p_user_id, current_window, 1)
  on conflict (user_id, window_start) do update
    set request_count = limits.request_count + 1
    where limits.request_count < 40
  returning true into consumed;

  return coalesce(consumed, false);
end;
$$;

revoke all on function public.consume_assistant_request(uuid) from public, anon, authenticated;
grant execute on function public.consume_assistant_request(uuid) to service_role;
