import { useCallback, useEffect, useState } from 'react';
import { deleteComposition, loadCompositions, saveComposition } from '../engine/db';
import { migrateLegacyCompositions } from '../engine/legacyCompositions';
import { parseStyles, type Composition, type DiceConfig, type DiceStyles } from '../engine/types';

/** Saved dice compositions, persisted in IndexedDB. Starts empty until the stored ones are loaded. */
export function useCompositions() {
  const [compositions, setCompositions] = useState<Composition[]>([]);

  useEffect(() => {
    let active = true;
    // @deprecated The migration step goes away together with `migrateLegacyCompositions`.
    migrateLegacyCompositions()
      .catch(() => undefined)
      .then(loadCompositions)
      .then(
        (stored) => {
          // Keep anything added while loading.
          if (active) setCompositions((now) => [...stored, ...now.filter((c) => !stored.some((s) => s.name === c.name))]);
        },
        () => undefined,
      );
    return () => {
      active = false;
    };
  }, []);

  const add = useCallback((name: string, config: DiceConfig, styles: DiceStyles) => {
    const composition: Composition = {
      name,
      config: { ...config },
      styles: parseStyles(styles),
    };
    // Saving under an existing name replaces that composition in place.
    setCompositions((list) =>
      list.some((c) => c.name === name) ? list.map((c) => (c.name === name ? composition : c)) : [...list, composition],
    );
    saveComposition(composition).catch(() => undefined);
  }, []);

  const remove = useCallback((name: string) => {
    setCompositions((list) => list.filter((c) => c.name !== name));
    deleteComposition(name).catch(() => undefined);
  }, []);

  return { compositions, add, remove };
}
