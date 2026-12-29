-- French learning app, stage 2 (grammar).
-- Paste into Supabase > SQL Editor and run once, after 0001_init.sql.

-- Every grammar answer, one row each. Append-only, like review_log.
-- Diagnostic results, topic progress and review dates are all worked out from it.
create table public.grammar_log (
  id           uuid        primary key,              -- made on the device
  user_id      uuid        not null default auth.uid() references auth.users (id) on delete cascade,
  item_id      text        not null,
  topic_id     text        not null,                 -- topic the question belongs to
  pattern_id   text        not null,                 -- the rule it tests, such as 'pc-accord'
  focus_id     text,                                 -- topic the session was about (null for reviews)
  session_id   uuid        not null,
  mode         text        not null check (mode in ('diagnostic', 'learn', 'practise', 'mix', 'review')),
  attempt      smallint    not null check (attempt >= 1),
  response     text        not null check (length(response) <= 200),
  result       text        not null check (result in ('right', 'almost', 'wrong')),  -- almost = accent missing
  response_ms  integer     not null check (response_ms >= 0),
  device       text        not null check (device in ('phone', 'laptop')),
  reviewed_at  timestamptz not null,
  received_at  timestamptz not null default clock_timestamp()
);
create index grammar_log_user_received_idx on public.grammar_log (user_id, received_at, id);

alter table public.grammar_log enable row level security;
create policy "read own grammar log" on public.grammar_log for select to authenticated
  using ((select auth.uid()) = user_id);
create policy "add to own grammar log" on public.grammar_log for insert to authenticated
  with check ((select auth.uid()) = user_id);
grant select, insert on public.grammar_log to authenticated;
