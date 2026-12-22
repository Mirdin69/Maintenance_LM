import { useMemo, useState, type FormEvent } from 'react';
import { api } from '@/lib/api';
import { useAct, useStore } from '@/state/store';
import { GROUP_CODES, LEVELS, levelOfGroup } from '@/lib/domain';
import { fmtDate } from '@/lib/dates';
import { parseBlocks, serializeBlocks, type PfmpBlock } from '@/lib/pfmpBlocks';
import { ConfirmButton, Empty } from '@/components/ui';

/** Dates de PFMP par niveau ou par groupe : elles remplissent le semainier et bloquent la pose de TP */
export default function PfmpAdmin() {
  const { settings } = useStore();
  const act = useAct();
  const blocks = useMemo(() => parseBlocks(settings.pfmp_blocks), [settings.pfmp_blocks]);
  const [scope, setScope] = useState<'level' | 'group'>('level');
  const [target, setTarget] = useState<string>(LEVELS[0]);
  const canY = scope === 'group' ? levelOfGroup(target) === 'Terminale' : target === 'Terminale';
  const save = (next: PfmpBlock[], ok: string) => act(() => api.upsert('settings', [{ key: 'pfmp_blocks', value: serializeBlocks([...next]) }], 'key'), { ok, tables: ['settings'] });
  const add = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const start = String(f.get('start')); const end = String(f.get('end') || start);
    if (!start || end < start) return void act(() => Promise.reject(new Error('La date de fin doit suivre la date de début.')));
    const target = String(f.get('target'));
    const terminale = scope === 'group' ? levelOfGroup(target) === 'Terminale' : target === 'Terminale';
    const y = f.get('y') === 'on' && terminale;
    await save([...blocks, { id: crypto.randomUUID(), scope, target, start, end, ...(y ? { parcoursY: true } : {}) }], y ? 'Période de PFMP en parcours Y ajoutée : des cours restent possibles.' : 'Période de PFMP ajoutée : le semainier est rempli.');
  };
  return (
    <section className="panel">
      <h2>Périodes de PFMP</h2>
      <p className="muted">Pendant ces dates, le semainier affiche « PFMP » pour les groupes concernés et n’accepte plus de TP (les copies de semaine les ignorent aussi). Les TP déjà posés restent enregistrés mais n’apparaissent plus et ne comptent plus dans la synthèse. Pour le suivi des entreprises et des élèves, voir Pédagogie, PFMP.</p>
      <form className="row" style={{ flexWrap: 'wrap', alignItems: 'flex-end' }} onSubmit={add}>
        <label className="f"><span className="lab">Concerne</span>
          <select className="in" value={scope} onChange={(e) => { const sc = e.target.value as 'level' | 'group'; setScope(sc); setTarget(sc === 'level' ? LEVELS[0] : GROUP_CODES[0]); }}><option value="level">Un niveau</option><option value="group">Un groupe</option></select></label>
        <label className="f"><span className="lab">{scope === 'level' ? 'Niveau' : 'Groupe'}</span>
          <select className="in" name="target" key={scope} value={target} onChange={(e) => setTarget(e.target.value)}>{(scope === 'level' ? LEVELS : GROUP_CODES).map((x) => <option key={x}>{x}</option>)}</select></label>
        <label className="f"><span className="lab">Du</span><input className="in" type="date" name="start" required /></label>
        <label className="f"><span className="lab">Au (inclus)</span><input className="in" type="date" name="end" /></label>
        {canY && <label className="row" title="Une partie de la classe est en PFMP : le semainier reste ouvert aux cours sur la plage"><input type="checkbox" name="y" /> Parcours Y (des cours restent possibles)</label>}
        <button className="btn" type="submit">Ajouter</button>
      </form>
      {blocks.length === 0 ? <Empty>Aucune période de PFMP.</Empty> : (
        <div className="scroll"><table className="tbl"><thead><tr><th>Concerne</th><th>Du</th><th>Au</th><th></th></tr></thead>
          <tbody>{[...blocks].sort((a, b) => a.start.localeCompare(b.start)).map((b) => (
            <tr key={b.id}><td><b>{b.target}</b> <span className="muted small">{b.scope === 'level' ? 'niveau' : 'groupe'}</span>{b.parcoursY && <span className="chip idle"> parcours Y</span>}</td><td>{fmtDate(b.start)}</td><td>{fmtDate(b.end)}</td>
              <td><ConfirmButton onConfirm={async () => { await save(blocks.filter((x) => x.id !== b.id), 'Période supprimée.'); }}>Supprimer</ConfirmButton></td></tr>
          ))}</tbody></table></div>
      )}
    </section>
  );
}
