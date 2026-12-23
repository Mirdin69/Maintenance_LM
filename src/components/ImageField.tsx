import { useRef, useState } from 'react';
import { api } from '@/lib/api';
import { IMAGE_ACCEPT, checkImage } from '@/lib/images';
import { friendlyError, useToast } from '@/state/toast';
import { ImageHint } from '@/components/Img';
import { useStore } from '@/state/store';
import { driveConfig, pickDriveImage, uploadDriveImage } from '@/lib/googleDrive';

/** Image par lien (Drive, site web) ou déposée depuis l'ordinateur ou le téléphone */
export function ImageField({ label, value, onChange, wide = true }: { label: string; value: string; onChange: (v: string) => void; wide?: boolean }) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const drive = driveConfig(useStore().settings);
  const toDrive = useRef<HTMLInputElement>(null);

  const browse = async () => {
    if (!drive) return;
    setBusy(true);
    try { const link = await pickDriveImage(drive); if (link) onChange(link); } catch (e) { toast(friendlyError(e), 'bad'); } finally { setBusy(false); }
  };
  const sendToDrive = async (files: FileList | null) => {
    const file = files?.[0];
    if (!file || !drive) return;
    const problem = checkImage(file);
    if (problem) return toast(problem, 'bad');
    setBusy(true);
    try {
      const { link, shared } = await uploadDriveImage(drive, file);
      onChange(link);
      if (!shared) toast('Image déposée dans le Drive, mais non ouverte à « toute personne ayant le lien » : ouvrez son partage dans Drive pour que les collègues la voient.', 'bad');
    } catch (e) { toast(friendlyError(e), 'bad'); } finally { setBusy(false); if (toDrive.current) toDrive.current.value = ''; }
  };

  const pick = async (files: FileList | null) => {
    const file = files?.[0];
    if (!file) return;
    const problem = checkImage(file);
    if (problem) return toast(problem, 'bad');
    setBusy(true);
    try {
      onChange(await api.images.upload(file));
    } catch (e) {
      toast(friendlyError(e), 'bad');
    } finally {
      setBusy(false);
      if (input.current) input.current.value = '';
    }
  };

  return (
    <div className={'f' + (wide ? ' wide' : '')}>
      <label className="lab" htmlFor={`img-${label}`}>{label}</label>
      <div className="row">
        <input id={`img-${label}`} className="in" style={{ flex: 1, minWidth: 180 }} value={value} onChange={(e) => onChange(e.target.value)} placeholder="Lien https://… ou image déposée" />
        <label className="btn sm" style={{ cursor: busy ? 'wait' : 'pointer' }}>
          {busy ? 'Envoi…' : 'Choisir une image'}
          <input ref={input} type="file" accept={IMAGE_ACCEPT} capture={undefined} disabled={busy} aria-label={`Déposer une image : ${label}`}
            style={{ position: 'absolute', width: 1, height: 1, opacity: 0, overflow: 'hidden' }} onChange={(e) => void pick(e.target.files)} />
        </label>
        {drive && <button type="button" className="btn ghost sm" disabled={busy} onClick={() => void browse()} aria-label={`Parcourir le Drive : ${label}`}>Parcourir le Drive</button>}
        {drive?.folderId && (
          <label className="btn ghost sm" style={{ cursor: busy ? 'wait' : 'pointer' }}>
            Déposer dans le Drive
            <input ref={toDrive} type="file" accept={IMAGE_ACCEPT} disabled={busy} aria-label={`Déposer dans le Drive : ${label}`} style={{ position: 'absolute', width: 1, height: 1, opacity: 0, overflow: 'hidden' }} onChange={(e) => void sendToDrive(e.target.files)} />
          </label>
        )}
        {value && <button type="button" className="btn ghost sm" onClick={() => onChange('')}>Retirer</button>}
      </div>
      <ImageHint value={value} />
    </div>
  );
}
