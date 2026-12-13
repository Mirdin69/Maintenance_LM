import { useState } from 'react';
import { api } from '@/lib/api';
import { useAuth } from '@/state/auth';
import { useAct, useStore } from '@/state/store';
import { COMPETENCES } from '@/lib/domain';
import { weekdaysFor, partsFor, periodOn } from '@/lib/calendar';
import { fmtShort, iso } from '@/lib/dates';
import { parseBlocks, pfmpOn } from '@/lib/pfmpBlocks';
import { CONFLICT_COLS, PART_LABEL, nextFreeCell, rowOfOp } from '@/lib/semainier';
import type { LevelSynthese } from '@/lib/synthese';
import type { Tp } from '@/lib/types';

/** Pour une compétence en manque : les TP du catalogue qui la travaillent, à poser dans la prochaine case libre d'un groupe */
export function Suggest({ level }: { level: LevelSynthese }) {
  const { data, settings, tpById } = useStore();
  const tps = [...tpById.values()].filter((t) => t.level === level.level && !t.parent_id);
  return (
    <details className="suggest">
      <summary>Que poser pour combler les manques ?</summary>
      {level.missing.map((m) => {
        const cands = tps.filter((t) => t.competences.includes(m.comp)).slice(0, 6);
        return (
          <div key={m.comp} className="stack">
            <p className="small"><b title={COMPETENCES[m.comp]}>{m.comp}</b> : {m.have}/{m.target} séances, il en manque {m.target - m.have}.</p>
            {cands.length === 0 ? <p className="muted small">Aucun TP du catalogue ne travaille {m.comp} à ce niveau : cochez-la sur un TP existant.</p>
              : cands.map((t) => <SuggestRow key={t.id} tp={t} level={level} comp={m.comp} settings={settings} cells={data.planning_cells} periods={data.calendar_periods} />)}
          </div>
        );
      })}
    </details>
  );
}

function SuggestRow({ tp, level, comp, settings, cells, periods }: { tp: Tp; level: LevelSynthese; comp: string; settings: Record<string, string>; cells: import('@/lib/types').PlanningCell[]; periods: import('@/lib/types').CalendarPeriod[] }) {
  const { canWrite } = useAuth();
  const act = useAct();
  const groups = level.groups;
  const weakest = [...groups].sort((a, b) => (level.byGroup[a]?.[comp] ?? 0) - (level.byGroup[b]?.[comp] ?? 0))[0] ?? '';
  const [group, setGroup] = useState(weakest);
  const blocks = parseBlocks(settings.pfmp_blocks);
  const today = iso(new Date());
  const to = settings.year_end || `${Number(today.slice(0, 4)) + 1}-07-07`;
  const slot = group ? nextFreeCell(group, cells, today, to, weekdaysFor(settings, level.level), partsFor(settings, level.level), (d) => !!periodOn(d, periods) || !!pfmpOn(d, group, blocks)) : null;
  const pose = () => {
    if (!slot) return;
    const row = rowOfOp({ day: slot.day, group, part: slot.part, seq: 1, value: `tp:${tp.id}` });
    void act(() => api.upsert('planning_cells', [row], CONFLICT_COLS), {
      ok: `${tp.code ?? tp.title} posé pour ${group} le ${fmtShort(slot.day)}.`, tables: ['planning_cells'],
      undo: () => api.remove('planning_cells', { day: slot.day, group_code: group, part: slot.part, seq: 1 }),
    });
  };
  return (
    <div className="row between suggest-row">
      <span><b>{tp.code ?? ''}</b> {tp.title}</span>
      <span className="row" style={{ gap: 6 }}>
        <select className="in" aria-label={`Groupe pour ${tp.code ?? tp.title}`} value={group} onChange={(e) => setGroup(e.target.value)}>{groups.map((g) => <option key={g}>{g}</option>)}</select>
        <button className="btn sm" disabled={!canWrite || !slot} onClick={pose} title={slot ? '' : 'Aucune case libre d’ici la fin de l’année'}>
          {slot ? `Poser le ${fmtShort(slot.day)}${slot.part !== 'J' ? ` (${PART_LABEL[slot.part].toLowerCase()})` : ''}` : 'Pas de case libre'}
        </button>
      </span>
    </div>
  );
}
