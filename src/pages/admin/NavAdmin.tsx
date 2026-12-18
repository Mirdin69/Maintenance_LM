import { useMemo } from 'react';
import { api } from '@/lib/api';
import { useAct, useStore } from '@/state/store';
import { ALWAYS_SHOWN, FAMILIES, ICON_CHOICES, parseNav, serializeNav, type NavConfig } from '@/lib/nav';

/** Fonctions du site : afficher ou masquer chaque fonction pour tous, et lui associer un pictogramme dans les menus */
export default function NavAdmin() {
  const { settings } = useStore();
  const act = useAct();
  const nav = useMemo(() => parseNav(settings.nav_config), [settings.nav_config]);
  const save = (next: NavConfig, ok: string) => act(() => api.upsert('settings', [{ key: 'nav_config', value: serializeNav(next) }], 'key'), { ok, tables: ['settings'] });
  const setIcon = (id: string, icon: string) => {
    const icons = { ...nav.icons };
    if (icon) icons[id] = icon; else delete icons[id];
    return save({ ...nav, icons }, icon ? 'Pictogramme enregistré.' : 'Pictogramme retiré.');
  };
  const toggle = (id: string) => save({ ...nav, hidden: nav.hidden.includes(id) ? nav.hidden.filter((x) => x !== id) : [...nav.hidden, id] }, nav.hidden.includes(id) ? 'Fonction affichée.' : 'Fonction masquée pour tous.');

  const row = (id: string, label: string, sub = false) => (
    <div key={id} className="row between" style={{ flexWrap: 'wrap', paddingLeft: sub ? 20 : 0 }}>
      <label className="row">
        <input type="checkbox" checked={!nav.hidden.includes(id)} disabled={ALWAYS_SHOWN.has(id)} onChange={() => void toggle(id)} aria-label={`Afficher ${label}`} />
        <span aria-hidden="true" style={{ width: 24, textAlign: 'center' }}>{nav.icons[id] ?? ''}</span>
        {sub ? label : <b>{label}</b>}
        {ALWAYS_SHOWN.has(id) && <span className="muted small"> (toujours affichée)</span>}
      </label>
      <select className="in" aria-label={`Pictogramme de ${label}`} value={nav.icons[id] ?? ''} onChange={(e) => void setIcon(id, e.target.value)} style={{ maxWidth: 140 }}>
        <option value="">Aucun</option>
        {ICON_CHOICES.map((i) => <option key={i} value={i}>{i}</option>)}
        {nav.icons[id] && !ICON_CHOICES.includes(nav.icons[id] as never) && <option value={nav.icons[id]}>{nav.icons[id]}</option>}
      </select>
    </div>
  );

  return (
    <section className="panel stack">
      <h2>Fonctions et pictogrammes</h2>
      <p className="muted">Décochez une fonction pour la masquer à tous les utilisateurs (ses données sont conservées), et choisissez un pictogramme pour la repérer dans les menus. Une rubrique dont toutes les fonctions sont masquées disparaît.</p>
      {FAMILIES.map((f) => (
        <div key={f.id} className="stack">
          {f.tabs.length === 1 && f.tabs[0][0] === f.id ? row(f.id, f.label) : (
            <>
              {row(f.id, f.label)}
              {f.tabs.map(([id, label]) => row(id, label, true))}
            </>
          )}
        </div>
      ))}
    </section>
  );
}
