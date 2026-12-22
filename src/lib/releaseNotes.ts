/** Note de mise à jour affichée en pop-up pendant une durée limitée (réglage `release_notes`) */
export interface ReleaseNote {
  id: string;
  title: string;
  /** Texte mis en forme (HTML nettoyé) ; les anciennes notes en texte simple (lignes « - » = puces) restent lisibles */
  body: string;
  /** Premier et dernier jour d'affichage (inclus) */
  start: string;
  end: string;
  enabled: boolean;
  /** Changé à chaque modification : une note modifiée est de nouveau présentée à ceux qui l'avaient fermée */
  rev: number;
}

const DAY = /^\d{4}-\d{2}-\d{2}$/;

export function parseNotes(raw: string | undefined): ReleaseNote[] {
  try {
    const a = JSON.parse(raw || '[]') as unknown;
    if (!Array.isArray(a)) return [];
    return a.flatMap((x): ReleaseNote[] => {
      const o = x as Partial<ReleaseNote>;
      if (typeof o.id !== 'string' || typeof o.title !== 'string' || !DAY.test(String(o.start)) || !DAY.test(String(o.end))) return [];
      return [{ id: o.id, title: o.title.slice(0, 120), body: String(o.body ?? '').slice(0, 30000), start: o.start!, end: o.end!, enabled: o.enabled !== false, rev: Number.isInteger(o.rev) ? (o.rev as number) : 1 }];
    });
  } catch { return []; }
}

export const serializeNotes = (n: ReleaseNote[]) => JSON.stringify([...n].sort((a, b) => b.start.localeCompare(a.start)));

/** Notes à présenter aujourd'hui : actives, dans leur période, et pas déjà fermées par la personne */
export function visibleNotes(notes: ReleaseNote[], today: string, seen: (n: ReleaseNote) => boolean): ReleaseNote[] {
  return notes.filter((n) => n.enabled && n.start <= today && today <= n.end && n.title.trim() && !seen(n));
}

export const noteKey = (n: ReleaseNote) => `note-vue-${n.id}-${n.rev}`;

export type Block = { kind: 'p'; text: string } | { kind: 'ul'; items: string[] };
/** Découpe le texte d'une note en paragraphes et listes à puces */
export function noteBlocks(body: string): Block[] {
  const out: Block[] = [];
  for (const line of body.split(/\r?\n/)) {
    const t = line.trim();
    if (!t) continue;
    const m = /^[-•*]\s+(.*)$/.exec(t);
    const last = out[out.length - 1];
    if (m) { if (last?.kind === 'ul') last.items.push(m[1]); else out.push({ kind: 'ul', items: [m[1]] }); }
    else out.push({ kind: 'p', text: t });
  }
  return out;
}
