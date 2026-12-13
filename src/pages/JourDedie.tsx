import { useMemo } from 'react';
import { api } from '@/lib/api';
import { useAct, useStore } from '@/state/store';
import { useAuth } from '@/state/auth';
import { usePersisted } from '@/hooks/usePersisted';
import { addDays, fmtDate, iso, mondayOf, minToHM, parseISO, toMin } from '@/lib/dates';
import { periodOn } from '@/lib/calendar';
import { DAY_CFG, COMMON_LABEL, DAY_LABELS, capErrors, dayRows } from '@/lib/jour';
import { SPECIAL_LABELS, cellPatch, isMyCell } from '@/lib/semainier';
import { carouselGrid, emptyStation, firstFromSemainier, gridConflicts, type Grid, type Station } from '@/lib/lundi';
import { domainClass, domainLabel } from '@/lib/domain';
import type { Level, Part, Session, Tp } from '@/lib/types';
import { Seg } from '@/components/ui';

type Mode = 'carrousel' | 'bloc' | 'construire';
const MODES: readonly Mode[] = ['carrousel', 'bloc', 'construire'];
const SIDE: readonly Exclude<Part, 'J'>[] = ['M', 'A'];

const valueOf = (s: Session): string => (s.tp_id ? `tp:${s.tp_id}` : s.label ? `lab:${s.label}` : '');

