import { addDays, iso, parseISO } from './dates';
import { PART_LABEL } from './semainier';
import type { Fault, FaultEvent, Part, PlanningCell } from './types';

/** Durée écoulée entre deux horodatages : « 12 min », « 3 h 20 », « 2 j 4 h » */
export function faultDuration(from: string, to: string | Date = new Date()): string {
  const ms = new Date(to).getTime() - new Date(from).getTime();
  const min = Math.max(0, Math.floor(ms / 60000));
  if (min < 1) return 'moins d’une minute';
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60);
  if (h < 24) return min % 60 ? `${h} h ${String(min % 60).padStart(2, '0')}` : `${h} h`;
  const d = Math.floor(h / 24);
  return h % 24 ? `${d} j ${h % 24} h` : `${d} j`;
}

/** Durée d'une panne : jusqu'à sa levée, ou jusqu'à maintenant si elle est en cours */
export const faultSpan = (f: Pick<Fault, 'created_at' | 'resolved_at'>, now: string | Date = new Date()) => faultDuration(f.created_at, f.resolved_at ?? now);

/** Clé d'un cours du semainier : jour, groupe, partie, rang */
export const courseKey = (c: { day: string; group_code: string; part?: Part | null; seq?: number | null }) => `${c.day}|${c.group_code}|${c.part ?? 'J'}|${c.seq ?? 1}`;
export const faultCourseKey = (f: Pick<Fault, 'course_day' | 'course_group' | 'course_part' | 'course_seq'>) =>
  f.course_day && f.course_group ? courseKey({ day: f.course_day, group_code: f.course_group, part: f.course_part, seq: f.course_seq }) : '';
/** Colonnes d'une panne pour un cours choisi (clé vide : aucun cours) */
export function courseColumns(key: string): Pick<Fault, 'course_day' | 'course_group' | 'course_part' | 'course_seq'> {
  const [day, group, part, seq] = key.split('|');
  return day && group ? { course_day: day, course_group: group, course_part: (part || 'J') as Part, course_seq: Number(seq) || 1 } : { course_day: null, course_group: null, course_part: null, course_seq: null };
}

/** Cours proposés pour lier une panne : ceux du semainier autour d'aujourd'hui (30 jours avant, 14 jours après), les plus proches d'abord */
export function courseChoices(cells: PlanningCell[], today: string, mine: (c: PlanningCell) => boolean): PlanningCell[] {
  const t = new Date(`${today}T12:00:00`).getTime();
  const gap = (c: PlanningCell) => Math.abs(new Date(`${c.day}T12:00:00`).getTime() - t);
  return cells
    .filter((c) => (c.tp_id || c.label) && c.day >= shift(today, -30) && c.day <= shift(today, 14))
    .sort((a, b) => Number(mine(b)) - Number(mine(a)) || gap(a) - gap(b) || courseKey(a).localeCompare(courseKey(b)));
}
const shift = (day: string, n: number) => iso(addDays(parseISO(day), n));

/** Texte d'un cours lié : « 30 nov. · 2PB1.1 · Matin » */
export function courseText(f: Pick<Fault, 'course_day' | 'course_group' | 'course_part'>): string {
  if (!f.course_day || !f.course_group) return '';
  const d = new Date(`${f.course_day}T12:00:00`).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' });
  return `${d} · ${f.course_group} · ${PART_LABEL[(f.course_part ?? 'J') as Part]}`;
}

/** Suivi d'une panne dans l'ordre chronologique */
export const faultTimeline = (events: FaultEvent[], faultId: string) =>
  events.filter((e) => e.fault_id === faultId).sort((a, b) => a.created_at.localeCompare(b.created_at));
