import { useState } from 'react';
import { api } from '@/lib/api';
import { useAct, useStore } from '@/state/store';
import { COMPETENCES, C_TO_CCFAMILY, LEVELS, ccFamilyLabel } from '@/lib/domain';
import { parseTargets, parseTneTargets, serializeTargets, serializeTneTargets } from '@/lib/synthese';

/** Nombre de fois qu'une compétence doit être travaillée dans l'année, par niveau */
export default function EvalTargets() {
  const { settings } = useStore();
  const act = useAct();
  const [t, setT] = useState(() => parseTargets(settings.eval_targets));
  const [tne, setTne] = useState(() => parseTneTargets(settings.tne_targets));
  const fams = Object.values(C_TO_CCFAMILY);
  const comps = Object.keys(COMPETENCES);
  const set = (l: (typeof LEVELS)[number], c: string, v: string) => setT((p) => ({ ...p, [l]: { ...p[l], [c]: Math.max(0, Math.min(99, Math.floor(Number(v)) || 0)) } }));
  const save = () => act(() => api.upsert('settings', [{ key: 'eval_targets', value: serializeTargets(t) }, { key: 'tne_targets', value: serializeTneTargets(tne) }], 'key'), { ok: 'Objectifs enregistrés.', tables: ['settings'] });
  return (
    <section className="panel">
      <h2>Objectifs d’évaluation des compétences</h2>
      <p className="muted">Indiquez, pour chaque niveau, combien de séances du semainier doivent travailler chaque compétence sur l’année (0 = pas d’objectif). La synthèse et l’accueil comparent le semainier à ces objectifs, classe par classe.</p>
      <div className="scroll">
        <table className="tbl">
          <thead><tr><th>Niveau</th>{comps.map((c) => <th key={c} className="num" title={COMPETENCES[c]}>{c}</th>)}</tr></thead>
          <tbody>
            {LEVELS.map((l) => (
              <tr key={l}>
                <td><b>{l}</b></td>
                {comps.map((c) => (
                  <td key={c} className="num"><input className="in" style={{ width: 54 }} type="number" min={0} max={99} aria-label={`${l}, ${c}`} value={t[l][c] ?? 0} onChange={(e) => set(l, c, e.target.value)} /></td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <h3>Seconde TNE : compétences communes</h3>
      <p className="muted small">Objectif par famille de compétences communes de la famille de métiers (CC1 à CC9). Une compétence MELEC cochée sur un TP de Seconde compte pour sa famille associée (C1 ↔ CC1, C6 ↔ CC5…).</p>
      <div className="scroll">
        <table className="tbl">
          <thead><tr><th></th>{fams.map((f) => <th key={f} className="num" title={`${f} : ${ccFamilyLabel(f)}`}>{f}</th>)}</tr></thead>
          <tbody><tr><td><b>Seconde</b></td>{fams.map((f) => (
            <td key={f} className="num"><input className="in" style={{ width: 54 }} type="number" min={0} max={99} aria-label={`TNE, ${f}`} value={tne[f] ?? 0} onChange={(e) => setTne((p) => ({ ...p, [f]: Math.max(0, Math.min(99, Math.floor(Number(e.target.value)) || 0)) }))} /></td>
          ))}</tr></tbody>
        </table>
      </div>
      <div className="row"><button className="btn" onClick={save}>Enregistrer</button></div>
    </section>
  );
}
