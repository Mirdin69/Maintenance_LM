import { useEffect, useMemo, useState } from 'react';
import { useStore } from '@/state/store';
import { useAuth } from '@/state/auth';
import { iso } from '@/lib/dates';
import { noteBlocks, noteKey, parseNotes, visibleNotes, type ReleaseNote } from '@/lib/releaseNotes';

const read = (k: string) => { try { return window.localStorage.getItem(`parc:${k}`) === '1'; } catch { return false; } };
const write = (k: string) => { try { window.localStorage.setItem(`parc:${k}`, '1'); } catch { /* stockage indisponible : la note reviendra */ } };

/** Fenêtre d'une note de mise à jour */
export function NoteBody({ note, onClose, count }: { note: ReleaseNote; onClose: () => void; count?: string }) {
  useEffect(() => {
    const on = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', on);
    return () => window.removeEventListener('keydown', on);
  }, [onClose]);
  return (
    <div className="modal-back no-print" onClick={onClose}>
      <div className="modal panel" role="dialog" aria-modal="true" aria-label={`Mise à jour : ${note.title}`} onClick={(e) => e.stopPropagation()}>
        <p className="muted small">Mise à jour du site{count ? ` · ${count}` : ''}</p>
        <h2>{note.title}</h2>
        {noteBlocks(note.body).map((b, i) => (b.kind === 'p' ? <p key={i}>{b.text}</p> : <ul key={i}>{b.items.map((t, j) => <li key={j}>{t}</li>)}</ul>))}
        <div className="actions"><button type="button" className="btn" autoFocus onClick={onClose}>Compris</button></div>
      </div>
    </div>
  );
}

/** Présente, une fois par personne, les notes de mise à jour actives (période fixée par un gestionnaire) */
export default function ReleaseNotesPopup() {
  const { settings } = useStore();
  const { status, realProfile } = useAuth();
  const [closed, setClosed] = useState<string[]>([]);
  const today = iso(new Date());
  const list = useMemo(
    () => visibleNotes(parseNotes(settings.release_notes), today, (n) => read(noteKey(n)) || closed.includes(noteKey(n))),
    [settings.release_notes, today, closed],
  );
  if (status !== 'ready' || !realProfile || !realProfile.active || !list.length) return null;
  const note = list[0];
  return <NoteBody note={note} count={list.length > 1 ? `1 sur ${list.length}` : undefined} onClose={() => { write(noteKey(note)); setClosed((c) => [...c, noteKey(note)]); }} />;
}
