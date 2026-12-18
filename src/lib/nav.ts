export type TabId = 'accueil' | 'semainier' | 'systemes' | 'edt' | 'occupation' | 'maintenance' | 'achats' | 'planning' | 'fiches' | 'eleves' | 'pfmp' | 'banque' | 'synthese' | 'catalogue' | 'aide' | 'confidentialite' | 'idees' | 'pannes' | 'admin' | 'systeme';

/** Rubriques de la barre d'onglets ; chaque rubrique regroupe des pages */
export const FAMILIES: Array<{ id: string; label: string; tabs: Array<[TabId, string]>; admin?: boolean }> = [
  { id: 'accueil', label: 'Accueil', tabs: [['accueil', 'Accueil']] },
  { id: 'planifier', label: 'Planifier', tabs: [['semainier', 'Semainier'], ['edt', 'Emploi du temps'], ['occupation', 'Occupation'], ['planning', 'Planning des TP']] },
  { id: 'pedagogie', label: 'Pédagogie', tabs: [['fiches', 'Fiches'], ['catalogue', 'Catalogue des TP'], ['synthese', 'Synthèse des compétences'], ['pannes', 'Pannes pédagogiques'], ['banque', 'Banque'], ['eleves', 'Suivi des élèves'], ['pfmp', 'PFMP']] },
  { id: 'atelier', label: 'Atelier', tabs: [['maintenance', 'Maintenance'], ['achats', 'Achats']] },
  { id: 'aide', label: 'Aide', tabs: [['aide', 'Aide et à propos'], ['idees', 'Idées d’amélioration'], ['confidentialite', 'Confidentialité']] },
  { id: 'admin', label: 'Administration', tabs: [['admin', 'Administration']], admin: true },
];

/** Fonctions qui restent toujours affichées */
export const ALWAYS_SHOWN: ReadonlySet<string> = new Set(['accueil', 'admin', 'aide']);

/** Pictogrammes proposés aux gestionnaires pour repérer les fonctions */
export const ICON_CHOICES = [
  '🏠', '📅', '🗓️', '🏫', '🧭', '📋', '📚', '📖', '🎓', '📝', '✅', '📊', '📈', '🎯', '🧩', '🔧', '🛠️', '⚙️', '🔌', '💡', '⚡', '🧰', '🔬', '🛒', '💶', '📦', '🚨', '⚠️', '👥', '👤', '🧑‍🏫', '🧑‍🔧', '🏭', '📍', '🔔', '💬', '🔒', '❓', 'ℹ️', '⭐',
] as const;

/** Réglage de l'affichage des fonctions (réglage `nav_config`) : fonctions masquées pour tous et pictogrammes choisis */
export interface NavConfig { hidden: string[]; icons: Record<string, string> }

export function parseNav(raw: string | undefined): NavConfig {
  try {
    const o = JSON.parse(raw || '{}') as Partial<NavConfig>;
    const ids = new Set<string>([...FAMILIES.map((f) => f.id), ...FAMILIES.flatMap((f) => f.tabs.map(([id]) => id as string))]);
    const hidden = (Array.isArray(o.hidden) ? o.hidden : []).filter((x): x is string => typeof x === 'string' && ids.has(x) && !ALWAYS_SHOWN.has(x));
    const icons: Record<string, string> = {};
    for (const [k, v] of Object.entries(o.icons ?? {})) if (ids.has(k) && typeof v === 'string' && v && v.length <= 12) icons[k] = v;
    return { hidden, icons };
  } catch { return { hidden: [], icons: {} }; }
}

export const serializeNav = (n: NavConfig) => JSON.stringify(n);
export const isTabHidden = (n: NavConfig, id: string) => n.hidden.includes(id);
/** Pictogramme d'une fonction ou d'une rubrique ('' si aucun) */
export const iconOf = (n: NavConfig, id: string) => n.icons[id] ?? '';
