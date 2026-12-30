/**
 * Persistent audience-output state store (IndexedDB + localStorage mirror).
 *
 * Persisted state has two independently versioned dimensions:
 *
 *  A. Audience content: state, order (session/seq/ts/messageId), cleared,
 *     updatedAt. Reconciled with the session-aware envelope ordering rule in
 *     protocol.ts (same session: seq; different session: strictly newer ts).
 *  B. Projection metadata: projectionActive + explicit monotonic
 *     projectionRevision. The audience envelope sequence is never used as the
 *     projection metadata revision.
 *
 * Reads reconcile IndexedDB and the localStorage mirror; writes are serialized
 * and reconcile both sources before writing so neither backend can roll back
 * newer content or newer projection metadata from the other. A failed write to
 * one backend never corrupts the other.
 *
 * The store uses its own small database so it never changes the existing
 * `shiloh-db` application database or its records.
 */
import type { LiveState } from '../../types';
import { classifyAudienceEnvelope } from './protocol';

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
  /**
   * Explicit monotonic revision for projection metadata (independent from the
   * audience content envelope sequence). Legacy records without it are treated
   * as revision 0.
   */
  projectionRevision?: number;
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
  const projectionActive =
    typeof record.projectionActive === 'boolean' ? record.projectionActive : undefined;
  const projectionRevision =
    typeof record.projectionRevision === 'number' &&
    Number.isFinite(record.projectionRevision) &&
    record.projectionRevision >= 0
      ? Math.floor(record.projectionRevision)
      : undefined;
  if (!state && !cleared && projectionActive === undefined) return null;
  return {
    state,
    order,
    cleared,
    updatedAt:
      typeof record.updatedAt === 'number' && Number.isFinite(record.updatedAt)
        ? record.updatedAt
        : 0,
    ...(projectionActive !== undefined ? { projectionActive } : {}),
    ...(projectionRevision !== undefined ? { projectionRevision } : {}),
  };
}

function revisionOf(record: PersistedAudienceOutput | null): number {
  return record && typeof record.projectionRevision === 'number' ? record.projectionRevision : 0;
}

function hasProjectionMetadata(record: PersistedAudienceOutput | null): boolean {
  return Boolean(record && typeof record.projectionActive === 'boolean');
}

interface ContentFields {
  state: LiveState | null;
  order: OutputOrder | null;
  cleared: boolean;
  updatedAt: number;
}

function contentOf(record: PersistedAudienceOutput): ContentFields {
  return {
    state: record.state,
    order: record.order,
    cleared: record.cleared,
    updatedAt: record.updatedAt,
  };
}

/**
 * Reconcile two audience-content snapshots by the session-aware envelope
 * ordering rule. Explicit CLEAR always wins over a duplicate envelope so an
 * older copy of the same message can never resurrect previously cleared output.
 */
function reconcileContent(existing: ContentFields, incoming: ContentFields): ContentFields {
  if (existing.order && incoming.order) {
    const disposition = classifyAudienceEnvelope(incoming.order, existing.order);
    if (disposition === 'apply') return { ...incoming };
    if (disposition === 'stale') return { ...existing };
    // Same envelope (duplicate): never resurrect output from a clear.
    if (existing.cleared || incoming.cleared) {
      return { ...(existing.cleared ? existing : incoming) };
    }
    if (!existing.state && incoming.state) return { ...incoming };
    if (!incoming.state && existing.state) return { ...existing };
    return incoming.updatedAt > existing.updatedAt ? { ...incoming } : { ...existing };
  }
  if (existing.order) return { ...existing };
  if (incoming.order) return { ...incoming };
  if (existing.cleared || incoming.cleared) {
    if (existing.cleared && incoming.cleared) {
      return incoming.updatedAt > existing.updatedAt ? { ...incoming } : { ...existing };
    }
    return existing.cleared ? { ...existing } : { ...incoming };
  }
  if (existing.state && !incoming.state) return { ...existing };
  if (incoming.state && !existing.state) return { ...incoming };
  if (existing.state || incoming.state) {
    return incoming.updatedAt > existing.updatedAt ? { ...incoming } : { ...existing };
  }
  return {
    state: null,
    order: null,
    cleared: false,
    updatedAt: Math.max(existing.updatedAt, incoming.updatedAt),
  };
}

/**
 * Reconcile two persisted records:
 *  - audience content by session-aware envelope ordering;
 *  - projection metadata by its own explicit monotonic revision.
 * Exported for persistence regression tests.
 */
