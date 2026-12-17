-- Notes sur un TP : ce qui s'est bien passé, ce qui est à améliorer, points de vigilance.
-- Chaque note a son auteur et sa date ; elle peut viser un groupe et une séance précise.
create table if not exists public.tp_notes (
  id         uuid primary key default gen_random_uuid(),
  tp_id      uuid not null references public.tps (id) on delete cascade,
  kind       text not null default 'vigilance' check (kind in ('bien', 'moins', 'vigilance')),
  text       text not null check (char_length(btrim(text)) between 1 and 2000),
  group_code text,
  note_date  date,
  author_id  uuid default auth.uid() references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists tp_notes_tp_idx on public.tp_notes (tp_id, created_at desc);

create or replace function public.tp_notes_touch()
returns trigger language plpgsql as $$
begin
  new.updated_at := now();
  if tg_op = 'UPDATE' then new.author_id := old.author_id; new.created_at := old.created_at; new.tp_id := old.tp_id; end if;
  return new;
end $$;
drop trigger if exists tp_notes_touch_trg on public.tp_notes;
create trigger tp_notes_touch_trg before insert or update on public.tp_notes for each row execute function public.tp_notes_touch();

alter table public.tp_notes enable row level security;
drop policy if exists tp_notes_read on public.tp_notes;
drop policy if exists tp_notes_insert on public.tp_notes;
drop policy if exists tp_notes_update on public.tp_notes;
drop policy if exists tp_notes_delete on public.tp_notes;
create policy tp_notes_read on public.tp_notes for select to authenticated using (public.is_active());
create policy tp_notes_insert on public.tp_notes for insert to authenticated with check (public.can_write() and author_id = auth.uid());
-- modification et suppression : l'auteur de la note ou un gestionnaire
create policy tp_notes_update on public.tp_notes for update to authenticated
  using (public.can_write() and (author_id = auth.uid() or public.is_admin())) with check (public.can_write());
create policy tp_notes_delete on public.tp_notes for delete to authenticated
  using (public.can_write() and (author_id = auth.uid() or public.is_admin()));

revoke all on public.tp_notes from anon;
grant select, insert, update, delete on public.tp_notes to authenticated;

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    begin alter publication supabase_realtime add table public.tp_notes; exception when duplicate_object then null; end;
  end if;
end
$$;
