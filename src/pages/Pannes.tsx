import { useMemo, useState, type FormEvent } from 'react';
import { api } from '@/lib/api';
import { useAct, useStore } from '@/state/store';
import { useAuth } from '@/state/auth';
import { SYSTEM_STATES, displayName } from '@/lib/domain';
import { fmtDateTime, iso } from '@/lib/dates';
import { isMyCell } from '@/lib/semainier';
import { courseChoices, courseColumns, courseKey, courseText, faultCourseKey, faultSpan, faultTimeline } from '@/lib/pannes';
import type { Fault, FaultEventKind } from '@/lib/types';
import { Chip, ConfirmButton, Empty, Field, PageHead, Seg } from '@/components/ui';

type Filter = 'open' | 'resolved' | 'all';
const EVENT_LABEL: Record<FaultEventKind, string> = { created: 'Panne déclarée', note: 'Remarque', resolved: 'Panne levée', reopened: 'Panne rouverte' };

/** Pannes pédagogiques : déclarées sur un système, liées à un cours, un enseignant et/ou un TP, suivies de la déclaration à la levée */
export default function Pannes() {
  const { data, systemById, tpById, profileById } = useStore();
  const { user, profile, isAdmin, canWrite } = useAuth();
  const act = useAct();
  const today = iso(new Date());
  const [filter, setFilter] = useState<Filter>('open');
  const [systemFilter, setSystemFilter] = useState('');
  const [formKey, setFormKey] = useState(0);
  const [tpId, setTpId] = useState('');
  const [teacherId, setTeacherId] = useState('');
  const [course, setCourse] = useState('');

  const who = (id: string | null) => (id && profileById.get(id) ? displayName(profileById.get(id)!) : 'un ancien compte');
  const systems = useMemo(() => [...data.systems].sort((a, b) => a.name.localeCompare(b.name, 'fr')), [data.systems]);
  const tps = useMemo(() => [...data.tps].sort((a, b) => `${a.code ?? ''} ${a.title}`.localeCompare(`${b.code ?? ''} ${b.title}`, 'fr', { numeric: true })), [data.tps]);
  const teachers = useMemo(() => data.profiles.filter((p) => p.active && p.role !== 'lecture').sort((a, b) => displayName(a).localeCompare(displayName(b), 'fr')), [data.profiles]);
  const cells = useMemo(() => courseChoices(data.planning_cells, today, (c) => isMyCell(c, c.tp_id ? tpById.get(c.tp_id) : undefined, profile)), [data.planning_cells, today, tpById, profile]);
  const cellText = (c: (typeof cells)[number]) => `${courseText({ course_day: c.day, course_group: c.group_code, course_part: c.part ?? 'J' })} · ${(c.tp_id && tpById.get(c.tp_id)?.title) || c.label || c.note || ''}`;

  const list = useMemo(() => data.faults
    .filter((f) => (filter === 'all' ? true : f.status === filter) && (!systemFilter || f.system_id === systemFilter))
    .sort((a, b) => (filter === 'resolved' ? (b.resolved_at ?? '').localeCompare(a.resolved_at ?? '') : b.created_at.localeCompare(a.created_at))),
  [data.faults, filter, systemFilter]);
  const openCount = data.faults.filter((f) => f.status === 'open').length;

  /** Choisir un cours renseigne le TP et l'enseignant du cours, sans empêcher de les modifier ensuite */
  const pickCourse = (key: string) => {
    setCourse(key);
    const c = cells.find((x) => courseKey(x) === key);
    if (!c) return;
    if (c.tp_id) setTpId(c.tp_id);
    const tp = c.tp_id ? tpById.get(c.tp_id) : undefined;
    const t = c.teacher_ids?.[0] ?? tp?.teacher_id ?? '';
    if (t) setTeacherId(t);
  };

  const declare = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const systemId = String(f.get('system_id'));
    const title = String(f.get('title')).trim();
    if (!systemId || title.length < 3) return;
    const sys = systemById.get(systemId);
    const stop = f.get('stop') === 'on' && sys?.state === 'service';
    const ok = await act(async () => {
      await api.insert('faults', [{ system_id: systemId, title, description: String(f.get('description')).trim() || null, tp_id: tpId || null, teacher_id: teacherId || null, ...courseColumns(course) }]);
      if (stop) await api.update('systems', { id: systemId }, { state: 'depannage' });
    }, { ok: 'Panne déclarée.', tables: ['faults', 'fault_events', 'systems'] });
    if (ok) { setFormKey((k) => k + 1); setTpId(''); setTeacherId(''); setCourse(''); setFilter('open'); }
  };

  const addNote = async (fault: Fault, e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = e.currentTarget;
    const text = String(new FormData(form).get('text')).trim();
    if (!text) return;
    if (await act(() => api.insert('fault_events', { fault_id: fault.id, kind: 'note', text }), { tables: ['fault_events'] })) form.reset();
  };

  const resolve = async (fault: Fault, e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const sys = systemById.get(fault.system_id);
    const others = data.faults.some((x) => x.id !== fault.id && x.system_id === fault.system_id && x.status === 'open');
    const back = f.get('back') === 'on' && !!sys && sys.state !== 'service' && !others;
    await act(async () => {
      await api.update('faults', { id: fault.id }, { status: 'resolved', resolution: String(f.get('resolution')).trim() || null });
      if (back) await api.update('systems', { id: fault.system_id }, { state: 'service' });
    }, { ok: 'Panne levée.', tables: ['faults', 'fault_events', 'systems'] });
  };

  return (
    <>
      <PageHead tab="pannes" title="Pannes pédagogiques" />
      {canWrite && (
        <section className="panel stack">
          <h2>Déclarer une panne</h2>
          <form className="form" key={formKey} onSubmit={(e) => void declare(e)}>
            <Field label="Système *"><select className="in" name="system_id" required defaultValue="">
              <option value="" disabled>Choisir un système</option>
              {systems.map((s) => <option key={s.id} value={s.id}>{s.name}{s.state !== 'service' ? ` (${SYSTEM_STATES[s.state].label})` : ''}</option>)}
            </select></Field>
            <Field label="Panne constatée *"><input className="in" name="title" required minLength={3} maxLength={120} placeholder="Variateur en défaut, câble sectionné…" /></Field>
            <Field label="Détails (symptômes, ce qui a été essayé)" wide><textarea className="in" name="description" rows={3} maxLength={2000} /></Field>
            <Field label="Cours concerné" wide>
              <select className="in" value={course} onChange={(e) => pickCourse(e.target.value)}>
                <option value="">Aucun cours précis</option>
                {cells.map((c) => <option key={courseKey(c)} value={courseKey(c)}>{cellText(c)}</option>)}
              </select>
            </Field>
            <Field label="TP"><select className="in" value={tpId} onChange={(e) => setTpId(e.target.value)}>
              <option value="">Aucun TP</option>
              {tps.map((t) => <option key={t.id} value={t.id}>{t.code ? `${t.code} – ` : ''}{t.title}</option>)}
            </select></Field>
            <Field label="Enseignant"><select className="in" value={teacherId} onChange={(e) => setTeacherId(e.target.value)}>
              <option value="">Aucun enseignant</option>
              {teachers.map((p) => <option key={p.id} value={p.id}>{displayName(p)}</option>)}
            </select></Field>
            <label className="row wide"><input type="checkbox" name="stop" defaultChecked /> Passer le système « En dépannage pédagogique » (s’il est en service)</label>
            <div className="actions"><button className="btn" type="submit">Déclarer la panne</button></div>
          </form>
        </section>
      )}

      <div className="tools">
        <Seg<Filter> label="Pannes affichées" value={filter} onChange={setFilter} items={[['open', `En cours (${openCount})`], ['resolved', 'Résolues'], ['all', 'Toutes']]} />
        <select className="in" aria-label="Filtrer par système" value={systemFilter} onChange={(e) => setSystemFilter(e.target.value)} style={{ width: 'auto' }}>
          <option value="">Tous les systèmes</option>
          {systems.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
        </select>
      </div>

      {list.length === 0 ? <Empty>{filter === 'open' ? 'Aucune panne en cours.' : 'Aucune panne dans cette liste.'}</Empty> : (
        <div className="stack">
          {list.map((f) => {
            const sys = systemById.get(f.system_id);
            const tp = f.tp_id ? tpById.get(f.tp_id) : undefined;
            const open = f.status === 'open';
            const timeline = faultTimeline(data.fault_events, f.id);
            const others = data.faults.some((x) => x.id !== f.id && x.system_id === f.system_id && x.status === 'open');
            const canBack = open && !!sys && sys.state !== 'service' && !others;
            const course = faultCourseKey(f) ? courseText(f) : '';
            return (
              <article key={f.id} className="panel stack fault">
                <div className="row between">
                  <h3 style={{ margin: 0 }}>{f.title}</h3>
                  <Chip tone={open ? 'warn' : 'ok'}>{open ? 'En cours' : 'Résolue'}</Chip>
                </div>
                <p className="small">
                  <b>{sys ? <a href={`#systeme/${sys.id}`}>{sys.name}</a> : 'Système supprimé'}</b>
                  {sys && <> <Chip tone={SYSTEM_STATES[sys.state].tone}>{SYSTEM_STATES[sys.state].label}</Chip></>}
                  {' · '}{open ? <>en cours depuis <b>{faultSpan(f)}</b></> : <>levée après <b>{faultSpan(f)}</b></>}
                </p>
                {(course || tp || f.teacher_id) && (
                  <p className="muted small">
                    {course && <>Cours : {course}</>}{course && (tp || f.teacher_id) ? ' · ' : ''}
                    {tp && <>TP : {tp.code ? `${tp.code} – ` : ''}{tp.title}</>}{tp && f.teacher_id ? ' · ' : ''}
                    {f.teacher_id && <>Enseignant : {who(f.teacher_id)}</>}
                  </p>
                )}
                {f.description && <p style={{ whiteSpace: 'pre-wrap' }}>{f.description}</p>}
                <ol className="timeline" aria-label={`Suivi de la panne « ${f.title} »`}>
                  {timeline.map((e) => (
                    <li key={e.id} className={`tl-${e.kind}`}>
                      <span className="tl-when">{fmtDateTime(e.created_at)}</span>
                      <b>{EVENT_LABEL[e.kind]}</b> <span className="muted">par {who(e.author_id)}</span>
                      {e.text && <div style={{ whiteSpace: 'pre-wrap' }}>{e.text}</div>}
                    </li>
                  ))}
                </ol>
                {canWrite && open && (
                  <>
                    <form className="row" onSubmit={(e) => void addNote(f, e)}>
                      <input className="in" name="text" aria-label={`Remarque sur « ${f.title} »`} placeholder="Ajouter une remarque au suivi" maxLength={2000} style={{ flex: 1, minWidth: 180 }} />
                      <button className="btn ghost sm" type="submit">Ajouter</button>
                    </form>
                    <form className="row" onSubmit={(e) => void resolve(f, e)}>
                      <input className="in" name="resolution" aria-label={`Résolution de « ${f.title} »`} placeholder="Ce qui a réglé la panne" maxLength={2000} style={{ flex: 1, minWidth: 180 }} />
                      {canBack && <label className="row"><input type="checkbox" name="back" defaultChecked={sys!.state === 'depannage'} /> Remettre le système en service</label>}
                      <button className="btn sm" type="submit">Lever la panne</button>
                    </form>
                  </>
                )}
                {!open && (
                  <div className="row">
                    {canWrite && <button type="button" className="btn ghost sm" onClick={() => void act(() => api.update('faults', { id: f.id }, { status: 'open' }), { ok: 'Panne rouverte.', tables: ['faults', 'fault_events'] })}>Rouvrir</button>}
                    {(isAdmin || (!!user && f.created_by === user.id)) && (
                      <ConfirmButton detail={`Supprimer la panne « ${f.title} » et son suivi ? Cette action est définitive.`} onConfirm={() => void act(() => api.remove('faults', { id: f.id }), { ok: 'Panne supprimée.', tables: ['faults', 'fault_events'] })}>Supprimer</ConfirmButton>
                    )}
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}
    </>
  );
}
