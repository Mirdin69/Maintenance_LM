-- Critères d'évaluation travaillés par un TP (C1-1, C4-3…), choisis parmi ceux des compétences du TP.
alter table public.tps add column if not exists criteria text[] not null default '{}';
alter table public.tps drop constraint if exists tps_criteria_check;
alter table public.tps add constraint tps_criteria_check check (cardinality(criteria) <= 120 and array_to_string(criteria, ',') ~ '^([A-Z0-9-]+(,|$))*$');
