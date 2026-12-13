import { describe, expect, it } from 'vitest';
import { buildWarnings, copyWeekOps, indexCells, weekNeeds } from '@/lib/semainier';
import { buildRotation } from '@/lib/rotation';
import { fmtMinutes, lines, minutesOf, missingEvalRows, seanceData, sequenceData, totalMinutes } from '@/lib/fiche';
import { ccToC } from '@/lib/domain';
import { courseChoices, courseColumns, courseText, faultCourseKey, faultDuration, faultSpan } from '@/lib/pannes';
import { blocksFrom, periodsOf } from '@/lib/schedule';
import { competencesOf, groupShare, studentCompetence } from '@/lib/competences';
import { buildBilan } from '@/lib/bilan';
import { undoPlan, entryLabel } from '@/lib/restore';
import { checkImage, newImagePath } from '@/lib/images';
import type { AuditEntry, PlanningCell } from '@/lib/types';

const cell = (day: string, group_code: string, tp_id: string | null, label: string | null = null, part: PlanningCell['part'] = 'J', seq = 1): PlanningCell => ({ day, group_code, part, seq, room_id: null, teacher_ids: [], teacher_labels: [], tp_id, label, note: null, updated_by: null, updated_at: '' });

describe('avertissements du semainier', () => {
  const tps = new Map([['a', { system_ids: ['s1'] }], ['b', { system_ids: ['s1', 's2'] }], ['c', { system_ids: [] as string[] }]]);
  const systems = new Map([['s1', { name: 'Banc API', state: 'service' }], ['s2', { name: 'Zelio', state: 'hs' }]]);
  it('signale un système en câblage, en dépannage pédagogique ou en panne, mais pas un système en service', () => {
    const t = new Map([['a', { system_ids: ['s1'] }], ['b', { system_ids: ['s3'] }], ['c', { system_ids: ['s4'] }], ['d', { system_ids: ['s2'] }]]);
    const s = new Map([['s1', { name: 'Banc API', state: 'service' }], ['s2', { name: 'Zelio', state: 'hs' }], ['s3', { name: 'Coffret', state: 'cablage' }], ['s4', { name: 'Armoire', state: 'depannage' }]]);
    const w = buildWarnings([cell('2026-10-05', '2PB1.1', 'a'), cell('2026-10-06', '2PB1.1', 'b'), cell('2026-10-07', '2PB1.1', 'c'), cell('2026-10-08', '2PB1.1', 'd')], t, s);
    expect(w.has('2026-10-05|2PB1.1|J')).toBe(false);
    expect(w.get('2026-10-06|2PB1.1|J')).toEqual(['« Coffret » est en cours de câblage']);
    expect(w.get('2026-10-07|2PB1.1|J')).toEqual(['« Armoire » est en dépannage pédagogique']);
    expect(w.get('2026-10-08|2PB1.1|J')).toEqual(['« Zelio » est en panne système']);
  });

  it('signale un système en panne et un système réclamé par deux groupes le même jour', () => {
    const w = buildWarnings([cell('2026-10-05', '2PB1.1', 'a'), cell('2026-10-05', '2PB1.2', 'b'), cell('2026-10-06', '2PB1.1', 'a'), cell('2026-10-06', '2PB1.2', 'c')], tps, systems);
    expect(w.get('2026-10-05|2PB1.1|J')).toEqual(['« Banc API » aussi prévu pour 2PB1.2']);
    expect(w.get('2026-10-05|2PB1.2|J')).toEqual(expect.arrayContaining(['« Zelio » est en panne système', '« Banc API » aussi prévu pour 2PB1.1']));
    expect(w.has('2026-10-06|2PB1.1|J')).toBe(false);
  });
});

describe('copie de semaine', () => {
  it('copie lundi-vendredi, respecte les cases remplies et les jours bloqués', () => {
    const cells = indexCells([cell('2026-10-05', 'G', 'a'), cell('2026-10-06', 'G', null, 'Évaluation'), cell('2026-10-12', 'G', 'z'), cell('2026-10-14', 'G', 'a')]);
    const base = { overwrite: false, blocked: (d: string) => d === '2026-10-14' };
    expect(copyWeekOps(cells, ['G'], '2026-10-05', '2026-10-12', base)).toEqual([{ day: '2026-10-13', group: 'G', part: 'J', seq: 1, room: null, value: 'lab:Évaluation', teacherIds: [], teacherLabels: [], extraRooms: [] }]);
    const ow = copyWeekOps(cells, ['G'], '2026-10-05', '2026-10-12', { ...base, overwrite: true });
    expect(ow.map((o) => o.day)).toEqual(['2026-10-12', '2026-10-13']);
  });
});

describe('besoins en matériel', () => {
  it('regroupe par système et outil', () => {
    const tps = new Map([['a', { system_ids: ['s1'], tool_ids: ['t1'], code: 'P1', title: 'x' }]]);
    const n = weekNeeds([cell('2026-10-05', 'G1', 'a'), cell('2026-10-06', 'G2', 'a'), cell('2026-11-02', 'G3', 'a')], ['2026-10-05', '2026-10-06'], tps);
    expect(n.systems.get('s1')!.map((u) => u.group)).toEqual(['G1', 'G2']);
    expect(n.tools.get('t1')).toHaveLength(2);
  });
});

describe('rotation', () => {
  it('répartit à parts égales et fait tourner chaque sous-groupe sur toutes les stations', () => {
    const p = buildRotation(['A', 'B', 'C', 'D', 'E', 'F', 'G'], 3);
    expect(p.subgroups.map((g) => g.length)).toEqual([3, 2, 2]);
    expect(p.rounds).toEqual([[0, 1, 2], [1, 2, 0], [2, 0, 1]]);
    for (let i = 0; i < 3; i++) expect(new Set(p.rounds.map((r) => r[i])).size).toBe(3);
    expect(buildRotation(['A'], 0).rounds).toEqual([]);
  });
});

describe('compétences', () => {
  const tps = [{ id: 't1', competences: ['C1', 'C10'] }, { id: 't2', competences: ['C1'] }];
  it('calcule la moyenne par compétence et la part du groupe', () => {
    expect(competencesOf(tps)).toEqual(['C1', 'C10']);
    const progress = [{ student_id: 's', tp_id: 't1', level: 'A' as const }, { student_id: 's', tp_id: 't2', level: 'PA' as const }, { student_id: 'u', tp_id: 't1', level: 'NA' as const }];
    expect(studentCompetence('s', 'C1', tps, progress)).toEqual({ level: 'A', done: 2, total: 2 });
    expect(studentCompetence('u', 'C1', tps, progress)).toEqual({ level: 'NA', done: 1, total: 2 });
    expect(studentCompetence('x', 'C1', tps, progress)).toEqual({ level: '', done: 0, total: 2 });
    expect(groupShare([studentCompetence('s', 'C1', tps, progress), studentCompetence('u', 'C1', tps, progress), studentCompetence('x', 'C1', tps, progress)])).toBe(50);
    expect(groupShare([])).toBeNull();
  });
});

