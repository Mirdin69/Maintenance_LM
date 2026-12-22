import { noteBlocks } from '@/lib/releaseNotes';

/** Tailles d'image des notes : petite, moyenne, grande */
export type ImgSize = 's' | 'm' | 'l';
export const IMG_SIZES: ReadonlyArray<[ImgSize, string]> = [['s', 'Petit'], ['m', 'Moyen'], ['l', 'Grand']];
export const IMG_MAX_SIDE = 1600;

const esc = (t: string) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** Dimensions après réduction automatique : le plus grand côté ne dépasse pas `max`, jamais d'agrandissement */
export function fitWithin(w: number, h: number, max = IMG_MAX_SIDE): { w: number; h: number } {
  if (w <= 0 || h <= 0) return { w, h };
  const k = Math.min(1, max / Math.max(w, h));
  return { w: Math.round(w * k), h: Math.round(h * k) };
}

const KEEP = new Set(['P', 'BR', 'STRONG', 'EM', 'U', 'S', 'H2', 'H3', 'UL', 'OL', 'LI', 'BLOCKQUOTE', 'A', 'IMG', 'SPAN', 'HR']);
const RENAME: Record<string, string> = { B: 'STRONG', I: 'EM', STRIKE: 'S', DEL: 'S', DIV: 'P', H1: 'H2', H4: 'H3', H5: 'H3', H6: 'H3' };
const COLOR = /^(#[0-9a-f]{3,8}|rgb\(\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*\d{1,3}\s*\))$/i;
const ALIGN = new Set(['left', 'center', 'right', 'justify']);
const URL_OK = /^(https?:\/\/|mailto:)/i;

function clean(node: Node, doc: Document): Node[] {
  if (node.nodeType === Node.TEXT_NODE) return [doc.createTextNode(node.textContent ?? '')];
  if (node.nodeType !== Node.ELEMENT_NODE) return [];
  const el = node as HTMLElement;
  let tag = el.tagName;
  // <font color> (produit par les éditeurs) devient un <span> coloré
  if (tag === 'FONT') {
    const c = el.getAttribute('color') ?? '';
    const span = doc.createElement('span');
    if (COLOR.test(c)) span.style.color = c;
    el.childNodes.forEach((ch) => clean(ch, doc).forEach((x) => span.appendChild(x)));
    return [span];
  }
  tag = RENAME[tag] ?? tag;
  const kids: Node[] = [];
  el.childNodes.forEach((ch) => kids.push(...clean(ch, doc)));
  if (['SCRIPT', 'STYLE', 'IFRAME', 'OBJECT', 'EMBED', 'FORM', 'INPUT', 'BUTTON', 'TEXTAREA', 'SELECT'].includes(el.tagName)) return [];
  if (!KEEP.has(tag)) return kids; // balise inconnue : on garde son texte
  const out = doc.createElement(tag.toLowerCase());
  if (tag === 'A') {
    const href = el.getAttribute('href') ?? '';
    if (!URL_OK.test(href)) return kids;
    out.setAttribute('href', href); out.setAttribute('target', '_blank'); out.setAttribute('rel', 'noopener noreferrer');
  }
  if (tag === 'IMG') {
    const src = el.getAttribute('src') ?? '';
    if (!/^https?:\/\//i.test(src)) return [];
    out.setAttribute('src', src);
    out.setAttribute('alt', (el.getAttribute('alt') ?? '').slice(0, 200));
    const size = el.getAttribute('data-size');
    out.setAttribute('data-size', size === 's' || size === 'l' ? size : 'm');
    return [out];
  }
  if (tag === 'SPAN') {
    const st = el.style;
    const c = st?.color;
    if (c && COLOR.test(c)) out.style.color = c;
    // gras, italique, souligné et barré écrits en style (copier-coller) deviennent de vraies balises
    let inner: Node[] = kids;
    const wrap = (name: string) => { const w = doc.createElement(name); inner.forEach((k) => w.appendChild(k)); inner = [w]; };
    if (st?.fontWeight === 'bold' || Number(st?.fontWeight) >= 600) wrap('strong');
    if (st?.fontStyle === 'italic') wrap('em');
    if (/underline/.test(st?.textDecoration ?? '')) wrap('u');
    if (/line-through/.test(st?.textDecoration ?? '')) wrap('s');
    if (!out.getAttribute('style')) return inner;
    inner.forEach((k) => out.appendChild(k));
    return [out];
  }
  if (['P', 'H2', 'H3', 'BLOCKQUOTE', 'LI'].includes(tag)) {
    const a = el.style?.textAlign || el.getAttribute('align') || '';
    if (ALIGN.has(a) && a !== 'left') out.style.textAlign = a;
  }
  if (tag === 'HR' || tag === 'BR') return [out];
  kids.forEach((k) => out.appendChild(k));
  return [out];
}

/** Ne garde que la mise en forme prévue : titres, gras, italique, souligné, barré, listes, citation, liens, couleur, alignement, images */
export function sanitizeHtml(html: string): string {
  const doc = new DOMParser().parseFromString(`<body>${html}</body>`, 'text/html');
  const root = doc.createElement('div');
  doc.body.childNodes.forEach((ch) => clean(ch, doc).forEach((x) => root.appendChild(x)));
  return root.innerHTML;
}

/** Contenu d'une note en HTML sûr : les anciennes notes (texte avec puces « - ») sont converties */
export function noteHtml(body: string): string {
  if (/^\s*<[a-z!]/i.test(body)) return sanitizeHtml(body);
  return noteBlocks(body).map((b) => (b.kind === 'p' ? `<p>${esc(b.text)}</p>` : `<ul>${b.items.map((i) => `<li>${esc(i)}</li>`).join('')}</ul>`)).join('');
}

/** Texte brut d'un contenu HTML (pour vérifier qu'une note n'est pas vide) */
export function plainText(html: string): string {
  const d = new DOMParser().parseFromString(`<body>${html}</body>`, 'text/html');
  return (d.body.textContent ?? '').trim() + (d.body.querySelector('img') ? ' [image]' : '');
}

/** Réduit une image déposée (PNG, JPEG, WebP) pour qu'elle ne dépasse pas 1600 px ; les GIF animés et les navigateurs sans canvas gardent l'original */
export async function shrinkImage(file: File, max = IMG_MAX_SIDE): Promise<File> {
  if (file.type === 'image/gif' || typeof createImageBitmap !== 'function' || typeof document === 'undefined') return file;
  try {
    const bmp = await createImageBitmap(file);
    const { w, h } = fitWithin(bmp.width, bmp.height, max);
    if (w === bmp.width && h === bmp.height) { bmp.close?.(); return file; }
    const canvas = document.createElement('canvas');
    canvas.width = w; canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) return file;
    ctx.drawImage(bmp, 0, 0, w, h);
    bmp.close?.();
    const type = file.type === 'image/png' ? 'image/png' : 'image/jpeg';
    const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, type, 0.85));
    if (!blob || blob.size >= file.size) return file;
    return new File([blob], file.name.replace(/\.\w+$/, type === 'image/png' ? '.png' : '.jpg'), { type });
  } catch { return file; }
}
