/**
 * Persistent audience-output state store (IndexedDB).
 *
 * Keeps the latest valid audience output snapshot plus its ordering metadata
 * (session, sequence, timestamp, message id) across control-panel reloads,
 * audience-display reloads, relay interruptions and browser restarts.
 *
 * The store uses its own small database so it never changes the existing
 * `shiloh-db` application database or its records. Every operation is
 * additive and failure-safe: when IndexedDB is unavailable the app falls back
 * to localStorage and in-memory state without breaking projection.
 */
import type { LiveState } from '../../types';

export interface OutputOrder {
  session: string;
  seq: number;
  ts: number;
  messageId: string;
}

export interface PersistedAudienceOutput {
  state: LiveState | null;
  order: OutputOrder | null;
  cleared: boolean;
  updatedAt: number;
  /** Whether automatic projection updates were active when last saved. */
  projectionActive?: boolean;
}

const DB_NAME = 'oriens-output';
const DB_VERSION = 1;
const STORE = 'output';
const KEY = 'oriens-output';
const LEGACY_LS_KEY = 'oriens-live-state';

let dbPromise: Promise<IDBDatabase> | null = null;

function openDb(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    let request: IDBOpenDBRequest;
    try {
      request = indexedDB.open(DB_NAME, DB_VERSION);
    } catch (err) {
      reject(err);
      return;
    }
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE);
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('IndexedDB open failed'));
    request.onblocked = () => reject(new Error('IndexedDB open blocked'));
  });
  dbPromise.catch(() => {
    dbPromise = null;
  });
  return dbPromise;
}

function requestResult<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('IndexedDB request failed'));
  });
}

function txComplete(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('IndexedDB transaction failed'));
    tx.onabort = () => reject(tx.error ?? new Error('IndexedDB transaction aborted'));
  });
}

function isOutputOrder(value: unknown): value is OutputOrder {
  if (!value || typeof value !== 'object') return false;
  const order = value as Partial<OutputOrder>;
  return (
    typeof order.session === 'string' &&
    order.session.length > 0 &&
    typeof order.seq === 'number' &&
    Number.isInteger(order.seq) &&
    order.seq >= 0 &&
    typeof order.ts === 'number' &&
    Number.isFinite(order.ts) &&
    typeof order.messageId === 'string'
  );
}

function normalizeStored(raw: unknown): PersistedAudienceOutput | null {
  if (!raw || typeof raw !== 'object') return null;
  const record = raw as Partial<PersistedAudienceOutput>;
  const state =
    record.state && typeof record.state === 'object' ? (record.state as LiveState) : null;
  const order = isOutputOrder(record.order) ? record.order : null;
  const cleared = record.cleared === true;
  if (!state && !cleared && typeof record.projectionActive !== 'boolean') return null;
  return {
    state,
    order,
    cleared,
    updatedAt: typeof record.updatedAt === 'number' ? record.updatedAt : 0,
    ...(typeof record.projectionActive === 'boolean'
      ? { projectionActive: record.projectionActive }
      : {}),
  };
}

function readLocalStorage(): PersistedAudienceOutput | null {
  try {
    if (typeof localStorage === 'undefined') return null;
    const raw = localStorage.getItem(KEY);
    if (!raw) return null;
    return normalizeStored(JSON.parse(raw));
  } catch {
    return null;
  }
}

function writeLocalStorage(record: PersistedAudienceOutput): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(KEY, JSON.stringify(record));
    if (record.state) {
      // Backward-compatible mirror for legacy recovery readers and tools.
      localStorage.setItem(LEGACY_LS_KEY, JSON.stringify(record.state));
    }
  } catch {
    /* storage may be full or unavailable */
  }
}

/** Read the latest persisted audience output (IndexedDB, then localStorage). */
export async function loadPersistedAudienceOutput(): Promise<PersistedAudienceOutput | null> {
  try {
    const db = await openDb();
    const tx = db.transaction(STORE, 'readonly');
    const raw = await requestResult(tx.objectStore(STORE).get(KEY));
    const stored = normalizeStored(raw);
    if (stored) return stored;
  } catch {
    /* fall through to localStorage */
  }
  return readLocalStorage();
}

/** Read synchronously from localStorage for immediate first paint. */
export function loadPersistedAudienceOutputSync(): PersistedAudienceOutput | null {
  return readLocalStorage();
}

