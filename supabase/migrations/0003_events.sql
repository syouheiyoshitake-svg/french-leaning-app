-- French learning app, stages 3 to 5 (pronunciation, listening, level check).
-- Paste into Supabase > SQL Editor and run once, after 0002_grammar.sql.

-- 1. Results from sounds, speaking, listening and level checks. Append-only, one row each.
create table public.event_log (
  id          uuid        primary key,               -- made on the device
  user_id     uuid        not null default auth.uid() references auth.users (id) on delete cascade,
  kind        text        not null check (kind in ('sound', 'speech', 'clip', 'assessment', 'official')),
  data        jsonb       not null check (pg_column_size(data) < 20000),
  device      text        not null check (device in ('phone', 'laptop')),
  reviewed_at timestamptz not null,
  received_at timestamptz not null default clock_timestamp()
);
create index event_log_user_received_idx on public.event_log (user_id, received_at, id);
alter table public.event_log enable row level security;
create policy "read own events" on public.event_log for select to authenticated
  using ((select auth.uid()) = user_id);
create policy "add own events" on public.event_log for insert to authenticated
  with check ((select auth.uid()) = user_id);
grant select, insert on public.event_log to authenticated;

-- 2. Seconds of speech sent to Azure. The free allowance is shared by the whole app,
--    so the total is counted for everyone together. Nobody can read or change it directly.
create table public.speech_usage (
  id      bigint generated always as identity primary key,
  used_at timestamptz not null default clock_timestamp(),
  seconds numeric     not null check (seconds > 0 and seconds <= 16)
);
create index speech_usage_used_at_idx on public.speech_usage (used_at);
alter table public.speech_usage enable row level security;
revoke all on public.speech_usage from anon, authenticated;

-- Limits: 15 minutes in any 24 hours, 4.5 hours in any 30 days (Azure's free tier is reported as 5 hours a month).
create function public.speech_totals() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'day',   coalesce(sum(seconds) filter (where used_at > now() - interval '24 hours'), 0),
    'month', coalesce(sum(seconds), 0),
    'dayLimit', 900, 'monthLimit', 16200)
  from public.speech_usage where used_at > now() - interval '30 days';
$$;

-- Counts the seconds before they are sent. A failed attempt still counts, which keeps the total on the safe side.
create function public.reserve_speech(p_seconds numeric) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare t jsonb;
begin
  if auth.uid() is null then raise exception 'not signed in'; end if;
  if p_seconds is null or p_seconds <= 0 or p_seconds > 16 then raise exception 'bad length'; end if;
  perform pg_advisory_xact_lock(7301);  -- one at a time, so two requests can't both slip under the limit
  t := public.speech_totals();
  if (t->>'month')::numeric + p_seconds > (t->>'monthLimit')::numeric then return t || '{"ok": false, "reason": "month"}'; end if;
  if (t->>'day')::numeric + p_seconds > (t->>'dayLimit')::numeric then return t || '{"ok": false, "reason": "day"}'; end if;
  insert into public.speech_usage (seconds) values (p_seconds);
  return public.speech_totals() || '{"ok": true}';
end $$;

revoke execute on function public.speech_totals() from public, anon;
revoke execute on function public.reserve_speech(numeric) from public, anon;
grant execute on function public.speech_totals() to authenticated;
grant execute on function public.reserve_speech(numeric) to authenticated;
