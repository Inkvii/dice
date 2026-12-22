import { importCompositions } from './db';
import { parseComposition } from './types';

const LEGACY_KEY = 'dice.compositions';

/**
 * Moves compositions from local storage (where they used to live) into IndexedDB,
 * then deletes the local storage entry. Safe to call on every load: it does nothing
 * once the key is gone, and the key is only removed after the import succeeded.
 *
 * @deprecated One-off migration for users of the local-storage version. Remove it,
 * together with its call in `useCompositions`, once nobody can still have that data.
 */
export async function migrateLegacyCompositions(): Promise<void> {
  let raw: string | null;
  try {
    raw = localStorage.getItem(LEGACY_KEY);
  } catch {
    return; // Local storage unavailable.
  }
  if (raw === null) return;
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return; // Unreadable: leave it untouched rather than destroy it.
  }
  const list = Array.isArray(parsed) ? parsed.flatMap((c) => parseComposition(c) ?? []) : [];
  // The old format also had generated ids; compositions are keyed by name now, so a later duplicate wins.
  const byName = new Map(list.map((c) => [c.name, c]));
  await importCompositions([...byName.values()]);
  localStorage.removeItem(LEGACY_KEY);
}
