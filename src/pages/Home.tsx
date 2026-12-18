import { FaultButton } from '@/components/ReportFault';
import { Fragment, useEffect, useMemo, useState, type ReactNode } from 'react';
import { usePersisted } from '@/hooks/usePersisted';
import { HomeLayout, moveBlock, parseLayout, serializeLayout, toggleBlock } from '@/lib/homeLayout';
import { TpNotesDialog } from '@/components/TpNotes';
import { useStore } from '@/state/store';
import { useAuth } from '@/state/auth';
import { useNotes } from '@/components/Notifications';
import { buildWarnings, isMyCell } from '@/lib/semainier';
import { buildOccurrences } from '@/lib/occupancy';
import { addDays, fmtDate, fmtShort, iso, mondayOf, minToHM } from '@/lib/dates';
import { COMPETENCES, PRIORITIES, ccFamilyLabel, MAINT_STATUS, PURCHASE_STATUS, SYSTEM_STATES, eur } from '@/lib/domain';
import { Chip, Empty, PageHead } from '@/components/ui';
import { parseBlocks, pfmpOn } from '@/lib/pfmpBlocks';
import { STATE_TONE, useSynthese } from './Synthese';
import { STATE_LABEL } from '@/lib/synthese';

export default function Home({ go }: { go: (tab: string) => void }) {
  const syn = useSynthese();
  const { data, settings, roomById, systemById, tpById, who } = useStore();
  const today = iso(new Date());
  const { profile, canWrite, isAdmin } = useAuth();
  const notes = useNotes();
  const mineToday = data.planning_cells
    .filter((c) => c.day === today && c.tp_id && !pfmpOn(c.day, c.group_code, parseBlocks(settings.pfmp_blocks)) && isMyCell(c, tpById.get(c.tp_id), profile))
    .sort((a, b) => a.group_code.localeCompare(b.group_code));
  const warnings = buildWarnings(data.planning_cells, tpById, systemById);
  const myMaint = data.maintenance.filter((m) => m.created_by === profile?.id && m.status !== 'done');
  const myBuys = data.purchases.filter((p) => p.requested_by === profile?.id && p.status === 'req');
  const monday = mondayOf(new Date());
  const weekFrom = iso(monday);
  const weekTo = iso(addDays(monday, 6));

  const { week, todayOccs } = useMemo(() => {
    const w = buildOccurrences(data.timetable_slots, data.sessions, weekFrom, weekTo);
    return { week: w.occs, todayOccs: w.occs.filter((o) => o.date === today) };
  }, [data.timetable_slots, data.sessions, weekFrom, weekTo, today]);

  const pfmpBlocks = parseBlocks(settings.pfmp_blocks);
  const myWeek = data.planning_cells
    .filter((c) => c.day >= weekFrom && c.day <= weekTo && c.tp_id && !pfmpOn(c.day, c.group_code, pfmpBlocks) && isMyCell(c, tpById.get(c.tp_id), profile))
    .sort((a, b) => a.day.localeCompare(b.day) || (a.part ?? 'J').localeCompare(b.part ?? 'J') || a.group_code.localeCompare(b.group_code));
  const myWeekProblems = [...new Set(myWeek.flatMap((c) => tpById.get(c.tp_id!)?.system_ids ?? []))].map((id) => systemById.get(id)).filter((s) => s && s.state !== 'service');
  const down = data.systems.filter((s) => s.state !== 'service');
  const openM = data.maintenance
    .filter((m) => m.status !== 'done')
    .sort((a, b) => PRIORITIES[b.priority].rank - PRIORITIES[a.priority].rank || (a.due_date ?? '9').localeCompare(b.due_date ?? '9'));
  const urgent = openM.filter((m) => m.priority === 'u').length;
  const toValidate = data.purchases.filter((p) => p.status === 'req');
  const toValidateTotal = toValidate.reduce((a, p) => a + p.qty * Number(p.unit_price), 0);
  const activeRooms = data.rooms.filter((r) => r.active);
  const busyToday = new Set(todayOccs.map((o) => o.roomId).filter(Boolean)).size;
  const recent = data.purchases.filter((p) => ['req', 'ok', 'ord'].includes(p.status)).slice(0, 6);

  const blocks: Array<{ id: string; label: string; show: boolean; cols: boolean; node: ReactNode }> = [
    { id: 'competences', label: 'Compétences à évaluer', show: true, cols: false, node: (
      <section className="panel" aria-label="Évaluation des compétences">
        <div className="row between"><h2>Compétences à évaluer</h2><button className="btn ghost sm" onClick={() => go('synthese')}>Voir la synthèse</button></div>
        <div className="row" style={{ gap: 10, flexWrap: 'wrap' }}>
          {syn.levels.map((l) => (
            <span key={l.level} className={`bubble ${STATE_TONE[l.state]}`} title={l.state === 'bad' ? l.missing.map((m) => `${m.comp} ${COMPETENCES[m.comp]} : ${m.have}/${m.target} séances`).join('\n') : STATE_LABEL[l.state]}>
              <b>{l.level}</b> · {l.state === 'bad' ? <>manque {l.missing.map((m, i) => <span key={m.comp} title={`${m.comp} : ${COMPETENCES[m.comp]} (${m.have}/${m.target})`}>{i > 0 && ', '}{m.comp}</span>)}</> : STATE_LABEL[l.state]}
            </span>
          ))}
          <span className={`bubble ${STATE_TONE[syn.tne.state]}`} title={syn.tne.state === 'bad' ? syn.tne.missing.map((m) => `${m.fam} ${ccFamilyLabel(m.fam)} : ${m.have}/${m.target} séances`).join('\n') : STATE_LABEL[syn.tne.state]}>
            <b>Seconde TNE</b> · {syn.tne.state === 'bad' ? <>manque {syn.tne.missing.map((m, i) => <span key={m.fam}>{i > 0 && ', '}{m.fam}</span>)}</> : STATE_LABEL[syn.tne.state]}
          </span>
        </div>
        <p className="muted small">Rouge : des compétences sous l’objectif. Orange : objectifs tout juste atteints. Vert : objectifs dépassés. Gris : aucun objectif fixé (Administration, Objectifs d’évaluation).</p>
      </section>
    ) },
    { id: 'traiter', label: 'À traiter (gestionnaire)', show: isAdmin, cols: false, node: (
        <section className="panel" aria-label="À traiter">
          <h2>À traiter</h2>
          {notes.length ? (
            <div className="stack">{notes.map((n) => (
              <div key={n.key} className="row between"><span className={`chip ${n.tone === 'info' ? 'idle' : n.tone}`}>{n.text}</span><button className="btn ghost sm" onClick={() => go(n.tab)}>Ouvrir</button></div>
            ))}</div>
          ) : <p className="muted">Rien en attente.</p>}
        </section>
    ) },
    { id: 'semaine', label: 'Ma semaine', show: canWrite, cols: false, node: (
        <section className="panel" aria-label="Ma semaine">
          <h2>Ma semaine</h2>
          {myWeek.length ? (
            <div className="stack">
              {myWeek.map((c) => { const tp = tpById.get(c.tp_id!)!; return (
                <div key={`${c.day}${c.group_code}${c.part}${c.seq}`} className="row between">
                  <span><b>{fmtShort(c.day)}</b>{c.part && c.part !== 'J' ? ` ${c.part === 'M' ? 'matin' : 'après-midi'}` : ''} · {c.group_code} · {tp.code ?? tp.title}<span className="muted small"> {tp.title}</span>{c.bilan && <span className="chip idle"> + bilan</span>}</span>
                  <button type="button" className="btn ghost sm" onClick={() => setNoting(tp.id)} title="Noter ce qui s’est bien passé ou les points de vigilance">Noter</button>
                </div>); })}
            </div>
          ) : <p className="muted">Aucun de vos cours cette semaine.</p>}
          {myWeekProblems.length > 0 && (
            <p className="small"><span className="chip warn">⚠ Systèmes non disponibles dans vos TP</span> {myWeekProblems.map((s) => `${s!.name} (${SYSTEM_STATES[s!.state as keyof typeof SYSTEM_STATES]?.label ?? s!.state})`).join(', ')}</p>
          )}
        </section>
    ) },
    { id: 'journee', label: 'Ma journée', show: canWrite, cols: false, node: (
        <section className="panel" aria-label="Ma journée">
          <h2>Ma journée</h2>
          {mineToday.length ? (
            <div className="stack">
              {mineToday.map((c) => {
                const tp = tpById.get(c.tp_id!)!;
                const w = warnings.get(`${c.day}|${c.group_code}`);
                return (
                  <div key={c.group_code} className="row between">
                    <div><b>{c.group_code}</b> · {tp.code ?? tp.title}<span className="muted small"> {tp.title}</span>{tp.objective && <span className="muted small"> · {tp.objective}</span>}</div>
                    <span className="row" style={{ gap: 6 }}>
                      {w && <span className="chip warn" title={w.join('\n')}>⚠ {w[0]}</span>}
                      {tp.system_ids.slice(0, 3).map((sid) => <FaultButton key={sid} systemId={sid} label={systemById.get(sid)?.name ?? 'Panne'} context={`Constaté pendant ${tp.code ?? tp.title}, groupe ${c.group_code}, le ${fmtDate(c.day)}.`} />)}
                    </span>
                  </div>
                );
              })}
            </div>
          ) : <p className="muted">Aucun de vos cours au semainier aujourd’hui.</p>}
          {(myMaint.length > 0 || myBuys.length > 0) && (
            <p className="muted small">
              {myMaint.length > 0 && <>{myMaint.length} intervention{myMaint.length > 1 ? 's' : ''} déclarée{myMaint.length > 1 ? 's' : ''} par vous encore ouverte{myMaint.length > 1 ? 's' : ''}. </>}
              {myBuys.length > 0 && <>{myBuys.length} demande{myBuys.length > 1 ? 's' : ''} d’achat en attente de validation.</>}
            </p>
          )}
        </section>
    ) },
    { id: 'kpis', label: 'Chiffres clés', show: true, cols: false, node: (
      <div className="kpis">
        <Kpi onClick={() => go('systemes')} n={data.systems.length} label="systèmes" sub={down.length ? `${down.length} indisponible${down.length > 1 ? 's' : ''}` : 'tous en service'} alert={down.length > 0} />
        <Kpi onClick={() => go('occupation')} n={busyToday} label="salles occupées aujourd’hui" sub={`sur ${activeRooms.length} salle${activeRooms.length > 1 ? 's' : ''}`} />
        <Kpi onClick={() => go('maintenance')} n={openM.length} label="interventions ouvertes" sub={urgent ? `${urgent} urgente${urgent > 1 ? 's' : ''}` : 'aucune urgence'} alert={urgent > 0} />
        <Kpi onClick={() => go('achats')} n={toValidate.length} label="achats à valider" sub={toValidate.length ? `${eur(toValidateTotal)} estimés` : 'rien en attente'} />
        <Kpi onClick={() => go('planning')} n={week.length} label="séances cette semaine" sub={`semaine du ${fmtShort(weekFrom)}`} />
      </div>
    ) },
    { id: 'aujourdhui', label: 'Aujourd’hui (salles)', show: true, cols: true, node: (
        <section className="panel">
          <h2>Aujourd’hui</h2>
          {todayOccs.length ? (
            <div className="stack">
              {todayOccs.map((o) => (
                <div key={o.key} className="row between">
                  <div>
                    <b>{minToHM(o.start)}–{minToHM(o.end)}</b> {o.groupCode ?? o.label}
                    <span className="muted small"> · {o.roomId ? roomById.get(o.roomId)?.name : 'sans salle'}{o.tpId ? ` · ${tpById.get(o.tpId)?.code ?? tpById.get(o.tpId)?.title}` : ''}</span>
                  </div>
                  <span className="muted small">{who(o.teacherId, o.teacherLabel)}</span>
                </div>
              ))}
            </div>
          ) : (
            <Empty>Aucune séance aujourd’hui.</Empty>
          )}
        </section>
    ) },
    { id: 'interventions', label: 'Interventions à traiter', show: true, cols: true, node: (
        <section className="panel">
          <h2>Interventions à traiter</h2>
          {openM.length ? (
            <div className="stack">
              {openM.slice(0, 6).map((m) => (
                <div key={m.id} className="row between">
                  <div>
                    <b>{m.title}</b>
                    <span className="muted small"> · {systemById.get(m.system_id)?.name}</span>
                  </div>
                  <div className="row">
                    <Chip tone={PRIORITIES[m.priority].tone}>{PRIORITIES[m.priority].label}</Chip>
                    <Chip tone={MAINT_STATUS[m.status].tone}>{MAINT_STATUS[m.status].label}</Chip>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <Empty>Aucune intervention ouverte.</Empty>
          )}
        </section>
    ) },
    { id: 'achats', label: 'Demandes d’achat en cours', show: true, cols: true, node: (
        <section className="panel">
          <h2>Demandes d’achat en cours</h2>
          {recent.length ? (
            <div className="stack">
              {recent.map((p) => (
                <div key={p.id} className="row between">
                  <div>
                    <b>{p.item}</b>
                    <span className="muted small"> · ×{p.qty} · {who(p.requested_by)}</span>
                  </div>
                  <Chip tone={PURCHASE_STATUS[p.status].tone}>{PURCHASE_STATUS[p.status].label}</Chip>
                </div>
              ))}
            </div>
          ) : (
            <Empty>Aucune demande en cours.</Empty>
          )}
        </section>
    ) },
    { id: 'systemes', label: 'Systèmes indisponibles', show: true, cols: true, node: (
        <section className="panel">
          <h2>Systèmes indisponibles</h2>
          {down.length ? (
            <div className="stack">
              {down.map((s) => (
                <div key={s.id} className="row between">
                  <div>
                    <b>{s.name}</b>
                    <span className="muted small"> · {s.room_id ? roomById.get(s.room_id)?.name : 'sans salle'}</span>
                  </div>
                  <Chip tone={SYSTEM_STATES[s.state].tone}>{SYSTEM_STATES[s.state].label}</Chip>
                </div>
              ))}
            </div>
          ) : (
            <Empty>Tous les systèmes sont en service.</Empty>
          )}
        </section>
    ) },
  ];
  const ids = blocks.filter((b) => b.show).map((b) => b.id);
  const [rawLayout, setRawLayout] = usePersisted<string>('home-layout', '{}');
  const layout = parseLayout(rawLayout, ids);
  const setLayout = (l: HomeLayout) => setRawLayout(serializeLayout(l));
  const [editing, setEditing] = useState(() => { try { const v = window.sessionStorage.getItem('parc:home-edit') === '1'; window.sessionStorage.removeItem('parc:home-edit'); return v; } catch { return false; } });
  useEffect(() => {
    const on = () => { try { window.sessionStorage.removeItem('parc:home-edit'); } catch { /* ignoré */ } setEditing(true); };
    window.addEventListener('parc:home-edit', on);
    return () => window.removeEventListener('parc:home-edit', on);
  }, []);
  const [noting, setNoting] = useState<string | null>(null);
  const shown = layout.order.map((id) => blocks.find((b) => b.id === id)!).filter((b) => !layout.hidden.includes(b.id));
  const rendered: ReactNode[] = [];
  for (let i = 0; i < shown.length; i++) {
    if (!shown[i].cols) { rendered.push(<Fragment key={shown[i].id}>{shown[i].node}</Fragment>); continue; }
    const group: typeof shown = [];
    while (i < shown.length && shown[i].cols) group.push(shown[i++]);
    i--;
    rendered.push(<div key={`cols-${group[0].id}`} className="cols">{group.map((b) => <Fragment key={b.id}>{b.node}</Fragment>)}</div>);
  }

  return (
    <>
      <PageHead tab="accueil" title="Tableau de bord" />
      {editing && (
        <section className="panel stack no-print" aria-label="Personnaliser l’accueil">
          <div className="row between"><h2><span aria-hidden="true">⚙ </span>Personnaliser l’accueil</h2><button type="button" className="btn sm" onClick={() => setEditing(false)}>Terminer</button></div>
          <p className="muted small">Choisissez les blocs affichés et leur ordre. Ce choix est propre à vous et mémorisé dans ce navigateur.</p>
          {layout.order.map((id, i) => { const b = blocks.find((x) => x.id === id)!; return (
            <div key={id} className="row between">
              <label className="row"><input type="checkbox" checked={!layout.hidden.includes(id)} onChange={() => setLayout(toggleBlock(layout, id))} /> {b.label}</label>
              <span className="row">
                <button type="button" className="btn ghost sm" aria-label={`Monter ${b.label}`} disabled={i === 0} onClick={() => setLayout(moveBlock(layout, id, -1))}>↑</button>
                <button type="button" className="btn ghost sm" aria-label={`Descendre ${b.label}`} disabled={i === layout.order.length - 1} onClick={() => setLayout(moveBlock(layout, id, 1))}>↓</button>
              </span>
            </div>
          ); })}
          <div className="actions"><button type="button" className="btn ghost sm" onClick={() => setRawLayout('{}')}>Rétablir la disposition par défaut</button></div>
        </section>
      )}
      {rendered}
      {rendered.length === 0 && !editing && <Empty>Tous les blocs sont masqués. Utilisez « Personnaliser l’accueil » pour les réafficher.</Empty>}
      {noting && tpById.get(noting) && <TpNotesDialog tp={tpById.get(noting)!} onClose={() => setNoting(null)} />}
    </>
  );
}

function Kpi({ n, label, sub, alert, onClick }: { n: number; label: string; sub: string; alert?: boolean; onClick: () => void }) {
  return (
    <button className={'kpi' + (alert ? ' alert' : '')} onClick={onClick}>
      <span className="n">{n}</span>
      <span className="l">{label}</span>
      <span className="s">{sub}</span>
    </button>
  );
}
