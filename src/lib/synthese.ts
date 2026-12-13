import { CC_LABELS, COMPETENCES, CRITERIA, C_TO_CCFAMILY, LEVELS, ccFamily, levelOfGroup } from './domain';
import type { Level, PlanningCell, Tp } from './types';

/** Objectifs d'évaluation : nombre de fois, par niveau, qu'une compétence doit être travaillée dans l'année */
export type Targets = Record<Level, Record<string, number>>;
export const EMPTY_TARGETS = (): Targets => ({ Seconde: {}, Première: {}, Terminale: {} });

export function parseTargets(raw: string | undefined): Targets {
  const out = EMPTY_TARGETS();
  try {
    const o = JSON.parse(raw || '{}') as Record<string, Record<string, unknown>>;
    for (const l of LEVELS) for (const c of Object.keys(COMPETENCES)) {
      const n = Math.floor(Number(o?.[l]?.[c]));
      if (Number.isFinite(n) && n > 0) out[l][c] = Math.min(n, 99);
    }
  } catch { /* valeur illisible : aucun objectif */ }
  return out;
}

export function serializeTargets(t: Targets): string {
  const o: Record<string, Record<string, number>> = {};
  for (const l of LEVELS) { const e = Object.entries(t[l]).filter(([, n]) => n > 0); if (e.length) o[l] = Object.fromEntries(e); }
  return JSON.stringify(o);
}

export type LevelState = 'none' | 'bad' | 'warn' | 'ok';

export interface LevelSynthese {
  level: Level;
  /** Groupes ayant au moins un TP au semainier */
  groups: string[];
  /** Nombre de séances par compétence : le plus faible des groupes du niveau (chaque classe doit atteindre l'objectif) */
  comps: Record<string, number>;
  /** Séances déjà passées (jusqu'à aujourd'hui), par compétence */
  done: Record<string, number>;
  /** Séances bilan, par compétence évaluée */
  bilan: Record<string, number>;
  /** Critères jamais travaillés, parmi les compétences qui ont un objectif */
  never: string[];
  /** Idem par critère d'évaluation (C1-1…) */
  criteria: Record<string, number>;
  /** Détail par groupe */
  byGroup: Record<string, Record<string, number>>;
  /** Compétences sous l'objectif, avec le nombre manquant */
  missing: Array<{ comp: string; have: number; target: number }>;
  /** Compétences exactement à l'objectif (aucune marge) */
  tight: string[];
  state: LevelState;
}

/**
 * Synthèse automatique : pour chaque niveau, combien de séances du semainier travaillent chaque compétence
 * (et chaque critère), comparé aux objectifs fixés par l'administration.
 * Rouge = au moins une compétence sous l'objectif ; orange = objectifs tout juste atteints ; vert = tous dépassés.
 */
export function buildSynthese(cells: PlanningCell[], tpById: Map<string, Tp>, targets: Targets, from: string, to: string, today = ''): LevelSynthese[] {
  type Acc = { comps: Record<string, number>; crit: Record<string, number>; done: Record<string, number>; bilan: Record<string, number> };
  const perGroup = new Map<string, Acc>();
  for (const c of cells) {
    if (c.day < from || c.day > to) continue;
    const tp = c.tp_id ? tpById.get(c.tp_id) : undefined;
    if (!tp && !c.bilan) continue;
    const g = perGroup.get(c.group_code) ?? { comps: {}, crit: {}, done: {}, bilan: {} };
    const bilanComps = c.bilan ? (c.bilan_comps?.length ? c.bilan_comps : tp?.competences ?? []) : [];
    for (const k of new Set([...(tp?.competences ?? []), ...bilanComps])) {
      g.comps[k] = (g.comps[k] ?? 0) + 1;
      if (today && c.day <= today) g.done[k] = (g.done[k] ?? 0) + 1;
    }
    for (const k of new Set(bilanComps)) g.bilan[k] = (g.bilan[k] ?? 0) + 1;
    for (const k of new Set(tp?.criteria ?? [])) g.crit[k] = (g.crit[k] ?? 0) + 1;
    perGroup.set(c.group_code, g);
  }
  const allCrit = Object.entries(CRITERIA).flatMap(([c, l]) => l.map((_, i) => `${c}-${i + 1}`));
  return LEVELS.map((level) => {
    const groups = [...perGroup.keys()].filter((g) => levelOfGroup(g) === level).sort();
    const min = (get: (g: Acc) => number) => (groups.length ? Math.min(...groups.map((g) => get(perGroup.get(g)!))) : 0);
    const comps: Record<string, number> = {};
    const done: Record<string, number> = {};
    const bilan: Record<string, number> = {};
    for (const k of Object.keys(COMPETENCES)) {
      comps[k] = min((g) => g.comps[k] ?? 0);
      done[k] = min((g) => g.done[k] ?? 0);
      bilan[k] = min((g) => g.bilan[k] ?? 0);
    }
    const criteria: Record<string, number> = {};
    for (const k of allCrit) criteria[k] = min((g) => g.crit[k] ?? 0);
    const byGroup = Object.fromEntries(groups.map((g) => [g, Object.fromEntries(Object.keys(COMPETENCES).map((k) => [k, perGroup.get(g)!.comps[k] ?? 0]))]));
    const t = targets[level];
    const wanted = Object.entries(t).filter(([, n]) => n > 0);
    const missing = wanted.filter(([k, n]) => comps[k] < n).map(([k, n]) => ({ comp: k, have: comps[k], target: n }));
    const tight = wanted.filter(([k, n]) => comps[k] === n).map(([k]) => k);
    const never = allCrit.filter((code) => (t[code.split('-')[0]] ?? 0) > 0 && criteria[code] === 0);
    const state: LevelState = wanted.length === 0 ? 'none' : missing.length ? 'bad' : tight.length ? 'warn' : 'ok';
    return { level, groups, comps, done, bilan, never, criteria, byGroup, missing, tight, state };
  });
}