export function reconcilePersistedRecords(
  a: PersistedAudienceOutput | null,
  b: PersistedAudienceOutput | null,
): PersistedAudienceOutput | null {
  if (!a && !b) return null;
  if (!a) return b ? { ...contentOf(b), ...metadataOf(b) } : null;
  if (!b) return { ...contentOf(a), ...metadataOf(a) };

  // ---- Audience content reconciliation -----------------------------------
  const content = reconcileContent(contentOf(a), contentOf(b));

  // ---- Projection metadata reconciliation --------------------------------
  const metaA = hasProjectionMetadata(a);
  const metaB = hasProjectionMetadata(b);
  let projectionActive: boolean | undefined;
  let projectionRevision: number | undefined;
  if (metaA && metaB) {
    const revA = revisionOf(a);
    const revB = revisionOf(b);
    if (revA > revB) {
      projectionActive = a.projectionActive;
      projectionRevision = revA;
    } else if (revB > revA) {
      projectionActive = b.projectionActive;
      projectionRevision = revB;
    } else if (a.projectionActive === b.projectionActive) {
      projectionActive = a.projectionActive;
      projectionRevision = revA;
    } else {
      // Conflicting metadata at the same revision (e.g. legacy records without
      // a revision): fail closed for update safety.
      projectionActive = true;
      projectionRevision = revA;
    }
  } else if (metaA) {
    projectionActive = a.projectionActive;
    projectionRevision = revisionOf(a);
  } else if (metaB) {
    projectionActive = b.projectionActive;
    projectionRevision = revisionOf(b);
  }

  return {
    ...content,
    ...(projectionActive !== undefined ? { projectionActive, projectionRevision } : {}),
  };
}

function metadataOf(record: PersistedAudienceOutput | null): Partial<PersistedAudienceOutput> {
  if (!record || typeof record.projectionActive !== 'boolean') return {};
  return {
    projectionActive: record.projectionActive,
    projectionRevision: revisionOf(record),
  };
}

interface ReadResult {
  record: PersistedAudienceOutput | null;
  available: boolean;
}

function readLocalStorageResult(): ReadResult {
  if (typeof localStorage === 'undefined') return { record: null, available: false };
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return { record: null, available: true };
    return { record: normalizeStored(JSON.parse(raw)), available: true };
  } catch {
    return { record: null, available: false };
  }
}

function readLocalStorage(): PersistedAudienceOutput | null {
  return readLocalStorageResult().record;
}

function writeLocalStorage(record: PersistedAudienceOutput): boolean {
  try {
    if (typeof localStorage === 'undefined') return false;
    localStorage.setItem(KEY, JSON.stringify(record));
    if (record.state) {
      // Backward-compatible mirror for legacy recovery readers and tools.
      localStorage.setItem(LEGACY_LS_KEY, JSON.stringify(record.state));
    }
    return true;
  } catch {
    return false;
  }
}

async function readIdbRecord(): Promise<ReadResult> {
  try {
    const db = await openDb();
    const tx = db.transaction(STORE, 'readonly');
    const raw = await requestResult(tx.objectStore(STORE).get(KEY));
    return { record: normalizeStored(raw), available: true };
  } catch {
    return { record: null, available: false };
  }
}

async function reconcileStores(): Promise<{
  record: PersistedAudienceOutput | null;
  idbAvailable: boolean;
  lsAvailable: boolean;
}> {
  const [idb, ls] = await Promise.all([readIdbRecord(), Promise.resolve(readLocalStorageResult())]);
  const record = reconcilePersistedRecords(idb.record, ls.record);
  return { record, idbAvailable: idb.available, lsAvailable: ls.available };
}

/** Read the reconciled persisted audience output (IndexedDB + localStorage). */
export async function loadPersistedAudienceOutput(): Promise<PersistedAudienceOutput | null> {
  const { record } = await reconcileStores();
  return record;
}

/**
 * Read synchronously from localStorage for immediate first paint. Authoritative
 * cross-backend reconciliation is performed asynchronously by
 * loadPersistedAudienceOutput().
 */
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

