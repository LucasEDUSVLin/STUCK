begin;

create or replace function public.stuck_protect_history_versions()
returns trigger
language plpgsql
set search_path = pg_catalog
as $$
begin
  if jsonb_typeof(new.records) is distinct from 'array' then
    raise exception 'O histórico deve ser uma lista.';
  end if;

  if exists (
    select 1
    from jsonb_array_elements(new.records) as current_record(value)
    group by current_record.value ->> 'trackingNumber'
    having count(*) > 1
  ) then
    raise exception 'O histórico contém BRs duplicadas.';
  end if;

  if exists (
    select 1
    from jsonb_array_elements(old.records) as previous(value)
    left join lateral (
      select current_record.value
      from jsonb_array_elements(new.records) as current_record(value)
      where current_record.value ->> 'trackingNumber' = previous.value ->> 'trackingNumber'
    ) as current_record on true
    where current_record.value is null
      or (
        previous.value ? 'versions' and (
          jsonb_typeof(current_record.value -> 'versions') is distinct from 'array'
          or jsonb_array_length(current_record.value -> 'versions') < jsonb_array_length(previous.value -> 'versions')
          or exists (
            select 1
            from jsonb_array_elements(previous.value -> 'versions') with ordinality as version(value, position)
            where current_record.value -> 'versions' -> ((version.position - 1)::integer) is distinct from version.value
          )
          or (
            (previous.value -> 'headers' is distinct from current_record.value -> 'headers'
             or previous.value -> 'values' is distinct from current_record.value -> 'values'
             or previous.value -> 'color' is distinct from current_record.value -> 'color')
            and (
              current_record.value -> 'versions' -> (jsonb_array_length(previous.value -> 'versions')) -> 'headers' is distinct from previous.value -> 'headers'
              or current_record.value -> 'versions' -> (jsonb_array_length(previous.value -> 'versions')) -> 'values' is distinct from previous.value -> 'values'
              or current_record.value -> 'versions' -> (jsonb_array_length(previous.value -> 'versions')) -> 'color' is distinct from previous.value -> 'color'
              or current_record.value -> 'versions' -> (jsonb_array_length(previous.value -> 'versions')) -> 'updatedAt' is distinct from previous.value -> 'updatedAt'
            )
          )
        )
      )
  ) then
    raise exception 'A atualização removeria o histórico de versões. Atualize o STUCK em todos os dispositivos e tente novamente.';
  end if;
  return new;
end;
$$;

drop trigger if exists stuck_protect_history_versions on public.stuck_histories;
create trigger stuck_protect_history_versions
before update on public.stuck_histories
for each row execute function public.stuck_protect_history_versions();

commit;
