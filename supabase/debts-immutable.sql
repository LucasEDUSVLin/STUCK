begin;

revoke delete, truncate on public.stuck_debts from public, anon, authenticated;

create or replace function public.stuck_debts_append_only()
returns trigger
language plpgsql
set search_path = pg_catalog
as $$
begin
  if jsonb_typeof(new.records) is distinct from 'array' then
    raise exception 'Os débitos devem ser uma lista.';
  end if;

  if exists (
    select 1
    from jsonb_array_elements(new.records) as entries(debt)
    where jsonb_typeof(debt -> 'trackingNumber') is distinct from 'string'
       or btrim(debt ->> 'trackingNumber') = ''
  ) or exists (
    select 1
    from jsonb_array_elements(new.records) as entries(debt)
    group by debt ->> 'trackingNumber'
    having count(*) > 1
  ) then
    raise exception 'Cada débito deve ter uma BR válida e única.';
  end if;

  if tg_op = 'UPDATE' then
    if new.user_id is distinct from old.user_id
      or jsonb_array_length(new.records) < jsonb_array_length(old.records)
      or exists (
        select 1
        from jsonb_array_elements(old.records) with ordinality as previous(debt, position)
        where new.records -> ((position - 1)::integer) is distinct from previous.debt
      ) then
      raise exception 'Débitos registrados são permanentes e não podem ser alterados ou removidos.';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists stuck_debts_append_only on public.stuck_debts;
create trigger stuck_debts_append_only
before insert or update on public.stuck_debts
for each row execute function public.stuck_debts_append_only();

commit;
