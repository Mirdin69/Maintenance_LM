import { describe, expect, it } from 'vitest';
import { ALL_CRITERIA, COMPETENCES, CRITERIA, criterionCode, criterionComp, criterionLabel, sortCriteria } from '../src/lib/domain';
import { effectiveTps } from '../src/lib/subtp';
import type { Tp } from '../src/lib/types';

describe('critères d’évaluation du référentiel', () => {
  it('chaque compétence a ses critères, numérotés Cn-k', () => {
    expect(Object.keys(CRITERIA)).toEqual(Object.keys(COMPETENCES));
    expect(criterionCode('C1', 0)).toBe('C1-1');
    expect(criterionLabel('C1-1')).toBe('Les informations nécessaires sont recueillies');
    expect(CRITERIA.C7).toHaveLength(4);
    expect(CRITERIA.C10).toHaveLength(4);
    expect(ALL_CRITERIA.length).toBe(Object.values(CRITERIA).reduce((n, l) => n + l.length, 0));
  });
  it('retrouve la compétence et trie dans l’ordre du référentiel', () => {
    expect(criterionComp('C12-3')).toBe('C12');
    expect(criterionComp('xx')).toBeNull();
    expect(sortCriteria(['C2-1', 'C1-3', 'C1-1', 'Z9-9', 'C1-1'])).toEqual(['C1-1', 'C1-3', 'C2-1']);
  });
  it('un TP principal réunit les critères de ses sous-TP', () => {
    const mk = (id: string, parent: string | null, competences: string[], criteria: string[]) => ({ id, parent_id: parent, competences, criteria, system_ids: [], tool_ids: [] }) as unknown as Tp;
    const m = effectiveTps([mk('a', null, ['C1'], ['C1-2']), mk('b', 'a', ['C4'], ['C4-1', 'C1-2'])]);
    expect(m.get('a')!.criteria).toEqual(['C1-2', 'C4-1']);
  });
});
