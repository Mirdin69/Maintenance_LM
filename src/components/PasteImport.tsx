import { useMemo, useState } from 'react';
import { parsePaste } from '@/lib/paste';
import { downloadBlob } from '@/components/ui';

/** Coller plusieurs lignes depuis Excel : un aperçu, puis un seul clic pour tout ajouter */
export function PasteImport({ columns, summary, onImport, max = 200, notes, parse, template, fileToText }: {
  columns: string[];
  summary: string;
  onImport: (rows: string[][]) => Promise<boolean>;
  max?: number;
  /** Remarques sur les lignes collées (valeurs inconnues, lignes ignorées) */
  notes?: (rows: string[][]) => string[];
  /** Lecture personnalisée du texte collé (par exemple colonnes retrouvées par leur en-tête) */
  parse?: (text: string) => string[][];
  /** Fichier type à télécharger */
  template?: { filename: string; build: () => Promise<Blob> };
  /** Lecture d'un fichier Excel ou CSV choisi par la personne, rendu en texte tabulé */
  fileToText?: (file: File) => Promise<string>;
}) {
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [fileError, setFileError] = useState<string | null>(null);
  const rows = useMemo(() => (parse ? parse(text) : parsePaste(text, columns)).slice(0, max), [text, columns, max, parse]);
  const remarks = useMemo(() => (notes ? notes(rows) : []), [notes, rows]);
  return (
    <details className="add no-print">
      <summary>{summary}</summary>
      <div className="add-body stack">
        <p className="muted small">Collez des lignes copiées depuis Excel. Colonnes attendues, dans cet ordre : <b>{columns.join(' · ')}</b>. {parse ? 'Avec une ligne d’en-tête, les colonnes sont reconnues par leur nom, dans n’importe quel ordre.' : 'La première ligne est ignorée si c’est un en-tête.'} {max} lignes au plus.</p>
        {(template || fileToText) && (
          <div className="row" style={{ flexWrap: 'wrap' }}>
            {template && <button type="button" className="btn ghost sm" onClick={async () => downloadBlob(template.filename, await template.build())}>Télécharger le fichier type</button>}
            {fileToText && (
              <label className="btn ghost sm">Charger un fichier Excel
                <input type="file" accept=".xlsx,.csv,.txt" hidden aria-label="Fichier à importer" onChange={async (e) => {
                  const f = e.target.files?.[0]; e.target.value = '';
                  if (!f) return;
                  try { setFileError(null); setText(await fileToText(f)); } catch (err) { setFileError(err instanceof Error ? err.message : 'Fichier illisible.'); }
                }} />
              </label>
            )}
          </div>
        )}
        {fileError && <p className="alert" role="alert">{fileError}</p>}
        <textarea className="in" rows={5} aria-label="Lignes à importer" value={text} onChange={(e) => setText(e.target.value)} placeholder={columns.join('\t')} />
        {rows.length > 0 && <p><b>{rows.length}</b> ligne{rows.length > 1 ? 's' : ''} prête{rows.length > 1 ? 's' : ''} : {rows.slice(0, 3).map((r) => r[0]).join(', ')}{rows.length > 3 ? '…' : ''}</p>}
        {remarks.length > 0 && (
          <div className="alert" role="status"><b>À vérifier</b><ul>{remarks.slice(0, 10).map((m) => <li key={m}>{m}</li>)}</ul>{remarks.length > 10 && <p className="small">… et {remarks.length - 10} autre(s).</p>}</div>
        )}
        <div className="actions">
          <button type="button" className="btn sm" disabled={!rows.length || busy} onClick={async () => { setBusy(true); const ok = await onImport(rows); setBusy(false); if (ok) setText(''); }}>
            {busy ? 'Import…' : `Importer ${rows.length || ''} ligne${rows.length > 1 ? 's' : ''}`}
          </button>
        </div>
      </div>
    </details>
  );
}
