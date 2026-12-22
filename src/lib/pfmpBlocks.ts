import { LEVELS, levelOfGroup } from './domain';
import type { Level } from './types';

/** Période de PFMP d'un niveau entier ou d'un groupe : le semainier y affiche « PFMP » et n'accepte aucun TP, sauf en parcours Y (Terminale) où des cours restent possibles */
export interface PfmpBlock {
  id: string;
  scope: 'level' | 'group';
  /** Niveau (« Première ») ou code de groupe (« 1PB1.1 ») selon `scope` */
  target: string;
  start: string;
  end: string;
  /** Parcours Y (Terminale) : une partie de la classe est en PFMP, des cours restent possibles sur la plage */
  parcoursY?: boolean;
}

const DAY = /^\d{4}-\d{2}-\d{2}$/;

export function parseBlocks(raw: string | undefined): PfmpBlock[] {
  try {
    const a = JSON.parse(raw || '[]') as unknown;
    if (!Array.isArray(a)) return [];
    return a.flatMap((x): PfmpBlock[] => {
      const o = x as Partial<PfmpBlock>;
      const ok = typeof o.id === 'string' && (o.scope === 'level' || o.scope === 'group') && typeof o.target === 'string' && DAY.test(String(o.start)) && DAY.test(String(o.end)) && String(o.start) <= String(o.end);
      if (!ok) return [];
      const terminale = o.scope === 'group' ? levelOfGroup(o.target!) === 'Terminale' : o.target === 'Terminale';
      return [{ id: o.id!, scope: o.scope!, target: o.target!, start: o.start!, end: o.end!, ...(o.parcoursY === true && terminale ? { parcoursY: true } : {}) }];
    });
  } catch { return []; }
}

export const serializeBlocks = (b: PfmpBlock[]) => JSON.stringify(b.sort((x, y) => x.start.localeCompare(y.start) || x.target.localeCompare(y.target)));

const covers = (b: PfmpBlock, day: string, group: string) => b.start <= day && day <= b.end && (b.scope === 'group' ? b.target === group : b.target === levelOfGroup(group));

/** Période de PFMP qui couvre ce groupe ce jour-là et empêche de poser des TP (le parcours Y n'en fait pas partie) */
export function pfmpOn(day: string, group: string, blocks: PfmpBlock[]): PfmpBlock | undefined {
  return blocks.find((b) => !b.parcoursY && covers(b, day, group));
}

/** Période de PFMP en parcours Y qui couvre ce groupe ce jour-là : des cours restent possibles */
export function pfmpYOn(day: string, group: string, blocks: PfmpBlock[]): PfmpBlock | undefined {
  return blocks.find((b) => b.parcoursY && covers(b, day, group));
}

export const isLevel = (s: string): s is Level => (LEVELS as string[]).includes(s);
