import { useState, type FormEvent } from 'react';
import { api } from '@/lib/api';
import { useAuth } from '@/state/auth';
import { isMine } from '@/lib/semainier';
import { usePersisted } from '@/hooks/usePersisted';
import { useMyLevels } from '@/hooks/useMyLevels';
import { useAct, useStore } from '@/state/store';
import { CC_LABELS, COMPETENCES, CRITERIA, DOMAINS, LEVELS, C_TO_CCFAMILY, ccItemsOfC, criterionCode, criterionComp, criterionLabel, sortCriteria } from '@/lib/domain';
import type { Level, Tp } from '@/lib/types';
import { DURATIONS, NO_FILTER, filterTps, isFiltered, sortTps, teacherKey, type Duration, type SortKey, type TpFilters } from '@/lib/tpFilter';
import { AddPanel, ConfirmButton, Empty, Field, Options, PageHead, Seg } from '@/components/ui';
import { DocsEditor, DocsViewer } from '@/components/Docs';
import { PasteImport } from '@/components/PasteImport';
import { TpNotes, notesOf } from '@/components/TpNotes';
import { tpFileToText, tpTemplate } from '@/lib/tpTemplate';
import { TP_COLUMNS, buildTps, parseTpPaste } from '@/lib/importTp';
import { asDocs, cleanDocs, dropFiles, orphanPaths, type Doc } from '@/lib/docs';

