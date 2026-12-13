import { periodsOf, scheduleConfig, type Period } from './schedule';
import { minToHM } from './dates';
import type { Level, Part } from './types';
import type { Grid } from './lundi';
import { emptyStation } from './lundi';

/** Jour dédié aux TP de chaque niveau, avec la forme de ses plages horaires */
export interface DayCfg {
  /** 1 = lundi … 5 = vendredi */
  dow: number;
  name: string;
  parts: Array<Exclude<Part, 'J'>>;
  /** Nombre de séances de 55 minutes regroupées en une plage (Terminale : 2 h) */
  blockSize: number;
  /** Nombre maximal de groupes par plage, quand il est imposé */
  caps?: number[];
  /** Rotation des groupes possible (sinon, plages à construire) */
  carousel: boolean;
  /** Première heure commune aux groupes (technologie), proposée en option */
  common: boolean;
}

export const DAY_CFG: Record<Level, DayCfg> = {
  Seconde: { dow: 1, name: 'Lundi', parts: ['M', 'A'], blockSize: 1, carousel: true, common: false },
  Première: { dow: 2, name: 'Mardi', parts: ['M'], blockSize: 1, carousel: true, common: true },
  Terminale: { dow: 3, name: 'Mercredi', parts: ['M'], blockSize: 2, caps: [2, 1], carousel: false, common: false },
};

/** Activités proposées en plus des TP pour ces journées */
export const COMMON_LABEL = 'Technologie';
export const DAY_LABELS = [COMMON_LABEL, 'REM – Cours', 'REM – TD', 'REM – TP'];

/** Plages d'un jour dédié : séances de 55 min (Seconde, Première) ou blocs de 2 h (Terminale : 7h45–9h35 puis 9h50–11h40) */
export function dayRows(level: Level, part: Exclude<Part, 'J'>): Period[] {
  const cfg = DAY_CFG[level];
  if (cfg.blockSize === 1) return periodsOf(cfg.dow, part);
  // Plages longues : on découpe la demi-journée aux pauses (7h45-9h35 puis 9h50-11h40), sans dépendre de la durée d'une séance
  const [from, end] = (scheduleConfig().days[cfg.dow] ?? scheduleConfig().days[2])[part];
  const out: Period[] = [];
  let t = from;
  for (const [bs, be] of [...scheduleConfig().breaks].sort((x, y) => x[0] - y[0])) {
    if (bs <= t || bs >= end) continue;
    out.push({ start: t, end: bs });
    t = be;
  }
  if (t < end) out.push({ start: t, end });
  return out;
}

/** Plages qui dépassent le nombre de groupes autorisé */
export function capErrors(cfg: DayCfg, grid: Grid, rows: Period[]): string[] {
  if (!cfg.caps) return [];
  return grid.flatMap((row, b) => {
    const cap = cfg.caps![b];
    const n = row.filter((s) => !emptyStation(s)).length;
    return cap !== undefined && n > cap ? [`${minToHM(rows[b].start)} – ${minToHM(rows[b].end)} : ${cap} groupe${cap > 1 ? 's' : ''} au plus (${n} prévus).`] : [];
  });
}
