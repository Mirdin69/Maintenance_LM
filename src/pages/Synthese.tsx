import { useMemo } from 'react';
import { useStore } from '@/state/store';
import { CC_LABELS, COMPETENCES, CRITERIA, C_TO_CCFAMILY, ccFamilyLabel } from '@/lib/domain';
import { fmtDate, iso, schoolYearBounds, schoolYearOf } from '@/lib/dates';
import { STATE_LABEL, buildSynthese, buildTne, parseTargets, parseTneTargets, type LevelState } from '@/lib/synthese';
import { parseBlocks, pfmpOn } from '@/lib/pfmpBlocks';
import { Empty, PageHead } from '@/components/ui';
import { Suggest } from '@/components/SynthesisSuggest';

export const STATE_TONE: Record<LevelState, string> = { none: 'idle', bad: 'bad', warn: 'warn', ok: 'ok' };

export function useSynthese() {
  const { data, settings, tpById } = useStore();
  const b0 = schoolYearBounds(schoolYearOf(new Date()));
  const from = settings.year_start || b0.from;
  const to = settings.year_end || b0.to;
  const targets = useMemo(() => parseTargets(settings.eval_targets), [settings.eval_targets]);
  const tneTargets = useMemo(() => parseTneTargets(settings.tne_targets), [settings.tne_targets]);
  const blocks = useMemo(() => parseBlocks(settings.pfmp_blocks), [settings.pfmp_blocks]);
  const cells = useMemo(() => data.planning_cells.filter((c) => !pfmpOn(c.day, c.group_code, blocks)), [data.planning_cells, blocks]);
  const today = iso(new Date());
  const levels = useMemo(() => buildSynthese(cells, tpById, targets, from, to, today), [cells, tpById, targets, from, to, today]);
  const tne = useMemo(() => buildTne(cells, tpById, tneTargets, from, to), [cells, tpById, tneTargets, from, to]);
  return { levels, tne, targets, tneTargets, from, to };
}

const toneOf = (n: number, t: number) => (!t ? '' : n < t ? 'bad' : n === t ? 'warn' : 'ok');