/** Read legacy live-state storage for backward-compatible recovery. */
export function loadLegacyLiveState(): LiveState | null {
  try {
    if (typeof localStorage === 'undefined') return null;
    const raw = localStorage.getItem(LEGACY_LS_KEY);
    if (!raw) return null;
    return normalizeStored({ state: JSON.parse(raw), cleared: false })?.state ?? null;
  } catch {
    return null;
  }
}

let writeChain: Promise<void> = Promise.resolve();

function enqueueWrite(task: () => Promise<void>): Promise<void> {
  writeChain = writeChain.then(task, task).catch(() => undefined);
  return writeChain;
}

async function writeRecordToDb(record: PersistedAudienceOutput): Promise<boolean> {
  try {
    const db = await openDb();
    const tx = db.transaction(STORE, 'readwrite');
    tx.objectStore(STORE).put(record, KEY);
    await txComplete(tx);
    return true;
  } catch {
    return false;
  }
}

/**
 * Persist the latest valid audience output; never throws to callers.
 * The localStorage mirror is written synchronously for immediate recovery;
 * IndexedDB writes are serialized so projection metadata and output content
 * cannot race and overwrite each other out of order.
 */
export async function savePersistedAudienceOutput(
  record: PersistedAudienceOutput,
): Promise<boolean> {
  const existing = readLocalStorage();
  const projectionActive =
    typeof record.projectionActive === 'boolean'
      ? record.projectionActive
      : existing?.projectionActive;
  const normalized: PersistedAudienceOutput = {
    state: record.state,
    order: record.order,
    cleared: record.cleared,
    updatedAt: record.updatedAt,
    ...(typeof projectionActive === 'boolean' ? { projectionActive } : {}),
  };
  // Local mirror first so a subsequent read after crash still sees something.
  writeLocalStorage(normalized);
  let ok = false;
  await enqueueWrite(async () => {
    ok = await writeRecordToDb(normalized);
  });
  return ok;
}

/**
 * Persist only the projection-mode flag, preserving the latest output state.
 * The localStorage mirror updates synchronously; the IndexedDB merge runs in
 * the shared write queue after any in-flight output publish/clear so stale
 * content can never be written back by a projection metadata update.
 */
export function persistProjectionActive(projectionActive: boolean): Promise<void> {
  const syncExisting = readLocalStorage() ?? {
    state: null,
    order: null,
    cleared: false,
    updatedAt: Date.now(),
  };
  writeLocalStorage({ ...syncExisting, projectionActive });
  return enqueueWrite(async () => {
    const existing = (await loadPersistedAudienceOutput()) ?? readLocalStorage() ?? syncExisting;
    const merged: PersistedAudienceOutput = { ...existing, projectionActive };
    writeLocalStorage(merged);
    await writeRecordToDb(merged);
  });
}

/** Wait for all queued output/projection writes to reach IndexedDB. */
export async function flushProjectionStatePersistence(): Promise<void> {
  await writeChain;
}

/**
 * Authoritative persisted projection-mode state (IndexedDB + localStorage
 * mirror). Fails closed: if either persisted source reports projection active,
 * service-worker update activation is blocked. Used before applying an update.
 */
export async function isProjectionActivePersisted(): Promise<boolean> {
  await flushProjectionStatePersistence();
  const stored = await loadPersistedAudienceOutput();
  const syncStored = loadPersistedAudienceOutputSync();
  return stored?.projectionActive === true || syncStored?.projectionActive === true;
}

/** Clear the persisted output (explicit clear operation). */
export async function persistAudienceClear(order: OutputOrder): Promise<boolean> {
  const existing = readLocalStorage();
  return savePersistedAudienceOutput({
    state: null,
    order,
    cleared: true,
    updatedAt: order.ts,
    ...(typeof existing?.projectionActive === 'boolean'
      ? { projectionActive: existing.projectionActive }
      : {}),
  });
}

/** Remove all persisted output state (test/teardown helper). */
export async function resetPersistedAudienceOutput(): Promise<void> {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.removeItem(KEY);
      localStorage.removeItem(LEGACY_LS_KEY);
    }
  } catch {
    /* ignore */
  }
  await enqueueWrite(async () => {
    try {
      const db = await openDb();
      const tx = db.transaction(STORE, 'readwrite');
      tx.objectStore(STORE).delete(KEY);
      await txComplete(tx);
    } catch {
      /* ignore */
    }
  });
}

/** Replace the in-memory DB handle for tests (not required in normal usage). */
export function resetOutputDbHandleForTests(): void {
  dbPromise = null;
}
