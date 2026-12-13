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
