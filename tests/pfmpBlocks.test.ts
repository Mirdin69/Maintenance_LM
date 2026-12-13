import { describe, expect, it } from 'vitest';
import { parseBlocks, pfmpOn, serializeBlocks } from '../src/lib/pfmpBlocks';

const blocks = parseBlocks(JSON.stringify([
  { id: 'a', scope: 'level', target: 'Première', start: '2027-01-11', end: '2027-02-12' },
  { id: 'b', scope: 'group', target: '2PB2', start: '2027-03-01', end: '2027-03-05' },
  { id: 'x', scope: 'level', target: 'Première', start: '2027-05-10', end: '2027-05-01' },
  { id: 'y', scope: 'zone', target: 'Première', start: '2027-05-01', end: '2027-05-10' },
]));

describe('périodes de PFMP', () => {
  it('ignore les périodes invalides', () => { expect(blocks.map((b) => b.id)).toEqual(['a', 'b']); expect(parseBlocks('???')).toEqual([]); });
  it('un niveau concerne tous ses groupes, un groupe seulement lui', () => {
    expect(pfmpOn('2027-01-20', '1PB1.1', blocks)?.id).toBe('a');
    expect(pfmpOn('2027-01-20', '1PB2', blocks)?.id).toBe('a');
    expect(pfmpOn('2027-01-20', '2PB1.1', blocks)).toBeUndefined();
    expect(pfmpOn('2027-03-02', '2PB2', blocks)?.id).toBe('b');
    expect(pfmpOn('2027-03-02', '2PB1.1', blocks)).toBeUndefined();
  });
  it('les bornes sont incluses', () => {
    expect(pfmpOn('2027-01-11', '1PB1.1', blocks)).toBeDefined();
    expect(pfmpOn('2027-02-12', '1PB1.1', blocks)).toBeDefined();
    expect(pfmpOn('2027-02-13', '1PB1.1', blocks)).toBeUndefined();
  });
  it('se sérialise sans perte', () => { expect(parseBlocks(serializeBlocks([...blocks]))).toEqual(blocks); });
});