export default function Catalogue() {
  const { data, systemById, who } = useStore();
  const { canWrite, isAdmin, profile } = useAuth();
  const [noting, setNoting] = useState<string | null>(null);
  const [minePref, setMinePref] = usePersisted<'oui' | 'non'>('cat-mine', 'oui', ['oui', 'non']);
  const onlyMine = minePref === 'oui' && !!profile;
  const lv = useMyLevels('cat-levels', LEVELS);
  const act = useAct();
  const [formKey, setFormKey] = useState(0);
  const [editing, setEditing] = useState<Tp | null>(null);
  const [filters, setFilters] = useState<TpFilters>(NO_FILTER);
  const [sort, setSort] = useState<{ key: SortKey; dir: 1 | -1 }>({ key: 'code', dir: 1 });
  const setF = (patch: Partial<TpFilters>) => setFilters((f) => ({ ...f, ...patch }));
  const [sys, setSys] = useState<string[]>([]);
  const [comp, setComp] = useState<string[]>([]);
  const [crit, setCrit] = useState<string[]>([]);
  const [cc, setCc] = useState<string[]>([]);
  const [formLevel, setFormLevel] = useState<Level>('Seconde');
  const [toolIds, setToolIds] = useState<string[]>([]);
  const [docs, setDocs] = useState<Doc[]>([]);
  const [viewing, setViewing] = useState<string | null>(null);

  const edit = (t: Tp | null) => { setEditing(t); setSys(t?.system_ids ?? []); setComp(t?.competences ?? []); setCrit(t?.criteria ?? []); setCc(t?.cc ?? []); setFormLevel(t?.level ?? 'Seconde'); setToolIds(t?.tool_ids ?? []); setDocs(asDocs(t?.documents)); };
  const toggle = (arr: string[], v: string) => (arr.includes(v) ? arr.filter((x) => x !== v) : [...arr, v]);

  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const row = {
      code: String(f.get('code')).trim() || null, title: String(f.get('title')).trim(), level: f.get('level'), domain: f.get('domain'),
      hours: Number(f.get('hours')) || null, system_ids: sys, competences: comp, criteria: sortCriteria(crit.filter((c) => comp.includes(criterionComp(c) ?? ''))), cc: formLevel === 'Seconde' ? Object.keys(CC_LABELS).filter((x) => cc.includes(x) && comp.some((c) => ccItemsOfC(c).includes(x))) : [], tool_ids: toolIds, reusable: f.get('reusable') === 'on', pair_size: Number(f.get('pair_size')) || 1, parent_id: String(f.get('parent_id') ?? '') || null, room_id: String(f.get('room_id') ?? '') || null,
      objective: String(f.get('objective')).trim() || null,
      teacher_id: String(f.get('teacher_id')) || null,
      teacher_label: String(f.get('teacher_id')) ? null : String(f.get('teacher_label')).trim() || null,
      sequence_name: String(f.get('sequence_name')).trim() || null,
      documents: cleanDocs(docs),
    };
    const ok = await act(() => (editing ? api.update('tps', { id: editing.id }, row) : api.insert('tps', row)), { ok: editing ? 'TP modifié.' : 'TP ajouté.', tables: ['tps'] });
    if (ok && editing) void dropFiles(orphanPaths(asDocs(editing.documents), row.documents));
    if (ok) { edit(null); setFormKey((k) => k + 1); }
  };

  const teacherName = (t: Tp) => (t.teacher_id ? who(t.teacher_id) : t.teacher_label ?? '');
  const list = sortTps(filterTps(data.tps, filters, teacherName), sort.key, sort.dir, teacherName).filter((t) => !onlyMine || isMine(t, profile)).filter((t) => lv.visible.includes(t.level));
  // Enseignants proposés dans le filtre : ceux qui ont au moins un TP
  const teacherOptions = [...new Map(data.tps.filter((t) => teacherKey(t)).map((t) => [teacherKey(t), teacherName(t)])).entries()].sort((a, b) => a[1].localeCompare(b[1], 'fr'));
  const usedDomains = [...new Set(data.tps.map((t) => t.domain))];
  const sortBy = (key: SortKey) => setSort((s) => ({ key, dir: s.key === key && s.dir === 1 ? -1 : 1 }));
  const th = (k: SortKey, children: string, num?: boolean) => (
    <th key={k} className={num ? 'num' : ''} aria-sort={sort.key === k ? (sort.dir === 1 ? 'ascending' : 'descending') : 'none'}>
      <button type="button" className="th-sort" onClick={() => sortBy(k)}>{children}{sort.key === k ? (sort.dir === 1 ? ' ▲' : ' ▼') : ''}</button>
    </th>
  );

  return (
    <>
      <PageHead tab="catalogue" title="Catalogue des TP" />
      {canWrite && (
        <AddPanel summary={editing ? 'Modifier le TP' : 'Ajouter un TP'} open={!!editing} onClose={() => edit(null)}>
          <form className="form" key={`${editing?.id ?? 'new'}-${formKey}`} onSubmit={submit}>
            <Field label="Code"><input className="in" name="code" maxLength={20} defaultValue={editing?.code ?? ''} placeholder="TP5" /></Field>
            <Field label="Titre *" wide><input className="in" name="title" required maxLength={160} defaultValue={editing?.title} /></Field>
            <Field label="Niveau"><select className="in" name="level" value={formLevel} onChange={(e) => setFormLevel(e.target.value as Level)}><Options items={LEVELS.map((l) => [l, l])} /></select></Field>
            <Field label="Domaine"><select className="in" name="domain" defaultValue={editing?.domain ?? 'ind'}><Options items={Object.entries(DOMAINS)} /></select></Field>
            <Field label="Sous-TP de (TP principal)"><select className="in" name="parent_id" defaultValue={editing?.parent_id ?? ''}>
              <option value="">— Aucun : TP principal</option>
              {data.tps.filter((t) => !t.parent_id && t.id !== editing?.id && !(editing && data.tps.some((x) => x.parent_id === editing.id))).map((t) => <option key={t.id} value={t.id}>{t.code ? `${t.code} · ` : ''}{t.title}</option>)}
            </select></Field>
            <Field label="Travail en équipe"><select className="in" name="pair_size" defaultValue={editing?.pair_size ?? 1}><option value={1}>Individuel</option><option value={2}>En binôme</option><option value={3}>En trinôme</option><option value={4}>Par 4</option></select></Field>
            <Field label="Salle conseillée"><select className="in" name="room_id" defaultValue={editing?.room_id ?? ''}><Options placeholder="— Aucune (choisie dans le planning)" items={data.rooms.filter((r) => r.active || r.id === editing?.room_id).map((r) => [r.id, r.name])} /></select></Field>
            <Field label="Durée (h)"><input className="in" name="hours" type="number" min={0} step="0.5" defaultValue={editing?.hours ?? ''} /></Field>
            <Field label="Enseignant (compte)"><select className="in" name="teacher_id" defaultValue={editing?.teacher_id ?? ''}><Options placeholder="Autre (saisir le nom)" items={data.profiles.filter((p) => p.active).map((p) => [p.id, who(p.id)])} /></select></Field>
            <Field label="Nom de l’enseignant (si sans compte)"><input className="in" name="teacher_label" maxLength={60} defaultValue={editing?.teacher_label ?? ''} /></Field>
            <Field label="Séquence"><input className="in" name="sequence_name" maxLength={120} defaultValue={editing?.sequence_name ?? ''} /></Field>
            <Field label="Objectif" wide><textarea className="in" name="objective" maxLength={500} defaultValue={editing?.objective ?? ''} /></Field>
            <div className="f wide"><span className="lab">Systèmes utilisés</span>
              <div className="picks">{data.systems.map((s) => <label key={s.id} className="pick"><input type="checkbox" checked={sys.includes(s.id)} onChange={() => setSys(toggle(sys, s.id))} />{s.name}</label>)}</div></div>
            <div className="f wide"><span className="lab">Compétences et critères d’évaluation</span>
              <div className="picks">{Object.keys(COMPETENCES).map((c) => <label key={c} className="pick" title={COMPETENCES[c]}><input type="checkbox" checked={comp.includes(c)} onChange={() => { setComp(toggle(comp, c)); if (comp.includes(c)) { setCrit(crit.filter((x) => criterionComp(x) !== c)); setCc(cc.filter((x) => !ccItemsOfC(c).includes(x))); } }} />{c}</label>)}</div>
              {comp.length === 0 && <p className="muted small">Cochez une compétence pour choisir ses critères d’évaluation (C1-1, C1-2…).</p>}
              {Object.keys(COMPETENCES).filter((c) => comp.includes(c)).map((c) => (
                <fieldset key={c} className="crit-box">
                  <legend><b>{c}</b> · {COMPETENCES[c]}{formLevel === 'Seconde' && C_TO_CCFAMILY[c] && <span className="muted"> · TNE {C_TO_CCFAMILY[c]}</span>}</legend>
                  {(CRITERIA[c] ?? []).map((label, k) => { const code = criterionCode(c, k); return (
                    <label key={code} className="crit"><input type="checkbox" checked={crit.includes(code)} onChange={() => setCrit(toggle(crit, code))} /><b>{code}</b> {label}</label>
                  ); })}
                  {formLevel === 'Seconde' && ccItemsOfC(c).length > 0 && (
                    <div className="crit-tne"><span className="muted small">Compétences communes TNE associées ({C_TO_CCFAMILY[c]})</span>
                      {ccItemsOfC(c).map((x) => <label key={x} className="crit"><input type="checkbox" checked={cc.includes(x)} onChange={() => setCc(toggle(cc, x))} /><b>{x}</b> {CC_LABELS[x]}</label>)}
                    </div>
                  )}
                </fieldset>
              ))}</div>
            <div className="f wide"><span className="lab">Outils nécessaires</span>
              <div className="picks">{data.tools.map((t) => <label key={t.id} className="pick"><input type="checkbox" checked={toolIds.includes(t.id)} onChange={() => setToolIds(toggle(toolIds, t.id))} />{t.name}</label>)}{data.tools.length === 0 && <span className="muted small">Aucun outil : un gestionnaire les ajoute dans Administration, Outils.</span>}</div></div>
            <label className="row wide"><input type="checkbox" name="reusable" defaultChecked={editing?.reusable ?? false} /> Ressource réutilisable (visible dans la Banque de ressources)</label>
            <DocsEditor value={docs} onChange={setDocs} />
            <div className="actions"><button className="btn" type="submit">{editing ? 'Enregistrer' : 'Ajouter'}</button>{editing && <button className="btn ghost" type="button" onClick={() => edit(null)}>Annuler</button>}</div>
          </form>
        </AddPanel>
      )}
      {canWrite && (
        <PasteImport summary="Coller une liste de TP depuis Excel" columns={TP_COLUMNS} max={300} parse={parseTpPaste} template={{ filename: 'modele-tp.xlsx', build: tpTemplate }} fileToText={tpFileToText}
          notes={(rows) => buildTps(rows, data.profiles, data.systems).problems}
          onImport={async (rows) => {
            const { ok } = buildTps(rows, data.profiles, data.systems);
            if (!ok.length) return false;
            return act(() => api.insert('tps', ok), { ok: `${ok.length} TP ajouté${ok.length > 1 ? 's' : ''}.`, tables: ['tps'] });
          }} />
      )}
      <section className="panel">
        <div className="row between"><h2>Catalogue ({list.length}{list.length !== data.tps.length ? ` sur ${data.tps.length}` : ''})</h2>
          <Seg<Level | ''> label="Niveau" value={filters.level as Level | ''} onChange={(v) => setF({ level: v })} items={[['', lv.on ? 'Mes niveaux' : 'Tous'], ...lv.visible.map((l) => [l, l] as [Level, string])]} />{lv.restrictable && <label className="row" title={`Vos niveaux : ${lv.mine.join(', ')}`}><input type="checkbox" checked={lv.on} onChange={(e) => lv.setOn(e.target.checked)} /> Mes niveaux uniquement</label>}</div>
        <div className="tp-filters no-print" role="search" aria-label="Rechercher et filtrer les TP">
          <input className="in" type="search" aria-label="Rechercher un TP" placeholder="Rechercher : titre, code, objectif, enseignant, compétence…" value={filters.q} onChange={(e) => setF({ q: e.target.value })} />
          <select className="in" aria-label="Filtrer par enseignant" value={filters.teacher} onChange={(e) => setF({ teacher: e.target.value })}>
            <option value="">Tous les enseignants</option>
            {teacherOptions.map(([k, n]) => <option key={k} value={k}>{n}</option>)}
          </select>
          <select className="in" aria-label="Filtrer par domaine" value={filters.domain} onChange={(e) => setF({ domain: e.target.value })}>
            <option value="">Tous les domaines</option>
            {usedDomains.map((d) => <option key={d} value={d}>{DOMAINS[d] ?? d}</option>)}
          </select>
          <select className="in" aria-label="Filtrer par durée" value={filters.duration} onChange={(e) => setF({ duration: e.target.value as Duration })}>
            {DURATIONS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select>
          <select className="in" aria-label="Trier par" value={`${sort.key}:${sort.dir}`} onChange={(e) => { const [key, dir] = e.target.value.split(':'); setSort({ key: key as SortKey, dir: Number(dir) as 1 | -1 }); }}>
            {([['code', 'Code'], ['title', 'Titre'], ['level', 'Niveau'], ['teacher', 'Enseignant'], ['hours', 'Durée'], ['competences', 'Compétences']] as Array<[SortKey, string]>).flatMap(([k, l]) => [
              <option key={`${k}1`} value={`${k}:1`}>Trier : {l} ↑</option>, <option key={`${k}-1`} value={`${k}:-1`}>Trier : {l} ↓</option>,
            ])}
          </select>
          <details className="tp-comps" open={filters.comps.length > 0}>
            <summary>Compétences{filters.comps.length ? ` (${filters.comps.length})` : ''}</summary>
            <div className="picks" role="group" aria-label="Compétences travaillées">
              {Object.keys(COMPETENCES).map((c) => <label key={c} className="pick" title={COMPETENCES[c]}><input type="checkbox" checked={filters.comps.includes(c)} onChange={() => setF({ comps: toggle(filters.comps, c) })} />{c}</label>)}
            </div>
            <p className="muted small">Le TP doit travailler toutes les compétences cochées.</p>
          </details>
          {profile && <label className="row" title="Décochée, vous voyez aussi les TP des autres enseignants"><input type="checkbox" checked={minePref === 'oui'} onChange={(e) => setMinePref(e.target.checked ? 'oui' : 'non')} /> Mes TP uniquement</label>}
          {isFiltered(filters) && <button type="button" className="btn ghost sm" onClick={() => setFilters(NO_FILTER)}>Réinitialiser les filtres</button>}
        </div>
        {list.length === 0 ? <Empty>{isFiltered(filters) || onlyMine ? `Aucun TP ne correspond à cette recherche.${onlyMine ? ' Décochez « Mes TP uniquement » pour voir ceux des autres enseignants.' : ''}` : 'Aucun TP.'}</Empty> : (
          <div className="scroll"><table className="tbl">
            <thead><tr>{th('code', 'TP')}{th('level', 'Niveau')}{th('teacher', 'Enseignant')}{th('hours', 'Durée', true)}<th>Systèmes</th>{th('competences', 'Compétences')}<th>Documents</th><th>Notes</th>{canWrite && <th />}</tr></thead>
            <tbody>{list.map((t) => (
              <tr key={t.id}>
                <td><b>{t.code}</b> {t.title}{t.parent_id && <span className="sub">↳ Sous-TP de {data.tps.find((x) => x.id === t.parent_id)?.title ?? '—'}</span>}{data.tps.some((x) => x.parent_id === t.id) && <span className="sub">{data.tps.filter((x) => x.parent_id === t.id).length} sous-TP : {data.tps.filter((x) => x.parent_id === t.id).map((x) => x.code ?? x.title).join(', ')}</span>}{t.objective && <span className="sub">{t.objective}</span>}</td><td>{t.level}{(t.pair_size ?? 1) > 1 && <span className="sub">{t.pair_size === 2 ? 'Binôme' : t.pair_size === 3 ? 'Trinôme' : 'Par 4'}</span>}</td><td>{t.teacher_id ? who(t.teacher_id) : t.teacher_label ?? '—'}</td><td className="num">{t.hours ? `${t.hours} h` : '—'}</td>
                <td>{t.system_ids.map((id) => systemById.get(id)?.name).filter(Boolean).join(', ') || '—'}</td>
                <td>{t.competences.length ? t.competences.map((c) => { const cs = sortCriteria((t.criteria ?? []).filter((x) => criterionComp(x) === c)); return <div key={c} title={COMPETENCES[c]}><b>{c}</b>{cs.length > 0 && <span className="muted small"> {cs.map((x) => x.slice(c.length + 1)).join(', ')}</span>}{cs.length > 0 && <ul className="crit-list">{cs.map((x) => <li key={x}><b>{x}</b> {criterionLabel(x)}</li>)}</ul>}{(t.cc ?? []).filter((x) => ccItemsOfC(c).includes(x)).length > 0 && <div className="small" title={(t.cc ?? []).filter((x) => ccItemsOfC(c).includes(x)).map((x) => `${x} : ${CC_LABELS[x]}`).join('\n')}>TNE {(t.cc ?? []).filter((x) => ccItemsOfC(c).includes(x)).join(', ')}</div>}</div>; }) : '—'}</td>
                <td>{asDocs(t.documents).length ? <button className="btn ghost sm" aria-pressed={viewing === t.id} onClick={() => setViewing(viewing === t.id ? null : t.id)}>{asDocs(t.documents).length} document{asDocs(t.documents).length > 1 ? 's' : ''}</button> : <span className="muted">—</span>}</td>
                <td>{(() => { const ns = notesOf(data.tp_notes, t.id); const v = ns.filter((n) => n.kind === 'vigilance').length; return <button className="btn ghost sm" aria-pressed={noting === t.id} title={v ? `${v} point${v > 1 ? 's' : ''} de vigilance` : 'Ajouter ou lire les notes de ce TP'} onClick={() => setNoting(noting === t.id ? null : t.id)}>{v > 0 && <span aria-hidden>⚠ </span>}{ns.length ? `${ns.length} note${ns.length > 1 ? 's' : ''}` : canWrite ? 'Noter' : '—'}</button>; })()}</td>
                {canWrite && <td><div className="row"><button className="btn ghost sm" onClick={() => { edit(t); window.scrollTo(0, 0); }}>Modifier</button>
                  <button className="btn ghost sm" title="Copie le TP (les fichiers déposés ne sont pas copiés, seulement les liens)" onClick={() => void act(() => api.insert('tps', {
                    code: t.code ? `${t.code} (copie)` : null, title: t.title, level: t.level, domain: t.domain, hours: t.hours, system_ids: t.system_ids, tool_ids: t.tool_ids ?? [],
                    competences: t.competences, objective: t.objective, teacher_id: t.teacher_id, teacher_label: t.teacher_label, sequence_name: t.sequence_name,
                    documents: asDocs(t.documents).filter((d) => d.url), reusable: false, pair_size: t.pair_size ?? 1, parent_id: t.parent_id ?? null, room_id: t.room_id ?? null,
                  }), { ok: 'TP dupliqué.', tables: ['tps'] })}>Dupliquer</button>
                  {isAdmin && <ConfirmButton detail={`Supprimer le TP « ${t.title} » ? ${data.sessions.filter((x) => x.tp_id === t.id).length} séance(s), ${data.timetable_slots.filter((x) => x.tp_id === t.id).length} créneau(x) et le suivi des élèves associés seront supprimés, ainsi que les fichiers déposés.`} onConfirm={async () => { if (await act(() => api.remove('tps', { id: t.id }), { ok: 'TP supprimé.', tables: ['tps', 'progress', 'timetable_slots', 'sessions'] })) void dropFiles(orphanPaths(asDocs(t.documents), [])); }}>Supprimer</ConfirmButton>}</div></td>}
              </tr>))}</tbody>
          </table></div>
        )}
        {noting && data.tps.find((t) => t.id === noting) && <TpNotes key={noting} tp={data.tps.find((t) => t.id === noting)!} />}
        {viewing && data.tps.find((t) => t.id === viewing) && (
          <div className="stack">
            <h3>Documents du TP {data.tps.find((t) => t.id === viewing)!.code ?? ''} {data.tps.find((t) => t.id === viewing)!.title}</h3>
            <DocsViewer docs={asDocs(data.tps.find((t) => t.id === viewing)!.documents)} />
          </div>
        )}
      </section>
    </>
  );
}

