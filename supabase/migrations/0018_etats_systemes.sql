-- États d'un système : en service, en cours de câblage, en dépannage pédagogique, en panne système.
-- L'ancien « en maintenance » devient « en dépannage pédagogique » ; « hors service » devient « en panne système » (même valeur 'hs').
alter table public.systems drop constraint if exists systems_state_check;
update public.systems set state = 'depannage' where state = 'maint';
alter table public.systems add constraint systems_state_check check (state in ('service', 'cablage', 'depannage', 'hs'));
