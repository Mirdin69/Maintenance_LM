import { useMemo } from 'react';
import { useStore } from '@/state/store';
import { COMPETENCES, CRITERIA, LEVELS } from '@/lib/domain';
import { schoolYearBounds, schoolYearOf, fmtDate } from '@/lib/dates';
import { STATE_LABEL, buildSynthese, parseTargets, type LevelState } from '@/lib/synthese';
import { parseBlocks, pfmpOn } from '@/lib/pfmpBlocks';
import { Empty, PageHead } from '@/components/ui';

export const STATE_TONE: Record<LevelState, string> = { none: 'idle', bad: 'bad', warn: 'warn', ok: 'ok' };

export function useSynthese() {
  const { data, settings, tpById } = useStore();
  const b0 = schoolYearBounds(schoolYearOf(new Date()));
  const from = settings.year_start || b0.from;
  const to = settings.year_end || b0.to;
  const targets = useMemo(() => parseTargets(settings.eval_targets), [settings.eval_targets]);
  const blocks = useMemo(() => parseBlocks(settings.pfmp_blocks), [settings.pfmp_blocks]);
  const cells = useMemo(() => data.planning_cells.filter((c) => !pfmpOn(c.day, c.group_code, blocks)), [data.planning_cells, blocks]);
  const levels = useMemo(() => buildSynthese(cells, tpById, targets, from, to), [cells, tpById, targets, from, to]);
  return { levels, targets, from, to };
}

/** Synthèse automatique des compétences travaillées, d'après les TP posés au semainier */
export default function Synthese() {
  const { levels, targets, from, to } = useSynthese();
  const comps = Object.keys(COMPETENCES);
  const maxCrit = Math.max(...Object.values(CRITERIA).map((l) => l.length));
  return (
    <>
      <PageHead tab="synthese" title="Synthèse des compétences" />
      <p className="muted">Calculée automatiquement à partir des TP posés au semainier du {fmtDate(from)} au {fmtDate(to)}. Pour chaque niveau, on retient la classe la moins servie : chaque classe doit atteindre l’objectif (fixé dans Administration, Objectifs d’évaluation).</p>
      {levels.map((l) => (
        <section key={l.level} className="panel" aria-label={l.level}>
          <div className="row between">
            <h2>{l.level}</h2>
            <span className={`chip ${STATE_TONE[l.state]}`}>{STATE_LABEL[l.state]}{l.state === 'bad' && <> : {l.missing.map((m, i) => <span key={m.comp} title={`${m.comp} : ${COMPETENCES[m.comp]} (${m.have}/${m.target})`}>{i > 0 && ', '}{m.comp}</span>)}</>}</span>
          </div>
          {l.groups.length === 0 ? <Empty>Aucun TP posé au semainier pour ce niveau.</Empty> : (
            <>
              <p className="muted small">Groupes pris en compte : {l.groups.join(', ')}.</p>
              <div className="scroll">
                <table className="tbl">
                  <thead><tr><th></th>{comps.map((c) => <th key={c} className="num" title={`${c} : ${COMPETENCES[c]}`}>{c}</th>)}</tr></thead>
                  <tbody>
                    <tr><td><b>Objectif</b></td>{comps.map((c) => <td key={c} className="num">{targets[l.level][c] || '—'}</td>)}</tr>
                    <tr><td><b>Séances</b></td>{comps.map((c) => {
                      const t = targets[l.level][c] ?? 0; const n = l.comps[c];
                      const tone = !t ? '' : n < t ? 'bad' : n === t ? 'warn' : 'ok';
                      return <td key={c} className="num"><span className={tone ? `chip ${tone}` : ''}>{n}</span></td>;
                    })}</tr>
                    {l.groups.length > 1 && l.groups.map((g) => <tr key={g} className="muted"><td>{g}</td>{comps.map((c) => <td key={c} className="num">{l.byGroup[g][c]}</td>)}</tr>)}
                  </tbody>
                </table>
              </div>
              <details>
                <summary>Détail par critère d’évaluation</summary>
                <div className="scroll">
                  <table className="tbl">
                    <thead><tr><th>Critère</th>{comps.map((c) => <th key={c} className="num" title={`${c} : ${COMPETENCES[c]}`}>{c}</th>)}</tr></thead>
                    <tbody>{Array.from({ length: maxCrit }, (_, i) => (
                      <tr key={i}><td>n° {i + 1}</td>{comps.map((c) => <td key={c} className="num" title={CRITERIA[c][i] === undefined ? '' : `${c}-${i + 1} : ${CRITERIA[c][i]}`}>{CRITERIA[c][i] === undefined ? '' : l.criteria[`${c}-${i + 1}`]}</td>)}</tr>
                    ))}</tbody>
                  </table>
                </div>
              </details>
            </>
          )}
        </section>
      ))}
      {LEVELS.length === 0 && null}
    </>
  );
}
