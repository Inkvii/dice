import { openDB, type DBSchema } from 'idb';
import type { HistoryEntry } from './types';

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
}

/** Identifies this app opening; doubles as the key of its session record. */
export const SESSION_ID = Date.now();

const dbPromise = openDB<DiceDB>('dice', 1, {
  upgrade(db) {
    db.createObjectStore('sessions');
    db.createObjectStore('throws', { autoIncrement: true }).createIndex('sessionId', 'sessionId');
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

/** Every throw ever stored, oldest first, shaped like in-memory history entries. */
export function loadAllThrows(): Promise<HistoryEntry[]> {
  return enqueue(async () => {
    const db = await dbPromise;
    const all = await db.getAll('throws');
    return all.map(({ sessionId: _s, ...rest }, id) => ({ ...rest, id }));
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
