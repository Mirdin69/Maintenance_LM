import { useMemo } from 'react';
import { useStore } from '@/state/store';
import { useAuth } from '@/state/auth';
import { levelOfGroup } from '@/lib/domain';
import { levelsOfTeacher } from '@/lib/semainier';
import { usePersisted } from '@/hooks/usePersisted';
import type { Level } from '@/lib/types';

/**
 * Niveaux d'un enseignant (d'après ses TP, ses cours et ses groupes) et choix « Mes niveaux uniquement ».
 * `visible` = niveaux à proposer : les siens quand la case est cochée (et qu'il n'enseigne pas partout), sinon tous.
 */
export function useMyLevels(key: string, all: readonly Level[]) {
  const { data } = useStore();
  const { profile } = useAuth();
  const [pref, setPref] = usePersisted<'oui' | 'non'>(key, 'oui', ['oui', 'non']);
  const mine = useMemo(() => levelsOfTeacher(profile, data, levelOfGroup), [profile, data]);
  const restrictable = !!profile && mine.length > 0 && mine.length < all.length;
  const on = restrictable && pref === 'oui';
  const visible = on ? all.filter((l) => mine.includes(l)) : [...all];
  return { mine, restrictable, on, setOn: (v: boolean) => setPref(v ? 'oui' : 'non'), visible };
}