describe('bilan', () => {
  it('compte heures, usage, pannes et achats sur la période', () => {
    const b = buildBilan({
      planning_cells: [cell('2026-10-05', 'G', 'a'), cell('2026-10-06', 'G', 'a'), cell('2025-01-01', 'G', 'a')],
      tps: [{ id: 'a', code: 'P1', title: 'x', hours: 4, system_ids: ['s'] }] as never,
      systems: [{ id: 's', name: 'Banc' }] as never,
      maintenance: [{ system_id: 's', kind: 'corr', created_at: '2026-10-01T08:00:00Z', closed_at: '2026-10-04T08:00:00Z', status: 'done' }, { system_id: 's', kind: 'prev', created_at: '2026-10-01T08:00:00Z', closed_at: null, status: 'open' }] as never,
      purchases: [{ kind: 'mat', status: 'ord', qty: 2, unit_price: 10, created_at: '2026-10-02T00:00:00Z' }, { kind: 'mat', status: 'req', qty: 1, unit_price: 5, created_at: '2026-10-02T00:00:00Z' }] as never,
      rooms: [{ id: 'r', name: 'A101' }] as never,
      timetable_slots: [{ room_id: 'r', start_time: '08:00:00', end_time: '12:30:00' }] as never,
    }, '2026-09-01', '2027-07-07');
    expect(b.groups).toEqual([{ group: 'G', days: 2, hours: 8, byTp: [{ tp: 'P1', days: 2 }] }]);
    expect(b.systems[0]).toEqual({ name: 'Banc', days: 2, faults: 1, open: 0, downtimeDays: 3 });
    expect(b.totals).toMatchObject({ cells: 2, faults: 1, faultsClosed: 1, spent: 20 });
    expect(b.rooms).toEqual([{ name: 'A101', hoursPerWeek: 4.5 }]);
  });
});

describe('historique : retour en arrière', () => {
  const e = (op: AuditEntry['op'], old_data: AuditEntry['old_data'], new_data: AuditEntry['new_data'], table = 'systems'): AuditEntry => ({ id: 1, at: '', user_id: null, table_name: table, op, row_key: 'k', old_data, new_data });
  it('défait un ajout, une suppression et une modification', () => {
    expect(undoPlan(e('INSERT', null, { id: 'x', name: 'N' }))).toEqual({ kind: 'remove', match: { id: 'x' } });
    expect(undoPlan(e('DELETE', { id: 'x', name: 'N' }, null))).toEqual({ kind: 'insert', row: { id: 'x', name: 'N' } });
    expect(undoPlan(e('UPDATE', { id: 'x', qty: 1 }, { id: 'x', qty: 4 }))).toEqual({ kind: 'update', match: { id: 'x' }, patch: { qty: 1 } });
    expect(undoPlan(e('UPDATE', { day: 'd', group_code: 'g', label: 'a' }, { day: 'd', group_code: 'g', label: 'b' }, 'planning_cells')))
      .toEqual({ kind: 'update', match: { day: 'd', group_code: 'g' }, patch: { label: 'a' } });
    expect(entryLabel(e('INSERT', null, { id: 'x', name: 'Banc' }))).toBe('Banc');
  });
});

describe('images', () => {
  it('accepte les images courantes, refuse le reste', () => {
    expect(checkImage({ name: 'a.png', size: 10, type: 'image/png' })).toBeNull();
    expect(checkImage({ name: 'a.svg', size: 10, type: 'image/svg+xml' })).toMatch(/pas une image/);
    expect(checkImage({ name: 'a.jpg', size: 6 * 1024 * 1024, type: 'image/jpeg' })).toMatch(/5 Mo/);
    expect(newImagePath('Photo é#1.JPG')).toMatch(/^img\/[0-9a-f-]{36}\/Photo e_1\.JPG$/);
  });
});

import { parsePaste, num } from '@/lib/paste';
describe('collage depuis Excel', () => {
  it('ignore l’en-tête, accepte tabulations et point-virgule, lit les nombres français', () => {
    expect(parsePaste('Nom\tRéférence\tPostes\nBanc A\tR1\t4\n\nBanc B\t\t2', ['Nom', 'Référence', 'Postes'])).toEqual([['Banc A', 'R1', '4'], ['Banc B', '', '2']]);
    expect(parsePaste('Banc;R;3', ['Nom'])).toEqual([['Banc', 'R', '3']]);
    expect(num('1 234,5', 0)).toBe(1234.5);
    expect(num('abc', 7)).toBe(7);
    expect(num(undefined, 1)).toBe(1);
  });
});

describe('demi-journées du semainier', () => {
  it('lit et écrit les jours retenus avec matin / après-midi', async () => {
    const { parsePartsByDay, formatPartsByDay, parseWeekdays } = await import('@/lib/calendar');
    expect(parseWeekdays('1,2M,3A,4MA')).toEqual([1, 2, 3, 4]);
    expect(parsePartsByDay('1,2M,3A,4MA')).toEqual({ 1: ['J'], 2: ['M'], 3: ['A'], 4: ['M', 'A'] });
    expect(formatPartsByDay([1, 2, 3, 4], { 2: ['M'], 3: ['A'], 4: ['M', 'A'] })).toBe('1,2M,3A,4MA');
  });
  it('une case du matin et une de l’après-midi coexistent le même jour', () => {
    const cells = indexCells([cell('2026-10-05', 'G', 'a', null, 'M'), cell('2026-10-05', 'G', null, 'REM', 'A')]);
    expect(cells.size).toBe(2);
    expect(cells.get('2026-10-05|G|M')?.tp_id).toBe('a');
  });
  it('compte une demi-journée pour 0,5 jour', async () => {
    const { hoursOf } = await import('@/lib/semainier');
    const tp = { id: 'a', code: 'X', title: 'X' } as never;
    expect([...hoursOf([tp], [cell('2026-10-05', 'G', 'a', null, 'M'), cell('2026-10-05', 'H', 'a'), cell('2026-10-06', 'G', 'a', null, 'A')]).values()][0].days).toBe(2);
  });
  it('la copie de semaine garde la partie de journée et la salle', () => {
    const c = { ...cell('2026-10-05', 'G', 'a', null, 'A'), room_id: 'r1' };
    const ops = copyWeekOps(indexCells([c]), ['G'], '2026-10-05', '2026-10-12', { overwrite: false, blocked: () => false });
    expect(ops).toEqual([{ day: '2026-10-12', group: 'G', part: 'A', seq: 1, room: 'r1', value: 'tp:a', teacherIds: [], teacherLabels: [], extraRooms: [] }]);
  });
  it('deux avertissements de système ne se mélangent pas entre matin et après-midi', () => {
    const tps = new Map([['a', { system_ids: ['s1'] }], ['b', { system_ids: ['s1'] }]]);
    const w = buildWarnings([cell('2026-10-05', 'G1', 'a', null, 'M'), cell('2026-10-05', 'G2', 'b', null, 'A')], tps, new Map([['s1', { name: 'Banc', state: 'service' }]]));
    expect(w.size).toBe(0);
  });
});

