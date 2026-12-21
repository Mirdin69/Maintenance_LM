-- L'icône de l'onglet du navigateur (site_favicon_url) est lisible dès la page de connexion, comme le titre et les logos
drop policy if exists settings_public on public.settings;
create policy settings_public on public.settings for select to anon, authenticated
  using (key in ('site_title', 'site_logo_url', 'school_logo_url', 'site_favicon_url'));

insert into public.settings (key, value) values ('site_favicon_url', '') on conflict (key) do nothing;
