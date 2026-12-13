import { useSyncExternalStore } from 'react';

/** Dernière action annulable : le bouton « Annuler » du semainier la reprend quand le message a disparu */
export interface LastUndo { label: string; run: () => Promise<void> }
let current: LastUndo | null = null;
const subs = new Set<() => void>();
const emit = () => subs.forEach((f) => f());
export const lastUndo = {
  set(v: LastUndo | null) { current = v; emit(); },
  get: () => current,
  subscribe(f: () => void) { subs.add(f); return () => { subs.delete(f); }; },
};
export const useLastUndo = () => useSyncExternalStore(lastUndo.subscribe, lastUndo.get);