/** Objectifs TNE de Seconde : nombre de séances par famille de compétences communes (CC1 à CC9) */
export type TneTargets = Record<string, number>;
export function parseTneTargets(raw: string | undefined): TneTargets {
  const out: TneTargets = {};
  try {
    const o = JSON.parse(raw || '{}') as Record<string, unknown>;
    for (const fam of Object.values(C_TO_CCFAMILY)) { const n = Math.floor(Number(o?.[fam])); if (Number.isFinite(n) && n > 0) out[fam] = Math.min(n, 99); }
  } catch { /* aucun objectif */ }
  return out;
}
export const serializeTneTargets = (t: TneTargets) => JSON.stringify(Object.fromEntries(Object.entries(t).filter(([, n]) => n > 0)));

export interface TneSynthese {
  groups: string[];
  fam: Record<string, number>;
  items: Record<string, number>;
  missing: Array<{ fam: string; have: number; target: number }>;
  state: LevelState;
}

/** Synthèse TNE de Seconde, séparée de celle du MELEC : familles CC1…CC9 (la compétence MELEC associée compte) et détail par compétence commune */
export function buildTne(cells: PlanningCell[], tpById: Map<string, Tp>, targets: TneTargets, from: string, to: string): TneSynthese {
  const perGroup = new Map<string, { fam: Record<string, number>; items: Record<string, number> }>();
  for (const c of cells) {
    if (c.day < from || c.day > to || levelOfGroup(c.group_code) !== 'Seconde') continue;
    const tp = c.tp_id ? tpById.get(c.tp_id) : undefined;
    if (!tp && !c.bilan) continue;
    const bilanComps = c.bilan ? (c.bilan_comps?.length ? c.bilan_comps : tp?.competences ?? []) : [];
    const fams = new Set<string>([...(tp?.competences ?? []), ...bilanComps].map((k) => C_TO_CCFAMILY[k]).filter(Boolean));
    const items = new Set<string>(tp?.cc ?? []);
    for (const x of items) fams.add(ccFamily(x));
    const g = perGroup.get(c.group_code) ?? { fam: {}, items: {} };
    for (const k of fams) g.fam[k] = (g.fam[k] ?? 0) + 1;
    for (const k of items) g.items[k] = (g.items[k] ?? 0) + 1;
    perGroup.set(c.group_code, g);
  }
  const groups = [...perGroup.keys()].sort();
  const min = (get: (g: { fam: Record<string, number>; items: Record<string, number> }) => number) => (groups.length ? Math.min(...groups.map((g) => get(perGroup.get(g)!))) : 0);
  const fam: Record<string, number> = {};
  for (const f of Object.values(C_TO_CCFAMILY)) fam[f] = min((g) => g.fam[f] ?? 0);
  const items: Record<string, number> = {};
  for (const k of Object.keys(CC_LABELS)) items[k] = min((g) => g.items[k] ?? 0);
  const wanted = Object.entries(targets).filter(([, n]) => n > 0);
  const missing = wanted.filter(([f, n]) => fam[f] < n).map(([f, n]) => ({ fam: f, have: fam[f], target: n }));
  const state: LevelState = wanted.length === 0 ? 'none' : missing.length ? 'bad' : wanted.some(([f, n]) => fam[f] === n) ? 'warn' : 'ok';
  return { groups, fam, items, missing, state };
}

export const STATE_LABEL: Record<LevelState, string> = { none: 'Aucun objectif', bad: 'Manques', warn: 'Juste', ok: 'Objectifs atteints' };
