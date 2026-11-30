-- Pannes pédagogiques : une panne déclarée sur un système, rattachable à un cours du semainier, à un enseignant et/ou à un TP,
-- avec un suivi horodaté de la déclaration à la levée de la panne. Une panne ne peut être supprimée qu'une fois résolue.
create table if not exists public.faults (
  id           uuid primary key default gen_random_uuid(),
  system_id    uuid not null references public.systems (id) on delete cascade,
  title        text not null check (char_length(btrim(title)) between 3 and 120),
  description  text check (char_length(description) <= 2000),
  tp_id        uuid references public.tps (id) on delete set null,
  teacher_id   uuid references public.profiles (id) on delete set null,
  -- cours du semainier concerné (clé de la case : le cours peut être déplacé ou supprimé sans perdre la panne)
  course_day   date,
  course_group text,
  course_part  text check (course_part in ('M', 'A', 'J')),
  course_seq   int check (course_seq between 1 and 4),
  status       text not null default 'open' check (status in ('open', 'resolved')),
  resolution   text check (char_length(resolution) <= 2000),
  created_by   uuid default auth.uid() references public.profiles (id) on delete set null,
  created_at   timestamptz not null default now(),
  resolved_at  timestamptz,
  resolved_by  uuid references public.profiles (id) on delete set null,
  check ((status = 'resolved') = (resolved_at is not null))
);

create table if not exists public.fault_events (
  id         uuid primary key default gen_random_uuid(),
  fault_id   uuid not null references public.faults (id) on delete cascade,
  kind       text not null check (kind in ('created', 'note', 'resolved', 'reopened')),
  text       text check (char_length(text) <= 2000),
  author_id  uuid default auth.uid() references public.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists fault_events_fault_idx on public.fault_events (fault_id, created_at);
create index if not exists faults_system_idx on public.faults (system_id);

-- Horodatage et journal : écrits par la base, pas par l'application
create or replace function public.faults_track()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    new.status := 'open'; new.resolved_at := null; new.resolved_by := null;
    return new;
  end if;
  if new.status = 'resolved' and old.status = 'open' then
    new.resolved_at := now(); new.resolved_by := auth.uid();
  elsif new.status = 'open' and old.status = 'resolved' then
    new.resolved_at := null; new.resolved_by := null; new.resolution := null;
  else
    new.resolved_at := old.resolved_at; new.resolved_by := old.resolved_by;
  end if;
  return new;
end $$;

create or replace function public.faults_log()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    insert into public.fault_events (fault_id, kind, text, author_id, created_at) values (new.id, 'created', new.description, new.created_by, new.created_at);
  elsif new.status = 'resolved' and old.status = 'open' then
    insert into public.fault_events (fault_id, kind, text, author_id, created_at) values (new.id, 'resolved', new.resolution, auth.uid(), new.resolved_at);
  elsif new.status = 'open' and old.status = 'resolved' then
    insert into public.fault_events (fault_id, kind, text, author_id) values (new.id, 'reopened', null, auth.uid());
  end if;
  return null;
end $$;

drop trigger if exists faults_track_trg on public.faults;
create trigger faults_track_trg before insert or update on public.faults for each row execute function public.faults_track();
drop trigger if exists faults_log_trg on public.faults;
create trigger faults_log_trg after insert or update on public.faults for each row execute function public.faults_log();

alter table public.faults enable row level security;
alter table public.fault_events enable row level security;
drop policy if exists faults_read on public.faults;
drop policy if exists faults_insert on public.faults;
drop policy if exists faults_update on public.faults;
drop policy if exists faults_delete on public.faults;
create policy faults_read on public.faults for select to authenticated using (public.is_active());
create policy faults_insert on public.faults for insert to authenticated with check (public.can_write() and created_by = auth.uid());
create policy faults_update on public.faults for update to authenticated using (public.can_write()) with check (public.can_write());
-- suppression : seulement une panne résolue, par un gestionnaire ou par celui qui l'a déclarée
create policy faults_delete on public.faults for delete to authenticated
  using (status = 'resolved' and (public.is_admin() or created_by = auth.uid()));

drop policy if exists fault_events_read on public.fault_events;
drop policy if exists fault_events_insert on public.fault_events;
create policy fault_events_read on public.fault_events for select to authenticated using (public.is_active());
create policy fault_events_insert on public.fault_events for insert to authenticated
  with check (public.can_write() and author_id = auth.uid() and kind = 'note' and char_length(btrim(coalesce(text, ''))) > 0);

revoke all on public.faults, public.fault_events from anon;
grant select, insert, update, delete on public.faults to authenticated;
grant select, insert on public.fault_events to authenticated;

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    begin alter publication supabase_realtime add table public.faults; exception when duplicate_object then null; end;
    begin alter publication supabase_realtime add table public.fault_events; exception when duplicate_object then null; end;
  end if;
end
$$;