describe('générateur de demi-journée en carrousel', () => {
  const room = (id: string, shared = false) => ({ id, name: id, shared, active: true }) as never;
  const rooms = [room('A'), room('B'), room('C')];
  const acts = [{ kind: 'TP' as const, roomId: 'A', teacherId: null }, { kind: 'TD' as const, roomId: 'B', teacherId: null }, { kind: 'Cours' as const, roomId: 'C', teacherId: null }];
  const inp = { subject: 'REM', groups: ['2PB1.1', '2PB1.2', '2PB2'], activities: acts, weekday: 1, blocks: blocksFrom(periodsOf(1, 'A'), 0, 3), from: '2026-09-01', to: '2027-06-30' };

  it('fait tourner chaque groupe sur toutes les activités, sans jamais deux groupes dans la même salle', async () => {
    const { planHalfday } = await import('@/lib/halfday');
    const p = planHalfday(inp, [], [], rooms);
    expect(p).toHaveLength(9);
    expect(p.every((x) => !x.conflicts.length)).toBe(true);
    const of = (g: string) => p.filter((x) => x.group === g).sort((a, b) => a.start - b.start).map((x) => x.activity.kind);
    expect(of('2PB1.1')).toEqual(['TP', 'TD', 'Cours']);
    expect(of('2PB1.2')).toEqual(['TD', 'Cours', 'TP']);
    expect(of('2PB2')).toEqual(['Cours', 'TP', 'TD']);
    expect(p[0].start).toBe(13 * 60 + 10);
    expect(p[p.length - 1].end).toBe(15 * 60 + 55);
    expect(p[0].label).toBe('REM · TP');
  });
  it('signale un créneau en conflit avec l’emploi du temps existant et ne le compte pas', async () => {
    const { planHalfday, noteOf } = await import('@/lib/halfday');
    const existing = [{ id: 'x', room_id: 'B', group_code: 'AUTRE', teacher_id: null, teacher_label: null, weekday: 1, start_time: '13:10', end_time: '14:05', label: null, tp_id: null, system_id: null, valid_from: '2026-09-01', valid_to: '2027-06-30', created_by: null, created_at: '' }] as never;
    const p = planHalfday(inp, existing, [], rooms);
    const bad = p.filter((x) => x.conflicts.length);
    expect(bad).toHaveLength(1);
    expect(bad[0].group).toBe('2PB1.2');
    expect(bad[0].conflicts[0]).toMatch(/Conflit de salle/);
    expect(noteOf(p, '2PB1.1')).toBe('TP 13:10 · TD 14:05 · Cours 15:00');
  });
  it('détecte deux groupes envoyés dans la même salle quand il y a plus de groupes que d’activités', async () => {
    const { planHalfday } = await import('@/lib/halfday');
    const p = planHalfday({ ...inp, groups: ['a', 'b', 'c', 'd'] }, [], [], rooms);
    expect(p.filter((x) => x.conflicts.length).length).toBeGreaterThan(0);
  });
  it('liste les dates du jour choisi en évitant les vacances', async () => {
    const { datesFor } = await import('@/lib/halfday');
    expect(datesFor('2026-10-05', '2026-10-26', 1, (d) => d === '2026-10-19')).toEqual(['2026-10-05', '2026-10-12', '2026-10-26']);
  });
});

describe('trame horaire du lycée (séances de 55 min)', () => {
  const hm = (m: number) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
  const starts = (w: number, p: 'M' | 'A') => periodsOf(w, p).map((x) => hm(x.start));
  it('lundi la matinée commence à 8h40, du mardi au vendredi à 7h45, pause 9h35-9h50, fin 11h40', () => {
    expect(starts(1, 'M')).toEqual(['08:40', '09:50', '10:45']);
    expect(starts(2, 'M')).toEqual(['07:45', '08:40', '09:50', '10:45']);
    expect(hm(periodsOf(3, 'M').at(-1)!.end)).toBe('11:40');
  });
  it('l’après-midi : 13h10 à 18h avec la pause de 15h55 à 16h10 (14h05 est la 2e séance)', () => {
    expect(starts(1, 'A')).toEqual(['13:10', '14:05', '15:00', '16:10', '17:05']);
    expect(hm(periodsOf(1, 'A').at(-1)!.end)).toBe('18:00');
  });
  it('3 séances de 1 h à partir de 14h05 se terminent à 16h55 en sautant la pause', () => {
    const b = blocksFrom(periodsOf(2, 'A'), 1, 3);
    expect(b.map((x) => `${hm(x.start)}-${hm(x.end)}`)).toEqual(['14:05-15:00', '15:00-15:55', '16:10-17:05']);
  });
  it('refuse de déborder de la demi-journée', () => {
    expect(blocksFrom(periodsOf(1, 'M'), 1, 3)).toHaveLength(2);
  });
});

describe('planning du lundi en carrousel', () => {
  const st = (t: string) => ({ teacherId: t, roomId: 'r-' + t, value: '' });
  it('reproduit la rotation du planning du lycée : la première séance décide, les suivantes tournent', async () => {
    const { carouselGrid } = await import('@/lib/lundi');
    // colonnes : 2ProB2, 2ProB1.1, 2ProB1.2 ; première séance : Morel, Verwaerde, Sadky
    const g = carouselGrid([st('Morel'), st('Verwaerde'), st('Sadky')], 3);
    const names = g.map((row) => row.map((s) => s!.teacherId));
    expect(names).toEqual([
      ['Morel', 'Verwaerde', 'Sadky'],
      ['Sadky', 'Morel', 'Verwaerde'],
      ['Verwaerde', 'Sadky', 'Morel'],
    ]);
  });
  it('une case vide à la première séance reste vide, sans planter', async () => {
    const { carouselGrid } = await import('@/lib/lundi');
    const g = carouselGrid([st('A'), null], 2);
    expect(g[1]).toEqual([null, st('A')]);
  });
  it('détecte un enseignant déjà pris à cette heure', async () => {
    const { gridConflicts } = await import('@/lib/lundi');
    const rooms = [{ id: 'r-A', name: 'A', shared: false, active: true }] as never;
    const periods = periodsOf(1, 'M');
    const existing = [{ id: 'x', slot_id: null, session_date: '2026-11-16', start_time: '08:40', end_time: '09:35', room_id: null, group_code: 'AUTRE', teacher_id: 'A', teacher_label: null, status: 'planned' }] as never;
    const msgs = gridConflicts({ date: '2026-11-16', groups: ['G1'], periods, grid: [[st('A')], [null], [null]] }, [], existing, rooms, new Set());
    expect(msgs.join(' ')).toMatch(/Conflit d’enseignant|Conflit de salle/);
    expect(gridConflicts({ date: '2026-11-16', groups: ['G1'], periods, grid: [[st('A')], [null], [null]] }, [], existing, rooms, new Set(['x']))).toEqual([]);
  });
});

