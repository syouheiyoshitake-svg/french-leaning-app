-- French learning app, stage 1 (vocabulary).
-- Paste into Supabase > SQL Editor and run once.
-- Word content ships with the app (src/data/words). The database holds only learning history.

-- 1. Every answer, one row each. Append-only: the app can add and read rows, never change them.
--    Each word's review schedule is worked out from this log, so answers made
--    offline on two devices can always be combined.
create table public.review_log (
  id           uuid        primary key,              -- made on the device, so a retry can't add it twice
  user_id      uuid        not null default auth.uid() references auth.users (id) on delete cascade,
  word_id      text        not null,
  session_id   uuid        not null,
  exercise     text        not null check (exercise in ('read', 'listen', 'sentence')),
  attempt      smallint    not null check (attempt >= 1),  -- 1 = first try in the session (counts for scheduling)
  selected     text        not null,                 -- id of the word whose meaning was picked
  is_correct   boolean     not null,
  rating       smallint    check (rating in (1, 2, 3)),    -- 1 again, 2 hard, 3 good. First tries only
  response_ms  integer     not null check (response_ms >= 0),
  device       text        not null check (device in ('phone', 'laptop')),
  reviewed_at  timestamptz not null,                 -- device time
  received_at  timestamptz not null default clock_timestamp()  -- server time, used to fetch what's new
);
create index review_log_user_received_idx on public.review_log (user_id, received_at, id);

-- 2. Words skipped as already known, or removed.
create table public.word_flags (
  user_id    uuid        not null default auth.uid() references auth.users (id) on delete cascade,
  word_id    text        not null,
  status     text        not null check (status in ('active', 'known', 'removed')),
  updated_at timestamptz not null,
  primary key (user_id, word_id)
);

-- 3. Settings and the placement result.
create table public.user_settings (
  user_id      uuid        primary key default auth.uid() references auth.users (id) on delete cascade,
  session_size smallint    not null default 10 check (session_size in (5, 10, 20)),
  new_per_day  smallint    not null default 6 check (new_per_day between 0 and 30),
  placement    jsonb,
  updated_at   timestamptz not null
);

-- The newest change wins, even if an older one arrives later from a device that was offline.
create function public.keep_newest() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.updated_at < old.updated_at then return old; end if;
  return new;
end $$;
create trigger word_flags_keep_newest    before update on public.word_flags
  for each row execute function public.keep_newest();
create trigger user_settings_keep_newest before update on public.user_settings
  for each row execute function public.keep_newest();

-- Row level security: people reach only their own rows.
alter table public.review_log    enable row level security;
alter table public.word_flags    enable row level security;
alter table public.user_settings enable row level security;

create policy "read own log" on public.review_log for select to authenticated
  using ((select auth.uid()) = user_id);
create policy "add to own log" on public.review_log for insert to authenticated
  with check ((select auth.uid()) = user_id);
create policy "own flags" on public.word_flags for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "own settings" on public.user_settings for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

grant select, insert                 on public.review_log    to authenticated;
grant select, insert, update, delete on public.word_flags    to authenticated;
grant select, insert, update, delete on public.user_settings to authenticated;
