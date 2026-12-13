-- Seconde TNE : compétences communes (CC11…CC92) travaillées par un TP, associées aux compétences MELEC.
alter table public.tps add column if not exists cc text[] not null default '{}';
alter table public.tps drop constraint if exists tps_cc_check;
alter table public.tps add constraint tps_cc_check check (cardinality(cc) <= 30 and array_to_string(cc, ',') ~ '^(CC[0-9]{2}(,|$))*$');

-- Séance bilan : seule ou en parallèle d'un TP, avec les compétences évaluées (celles du TP si la liste est vide).
alter table public.planning_cells add column if not exists bilan boolean not null default false;
alter table public.planning_cells add column if not exists bilan_comps text[] not null default '{}';
alter table public.planning_cells drop constraint if exists planning_cells_bilan_comps_check;
alter table public.planning_cells add constraint planning_cells_bilan_comps_check check (cardinality(bilan_comps) <= 13 and array_to_string(bilan_comps, ',') ~ '^(C[0-9]{1,2}(,|$))*$');

-- Une case peut désormais ne contenir qu'une séance bilan.
alter table public.planning_cells drop constraint if exists planning_cells_check;
alter table public.planning_cells drop constraint if exists planning_cells_content_check;
alter table public.planning_cells add constraint planning_cells_content_check check (tp_id is not null or label is not null or note is not null or bilan);