describe('carrousel de base d’après le semainier de l’année', () => {
  it('reprend le TP (et son enseignant) et la salle de chaque case du lundi, puis fait tourner', async () => {
    const { firstFromSemainier, carouselGrid } = await import('@/lib/lundi');
    const cells = new Map<string, { tp_id: string | null; label: string | null; room_id: string | null }>([
      ['2026-11-16|G1|M', { tp_id: 'a', label: null, room_id: 'r1' }],
      ['2026-11-16|G2|J', { tp_id: 'b', label: null, room_id: null }],
      ['2026-11-16|G3|M', { tp_id: null, label: 'REM', room_id: null }],
    ]);
    const tps = new Map([['a', { teacher_id: 't1', teacher_label: null }], ['b', { teacher_id: null, teacher_label: 'M. S' }]]);
    const first = firstFromSemainier(['G1', 'G2', 'G3', 'G4'], '2026-11-16', 'M', cells, tps);
    expect(first[0]).toEqual({ teacherId: 't1', teacherLabel: null, roomId: 'r1', value: 'tp:a' });
    expect(first[1]).toMatchObject({ teacherId: null, teacherLabel: 'M. S', value: 'tp:b' });
    expect(first[2]).toMatchObject({ value: 'lab:REM' });
    expect(first[3]).toBeNull();
    const g = carouselGrid(first.slice(0, 3), 3);
    expect(g[1].map((s) => s!.value)).toEqual(['lab:REM', 'tp:a', 'tp:b']);
  });
});

describe('catalogue des TP : recherche, sélection et tri', () => {
  const tp = (o: Partial<import('@/lib/types').Tp>) => ({ id: o.title, code: null, title: 'T', level: 'Seconde', domain: 'ind', hours: null, system_ids: [], competences: [], objective: null, teacher_id: null, teacher_label: null, sequence_name: null, documents: [], tool_ids: [], reusable: false, created_at: '', ...o }) as import('@/lib/types').Tp;
  const list = [
    tp({ title: 'Câblage d’une armoire', code: 'TP10', level: 'Première', hours: 7, teacher_label: 'Sadky', competences: ['C3', 'C5'], objective: 'Réaliser le câblage' }),
    tp({ title: 'Éclairage', code: 'TP2', level: 'Seconde', hours: 3, teacher_id: 'u1', competences: ['C3'] }),
    tp({ title: 'Habilitation électrique', code: 'TP1', level: 'Seconde', hours: 2, teacher_label: 'Sadky', competences: ['C5'] }),
    tp({ title: 'Sans durée', code: 'TP3', level: 'Terminale' }),
  ];
  const name = (t: import('@/lib/types').Tp) => (t.teacher_id ? 'Alexandre V.' : t.teacher_label ?? '');
  it('cherche sans tenir compte des accents ni de la casse, dans tous les champs', async () => {
    const { filterTps, NO_FILTER } = await import('@/lib/tpFilter');
    const ids = (q: string) => filterTps(list, { ...NO_FILTER, q }, name).map((t) => t.code);
    expect(ids('cablage')).toEqual(['TP10']);
    expect(ids('ECLAIRAGE')).toEqual(['TP2']);
    expect(ids('alexandre')).toEqual(['TP2']);
    expect(ids('sadky habilitation')).toEqual(['TP1']);
    expect(ids('c5')).toEqual(['TP10', 'TP1']);
  });
  it('sélectionne par niveau, enseignant, durée et compétences (toutes celles cochées)', async () => {
    const { filterTps, NO_FILTER } = await import('@/lib/tpFilter');
    const ids = (f: object) => filterTps(list, { ...NO_FILTER, ...f }, name).map((t) => t.code);
    expect(ids({ level: 'Seconde' })).toEqual(['TP2', 'TP1']);
    expect(ids({ teacher: 'label:Sadky' })).toEqual(['TP10', 'TP1']);
    expect(ids({ teacher: 'u1' })).toEqual(['TP2']);
    expect(ids({ duration: 'short' })).toEqual(['TP1']);
    expect(ids({ duration: 'half' })).toEqual(['TP2']);
    expect(ids({ duration: 'long' })).toEqual(['TP10']);
    expect(ids({ duration: 'none' })).toEqual(['TP3']);
    expect(ids({ comps: ['C3'] })).toEqual(['TP10', 'TP2']);
    expect(ids({ comps: ['C3', 'C5'] })).toEqual(['TP10']);
    expect(ids({ level: 'Seconde', comps: ['C5'] })).toEqual(['TP1']);
  });
  it('trie dans les deux sens, les valeurs vides restent en bas', async () => {
    const { sortTps } = await import('@/lib/tpFilter');
    const codes = (k: never, d: 1 | -1) => sortTps(list, k, d, name).map((t) => t.code);
    expect(codes('code' as never, 1)).toEqual(['TP1', 'TP2', 'TP3', 'TP10']); // tri naturel : TP2 avant TP10
    expect(codes('hours' as never, 1)).toEqual(['TP1', 'TP2', 'TP10', 'TP3']);
    expect(codes('hours' as never, -1)).toEqual(['TP10', 'TP2', 'TP1', 'TP3']);
    expect(codes('title' as never, 1)[0]).toBe('TP10');
    expect(codes('level' as never, -1)[0]).toBe('TP3');
    expect(codes('teacher' as never, 1).at(-1)).toBe('TP3');
  });
});

