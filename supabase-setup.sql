-- Run this SQL in your Supabase Dashboard -> SQL Editor to fix `permission denied for table leaderboard` (42501)

create table if not exists public.leaderboard (
  id bigint generated always as identity primary key,
  player_name text not null,
  score integer not null check (score between 0 and 100)
);

create index if not exists leaderboard_score_idx
  on public.leaderboard (score desc);

alter table public.leaderboard enable row level security;

drop policy if exists "Read leaderboard" on public.leaderboard;
create policy "Read leaderboard"
  on public.leaderboard
  for select
  to anon, authenticated
  using (true);

drop policy if exists "Insert leaderboard" on public.leaderboard;
create policy "Insert leaderboard"
  on public.leaderboard
  for insert
  to anon, authenticated
  with check (char_length(btrim(player_name)) between 1 and 16);

grant usage on schema public to anon, authenticated;
grant select, insert on public.leaderboard to anon, authenticated;
grant usage, select on all sequences in schema public to anon, authenticated;
