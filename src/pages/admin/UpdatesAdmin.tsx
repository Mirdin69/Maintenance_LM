import { useMemo, useState, type FormEvent } from 'react';
import { api } from '@/lib/api';
import { useAct, useStore } from '@/state/store';
import { fmtDate, iso } from '@/lib/dates';
import { CHANGELOG } from '@/lib/changelog';
import { parseNotes, serializeNotes, type ReleaseNote } from '@/lib/releaseNotes';
import { RichEditor } from '@/components/RichEditor';
import { noteHtml, sanitizeHtml } from '@/lib/richText';
import { NoteBody } from '@/components/ReleaseNotesPopup';
import { ConfirmButton, Empty } from '@/components/ui';

const plusDays = (d: string, n: number) => { const x = new Date(`${d}T12:00:00`); x.setDate(x.getDate() + n); return iso(x); };

/** Historique des mises à jour du site et notes de mise à jour affichées en pop-up pendant une durée limitée */
export default function UpdatesAdmin() {
  const { settings } = useStore();
  const act = useAct();
  const notes = useMemo(() => parseNotes(settings.release_notes), [settings.release_notes]);
  const [editing, setEditing] = useState<string | 'new' | null>(null);
  const [preview, setPreview] = useState<ReleaseNote | null>(null);
  const [html, setHtml] = useState('');
  const today = iso(new Date());
  const save = (next: ReleaseNote[], ok: string) => act(() => api.upsert('settings', [{ key: 'release_notes', value: serializeNotes(next) }], 'key'), { ok, tables: ['settings'] });
  const current = editing && editing !== 'new' ? notes.find((n) => n.id === editing) : undefined;

  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const start = String(f.get('start')); const end = String(f.get('end'));
    const title = String(f.get('title')).trim();
    if (!title) return void act(() => Promise.reject(new Error('Le titre est obligatoire.')));
    if (html.length > 30000) return void act(() => Promise.reject(new Error('La note est trop longue.')));
    if (!start || !end || end < start) return void act(() => Promise.reject(new Error('La date de fin doit suivre la date de début.')));
    const note: ReleaseNote = { id: current?.id ?? crypto.randomUUID(), title, body: sanitizeHtml(html), start, end, enabled: f.get('enabled') === 'on', rev: (current?.rev ?? 0) + 1 };
    await save(current ? notes.map((n) => (n.id === note.id ? note : n)) : [...notes, note], current ? 'Note modifiée : elle sera de nouveau présentée.' : 'Note ajoutée.');
    setEditing(null);
  };
  const fromRelease = (r: (typeof CHANGELOG)[number]) => {
    const note: ReleaseNote = { id: crypto.randomUUID(), title: r.title, body: `<ul>${r.items.map((i) => `<li>${i.replace(/&/g, '&amp;').replace(/</g, '&lt;')}</li>`).join('')}</ul>`, start: today, end: plusDays(today, 14), enabled: true, rev: 1 };
    void save([...notes, note], 'Note créée d’après cette mise à jour : modifiez-la si besoin.').then(() => { setHtml(noteHtml(note.body)); setEditing(note.id); });
  };
  const status = (n: ReleaseNote) => (!n.enabled ? 'Désactivée' : today < n.start ? 'À venir' : today > n.end ? 'Terminée' : 'Affichée');

  return (
    <>
      <section className="panel">
        <h2>Notes de mise à jour (pop-up)</h2>
        <p className="muted">Chaque utilisateur voit la note à sa prochaine connexion pendant la période choisie, puis la ferme. Une note modifiée est de nouveau présentée à tous.</p>
        <div className="row"><button type="button" className="btn" onClick={() => { setHtml(''); setEditing('new'); }}>Nouvelle note</button></div>
        {editing && (
          <form className="panel stack" key={editing} onSubmit={submit} aria-label="Note de mise à jour">
            <label className="f"><span className="lab">Titre</span><input className="in" name="title" maxLength={120} defaultValue={current?.title ?? ''} required /></label>
            <div className="f"><span className="lab">Texte</span><RichEditor key={editing ?? 'x'} label="Texte de la note" value={html} onChange={setHtml} /></div>
            <div className="row" style={{ flexWrap: 'wrap', alignItems: 'flex-end' }}>
              <label className="f"><span className="lab">Affichée du</span><input className="in" type="date" name="start" defaultValue={current?.start ?? today} required /></label>
              <label className="f"><span className="lab">au (inclus)</span><input className="in" type="date" name="end" defaultValue={current?.end ?? plusDays(today, 14)} required /></label>
              <label className="row"><input type="checkbox" name="enabled" defaultChecked={current?.enabled ?? true} /> Active</label>
            </div>
            <div className="row">
              <button className="btn" type="submit">Enregistrer</button>
              <button type="button" className="btn ghost" onClick={(e) => { const form = e.currentTarget.form!; const f = new FormData(form); setPreview({ id: 'apercu', title: String(f.get('title')) || 'Titre', body: html, start: today, end: today, enabled: true, rev: 1 }); }}>Aperçu</button>
              <button type="button" className="btn ghost" onClick={() => setEditing(null)}>Annuler</button>
            </div>
          </form>
        )}
        {notes.length === 0 ? <Empty>Aucune note. Créez-en une, ou partez d’une mise à jour de l’historique ci-dessous.</Empty> : (
          <div className="scroll"><table className="tbl"><thead><tr><th>Titre</th><th>Période</th><th>État</th><th></th></tr></thead>
            <tbody>{notes.map((n) => (
              <tr key={n.id}><td><b>{n.title}</b></td><td>{fmtDate(n.start)} – {fmtDate(n.end)}</td><td>{status(n)}</td>
                <td className="row">
                  <button type="button" className="btn ghost sm" onClick={() => { setHtml(noteHtml(n.body)); setEditing(n.id); }}>Modifier</button>
                  <button type="button" className="btn ghost sm" onClick={() => void save(notes.map((x) => (x.id === n.id ? { ...x, enabled: !x.enabled } : x)), n.enabled ? 'Note désactivée.' : 'Note activée.')}>{n.enabled ? 'Désactiver' : 'Activer'}</button>
                  <ConfirmButton onConfirm={async () => { await save(notes.filter((x) => x.id !== n.id), 'Note supprimée.'); }}>Supprimer</ConfirmButton>
                </td></tr>
            ))}</tbody></table></div>
        )}
      </section>
      <section className="panel">
        <h2>Historique des mises à jour du site</h2>
        {CHANGELOG.map((r) => (
          <article key={r.date + r.title} className="stack">
            <h3>{fmtDate(r.date)} · {r.title}</h3>
            <ul>{r.items.map((i) => <li key={i}>{i}</li>)}</ul>
            <div className="row"><button type="button" className="btn ghost sm" onClick={() => fromRelease(r)}>Publier en pop-up</button></div>
          </article>
        ))}
      </section>
      {preview && <NoteBody note={preview} onClose={() => setPreview(null)} />}
    </>
  );
}
