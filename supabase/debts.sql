create table if not exists public.stuck_debts (
  user_id uuid primary key references auth.users(id) on delete cascade,
  revision integer not null default 0,
  records jsonb not null default '[]'::jsonb,
  constraint stuck_debts_records_array check (jsonb_typeof(records) = 'array')
);
alter table public.stuck_debts enable row level security;
revoke all on public.stuck_debts from anon;
grant select, insert, update on public.stuck_debts to authenticated;
create policy "Users read their own debts" on public.stuck_debts
  for select to authenticated using ((select auth.uid()) = user_id);
create policy "Users create their own debts" on public.stuck_debts
  for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "Users update their own debts" on public.stuck_debts
  for update to authenticated using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