/** Synthèse automatique des compétences travaillées, d'après les TP posés au semainier */
export default function Synthese() {
  const { levels, tne, targets, tneTargets, from, to } = useSynthese();
  const comps = Object.keys(COMPETENCES);
  const maxCrit = Math.max(...Object.values(CRITERIA).map((l) => l.length));
  const fams = Object.values(C_TO_CCFAMILY);
  const head = (c: string, seconde: boolean) => {
    const fam = C_TO_CCFAMILY[c];
    return <th key={c} className="num" title={`${c} : ${COMPETENCES[c]}${seconde && fam ? `\nTNE ${fam} : ${ccFamilyLabel(fam)}` : ''}`}>{c}{seconde && fam && <span className="muted small"><br />{fam}</span>}</th>;
  };
  return (
    <>
      <PageHead tab="synthese" title="Synthèse des compétences" />
      <p className="muted">Calculée automatiquement à partir des TP et des séances bilan posés au semainier du {fmtDate(from)} au {fmtDate(to)}. Pour chaque niveau, on retient la classe la moins servie : chaque classe doit atteindre l’objectif (Administration, Objectifs d’évaluation).</p>
      {levels.map((l) => (
        <section key={l.level} className="panel" aria-label={l.level}>
          <div className="row between">
            <h2>{l.level}{l.level === 'Seconde' && <span className="muted small"> · MELEC et compétences TNE associées</span>}</h2>
            <span className={`chip ${STATE_TONE[l.state]}`}>{STATE_LABEL[l.state]}{l.state === 'bad' && <> : {l.missing.map((m, i) => <span key={m.comp} title={`${m.comp} : ${COMPETENCES[m.comp]} (${m.have}/${m.target})`}>{i > 0 && ', '}{m.comp}</span>)}</>}</span>
          </div>
          {l.groups.length === 0 ? <Empty>Aucun TP ni bilan posé au semainier pour ce niveau.</Empty> : (
            <>
              <p className="muted small">Groupes pris en compte : {l.groups.join(', ')}.</p>
              <div className="scroll">
                <table className="tbl">
                  <thead><tr><th></th>{comps.map((c) => head(c, l.level === 'Seconde'))}</tr></thead>
                  <tbody>
                    <tr><td><b>Objectif</b></td>{comps.map((c) => <td key={c} className="num">{targets[l.level][c] || '—'}</td>)}</tr>
                    <tr><td><b>Séances posées</b></td>{comps.map((c) => { const t = toneOf(l.comps[c], targets[l.level][c] ?? 0); return <td key={c} className="num"><span className={t ? `chip ${t}` : ''}>{l.comps[c]}</span></td>; })}</tr>
                    <tr className="muted"><td>déjà passées</td>{comps.map((c) => <td key={c} className="num">{l.done[c]}</td>)}</tr>
                    <tr className="muted"><td>dont bilans</td>{comps.map((c) => <td key={c} className="num">{l.bilan[c] || '·'}</td>)}</tr>
                    {l.groups.length > 1 && l.groups.map((g) => <tr key={g} className="muted"><td>{g}</td>{comps.map((c) => <td key={c} className="num">{l.byGroup[g][c]}</td>)}</tr>)}
                  </tbody>
                </table>
              </div>
              {l.never.length > 0 && (
                <p className="small"><b>Critères jamais travaillés</b> (compétences avec objectif) : {l.never.map((code, i) => <span key={code} title={`${code} : ${CRITERIA[code.split('-')[0]][Number(code.split('-')[1]) - 1]}`}>{i > 0 && ', '}{code}</span>)}.</p>
              )}
              {l.missing.length > 0 && <Suggest level={l} />}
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
      <section className="panel" aria-label="TNE">
        <div className="row between">
          <h2>Seconde TNE <span className="muted small">· compétences communes de la famille de métiers</span></h2>
          <span className={`chip ${STATE_TONE[tne.state]}`}>{STATE_LABEL[tne.state]}{tne.state === 'bad' && <> : {tne.missing.map((m, i) => <span key={m.fam} title={`${m.fam} : ${ccFamilyLabel(m.fam)} (${m.have}/${m.target})`}>{i > 0 && ', '}{m.fam}</span>)}</>}</span>
        </div>
        {tne.groups.length === 0 ? <Empty>Aucun TP ni bilan de Seconde au semainier.</Empty> : (
          <>
            <p className="muted small">Une compétence MELEC cochée sur un TP compte pour sa famille TNE associée (C1 ↔ CC1, C6 ↔ CC5…). Les élèves voient le MELEC puis le CIEL au cours de l’année : cette synthèse est indépendante de celle du MELEC.</p>
            <div className="scroll">
              <table className="tbl">
                <thead><tr><th></th>{fams.map((f) => <th key={f} className="num" title={`${f} : ${ccFamilyLabel(f)}`}>{f}</th>)}</tr></thead>
                <tbody>
                  <tr><td><b>Objectif</b></td>{fams.map((f) => <td key={f} className="num">{tneTargets[f] || '—'}</td>)}</tr>
                  <tr><td><b>Séances</b></td>{fams.map((f) => { const t = toneOf(tne.fam[f], tneTargets[f] ?? 0); return <td key={f} className="num"><span className={t ? `chip ${t}` : ''}>{tne.fam[f]}</span></td>; })}</tr>
                </tbody>
              </table>
            </div>
            <details>
              <summary>Détail par compétence commune (CC11 à CC92)</summary>
              <div className="scroll">
                <table className="tbl">
                  <thead><tr><th>Compétence commune</th><th className="num">Séances</th></tr></thead>
                  <tbody>{Object.keys(CC_LABELS).map((x) => <tr key={x}><td><b>{x}</b> {CC_LABELS[x]}</td><td className="num">{tne.items[x]}</td></tr>)}</tbody>
                </table>
              </div>
            </details>
          </>
        )}
      </section>
    </>
  );
}