describe('occupation des salles d’après le semainier de l’année', () => {
  const c = (day: string, g: string, part: 'J' | 'M' | 'A', room: string | null, tp: string | null = 'a', label: string | null = null) =>
    ({ day, group_code: g, part, room_id: room, tp_id: tp, label, note: null, updated_by: null, updated_at: '' }) as never;
  const tps = new Map([['a', { teacher_id: 't1', teacher_label: null }]]);
  it('une case du lundi matin avec salle occupe la salle de 8h40 à 11h40, l’après-midi de 13h10 à 18h', async () => {
    const { semainierOccurrences } = await import('@/lib/occupancy');
    const m = semainierOccurrences([c('2026-11-16', 'G1', 'M', 'r1'), c('2026-11-17', 'G1', 'A', 'r1')], tps, [], '2026-11-16', '2026-11-20');
    expect(m.map((o) => [o.date, o.start, o.end, o.roomId, o.source])).toEqual([
      ['2026-11-16', 8 * 60 + 40, 11 * 60 + 40, 'r1', 'semainier'], ['2026-11-17', 13 * 60 + 10, 18 * 60, 'r1', 'semainier'],
    ]);
    expect(m[0].teacherId).toBe('t1');
  });
  it('un cours en plusieurs salles les occupe toutes', async () => {
    const { semainierOccurrences } = await import('@/lib/occupancy');
    const cell = { ...(c('2026-11-16', 'G1', 'M', 'r1') as object), extra_room_ids: ['r2', 'r3'] } as never;
    const m = semainierOccurrences([cell], tps, [], '2026-11-16', '2026-11-20');
    expect(m.map((o) => o.roomId)).toEqual(['r1', 'r2', 'r3']);
    expect(new Set(m.map((o) => o.key)).size).toBe(3);
  });
  it('sans salle propre, la case prend la salle conseillée du TP ; sa propre salle l’emporte', async () => {
    const { semainierOccurrences } = await import('@/lib/occupancy');
    const { cellRoomId } = await import('@/lib/semainier');
    const withRoom = new Map([['a', { teacher_id: 't1', teacher_label: null, room_id: 'rTp' }]]) as never;
    expect(cellRoomId({ room_id: null }, { room_id: 'rTp' })).toBe('rTp');
    expect(cellRoomId({ room_id: 'r9' }, { room_id: 'rTp' })).toBe('r9');
    expect(cellRoomId({ room_id: null }, { room_id: null })).toBeNull();
    expect(semainierOccurrences([c('2026-11-16', 'G1', 'M', null)], withRoom, [], '2026-11-16', '2026-11-20').map((o) => o.roomId)).toEqual(['rTp']);
    expect(semainierOccurrences([c('2026-11-16', 'G1', 'M', 'r9')], withRoom, [], '2026-11-16', '2026-11-20').map((o) => o.roomId)).toEqual(['r9']);
  });
  it('une journée entière occupe le matin et l’après-midi ; sans salle, ou hors période, rien', async () => {
    const { semainierOccurrences } = await import('@/lib/occupancy');
    expect(semainierOccurrences([c('2026-11-18', 'G1', 'J', 'r1')], tps, [], '2026-11-16', '2026-11-20')).toHaveLength(2);
    expect(semainierOccurrences([c('2026-11-18', 'G1', 'J', null)], tps, [], '2026-11-16', '2026-11-20')).toHaveLength(0);
    expect(semainierOccurrences([c('2026-11-30', 'G1', 'J', 'r1')], tps, [], '2026-11-16', '2026-11-20')).toHaveLength(0);
    expect(semainierOccurrences([c('2026-11-18', 'G1', 'J', 'r1', null, null)], tps, [], '2026-11-16', '2026-11-20')).toHaveLength(0);
  });
  it('ne compte pas deux fois un groupe déjà détaillé par l’emploi du temps ou une séance', async () => {
    const { semainierOccurrences } = await import('@/lib/occupancy');
    const detailed = [{ date: '2026-11-16', groupCode: 'G1', start: 9 * 60, end: 10 * 60 }] as never;
    expect(semainierOccurrences([c('2026-11-16', 'G1', 'M', 'r1'), c('2026-11-16', 'G2', 'M', 'r1')], tps, detailed, '2026-11-16', '2026-11-16').map((o) => o.groupCode)).toEqual(['G2']);
  });
});

describe('horaires de TP réglables', () => {
  it('lit et écrit la trame, avec repli sur la trame du lycée pour toute valeur invalide', async () => {
    const { parseSchedule, formatSchedule, DEFAULT_SCHEDULE } = await import('@/lib/schedule');
    expect(parseSchedule(undefined)).toEqual(DEFAULT_SCHEDULE);
    expect(parseSchedule('pas du json')).toEqual(DEFAULT_SCHEDULE);
    expect(parseSchedule(formatSchedule(DEFAULT_SCHEDULE))).toEqual(DEFAULT_SCHEDULE);
    const c = parseSchedule(JSON.stringify({ periodMin: 50, breaks: [['10:00', '10:10'], ['x', 'y']], days: { 1: { M: ['08:00', '07:00'], A: ['14:00', '17:00'] } } }));
    expect(c.periodMin).toBe(50);
    expect(c.breaks).toEqual([[600, 610]]);
    expect(c.days[1].M).toEqual(DEFAULT_SCHEDULE.days[1].M); // fin avant le début : valeur par défaut
    expect(c.days[1].A).toEqual([840, 1020]);
  });
  it('calcule les séances selon la trame choisie, pauses comprises', async () => {
    const { periodsIn, parseSchedule, toHM } = await import('@/lib/schedule');
    const c = parseSchedule(JSON.stringify({ periodMin: 60, breaks: [['10:00', '10:15']], days: { 3: { M: ['08:00', '12:15'], A: ['14:00', '16:00'] } } }));
    expect(periodsIn(c, 3, 'M').map((p) => `${toHM(p.start)}-${toHM(p.end)}`)).toEqual(['08:00-09:00', '09:00-10:00', '10:15-11:15', '11:15-12:15']);
    expect(periodsIn(c, 3, 'A')).toHaveLength(2);
  });
  it('la trame enregistrée pilote les séances proposées partout', async () => {
    const { registerSchedule, parseSchedule, periodsOf, DEFAULT_SCHEDULE } = await import('@/lib/schedule');
    registerSchedule(parseSchedule(JSON.stringify({ periodMin: 60, days: { 1: { M: ['09:00', '12:00'], A: ['13:00', '17:00'] } } })));
    try {
      expect(periodsOf(1, 'M')).toHaveLength(3);
      expect(periodsOf(1, 'M')[0]).toEqual({ start: 540, end: 600 });
    } finally { registerSchedule(DEFAULT_SCHEDULE); }
    expect(periodsOf(1, 'M')[0].start).toBe(8 * 60 + 40);
  });
});

