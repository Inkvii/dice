import { openDB, type DBSchema } from 'idb';
import { parseComposition, type Composition, type DieResult, type HistoryEntry, type RollResult } from './types';

/** One persisted throw; the auto-increment key is assigned by IndexedDB. */
export type StoredThrow = Omit<HistoryEntry, 'id'> & { sessionId: number };

interface DiceDB extends DBSchema {
  /** Key = epoch ms of the app opening. */
  sessions: { key: number; value: { startedAt: number } };
  throws: {
    key: number;
    value: StoredThrow;
    indexes: { sessionId: number };
  };
  /** Saved dice compositions, keyed by their name. */
  compositions: { key: string; value: Composition };
}

/** Identifies this app opening; doubles as the key of its session record. */
export const SESSION_ID = Date.now();

const dbPromise = openDB<DiceDB>('dice', 3, {
  async upgrade(db, oldVersion, _newVersion, tx) {
    if (oldVersion < 1) {
      db.createObjectStore('sessions');
      db.createObjectStore('throws', { autoIncrement: true }).createIndex('sessionId', 'sessionId');
    }
    if (oldVersion < 2) db.createObjectStore('compositions', { keyPath: 'name' });
    if (oldVersion === 2) {
      // Version 2 keyed compositions by a generated id; re-key them by name (a later duplicate wins).
      const old = await tx.objectStore('compositions').getAll();
      db.deleteObjectStore('compositions');
      const store = db.createObjectStore('compositions', { keyPath: 'name' });
      for (const c of old) {
        const { id: _id, ...rest } = c as Composition & { id?: string };
        await store.put(rest);
      }
    }
  },
});

// Writes run one after another and reads wait for them, so a read issued right
// after a save always sees it.
let queue: Promise<unknown> = Promise.resolve();
function enqueue<T>(task: () => Promise<T>): Promise<T> {
  const run = queue.then(task);
  queue = run.catch(() => undefined);
  return run;
}

let persistRequested = false;

/** Stores a throw under the current session, creating the session on first use. */
export function saveThrow(entry: HistoryEntry): Promise<void> {
  if (!persistRequested) {
    persistRequested = true;
    void navigator.storage?.persist?.().catch(() => undefined);
  }
  const { id: _id, ...rest } = entry;
  return enqueue(async () => {
    const db = await dbPromise;
    const tx = db.transaction(['sessions', 'throws'], 'readwrite');
    void tx.objectStore('sessions').put({ startedAt: SESSION_ID }, SESSION_ID);
    void tx.objectStore('throws').add({ ...rest, sessionId: SESSION_ID });
    await tx.done;
  });
}

/** Throws stored before faces were keyed by index carry a 1-based `value` instead of `face`. */
function upgradeResult(result: RollResult): RollResult {
  const dice = result.dice.map((d) => {
    const { value, ...die } = d as DieResult & { value?: number };
    return value === undefined ? d : { ...die, face: value - 1 };
  });
  return { ...result, dice };
}

/** Every throw ever stored, oldest first, shaped like in-memory history entries. */
export function loadAllThrows(): Promise<HistoryEntry[]> {
  return enqueue(async () => {
    const db = await dbPromise;
    const all = await db.getAll('throws');
    return all.map(({ sessionId: _s, ...rest }, id) => ({ ...rest, result: upgradeResult(rest.result), id }));
  });
}

/** Deletes every stored session and throw. */
export function clearHistory(): Promise<void> {
  return enqueue(async () => {
    const db = await dbPromise;
    const tx = db.transaction(['sessions', 'throws'], 'readwrite');
    void tx.objectStore('sessions').clear();
    void tx.objectStore('throws').clear();
    await tx.done;
  });
}

/** All saved compositions, in the order they were created. */
export function loadCompositions(): Promise<Composition[]> {
  return enqueue(async () => {
    const db = await dbPromise;
    const all = await db.getAll('compositions');
    return all.flatMap((c) => parseComposition(c) ?? []);
  });
}

export function saveComposition(composition: Composition): Promise<void> {
  return enqueue(async () => {
    const db = await dbPromise;
    await db.put('compositions', composition);
  });
}

export function deleteComposition(name: string): Promise<void> {
  return enqueue(async () => {
    const db = await dbPromise;
    await db.delete('compositions', name);
  });
}

/** Adds compositions that are not stored yet; existing ones with the same name are left untouched. */
export function importCompositions(list: readonly Composition[]): Promise<void> {
  return enqueue(async () => {
    const db = await dbPromise;
    const tx = db.transaction('compositions', 'readwrite');
    for (const c of list) {
      if ((await tx.store.getKey(c.name)) === undefined) void tx.store.add(c);
    }
    await tx.done;
  });
}
