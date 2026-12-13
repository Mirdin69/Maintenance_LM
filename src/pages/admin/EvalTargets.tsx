import { useState } from 'react';
import { api } from '@/lib/api';
import { useAct, useStore } from '@/state/store';
import { COMPETENCES, LEVELS } from '@/lib/domain';
import { parseTargets, serializeTargets } from '@/lib/synthese';

/** Nombre de fois qu'une compétence doit être travaillée dans l'année, par niveau */
export default function EvalTargets() {
  const { settings } = useStore();
  const act = useAct();
  const [t, setT] = useState(() => parseTargets(settings.eval_targets));
  const comps = Object.keys(COMPETENCES);
  const set = (l: (typeof LEVELS)[number], c: string, v: string) => setT((p) => ({ ...p, [l]: { ...p[l], [c]: Math.max(0, Math.min(99, Math.floor(Number(v)) || 0)) } }));
  const save = () => act(() => api.upsert('settings', [{ key: 'eval_targets', value: serializeTargets(t) }], 'key'), { ok: 'Objectifs enregistrés.', tables: ['settings'] });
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
      <div className="row"><button className="btn" onClick={save}>Enregistrer</button></div>
    </section>
  );
}
