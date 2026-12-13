import { describe, expect, it } from 'vitest';
import { buildSynthese, parseTargets, serializeTargets } from '../src/lib/synthese';
import type { PlanningCell, Tp } from '../src/lib/types';

const tp = (id: string, competences: string[], criteria: string[] = []) => ({ id, competences, criteria, system_ids: [], tool_ids: [] }) as unknown as Tp;
const cell = (day: string, group_code: string, tp_id: string | null, seq = 1) => ({ day, group_code, part: 'M', seq, tp_id }) as unknown as PlanningCell;
const tps = new Map([['a', tp('a', ['C1', 'C2'], ['C1-1'])], ['b', tp('b', ['C1'], ['C1-1', 'C1-2'])]]);

describe('synthèse des compétences', () => {
  it('lit et écrit les objectifs', () => {
    const t = parseTargets('{"Seconde":{"C1":2,"C99":4,"C2":"x"},"Terminale":{"C3":1}}');
    expect(t.Seconde).toEqual({ C1: 2 });
    expect(parseTargets('n’importe quoi').Seconde).toEqual({});
    expect(parseTargets(serializeTargets(t))).toEqual(t);
  });
  it('compte les séances posées, par niveau, en retenant la classe la moins servie', () => {
    const cells = [cell('2026-10-05', '2PB1.1', 'a'), cell('2026-10-12', '2PB1.1', 'b'), cell('2026-10-05', '2PB1.2', 'a'), cell('2026-10-05', '1PB1.1', 'a'), cell('2026-10-06', '2PB1.1', null), cell('2025-01-01', '2PB1.1', 'a')];
    const [sec, prem, term] = buildSynthese(cells, tps, parseTargets('{"Seconde":{"C1":2,"C2":1}}'), '2026-09-01', '2027-07-01');
    expect(sec.groups).toEqual(['2PB1.1', '2PB1.2']);
    expect(sec.comps.C1).toBe(1); expect(sec.byGroup['2PB1.1'].C1).toBe(2);
    expect(sec.criteria['C1-1']).toBe(1);
    expect(sec.missing).toEqual([{ comp: 'C1', have: 1, target: 2 }]);
    expect(sec.state).toBe('bad');
    expect(prem.comps.C1).toBe(1); expect(prem.state).toBe('none');
    expect(term.groups).toEqual([]);
  });
  it('orange quand c’est juste, vert quand c’est dépassé', () => {
    const cells = [cell('2026-10-05', '2PB1.1', 'a'), cell('2026-10-12', '2PB1.1', 'b'), cell('2026-10-19', '2PB1.1', 'b')];
    expect(buildSynthese(cells, tps, parseTargets('{"Seconde":{"C1":3}}'), '2026-09-01', '2027-07-01')[0].state).toBe('warn');
    expect(buildSynthese(cells, tps, parseTargets('{"Seconde":{"C1":2}}'), '2026-09-01', '2027-07-01')[0].state).toBe('ok');
  });
});

import { buildTne, parseTneTargets } from '../src/lib/synthese';

describe('bilans et TNE', () => {
  const tpc = (id: string, competences: string[], cc: string[] = []) => ({ id, competences, cc, criteria: [], system_ids: [], tool_ids: [] }) as unknown as Tp;
  const m = new Map([['a', tpc('a', ['C1', 'C5'], ['CC11'])], ['b', tpc('b', ['C4'])]]);
  const cl = (day: string, group_code: string, tp_id: string | null, extra: Record<string, unknown> = {}) => ({ day, group_code, part: 'M', seq: 1, tp_id, ...extra }) as unknown as PlanningCell;
  it('un bilan seul compte pour les compétences évaluées, en parallèle pour celles du TP', () => {
    const cells = [cl('2026-10-05', '1PB1.1', null, { bilan: true, bilan_comps: ['C7'] }), cl('2026-10-06', '1PB1.1', 'a', { bilan: true }), cl('2026-10-07', '1PB1.1', 'a')];
    const [, prem] = buildSynthese(cells, m, parseTargets('{"Première":{"C7":1,"C1":2}}'), '2026-09-01', '2027-07-01', '2026-10-06');
    expect(prem.comps.C7).toBe(1); expect(prem.comps.C1).toBe(2);
    expect(prem.bilan.C7).toBe(1); expect(prem.bilan.C1).toBe(1);
    expect(prem.done.C1).toBe(1); expect(prem.done.C7).toBe(1);
    expect(prem.state).toBe('warn');
  });
  it('liste les critères jamais travaillés des compétences avec objectif', () => {
    const [, prem] = buildSynthese([cl('2026-10-06', '1PB1.1', 'a')], m, parseTargets('{"Première":{"C7":1}}'), '2026-09-01', '2027-07-01');
    expect(prem.never).toContain('C7-1'); expect(prem.never).not.toContain('C1-1');
  });
  it('synthèse TNE de Seconde : familles associées aux compétences MELEC et détail des CC', () => {
    const cells = [cl('2026-10-05', '2PB1.1', 'a'), cl('2026-10-06', '2PB1.1', 'b'), cl('2026-10-05', '2PB1.2', 'a'), cl('2026-10-05', '1PB1.1', 'a')];
    const t = buildTne(cells, m, parseTneTargets('{"CC1":2,"CC4":1,"CC9":0}'), '2026-09-01', '2027-07-01');
    expect(t.groups).toEqual(['2PB1.1', '2PB1.2']);
    expect(t.fam.CC1).toBe(1); expect(t.fam.CC4).toBe(0); expect(t.items.CC11).toBe(1);
    expect(t.missing.map((x) => x.fam)).toEqual(['CC1', 'CC4']);
    expect(t.state).toBe('bad');
  });
});