function enqueueWrite<T>(task: () => Promise<T>): Promise<T> {
  const result = writeChain.then(task, task);
  writeChain = result.then(
    () => undefined,
    () => undefined,
  );
  return result;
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

function normalizedIncoming(record: PersistedAudienceOutput): PersistedAudienceOutput {
  const projectionActive =
    typeof record.projectionActive === 'boolean' ? record.projectionActive : undefined;
  const projectionRevision =
    typeof record.projectionRevision === 'number' &&
    Number.isFinite(record.projectionRevision) &&
    record.projectionRevision >= 0
      ? Math.floor(record.projectionRevision)
      : undefined;
  return {
    state: record.state,
    order: record.order,
    cleared: record.cleared === true,
    updatedAt: record.updatedAt,
    ...(projectionActive !== undefined ? { projectionActive } : {}),
    ...(projectionRevision !== undefined ? { projectionRevision } : {}),
  };
}

function hasContentOrder(record: PersistedAudienceOutput): boolean {
  return Boolean(record.order);
}

/**
 * Reconcile an incoming write against the existing persisted record.
 * Incoming content older than existing content is ignored (existing newer
 * content preserved). Projection metadata:
 *  - no incoming projectionActive: existing reconciled metadata preserved;
 *  - incoming projectionActive + projectionRevision: independent authority;
 *    higher revision wins even when the accompanying content is stale;
 *  - incoming projectionActive without revision: legacy metadata, only applied
 *    when the accompanying content is accepted and no explicit metadata
 *    revision exists yet (a stale snapshot is not a Project/Stop action).
 */
function mergeIncomingWrite(
  incoming: PersistedAudienceOutput,
  existing: PersistedAudienceOutput | null,
): PersistedAudienceOutput {
  const incomingHasContent =
    hasContentOrder(incoming) || incoming.state !== null || incoming.cleared;

  // Audience content and projection metadata are reconciled independently:
  // a stale content write can never roll back newer content, but it also must
  // not discard newer projection metadata (and vice versa).
  const content = existing
    ? incomingHasContent
      ? reconcileContent(contentOf(existing), contentOf(incoming))
      : contentOf(existing)
    : contentOf(incoming);

  let incomingContentAccepted = true;
  if (existing && incomingHasContent) {
    if (incoming.order && existing.order) {
      incomingContentAccepted =
        classifyAudienceEnvelope(incoming.order, existing.order) !== 'stale';
    } else if (!incoming.order && existing.order) {
      // An orderless content write cannot override an ordered accepted output.
      incomingContentAccepted = false;
    }
  }

  // ---- Metadata merge -----------------------------------------------------
  const incomingMeta = typeof incoming.projectionActive === 'boolean';
  if (!incomingMeta) {
    return { ...content, ...metadataOf(existing) };
  }
  const existingRev = revisionOf(existing);
  if (typeof incoming.projectionRevision === 'number') {
    const incomingRev = incoming.projectionRevision;
    if (incomingRev > existingRev) {
      return {
        ...content,
        projectionActive: incoming.projectionActive,
        projectionRevision: incomingRev,
      };
    }
    if (incomingRev < existingRev) {
      return { ...content, ...metadataOf(existing) };
    }
    // Equal explicit revision conflict: fail closed (active wins).
    const projectionActive =
      existing?.projectionActive === true || incoming.projectionActive === true;
    return { ...content, projectionActive, projectionRevision: incomingRev };
  }
  // Legacy metadata without a revision: a stale content snapshot or a newer
  // explicit metadata revision must never be undone by it.
  if (existing && (existingRev > 0 || !incomingContentAccepted)) {
    return { ...content, ...metadataOf(existing) };
  }
  return {
    ...content,
    projectionActive: incoming.projectionActive,
    projectionRevision: existingRev,
  };
}

/**
 * Persist the latest valid audience output; never throws to callers.
 * Reconciles both storage backends before writing so stale data never
 * overwrites newer content or projection metadata. Returns true if at least
 * one backend accepted the write.
 */
export async function savePersistedAudienceOutput(
  record: PersistedAudienceOutput,
): Promise<boolean> {
  const incoming = normalizedIncoming(record);
  // Optimistic synchronous mirror update (reconciled against current mirror)
  // so immediate readers see the write before IndexedDB completes.
  const local = readLocalStorage();
  const optimistic = mergeIncomingWrite(incoming, local);
  const optimisticWriteOk = writeLocalStorage(optimistic);
  return enqueueWrite(async () => {
    const { record: existing } = await reconcileStores();
    const merged = mergeIncomingWrite(incoming, existing);
    const lsOk = writeLocalStorage(merged);
    const idbOk = await writeRecordToDb(merged);
    return lsOk || idbOk || optimisticWriteOk;
  });
}

/**
 * Persist only the projection-mode flag with a new monotonic metadata
 * revision, preserving the reconciled latest audience content.
 */
export function persistProjectionActive(projectionActive: boolean): Promise<number> {
  const local = readLocalStorage();
  const optimisticRevision = revisionOf(local) + 1;
  if (local) {
    writeLocalStorage({ ...local, projectionActive, projectionRevision: optimisticRevision });
  }
  return enqueueWrite(async () => {
    const { record: existing } = await reconcileStores();
    const content = existing
      ? contentOf(existing)
      : {
          state: null,
          order: null,
          cleared: false,
          updatedAt: Date.now(),
        };
    const revision = Math.max(revisionOf(existing), optimisticRevision - 1) + 1;
    const merged: PersistedAudienceOutput = {
      ...content,
      projectionActive,
      projectionRevision: revision,
    };
    writeLocalStorage(merged);
    await writeRecordToDb(merged);
    return revision;
  });
}

/** Wait for all queued output/projection writes to reach storage. */
export async function flushProjectionStatePersistence(): Promise<void> {
  await writeChain;
}

/**
 * Reconciled authoritative persisted projection-mode state.
 * Returns the reconciled metadata value; if storage cannot be read from either
 * backend, fails closed (returns true so update activation is blocked).
 */
export async function isProjectionActivePersisted(): Promise<boolean> {
  await flushProjectionStatePersistence();
  const { record, idbAvailable, lsAvailable } = await reconcileStores();
  if (record && typeof record.projectionActive === 'boolean') return record.projectionActive;
  if (!idbAvailable && !lsAvailable) return true; // cannot verify -> fail closed
  return false;
}

/** Clear the persisted output (explicit clear operation). */
export async function persistAudienceClear(order: OutputOrder): Promise<boolean> {
  return savePersistedAudienceOutput({
    state: null,
    order,
    cleared: true,
    updatedAt: order.ts,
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
      if (typeof localStorage !== 'undefined') {
        localStorage.removeItem(KEY);
        localStorage.removeItem(LEGACY_LS_KEY);
      }
    } catch {
      /* ignore */
    }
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
