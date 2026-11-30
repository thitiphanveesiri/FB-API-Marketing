-- Realtime invalidation signal for Inbox. The client can see only an opaque counter,
-- never rows from sheet_rows, leads, messages, credentials, or customer data.
-- Apply once to the Supabase project before enabling the browser subscription.

create table if not exists public.inbox_signal (
  id smallint primary key check (id = 1),
  version bigint not null default 0,
  changed_at timestamptz not null default now()
);

insert into public.inbox_signal (id, version)
values (1, 0)
on conflict (id) do nothing;

alter table public.inbox_signal enable row level security;
revoke all on public.inbox_signal from anon, authenticated;
grant select on public.inbox_signal to anon, authenticated;
drop policy if exists inbox_signal_read_only on public.inbox_signal;
create policy inbox_signal_read_only
  on public.inbox_signal for select
  to anon, authenticated
  using (true);

alter table public.inbox_signal replica identity full;

create or replace function public.bump_inbox_signal()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  affected_tab text;
begin
  if tg_op = 'DELETE' then
    affected_tab := old.tab;
  else
    affected_tab := new.tab;
  end if;

  if affected_tab in ('messages', 'leads') then
    update public.inbox_signal
       set version = version + 1,
           changed_at = clock_timestamp()
     where id = 1;
  end if;
  return null;
end;
$$;

revoke all on function public.bump_inbox_signal() from public, anon, authenticated;

drop trigger if exists sheet_rows_bump_inbox_signal on public.sheet_rows;
create trigger sheet_rows_bump_inbox_signal
after insert or update or delete on public.sheet_rows
for each row execute function public.bump_inbox_signal();

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (
       select 1 from pg_publication_tables
        where pubname = 'supabase_realtime'
          and schemaname = 'public'
          and tablename = 'inbox_signal'
     ) then
    execute 'alter publication supabase_realtime add table public.inbox_signal';
  end if;
end;
$$;