/** Planning du jour dédié au niveau (lundi Seconde, mardi Première, mercredi Terminale), plage par plage : un enseignant et une salle par groupe, en carrousel ou à construire à la main */
export function JourDedie({ onlyMine, groups, tps, level, canWrite }: { onlyMine: boolean; groups: string[]; tps: Tp[]; level: Level; canWrite: boolean }) {
  const { data, who, settings } = useStore();
  const act = useAct();
  const { profile } = useAuth();
  const cfg = DAY_CFG[level];
  const dn = cfg.name.toLowerCase();
  const [modePref, setMode] = usePersisted<Mode>('jour-mode', 'carrousel', MODES);
  const allowed: Mode[] = level === 'Seconde' ? ['carrousel', 'construire'] : level === 'Première' ? ['carrousel', 'bloc', 'construire'] : ['construire'];
  const mode: Mode = allowed.includes(modePref) ? modePref : allowed[0];
  const follows = mode === 'carrousel' || mode === 'bloc'; // la première séance décide des suivantes
  const [partPref, setPart] = usePersisted<Exclude<Part, 'J'>>('jour-part', 'M', SIDE);
  const part: Exclude<Part, 'J'> = cfg.parts.includes(partPref) ? partPref : cfg.parts[0];
  const [date, setDate] = usePersisted<string>('jour-date', iso(mondayOf(new Date())));
  const week = iso(mondayOf(parseISO(date)));
  const monday = iso(addDays(parseISO(week), cfg.dow - 1)); // date du jour dédié (le nom de la variable est historique)
  const periods = useMemo(() => dayRows(level, part), [level, part, settings.schedule]); // eslint-disable-line react-hooks/exhaustive-deps
  const [commonPref, setCommonPref] = usePersisted<'oui' | 'non'>('jour-commun', 'non', ['oui', 'non']);
  const rooms = data.rooms.filter((r) => r.active);
  const teachers = data.profiles.filter((p) => p.active);
  const off = periodOn(monday, data.calendar_periods);

  // Séances déjà enregistrées pour ce lundi, ce niveau et cette demi-journée (hors créneaux récurrents)
  const existing = useMemo(
    () => data.sessions.filter((s) => s.session_date === monday && !s.slot_id && s.status !== 'cancelled' && s.group_code && groups.includes(s.group_code)
      && periods.some((p) => toMin(s.start_time) === p.start)),
    [data.sessions, monday, groups, periods],
  );
  const stored: Grid = periods.map((p) => groups.map((g) => {
    const s = existing.find((x) => x.group_code === g && toMin(x.start_time) === p.start);
    return s ? { teacherId: s.teacher_id, teacherLabel: s.teacher_label, roomId: s.room_id, value: valueOf(s) } : null;
  }));
  // Tant que rien n'est enregistré, on propose un carrousel de base d'après le semainier de l'année
  const cellsByKey = useMemo(() => new Map(data.planning_cells.filter((c) => (c.seq ?? 1) === 1).map((c) => [`${c.day}|${c.group_code}|${c.part ?? 'J'}`, c])), [data.planning_cells]);
  const tpById = useMemo(() => new Map(data.tps.map((t) => [t.id, t])), [data.tps]);
  const proposal: Grid = useMemo(
    () => carouselGrid(firstFromSemainier(groups, monday, part, cellsByKey, tpById), periods.length),
    [groups, monday, part, cellsByKey, tpById, periods.length],
  );
  const storedCommon = cfg.common && stored.length > 0 && stored[0].some((s) => !!s) && stored[0].every((s) => !s || s.value === `lab:${COMMON_LABEL}`);
  const common = cfg.common && (existing.length ? storedCommon : commonPref === 'oui');
  const off1 = common ? 1 : 0; // la rotation commence après l'heure commune
  /** Applique la rotation aux séances suivantes la première (hors heure commune) */
  const spread = (first: Array<Station | null>): Grid => (mode === 'bloc' ? Array.from({ length: periods.length - off1 }, () => [...first]) : carouselGrid(first, periods.length - off1));
  const rotate = (g: Grid): Grid => [...g.slice(0, off1), ...spread(g[off1] ?? [])];
  const withCommon = (g: Grid): Grid => g.map((r, b) => (b === 0 && common ? groups.map((_, gi) => ({ teacherId: r[gi]?.teacherId ?? null, teacherLabel: r[gi]?.teacherLabel ?? null, roomId: r[gi]?.roomId ?? null, value: `lab:${COMMON_LABEL}` })) : r));
  const isProposal = !existing.length && proposal.some((r) => r.some((s) => !emptyStation(s)));
  const grid: Grid = isProposal ? (common || mode === 'bloc' ? withCommon([...(common ? [[]] : []), ...spread(proposal[0] ?? [])]) : proposal) : stored;

  const commit = (next: Grid, ok: string) => {
    const replaced = new Set(existing.map((s) => s.id));
    const conflicts = gridConflicts({ date: monday, groups, periods, grid: next }, data.timetable_slots, data.sessions, data.rooms, replaced);
    const before = existing;
    let created: string[] = [];
    const rows = next.flatMap((row, b) => row.map((st, g) => (emptyStation(st) ? null : {
      session_date: monday, start_time: minToHM(periods[b].start), end_time: minToHM(periods[b].end), group_code: groups[g],
      room_id: st!.roomId, teacher_id: st!.teacherId, teacher_label: st!.teacherLabel ?? null, ...cellPatch(st!.value), note: null, status: 'planned',
    }))).filter((r): r is NonNullable<typeof r> => !!r);
    return act(async () => {
      const caps = capErrors(cfg, next, periods);
      if (caps.length) throw new Error(caps.join(' '));
      if (conflicts.length) throw new Error(conflicts.slice(0, 3).join(' '));
      if (replaced.size) await api.remove('sessions', { id: [...replaced] });
      if (rows.length) created = (await api.insert<Session>('sessions', rows)).map((s) => s.id);
    }, {
      ok, tables: ['sessions'],
      undo: async () => {
        if (created.length) await api.remove('sessions', { id: created });
        if (before.length) await api.insert('sessions', before.map(({ id: _i, created_at: _c, created_by: _b, ...r }) => r));
      },
    });
  };

  const setCell = (b: number, g: number, patch: Partial<Station>) => {
    const next: Grid = grid.map((r) => [...r]);
    const cur = next[b][g] ?? { teacherId: null, roomId: null, value: '' };
    next[b][g] = { ...cur, ...patch };
    if (follows && b === off1) return commit(rotate(next), mode === 'bloc' ? 'Séance enregistrée, reconduite sur toutes les plages.' : 'Première séance enregistrée, rotation appliquée aux suivantes.');
    if (common && b === 0 && patch.value !== undefined) return commit(withCommon(next), 'Séance enregistrée.');
    return commit(next, 'Séance enregistrée.');
  };
  const reapply = () => commit(rotate(grid), 'Rotation appliquée aux séances suivantes.');
  const clear = () => commit(grid.map((r) => r.map(() => null)), `Planning du ${dn} effacé.`);
  /** Active ou retire l'heure de technologie commune aux groupes en première plage */
  const toggleCommon = (on: boolean) => {
    setCommonPref(on ? 'oui' : 'non');
    let next: Grid = grid.map((r) => [...r]);
    if (on) {
      // la première plage devient la technologie commune ; la rotation reprend à la plage suivante
      if (!existing.length && follows) next = [next[0], ...spread(next[0])];
      const row0 = next[0].map((s) => ({ teacherId: s?.teacherId ?? null, teacherLabel: s?.teacherLabel ?? null, roomId: s?.roomId ?? null, value: `lab:${COMMON_LABEL}` }));
      next[0] = groups.map((_, gi) => row0[gi] ?? { teacherId: null, roomId: null, value: `lab:${COMMON_LABEL}` });
      return commit(next, 'Heure de technologie commune enregistrée.');
    }
    next[0] = next[0].map((s) => (s && s.value === `lab:${COMMON_LABEL}` ? { ...s, value: '' } : s));
    return commit(next, 'Heure de technologie commune retirée.');
  };
  /** Détail d'une case, comme la vue Semaine : domaine, enseignant, salle, TP ou activité, objectif, compétences */
  const detail = (st: Station | null) => {
    if (!st || emptyStation(st)) return null;
    const tp = st.value.startsWith('tp:') ? data.tps.find((t) => t.id === st.value.slice(3)) : undefined;
    const teacher = st.teacherId ? who(st.teacherId) : st.teacherLabel ?? (tp ? (tp.teacher_id ? who(tp.teacher_id) : tp.teacher_label ?? '') : '');
    const room = st.roomId ? data.rooms.find((r) => r.id === st.roomId)?.name ?? '' : '';
    return (
      <dl className="lundi-detail">
        {tp && <div><dt>Domaine</dt><dd><b>{domainLabel(tp.domain)}</b></dd></div>}
        {teacher && <div><dt>Enseignant</dt><dd>{teacher}</dd></div>}
        {room && <div><dt>Salle</dt><dd>{room}</dd></div>}
        {(tp || st.value) && <div><dt>{tp ? 'TP' : 'Activité'}</dt><dd><b>{tp ? tp.title : st.value.slice(4)}</b></dd></div>}
        {tp?.objective && <div><dt>Objectif</dt><dd>{tp.objective}</dd></div>}
        {tp && tp.competences.length > 0 && <div><dt>Compétences</dt><dd>{tp.competences.join(' · ')}{(tp.criteria ?? []).length > 0 && <span className="muted small"> — critères : {(tp.criteria ?? []).join(', ')}</span>}</dd></div>}
      </dl>
    );
  };
  const tone = (st: Station | null) => {
    const tp = st?.value.startsWith('tp:') ? data.tps.find((t) => t.id === st.value.slice(3)) : undefined;
    return tp ? `cc dom ${domainClass(tp.domain)}` : '';
  };
  /** Case d'un autre enseignant, masquée quand « Mes TP uniquement » est cochée */
  const hidden = (st: Station | null) => {
    if (!onlyMine || !st || emptyStation(st) || (!st.teacherId && !st.teacherLabel && !st.value.startsWith('tp:'))) return false;
    const tp = st.value.startsWith('tp:') ? data.tps.find((t) => t.id === st.value.slice(3)) : undefined;
    return !isMyCell({ teacher_ids: st.teacherId ? [st.teacherId] : [], teacher_labels: st.teacherLabel ? [st.teacherLabel] : [] }, tp, profile);
  };
  const editable = (b: number) => canWrite && (mode === 'construire' || b <= off1);

  return (
    <section className="panel stack lundi" aria-label={`Planning du ${dn}`}>
      <div className="tools no-print">
        <button type="button" className="btn ghost sm" aria-label={`${cfg.name} précédent`} onClick={() => setDate(iso(addDays(parseISO(week), -7)))}>‹</button>
        <label className="row">{cfg.name} <input className="in" type="date" value={monday} onChange={(e) => e.target.value && setDate(iso(mondayOf(parseISO(e.target.value))))} /></label>
        <button type="button" className="btn ghost sm" aria-label={`${cfg.name} suivant`} onClick={() => setDate(iso(addDays(parseISO(week), 7)))}>›</button>
        {cfg.parts.length > 1 && <Seg<Exclude<Part, 'J'>> label="Partie de la journée" value={part} onChange={setPart} items={[['M', 'Matin'], ['A', 'Après-midi']]} />}
        {allowed.length > 1 && <Seg<Mode> label="Mode" value={mode} onChange={setMode} items={allowed.map((m) => [m, m === 'carrousel' ? 'Carrousel' : m === 'bloc' ? `Bloc de ${periods.length - off1} h, 1 enseignant` : 'À construire'] as [Mode, string])} />}
        {cfg.common && canWrite && <label className="row"><input type="checkbox" checked={common} onChange={(e) => toggleCommon(e.target.checked)} /> 1re heure : {COMMON_LABEL} (commune aux groupes)</label>}
      </div>
      <p className="muted small no-print">
        {level === 'Terminale'
          ? 'Terminale, le mercredi : deux plages de 2 h. 7h45 – 9h35 pour 2 groupes avec 2 enseignants, 9h50 – 11h40 pour 1 groupe. Chaque plage se règle indépendamment.'
          : mode === 'bloc'
          ? `Bloc : chaque groupe garde le même enseignant, la même salle et la même activité sur ${periods.length - off1} h${common ? ', après 1 h de technologie commune' : ''}. Renseignez la première plage, les suivantes la reprennent.`
          : mode === 'carrousel'
          ? `Carrousel : renseignez la première séance${common ? ' après l’heure de technologie' : ''} (quel enseignant, quelle salle, avec quel groupe). Les séances suivantes tournent automatiquement entre les groupes.`
          : 'À construire : chaque séance se règle indépendamment, heure par heure. Les cases vides ne créent rien.'}
      </p>
      <h2 className="print-only-title">{level} · {dn} {fmtDate(monday)}</h2>
      {isProposal && (
        <div className="notice no-print" role="status">
          <span>Proposition d’après le semainier de l’année (non enregistrée) : la première séance reprend les cours prévus ce {dn}, les suivantes tournent entre les groupes.</span>
          {canWrite && <button type="button" className="btn sm" onClick={() => void commit(grid, 'Proposition enregistrée.')}>Enregistrer cette proposition</button>}
        </div>
      )}
      {off && <div className="notice" role="status"><span>Ce {dn} est en période « {off.label} » : pas de cours prévu.</span></div>}
      <div className="scroll no-print">
        <table className="tbl lundi-grid" aria-label={`Planning du ${dn} ${fmtDate(monday)}`}>
          <thead><tr><th>Horaire</th>{groups.map((g) => <th key={g}>{g}</th>)}</tr></thead>
          <tbody>
            {periods.map((p, b) => (
              <tr key={p.start}>
                <th scope="row">{minToHM(p.start)} – {minToHM(p.end)}</th>
                {groups.map((g, gi) => {
                  const st = grid[b][gi];
                  const where = `${g}, ${minToHM(p.start)}`;
                  if (hidden(st)) return <td key={g} className="dim" title="Case d’un autre enseignant (décochez « Mes TP uniquement » pour la voir)">·</td>;
                  if (!editable(b)) return <td key={g} className={`${tone(st)} ${b > off1 && follows && !tone(st) ? 'derived' : ''}`}>{detail(st)}</td>;
                  return (
                    <td key={g} className={tone(st)}>
                      <select className="in" aria-label={`Enseignant, ${where}`} value={st?.teacherId ?? ''} onChange={(e) => void setCell(b, gi, { teacherId: e.target.value || null })}>
                        <option value="">Enseignant…</option>
                        {teachers.map((t) => <option key={t.id} value={t.id}>{who(t.id)}</option>)}
                      </select>
                      <select className="in" aria-label={`Salle, ${where}`} value={st?.roomId ?? ''} onChange={(e) => void setCell(b, gi, { roomId: e.target.value || null })}>
                        <option value="">Salle…</option>
                        {rooms.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
                      </select>
                      <select className="in" aria-label={`Activité, ${where}`} value={st?.value ?? ''} onChange={(e) => void setCell(b, gi, { value: e.target.value })}>
                        <option value="">Activité…</option>
                        <optgroup label="TP">{tps.map((t) => <option key={t.id} value={`tp:${t.id}`}>{t.code ?? t.title}</option>)}</optgroup>
                        <optgroup label="Autres">{[...DAY_LABELS, ...SPECIAL_LABELS, 'À construire', ...(st?.value.startsWith('lab:') ? [st.value.slice(4)] : [])].filter((l, i, arr) => arr.indexOf(l) === i).map((l) => <option key={l} value={`lab:${l}`}>{l}</option>)}</optgroup>
                      </select>
                      {detail(st)}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <table className="tbl lundi-print only-print" aria-hidden="true">
        <thead><tr><th>Horaire</th>{groups.map((g) => <th key={g}>{g}</th>)}</tr></thead>
        <tbody>
          {periods.map((p, b) => (
            <tr key={p.start}>
              <th scope="row">{minToHM(p.start)} – {minToHM(p.end)}</th>
              {groups.map((g, gi) => {
                const st = hidden(grid[b][gi]) ? null : grid[b][gi];
                return <td key={g} className={tone(st)}>{detail(st)}</td>;
              })}
            </tr>
          ))}
        </tbody>
      </table>
      <div className="actions no-print">
        <button type="button" className="btn" onClick={() => window.print()}>Imprimer le planning du {dn}</button>
      </div>
      {canWrite && (
        <div className="actions no-print">
          {follows && <button type="button" className="btn" onClick={() => void reapply()}>{mode === 'bloc' ? 'Reconduire la première plage' : 'Réappliquer la rotation'}</button>}
          <button type="button" className="btn ghost" disabled={!existing.length} onClick={() => void clear()}>Effacer ce planning</button>
        </div>
      )}
    </section>
  );
}
