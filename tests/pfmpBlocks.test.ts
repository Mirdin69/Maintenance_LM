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

describe('PFMP en parcours Y (Terminale)', () => {
  it('le parcours Y ne bloque pas les cours, et n’existe qu’en Terminale', async () => {
    const { pfmpYOn } = await import('../src/lib/pfmpBlocks');
    const b = parseBlocks(JSON.stringify([
      { id: 'y1', scope: 'level', target: 'Terminale', start: '2027-02-01', end: '2027-02-26', parcoursY: true },
      { id: 'y2', scope: 'level', target: 'Première', start: '2027-02-01', end: '2027-02-26', parcoursY: true },
      { id: 'y3', scope: 'group', target: 'TPB1.1', start: '2027-03-01', end: '2027-03-05', parcoursY: true },
      { id: 'n', scope: 'level', target: 'Terminale', start: '2027-04-01', end: '2027-04-09' },
    ]));
    expect(b.find((x) => x.id === 'y1')?.parcoursY).toBe(true);
    expect(b.find((x) => x.id === 'y2')?.parcoursY).toBeUndefined(); // Première : une PFMP ordinaire
    expect(b.find((x) => x.id === 'y3')?.parcoursY).toBe(true);
    expect(pfmpOn('2027-02-10', 'TPB1.1', b)).toBeUndefined();
    expect(pfmpYOn('2027-02-10', 'TPB1.1', b)?.id).toBe('y1');
    expect(pfmpOn('2027-02-10', '1PB1.1', b)?.id).toBe('y2');
    expect(pfmpYOn('2027-03-02', 'TPB1.1', b)?.id).toBe('y3');
    expect(pfmpOn('2027-04-03', 'TPB1.1', b)?.id).toBe('n');
    expect(pfmpYOn('2027-04-03', 'TPB1.1', b)).toBeUndefined();
  });
});
