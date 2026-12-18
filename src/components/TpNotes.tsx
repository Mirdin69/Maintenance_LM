import { useEffect, useState, type FormEvent } from 'react';
import { api } from '@/lib/api';
import { useAct, useStore } from '@/state/store';
import { useAuth } from '@/state/auth';
import { GROUP_CODES, displayName, levelOfGroup } from '@/lib/domain';
import { fmtDate, fmtStamp } from '@/lib/dates';
import type { Tp, TpNote, TpNoteKind } from '@/lib/types';
import { ConfirmButton, Empty } from '@/components/ui';

export const NOTE_KIND: Record<TpNoteKind, { label: string; icon: string; tone: string }> = {
  bien: { label: 'Bien passé', icon: '✔', tone: 'ok' },
  moins: { label: 'À améliorer', icon: '✘', tone: 'warn' },
  vigilance: { label: 'Point de vigilance', icon: '⚠', tone: 'bad' },
};
const KINDS = Object.keys(NOTE_KIND) as TpNoteKind[];

/** Notes d'un TP, de la plus récente à la plus ancienne : ce qui s'est bien passé, ce qui est à améliorer, points de vigilance */
export function notesOf(notes: TpNote[], tpId: string): TpNote[] {
  return notes.filter((n) => n.tp_id === tpId).sort((a, b) => b.created_at.localeCompare(a.created_at));
}

export function TpNotes({ tp }: { tp: Tp }) {
  const { data } = useStore();
  const { canWrite, isAdmin, realProfile } = useAuth();
  const act = useAct();
  const [editing, setEditing] = useState<string | null>(null);
  const [filter, setFilter] = useState<TpNoteKind | ''>('');
  const all = notesOf(data.tp_notes, tp.id);
  const list = filter ? all.filter((n) => n.kind === filter) : all;
  const current = editing ? all.find((n) => n.id === editing) : undefined;
  const author = (id: string | null) => { const p = data.profiles.find((x) => x.id === id); return p ? displayName(p) : 'Compte supprimé'; };
  const groups = GROUP_CODES.filter((g) => levelOfGroup(g) === tp.level);

  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = e.currentTarget;
    const f = new FormData(form);
    const text = String(f.get('text')).trim();
    if (!text) return;
    const row = { kind: String(f.get('kind')) as TpNoteKind, text, group_code: String(f.get('group_code')) || null, note_date: String(f.get('note_date')) || null };
    const ok = current
      ? await act(() => api.update('tp_notes', { id: current.id }, row), { ok: 'Note modifiée.', tables: ['tp_notes'] })
      : await act(() => api.insert('tp_notes', { tp_id: tp.id, ...row }), { ok: 'Note ajoutée.', tables: ['tp_notes'] });
    if (ok) { form.reset(); setEditing(null); }
  };

  return (
    <div className="stack tp-notes">
      <h3>Notes sur le TP {tp.code ?? ''} {tp.title}</h3>
      {canWrite && (
        <form key={current?.id ?? 'new'} className="panel stack" onSubmit={submit} aria-label="Note sur le TP">
          <div className="row" style={{ flexWrap: 'wrap', alignItems: 'flex-end' }}>
            <label className="f"><span className="lab">Type</span>
              <select className="in" name="kind" defaultValue={current?.kind ?? 'vigilance'}>{KINDS.map((k) => <option key={k} value={k}>{NOTE_KIND[k].icon} {NOTE_KIND[k].label}</option>)}</select></label>
            <label className="f"><span className="lab">Groupe (facultatif)</span>
              <select className="in" name="group_code" defaultValue={current?.group_code ?? ''}><option value="">—</option>{groups.map((g) => <option key={g} value={g}>{g}</option>)}</select></label>
            <label className="f"><span className="lab">Séance du (facultatif)</span><input className="in" type="date" name="note_date" defaultValue={current?.note_date ?? ''} /></label>
          </div>
          <label className="f"><span className="lab">Note</span><textarea className="in" name="text" rows={3} maxLength={2000} required defaultValue={current?.text ?? ''} placeholder="Ce qui s’est bien passé, ce qui a coincé, ce qu’il faut surveiller la prochaine fois…" /></label>
          <div className="actions">
            <button className="btn" type="submit">{current ? 'Enregistrer la note' : 'Ajouter la note'}</button>
            {current && <button type="button" className="btn ghost" onClick={() => setEditing(null)}>Annuler</button>}
          </div>
        </form>
      )}
      {all.length > 0 && (
        <div className="row" role="group" aria-label="Filtrer les notes" style={{ flexWrap: 'wrap' }}>
          <button type="button" className="btn ghost sm" aria-pressed={filter === ''} onClick={() => setFilter('')}>Toutes ({all.length})</button>
          {KINDS.map((k) => { const n = all.filter((x) => x.kind === k).length; return n ? <button key={k} type="button" className="btn ghost sm" aria-pressed={filter === k} onClick={() => setFilter(filter === k ? '' : k)}>{NOTE_KIND[k].icon} {NOTE_KIND[k].label} ({n})</button> : null; })}
        </div>
      )}
      {list.length === 0 ? <Empty>Aucune note pour ce TP.</Empty> : (
        <ul className="notes">
          {list.map((n) => {
            const k = NOTE_KIND[n.kind];
            const mine = !!realProfile && n.author_id === realProfile.id;
            return (
              <li key={n.id} className={`note ${k.tone}`}>
                <div className="row" style={{ flexWrap: 'wrap' }}>
                  <b>{k.icon} {k.label}</b>
                  {n.group_code && <span className="chip">{n.group_code}</span>}
                  {n.note_date && <span className="chip">séance du {fmtDate(n.note_date)}</span>}
                  <span className="muted small">{author(n.author_id)} · {fmtStamp(n.created_at)}{n.updated_at !== n.created_at && n.updated_at.slice(0, 16) !== n.created_at.slice(0, 16) ? ' (modifiée)' : ''}</span>
                </div>
                <p style={{ whiteSpace: 'pre-wrap' }}>{n.text}</p>
                {canWrite && (mine || isAdmin) && (
                  <div className="row">
                    <button type="button" className="btn ghost sm" onClick={() => setEditing(n.id)}>Modifier</button>
                    <ConfirmButton detail="Supprimer cette note ?" onConfirm={async () => { await act(() => api.remove('tp_notes', { id: n.id }), { ok: 'Note supprimée.', tables: ['tp_notes'] }); }}>Supprimer</ConfirmButton>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

/** Notes d'un TP dans une fenêtre (accueil, semainier…) */
export function TpNotesDialog({ tp, onClose }: { tp: Tp; onClose: () => void }) {
  useEffect(() => {
    const on = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', on);
    return () => window.removeEventListener('keydown', on);
  }, [onClose]);
  return (
    <div className="modal-back no-print" onClick={onClose}>
      <div className="modal panel" role="dialog" aria-modal="true" aria-label={`Notes du TP ${tp.title}`} onClick={(e) => e.stopPropagation()}>
        <TpNotes tp={tp} />
        <div className="actions"><button type="button" className="btn" onClick={onClose}>Fermer</button></div>
      </div>
    </div>
  );
}