describe('plusieurs cours dans une demi-journée', () => {
  it('les cours se partagent le poids de la demi-journée', async () => {
    const { hoursOf } = await import('@/lib/semainier');
    const tp = (id: string) => ({ id, code: id, title: id }) as never;
    const r = hoursOf([tp('a'), tp('b')], [cell('2026-10-05', 'G', 'a', null, 'M', 1), cell('2026-10-05', 'G', 'b', null, 'M', 2), cell('2026-10-06', 'G', 'a', null, 'M', 1)]);
    expect(r.get('a')!.days).toBe(0.25 + 0.5);
    expect(r.get('b')!.days).toBe(0.25);
  });
  it('chaque cours a sa propre case et la copie de semaine les reprend tous', () => {
    const cells = indexCells([cell('2026-10-05', 'G', 'a', null, 'M', 1), cell('2026-10-05', 'G', 'b', null, 'M', 2), cell('2026-10-05', 'G', null, 'REM', 'A', 1)]);
    expect([...cells.keys()].sort()).toEqual(['2026-10-05|G|A', '2026-10-05|G|M', '2026-10-05|G|M|2']);
    const ops = copyWeekOps(cells, ['G'], '2026-10-05', '2026-10-12', { overwrite: false, blocked: () => false });
    expect(ops.map((o) => [o.part, o.seq, o.value])).toEqual([['M', 1, 'tp:a'], ['M', 2, 'tp:b'], ['A', 1, 'lab:REM']]);
  });
  it('l’occupation des salles partage la demi-journée entre les cours', async () => {
    const { semainierOccurrences } = await import('@/lib/occupancy');
    const c = (seq: number, room: string) => ({ day: '2026-11-17', group_code: 'G', part: 'M', seq, room_id: room, tp_id: null, label: 'X' }) as never;
    const occ = semainierOccurrences([c(1, 'r1'), c(2, 'r2')], new Map(), [], '2026-11-17', '2026-11-17');
    expect(occ.map((o) => [o.roomId, o.start, o.end])).toEqual([['r1', 7 * 60 + 45, 9 * 60 + 45], ['r2', 9 * 60 + 45, 11 * 60 + 40]]);
  });
});

describe('proposition de TP tournants', () => {
  const st = (name: string, postes: number, team = 1) => ({ id: name, name, postes, team });
  it('fait passer chaque sous-groupe sur chaque TP, un seul par TP à la fois', async () => {
    const { proposeRotation } = await import('@/lib/rotation');
    const kids = Array.from({ length: 24 }, (_, i) => `E${i + 1}`);
    const p = proposeRotation(kids, [st('A', 8), st('B', 6), st('C', 12)]);
    expect(p.limit).toBe(6);
    expect(p.groups).toHaveLength(4);
    expect(p.rounds).toHaveLength(4);
    for (let g = 0; g < 4; g++) expect(p.rounds.map((r) => r[g]).filter((x) => x >= 0).sort()).toEqual([0, 1, 2]);
    for (const r of p.rounds) { const used = r.filter((x) => x >= 0); expect(new Set(used).size).toBe(used.length); }
    expect(Math.max(...p.groups.map((g) => g.length))).toBeLessThanOrEqual(6);
  });
  it('le binôme double la capacité d’un poste', async () => {
    const { proposeRotation, teamsOf } = await import('@/lib/rotation');
    const kids = Array.from({ length: 16 }, (_, i) => `E${i + 1}`);
    expect(proposeRotation(kids, [st('A', 4, 2), st('B', 4, 2)]).groups).toHaveLength(2);
    expect(proposeRotation(kids, [st('A', 4, 1), st('B', 4, 1)]).groups).toHaveLength(4);
    expect(teamsOf(['a', 'b', 'c', 'd', 'e'], 2)).toEqual([['a', 'b'], ['c', 'd', 'e']]);
  });
  it('signale un TP sans poste', async () => {
    const { proposeRotation } = await import('@/lib/rotation');
    expect(proposeRotation(['a'], [st('A', 0)]).problems).toHaveLength(1);
  });
});

describe('export Excel de la rotation', () => {
  it('produit trois feuilles lisibles', async () => {
    const { proposeRotation } = await import('@/lib/rotation');
    const { rotationWorkbook } = await import('@/lib/rotationExport');
    const ExcelJS = (await import('exceljs')).default;
    const p = proposeRotation(['a', 'b', 'c', 'd', 'e'], [{ id: '1', name: 'TP A', postes: 2, team: 2 }, { id: '2', name: 'TP B', postes: 2, team: 2 }]);
    const blob = await rotationWorkbook(p, ['2026-11-03', '2026-11-10'], 'Test');
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(await blob.arrayBuffer());
    expect(wb.worksheets.map((w) => w.name)).toEqual(['Rotation', 'Équipes', 'Effectifs']);
    expect(wb.getWorksheet('Équipes')!.rowCount).toBeGreaterThan(2);
  });
});

describe('cours à moi selon les enseignants de la case', () => {
  it('la case prime sur le TP, sinon c’est l’enseignant du TP', async () => {
    const { isMyCell } = await import('@/lib/semainier');
    const me = { id: 'me', email: 'alex@lamache.org', full_name: 'Alexandre Verwaerde' } as never;
    const tp = { teacher_id: 'autre', teacher_label: null };
    expect(isMyCell(undefined, tp, me)).toBe(false);
    expect(isMyCell({ teacher_ids: ['me'], teacher_labels: [] }, tp, me)).toBe(true);
    expect(isMyCell({ teacher_ids: ['autre'], teacher_labels: [] }, { teacher_id: 'me', teacher_label: null }, me)).toBe(false);
    expect(isMyCell({ teacher_ids: [], teacher_labels: ['Verwaerde'] }, tp, me)).toBe(true);
    expect(isMyCell({ teacher_ids: [], teacher_labels: [] }, { teacher_id: 'me', teacher_label: null }, me)).toBe(true);
  });
});

describe('sous-TP', () => {
  it('le principal réunit les systèmes, outils et compétences de ses sous-TP', async () => {
    const { effectiveTps } = await import('@/lib/subtp');
    const t = (id: string, parent: string | null, sys: string[], comp: string[]) => ({ id, parent_id: parent, system_ids: sys, tool_ids: [], competences: comp }) as never;
    const m = effectiveTps([t('m', null, ['s0'], ['C2']), t('a', 'm', ['s1'], ['C10']), t('b', 'm', ['s1', 's2'], ['C1']), t('x', null, ['s9'], [])]);
    expect(m.get('m')!.system_ids).toEqual(['s0', 's1', 's2']);
    expect(m.get('m')!.competences).toEqual(['C1', 'C2', 'C10']);
    expect(m.get('x')!.system_ids).toEqual(['s9']);
  });
});

describe('effectifs par groupe', () => {
  const h = (kind: 'initial' | 'arrivee' | 'depart', day: string, n: number, g = 'G') => ({ id: `${kind}${day}${n}`, group_code: g, day, kind, n, note: null, created_at: day }) as never;
  it('initial + arrivées − départs, à la date demandée', async () => {
    const { headcountAt, headcountTimeline } = await import('@/lib/headcount');
    const rows = [h('initial', '2026-09-01', 24), h('depart', '2026-10-10', 2), h('arrivee', '2026-11-03', 1), h('initial', '2026-09-01', 10, 'AUTRE')];
    expect(headcountAt(rows, 'G', '2026-09-15')).toBe(24);
    expect(headcountAt(rows, 'G', '2026-10-10')).toBe(22);
    expect(headcountAt(rows, 'G', '2026-12-01')).toBe(23);
    expect(headcountAt(rows, 'X', '2026-12-01')).toBe(0);
    expect(headcountTimeline(rows, 'G').map((t) => t.after)).toEqual([24, 22, 23]);
  });
});

