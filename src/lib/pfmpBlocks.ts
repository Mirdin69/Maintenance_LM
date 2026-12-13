import { LEVELS, levelOfGroup } from './domain';
import type { Level } from './types';

/** Période de PFMP d'un niveau entier ou d'un groupe : le semainier y affiche « PFMP » et n'accepte aucun TP */
export interface PfmpBlock {
  id: string;
  scope: 'level' | 'group';
  /** Niveau (« Première ») ou code de groupe (« 1PB1.1 ») selon `scope` */
  target: string;
  start: string;
  end: string;
}

const DAY = /^\d{4}-\d{2}-\d{2}$/;

export function parseBlocks(raw: string | undefined): PfmpBlock[] {
  try {
    const a = JSON.parse(raw || '[]') as unknown;
    if (!Array.isArray(a)) return [];
    return a.flatMap((x): PfmpBlock[] => {
      const o = x as Partial<PfmpBlock>;
      const ok = typeof o.id === 'string' && (o.scope === 'level' || o.scope === 'group') && typeof o.target === 'string' && DAY.test(String(o.start)) && DAY.test(String(o.end)) && String(o.start) <= String(o.end);
      return ok ? [{ id: o.id!, scope: o.scope!, target: o.target!, start: o.start!, end: o.end! }] : [];
    });
  } catch { return []; }
}

export const serializeBlocks = (b: PfmpBlock[]) => JSON.stringify(b.sort((x, y) => x.start.localeCompare(y.start) || x.target.localeCompare(y.target)));

/** Période de PFMP qui couvre ce groupe ce jour-là, s'il y en a une */
export function pfmpOn(day: string, group: string, blocks: PfmpBlock[]): PfmpBlock | undefined {
  const level: Level | null = levelOfGroup(group);
  return blocks.find((b) => b.start <= day && day <= b.end && (b.scope === 'group' ? b.target === group : b.target === level));
}

export const isLevel = (s: string): s is Level => (LEVELS as string[]).includes(s);
