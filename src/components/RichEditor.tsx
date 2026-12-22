import { useEffect, useRef, useState } from 'react';
import { api } from '@/lib/api';
import { IMAGE_ACCEPT, checkImage } from '@/lib/images';
import { IMG_SIZES, sanitizeHtml, shrinkImage, type ImgSize } from '@/lib/richText';
import { friendlyError, useToast } from '@/state/toast';

const COLORS: Array<[string, string]> = [['#000000', 'Noir'], ['#c0392b', 'Rouge'], ['#d98a00', 'Orange'], ['#2e8b57', 'Vert'], ['#1f6feb', 'Bleu'], ['#7d3cba', 'Violet'], ['#6b7280', 'Gris']];

/** Éditeur de texte riche : titres, gras, italique, souligné, barré, listes, citation, lien, couleur, alignement et images en 3 tailles */
export function RichEditor({ value, onChange, label }: { value: string; onChange: (html: string) => void; label: string }) {
  const toast = useToast();
  const ref = useRef<HTMLDivElement>(null);
  const file = useRef<HTMLInputElement>(null);
  const saved = useRef<Range | null>(null);
  const [img, setImg] = useState<HTMLImageElement | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => { if (ref.current && ref.current.innerHTML !== value) ref.current.innerHTML = value; }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const emit = () => { if (ref.current) onChange(sanitizeHtml(ref.current.innerHTML)); };
  const keepRange = () => { const s = window.getSelection(); if (s && s.rangeCount && ref.current?.contains(s.anchorNode)) saved.current = s.getRangeAt(0).cloneRange(); };
  const restore = () => { ref.current?.focus(); const s = window.getSelection(); if (s && saved.current) { s.removeAllRanges(); s.addRange(saved.current); } };
  const cmd = (name: string, arg?: string) => { restore(); document.execCommand('styleWithCSS', false, ['foreColor', 'justifyLeft', 'justifyCenter', 'justifyRight'].includes(name) ? 'true' : 'false'); document.execCommand(name, false, arg); emit(); keepRange(); };
  const block = (tag: string) => cmd('formatBlock', tag);

  const addImage = async (files: FileList | null) => {
    const f = files?.[0];
    if (!f) return;
    const problem = checkImage(f);
    if (problem) return toast(problem, 'bad');
    setBusy(true);
    try {
      const url = await api.images.upload(await shrinkImage(f));
      restore();
      document.execCommand('insertHTML', false, `<img src="${url.replace(/"/g, '%22')}" alt="" data-size="m">`);
      emit();
    } catch (e) { toast(friendlyError(e), 'bad'); } finally { setBusy(false); if (file.current) file.current.value = ''; }
  };
  const resize = (s: ImgSize) => { if (!img) return; img.setAttribute('data-size', s); emit(); setImg(null); setImg(img); };
  const link = () => {
    const url = window.prompt('Adresse du lien (https://…)', 'https://');
    if (url && /^(https?:\/\/|mailto:)/i.test(url)) cmd('createLink', url);
  };
  const btn = (text: string, title: string, on: () => void, extra?: string) => (
    <button type="button" className={`btn ghost sm ${extra ?? ''}`} title={title} aria-label={title} onMouseDown={(e) => { e.preventDefault(); keepRange(); }} onClick={on}>{text}</button>
  );

  return (
    <div className="rich">
      <div className="rich-bar row" role="toolbar" aria-label={`Mise en forme : ${label}`} style={{ flexWrap: 'wrap' }}>
        {btn('Titre', 'Mettre en titre', () => block('H2'))}
        {btn('Sous-titre', 'Mettre en sous-titre', () => block('H3'))}
        {btn('Texte', 'Paragraphe', () => block('P'))}
        {btn('G', 'Gras', () => cmd('bold'), 'b')}
        {btn('I', 'Italique', () => cmd('italic'), 'i')}
        {btn('S', 'Souligné', () => cmd('underline'), 'u')}
        {btn('B̶', 'Barré', () => cmd('strikeThrough'))}
        {btn('• Liste', 'Liste à puces', () => cmd('insertUnorderedList'))}
        {btn('1. Liste', 'Liste numérotée', () => cmd('insertOrderedList'))}
        {btn('❝', 'Citation', () => block('BLOCKQUOTE'))}
        {btn('⇤', 'Aligner à gauche', () => cmd('justifyLeft'))}
        {btn('↔', 'Centrer', () => cmd('justifyCenter'))}
        {btn('⇥', 'Aligner à droite', () => cmd('justifyRight'))}
        {btn('🔗', 'Lien', link)}
        <select className="in" aria-label="Couleur du texte" defaultValue="" onMouseDown={keepRange} onChange={(e) => { if (e.target.value) cmd('foreColor', e.target.value); e.target.value = ''; }} style={{ width: 'auto' }}>
          <option value="">Couleur</option>
          {COLORS.map(([c, n]) => <option key={c} value={c} style={{ color: c }}>{n}</option>)}
        </select>
        <label className="btn ghost sm" style={{ cursor: busy ? 'wait' : 'pointer' }} onMouseDown={keepRange}>
          {busy ? 'Envoi…' : '🖼 Image'}
          <input ref={file} type="file" accept={IMAGE_ACCEPT} disabled={busy} aria-label="Insérer une image" style={{ position: 'absolute', width: 1, height: 1, opacity: 0, overflow: 'hidden' }} onChange={(e) => void addImage(e.target.files)} />
        </label>
        {btn('Effacer la mise en forme', 'Effacer la mise en forme', () => cmd('removeFormat'))}
      </div>
      {img && (
        <div className="row rich-img" role="group" aria-label="Taille de l’image sélectionnée">
          <span className="muted small">Image :</span>
          {IMG_SIZES.map(([s, l]) => <button key={s} type="button" className="btn ghost sm" aria-pressed={img.getAttribute('data-size') === s} onClick={() => resize(s)}>{l}</button>)}
          <button type="button" className="btn ghost sm" onClick={() => { img.remove(); setImg(null); emit(); }}>Retirer l’image</button>
        </div>
      )}
      <div ref={ref} className="in rich-area note-html" contentEditable suppressContentEditableWarning role="textbox" aria-multiline="true" aria-label={label}
        onInput={emit} onBlur={() => { keepRange(); emit(); }} onKeyUp={keepRange} onMouseUp={keepRange}
        onClick={(e) => { const t = e.target as HTMLElement; setImg(t.tagName === 'IMG' ? (t as HTMLImageElement) : null); }}
        onPaste={(e) => { e.preventDefault(); const html = e.clipboardData.getData('text/html'); document.execCommand('insertHTML', false, html ? sanitizeHtml(html) : e.clipboardData.getData('text/plain').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/\n/g, '<br>')); emit(); }} />
    </div>
  );
}