describe('liste des migrations', () => {
  it('chaque fichier SQL du dépôt est décrit, dans l’ordre', async () => {
    const { MIGRATIONS } = await import('@/lib/migrations');
    expect(MIGRATIONS.length).toBeGreaterThanOrEqual(15);
    expect(MIGRATIONS.map((m) => m.id)).toEqual([...MIGRATIONS.map((m) => m.id)].sort());
    for (const m of MIGRATIONS) { expect(m.title).not.toBe(m.id); expect(m.sql.length).toBeGreaterThan(20); }
  });
});

describe('export agenda (.ics)', () => {
  it('produit mes cours, avec l’horaire de la demi-journée et la salle, et échappe le texte', async () => {
    const { buildIcs, myEvents } = await import('@/lib/ical');
    const me = { id: 'me', email: 'a@lamache.org', full_name: 'Alexandre V' } as never;
    const cell = (group: string, seq: number, ids: string[]) => ({ day: '2026-11-17', group_code: group, part: 'M', seq, tp_id: 't', label: null, note: null, room_id: 'r1', extra_room_ids: ['r2'], teacher_ids: ids, teacher_labels: [] }) as never;
    const tpById = new Map([['t', { id: 't', code: 'P1', title: 'Câblage, fiches', teacher_id: 'autre', teacher_label: null, objective: 'Câbler', competences: ['C1'] }]]) as never;
    const ev = myEvents({ cells: [cell('2PB1.1', 1, ['me']), cell('2PB1.1', 2, ['autre']), cell('2PB1.2', 1, [])], tpById, me, from: '2026-09-01', to: '2027-07-04', roomName: (id) => (id === 'r1' ? 'A101' : 'A102'), occs: [] });
    expect(ev).toHaveLength(1);
    expect(ev[0]).toMatchObject({ date: '2026-11-17', start: 7 * 60 + 45, location: 'A101 + A102' });
    expect(ev[0].end).toBeLessThan(11 * 60 + 40);
    const ics = buildIcs(ev, 'Mes cours', new Date('2026-11-11T08:00:00Z'));
    expect(ics).toContain('BEGIN:VCALENDAR');
    expect(ics).toContain('DTSTART;TZID=Europe/Paris:20261117T0745');
    expect(ics).toContain('SUMMARY:2PB1.1 · P1 Câblage\\, fiches');
    expect(ics.split('\r\n').every((l) => l.length <= 75)).toBe(true);
  });
});

describe('adresses QR des systèmes', () => {
  it('construit et relit l’adresse d’un système ou d’un poste', async () => {
    const { systemUrl, parseSystemHash } = await import('@/lib/qr');
    const id = '0b1c2d3e-1111-4222-8333-444455556666';
    expect(systemUrl(id, undefined, 'https://parc.example/app')).toBe(`https://parc.example/app#systeme/${id}`);
    expect(systemUrl(id, 3, 'https://parc.example/app')).toBe(`https://parc.example/app#systeme/${id}/3`);
    expect(parseSystemHash(`#systeme/${id}/3`)).toEqual({ id, poste: 3 });
    expect(parseSystemHash(`#systeme/${id}`)).toEqual({ id, poste: null });
    expect(parseSystemHash('#catalogue')).toBeNull();
    expect(parseSystemHash('#systeme/<script>')).toBeNull();
  });
});

describe('fiches de séquence et de séance (modèle des documents Word)', () => {
  it('relie une compétence commune du vademecum à celle du référentiel', () => {
    expect(['CC11', 'CC23', 'CC41', 'CC42', 'CC51', 'CC61', 'CC73', 'CC81', 'CC92', 'XX'].map(ccToC)).toEqual(['C1', 'C2', 'C4', 'C4', 'C6', 'C7', 'C8', 'C11', 'C13', null]);
  });
  it('lit les durées écrites à la main et les additionne', () => {
    expect(['35 min', '1 h 05', '1h30', '65', '20min', 'abc', ''].map(minutesOf)).toEqual([35, 65, 90, 65, 20, null, null]);
    expect(totalMinutes(['35 min', '35 min', '65 min', '30 min'])).toBe(165);
    expect(totalMinutes(['35 min', 'à voir'])).toBeNull();
    expect(totalMinutes(['', ' '])).toBeNull();
    expect([165, 385, 20, 60, 125].map(fmtMinutes)).toEqual(['2 h 45', '6 h 25', '20 min', '1 h', '2 h 05']);
  });
  it('une ligne par puce, sans les tirets', () => {
    expect(lines('- Gestes\n\n• Préparation\n  Vérifications  ')).toEqual(['Gestes', 'Préparation', 'Vérifications']);
  });
  it('reprend une ancienne fiche séquence : séances → parties, durée et effectif → organisation', () => {
    const d = sequenceData({ objectif: 'Câbler', seances: ['Découverte', '', 'Câblage'], duree: '6 h', effectif: '14', contexte: 'Fil rouge' });
    expect(d.parties.map((p) => [p.partie, p.intitule])).toEqual([['1', 'Découverte'], ['2', 'Câblage']]);
    expect(d.organisation).toBe('6 h · Effectif : 14');
    expect(d.coherence).toBe('Fil rouge');
    expect(d.objectif).toBe('Câbler');
    expect(d.principe.map((p) => p.titre)).toEqual(['Répartition en séances', 'Occupation des postes', 'Arrêts de validation', 'Rotation']);
  });
  it('reprend une ancienne fiche séance : tableau unique → un bloc, objectifs → objectif du TP', () => {
    const d = seanceData({ objectifs: 'Mesurer', activites: [{ activite: 'Accueil', professeur: 'Appel', eleve: 'Écoutent', outils: 'Tableau' }] }, new Date('2026-11-22'));
    expect(d.blocs).toHaveLength(1);
    expect(d.blocs[0].lignes[0]).toMatchObject({ activite: 'Accueil', duree: '', professeur: 'Appel' });
    expect(d.objectif).toBe('Mesurer');
    expect(d.annee).toBe('2026-2027');
    expect(d.discipline).toBe('Bac Pro MELEC');
    expect(seanceData(null, new Date('2026-06-01')).annee).toBe('2025-2026');
    expect(seanceData({ activites: [] }).blocs).toEqual([{ titre: '', lignes: [] }]);
  });
  it('propose une ligne d’évaluation par compétence cochée qui n’en a pas encore', () => {
    const rows = missingEvalRows(['CC11', 'CC42', 'CC51'], [{ cc: 'CC42', indicateur: 'x', na: '', eca: '', pa: '', a: '' }]);
    expect(rows.map((r) => r.cc)).toEqual(['CC11', 'CC51']);
  });
});

