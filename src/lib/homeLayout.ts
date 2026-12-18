/** Disposition de l'accueil choisie par chaque utilisateur : ordre des blocs et blocs masqués (mémorisés dans son navigateur) */
export interface HomeLayout { order: string[]; hidden: string[] }

export function parseLayout(raw: string | null | undefined, ids: readonly string[]): HomeLayout {
  let order: string[] = []; let hidden: string[] = [];
  try {
    const o = JSON.parse(raw || '{}') as Partial<HomeLayout>;
    if (Array.isArray(o.order)) order = o.order.filter((x): x is string => typeof x === 'string');
    if (Array.isArray(o.hidden)) hidden = o.hidden.filter((x): x is string => typeof x === 'string');
  } catch { /* disposition illisible : celle par défaut */ }
  // blocs inconnus écartés, nouveaux blocs ajoutés à leur place par défaut (après le bloc qui les précède)
  const known = order.filter((x, i) => ids.includes(x) && order.indexOf(x) === i);
  for (const [i, id] of ids.entries()) {
    if (known.includes(id)) continue;
    const prev = ids.slice(0, i).reverse().find((p) => known.includes(p));
    known.splice(prev ? known.indexOf(prev) + 1 : 0, 0, id);
  }
  return { order: known, hidden: hidden.filter((x) => ids.includes(x)) };
}

export const serializeLayout = (l: HomeLayout) => JSON.stringify(l);

export function moveBlock(l: HomeLayout, id: string, dir: -1 | 1): HomeLayout {
  const i = l.order.indexOf(id); const j = i + dir;
  if (i < 0 || j < 0 || j >= l.order.length) return l;
  const order = [...l.order]; [order[i], order[j]] = [order[j], order[i]];
  return { ...l, order };
}

export const toggleBlock = (l: HomeLayout, id: string): HomeLayout => ({ ...l, hidden: l.hidden.includes(id) ? l.hidden.filter((x) => x !== id) : [...l.hidden, id] });
