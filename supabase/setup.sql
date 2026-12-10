create table if not exists public.stuck_histories (
  user_id uuid primary key references auth.users(id) on delete cascade,
  revision integer not null default 0,
  records jsonb not null default '[]'::jsonb,
  constraint stuck_histories_records_array check (jsonb_typeof(records) = 'array')
);

alter table public.stuck_histories enable row level security;
revoke all on public.stuck_histories from anon;
grant select, insert, update on public.stuck_histories to authenticated;

create policy "Users read their own history"
  on public.stuck_histories for select to authenticated
  using ((select auth.uid()) = user_id);
create policy "Users create their own history"
  on public.stuck_histories for insert to authenticated
  with check ((select auth.uid()) = user_id);
create policy "Users update their own history"
  on public.stuck_histories for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