describe('pannes pédagogiques', () => {
  it('durée d’une panne, de sa déclaration à sa levée ou à maintenant', () => {
    const t0 = '2026-11-30T08:00:00Z';
    const at = (min: number) => new Date(new Date(t0).getTime() + min * 60000).toISOString();
    expect([0, 12, 60, 200, 24 * 60, 50 * 60].map((m) => faultDuration(t0, at(m)))).toEqual(['moins d’une minute', '12 min', '1 h', '3 h 20', '1 j', '2 j 2 h']);
    expect(faultDuration(t0, at(-5))).toBe('moins d’une minute');
    expect(faultSpan({ created_at: t0, resolved_at: at(95) }, at(9999))).toBe('1 h 35');
    expect(faultSpan({ created_at: t0, resolved_at: null }, at(30))).toBe('30 min');
  });
  it('le cours lié se retrouve par sa clé et s’affiche lisiblement', () => {
    expect(courseColumns('2026-11-30|2PB1.1|M|2')).toEqual({ course_day: '2026-11-30', course_group: '2PB1.1', course_part: 'M', course_seq: 2 });
    expect(courseColumns('')).toEqual({ course_day: null, course_group: null, course_part: null, course_seq: null });
    expect(faultCourseKey({ course_day: '2026-11-30', course_group: '2PB1.1', course_part: 'M', course_seq: 2 })).toBe('2026-11-30|2PB1.1|M|2');
    expect(faultCourseKey({ course_day: null, course_group: null, course_part: null, course_seq: null })).toBe('');
    expect(courseText({ course_day: '2026-11-30', course_group: '2PB1.1', course_part: 'M' })).toBe('30 nov. · 2PB1.1 · Matin');
  });
  it('propose les cours récents ou proches, les siens d’abord, sans les cases vides', () => {
    const cell = (day: string, group: string, extra: object = {}) => ({ day, group_code: group, part: 'M', seq: 1, tp_id: null, label: 'Cours', ...extra }) as never;
    const cells = [cell('2026-11-20', '2PB1.1'), cell('2026-11-29', '2PB1.2'), cell('2026-10-01', '2PB1.1'), cell('2026-12-25', '2PB1.1'), cell('2026-11-30', '2PB2', { label: null }), cell('2026-12-05', '2PB1.1')];
    const mine = (c: { group_code: string; day: string }) => c.group_code === '2PB1.1' && c.day === '2026-12-05';
    expect(courseChoices(cells, '2026-11-30', mine as never).map((c) => c.day)).toEqual(['2026-12-05', '2026-11-29', '2026-11-20']);
  });
});

describe('jours dédiés : lundi Seconde, mardi Première, mercredi Terminale', () => {
  it('Première le mardi : quatre plages 7h45-8h40, 8h40-9h35, 9h50-10h45, 10h45-11h40', async () => {
    const { dayRows, DAY_CFG } = await import('@/lib/jour');
    const { minToHM } = await import('@/lib/dates');
    expect(DAY_CFG.Première.name).toBe('Mardi');
    expect(dayRows('Première', 'M').map((p) => `${minToHM(p.start)}-${minToHM(p.end)}`)).toEqual(['07:45-08:40', '08:40-09:35', '09:50-10:45', '10:45-11:40']);
  });
  it('Terminale le mercredi : deux plages de 2 h, 7h45-9h35 puis 9h50-11h40', async () => {
    const { dayRows, DAY_CFG } = await import('@/lib/jour');
    const { minToHM } = await import('@/lib/dates');
    expect(DAY_CFG.Terminale.name).toBe('Mercredi');
    expect(dayRows('Terminale', 'M').map((p) => `${minToHM(p.start)}-${minToHM(p.end)}`)).toEqual(['07:45-09:35', '09:50-11:40']);
  });
  it('Terminale : deux plages même si la durée de séance réglée est plus longue', async () => {
    const { dayRows } = await import('@/lib/jour');
    const { registerSchedule, DEFAULT_SCHEDULE, DEFAULT_SCHEDULE: d } = await import('@/lib/schedule');
    registerSchedule({ ...d, periodMin: 110 });
    try { expect(dayRows('Terminale', 'M')).toHaveLength(2); } finally { registerSchedule(DEFAULT_SCHEDULE); }
  });
  it('Seconde le lundi garde ses séances de 55 minutes', async () => {
    const { dayRows } = await import('@/lib/jour');
    expect(dayRows('Seconde', 'M')).toHaveLength(3);
  });
  it('mercredi : 2 groupes au plus sur la première plage, 1 sur la seconde', async () => {
    const { capErrors, DAY_CFG, dayRows } = await import('@/lib/jour');
    const st = { teacherId: 't', roomId: null, value: '' };
    const rows = dayRows('Terminale', 'M');
    expect(capErrors(DAY_CFG.Terminale, [[st, st, null], [st, null, null]], rows)).toEqual([]);
    const err = capErrors(DAY_CFG.Terminale, [[st, st, st], [st, st, null]], rows);
    expect(err).toHaveLength(2);
    expect(err[0]).toContain('07:45');
    expect(capErrors(DAY_CFG.Seconde, [[st, st, st]], rows)).toEqual([]);
  });
});

describe('niveaux d’un enseignant', () => {
  it('déduit les niveaux de ses TP, de ses cours et de ses groupes', async () => {
    const { levelsOfTeacher } = await import('@/lib/semainier');
    const { levelOfGroup } = await import('@/lib/domain');
    const me = { id: 'me', email: 'a@lamache.org', full_name: 'Alexandre' } as any;
    const data = {
      tps: [{ id: 't1', level: 'Terminale', teacher_id: 'me', teacher_label: null }, { id: 't2', level: 'Seconde', teacher_id: 'other', teacher_label: null }] as any[],
      planning_cells: [{ day: '2026-12-01', group_code: '1PB1.1', part: 'M', seq: 1, tp_id: 't2', label: null, teacher_ids: ['me'], teacher_labels: [] }] as any[],
      teacher_groups: [],
    };
    expect(levelsOfTeacher(me, data, levelOfGroup)).toEqual(['Première', 'Terminale']);
    expect(levelsOfTeacher(null, data, levelOfGroup)).toEqual([]);
    expect(levelsOfTeacher({ ...me, id: 'x', email: 'zz@lamache.org', full_name: 'Zz' }, data, levelOfGroup)).toEqual([]);
  });
});
