import { create } from 'zustand';
import type { LiveState } from '../types';
import {
  getLiveSync,
  onDeliveryAck,
  restoreLatestOutputFromStorage,
  type DeliveryAck,
  type SyncEnvelope,
  type SyncStatus,
} from '../lib/live/sync';
import {
  flushProjectionStatePersistence,
  loadPersistedAudienceOutput,
  persistProjectionActive,
} from '../lib/live/outputState';
import { classifyAudienceEnvelope } from '../lib/live/protocol';
import { collectLiveMediaIds } from '../lib/live/buildLiveState';
import { resetMediaRelayState, syncMediaToRelay } from '../lib/live/mediaRelay';
import { useAppStore } from './appStore';

export type ProjectionStatus = 'inactive' | 'active';

export interface AudienceOutputState {
  /** True after an explicit Project action, until projection mode is stopped. */
  projectionActive: boolean;
  /** Content published to the persistent audience output (never cleared on stop). */
  publishedState: LiveState | null;
  /** True when the audience output was explicitly cleared with the Clear action. */
  outputCleared: boolean;
  /** Envelope identity of the latest published output message. */
  lastMessage: { session: string; seq: number; ts: number; messageId: string } | null;
  /** True once an audience display acknowledged the latest output message. */
  delivered: boolean;
  lastAck: DeliveryAck | null;
  /** Relay connection status for the single audience-output channel. */
  relayConnected: boolean;
  status: SyncStatus;
  /** Last projection/output error (operator facing). */
  error: string | null;
  /** Latest persisted projection-metadata revision applied/known in memory. */
  projectionRevision: number;
}

export interface AudienceOutputActions {
  /** Explicit Project action: publish the internal preview to the audience output. */
  project: (state: LiveState) => boolean;
  /** Publish an update while projection mode is active. Ignored when inactive. */
  updateProjected: (state: LiveState) => boolean;
  /** Stop projection mode without clearing or changing the last audience output. */
  stopProjection: () => void;
  /** Explicitly clear the audience output (separate from stopping projection). */
  clearOutput: () => boolean;
  /** Restore latest persisted output and projection flag after reload. */
  restore: () => Promise<void>;
  /** Replay latest persisted output to displays without changing content. */
  replayLatest: () => void;
  /** Called by the operator sync client on state changes. */
  setRelayConnected: (connected: boolean) => void;
  setError: (error: string | null) => void;
}

export type AudienceOutputStore = AudienceOutputState & AudienceOutputActions;

const initialAudienceState: AudienceOutputState = {
  projectionActive: false,
  publishedState: null,
  outputCleared: false,
  lastMessage: null,
  delivered: false,
  lastAck: null,
  relayConnected: false,
  status: 'disconnected',
  error: null,
  projectionRevision: 0,
};

let initialized = false;
let settingsUnsubscribe: (() => void) | null = null;
let clientCleanups: (() => void)[] = [];
let relayUrlApplied: string | null = null;
let syncGeneration = 0;
let restoring = false;
/** In-memory concurrency guard for Project/Stop metadata changes (not persisted). */
let projectionStateEpoch = 0;
let restorePromise: Promise<void> | null = null;
let restoreGeneration = 0;

function clientForCurrentSettings() {
  const relayUrl = useAppStore.getState().data.settings.relayUrl || null;
  return getLiveSync('operator', relayUrl);
}

/** Mark delivery acknowledgement only for the current published message. */
function handleAck(ack: DeliveryAck): void {
  const current = useAudienceOutputStore.getState();
  const expected = current.lastMessage;
  if (!expected) return;
  if (ack.session !== expected.session || ack.messageId !== expected.messageId) {
    // A delayed ack for an older message never marks the latest message delivered.
    return;
  }
  useAudienceOutputStore.setState({ delivered: true, lastAck: ack });
}

/** Sync media blobs used by the published output to the relay cache. */
// Receive delivery acknowledgements through the single protocol-level
// listener even before initAudienceOutput() is called (e.g. in isolated tests
// or before app bootstrap completes). Ack can arrive synchronously before the
// publish action stores its lastMessage, so process it on the next microtask.
onDeliveryAck((ack) => {
  queueMicrotask(() => handleAck(ack));
});

function syncPublishedMedia(state: LiveState | null): void {
  if (!state) return;
  void syncMediaToRelay(collectLiveMediaIds(state));
}

export const useAudienceOutputStore = create<AudienceOutputStore>((set, get) => ({
  ...initialAudienceState,

  project: (state) => {
    if (!state) return false;
    const client = clientForCurrentSettings();
    const envelope: SyncEnvelope | null = client.project(state);
    if (!envelope) {
      set({ error: 'Could not publish to the audience output.' });
      return false;
    }
    projectionStateEpoch += 1;
    set({
      projectionActive: true,
      publishedState: state,
      outputCleared: false,
      lastMessage: {
        session: envelope.session,
        seq: envelope.seq,
        ts: envelope.ts,
        messageId: envelope.messageId ?? `${envelope.session}:${envelope.seq}`,
      },
      delivered: false,
      lastAck: null,
      error: null,
    });
    syncPublishedMedia(state);
    void persistProjectionActive(true).then((revision) => {
      if (typeof revision === 'number' && revision > 0) {
        useAudienceOutputStore.setState((current) => ({
          projectionRevision: Math.max(current.projectionRevision, revision),
        }));
      }
    });
    // If a same-browser audience display acknowledged synchronously while the
    // envelope was being dispatched, reflect that acknowledgement now.
    const ack = client.getLastAck();
    if (ack && ack.messageId === envelope.messageId) handleAck(ack);
    return true;
  },

  updateProjected: (state) => {
    const current = get();
    if (!current.projectionActive) return false;
    if (!state) return false;
    const client = clientForCurrentSettings();
    const envelope: SyncEnvelope | null = client.publishOutput('UPDATE', state);
    if (!envelope) {
      set({ error: 'Could not update the audience output.' });
      return false;
    }
    set({
      publishedState: state,
      outputCleared: false,
      lastMessage: {
        session: envelope.session,
        seq: envelope.seq,
        ts: envelope.ts,
        messageId: envelope.messageId ?? `${envelope.session}:${envelope.seq}`,
      },
      delivered: false,
      lastAck: null,
      error: null,
    });
    syncPublishedMedia(state);
    const ack = client.getLastAck();
    if (ack && ack.messageId === envelope.messageId) handleAck(ack);
    return true;
  },

  stopProjection: () => {
    // Stopping projection mode never clears, blanks, hides or replaces the
    // last published audience output; it only disables automatic updates.
    if (!get().projectionActive) return;
    projectionStateEpoch += 1;
    set({ projectionActive: false });
    void persistProjectionActive(false).then((revision) => {
      if (typeof revision === 'number' && revision > 0) {
        useAudienceOutputStore.setState((current) => ({
          projectionRevision: Math.max(current.projectionRevision, revision),
        }));
      }
    });
  },

  clearOutput: () => {
    const client = clientForCurrentSettings();
    const envelope: SyncEnvelope | null = client.clearOutput();
    if (!envelope) {
      set({ error: 'Could not clear the audience output.' });
      return false;
    }
    set({
      publishedState: null,
      outputCleared: true,
      lastMessage: {
        session: envelope.session,
        seq: envelope.seq,
        ts: envelope.ts,
        messageId: envelope.messageId ?? `${envelope.session}:${envelope.seq}`,
      },
      delivered: false,
      lastAck: null,
      error: null,
    });
    return true;
  },

  restore: () => {
    if (restorePromise) return restorePromise;
    const generation = ++restoreGeneration;
    const operation = (async () => {
      restoring = true;
      try {
        // Wait for any in-flight Project/Stop persistence writes first so the
        // snapshot we reconcile reflects them.
        await flushProjectionStatePersistence();
        if (restoreGeneration !== generation) return;
        const startEpoch = projectionStateEpoch;
        const persisted = await loadPersistedAudienceOutput();
        if (restoreGeneration !== generation) return;
        if (!persisted) return;
        const order = persisted.order;

        // Only seed the sync client with content that is not stale relative to
        // the store's accepted state. Projection metadata is reconciled
        // independently below.
        const currentOrder = get().lastMessage;
        const persistedContentNotStale = order
          ? classifyAudienceEnvelope(order, currentOrder) !== 'stale'
          : !currentOrder;
        if (persistedContentNotStale) {
          // Apply the same reconciled snapshot to the sync client mirror. The
          // client enforces its own ordering and never replaces newer state.
          const client = clientForCurrentSettings();
          await client.restorePersistedState(persisted);
          if (restoreGeneration !== generation) return;
        }

        let contentApplied = false;
        let stateForMedia: LiveState | null = null;
        let metadataApplied = false;
        set((latest) => {
          const updates: Partial<AudienceOutputState> = {};

          // ---- Content authority (independent of projection metadata) -----
          const contentDisposition = order
            ? classifyAudienceEnvelope(order, latest.lastMessage)
            : latest.lastMessage
              ? 'stale'
              : 'apply';
          if (contentDisposition === 'apply') {
            updates.publishedState =
              persisted.state ?? (persisted.cleared ? null : latest.publishedState);
            updates.outputCleared = persisted.cleared;
            if (order) {
              updates.lastMessage = {
                session: order.session,
                seq: order.seq,
                ts: order.ts,
                messageId: order.messageId,
              };
            }
            contentApplied = true;
            stateForMedia = persisted.state;
          }

          // ---- Projection metadata authority (independent of content) -----
          // Guarded against a Project/Stop that happened while this restore was
          // awaiting storage or the sync client, and by its own monotonic
          // metadata revision.
          const epochUnchanged = projectionStateEpoch === startEpoch;
          if (epochUnchanged && typeof persisted.projectionActive === 'boolean') {
            const persistedRevision =
              typeof persisted.projectionRevision === 'number' ? persisted.projectionRevision : 0;
            const currentRevision = latest.projectionRevision ?? 0;
            let nextProjectionActive: boolean | undefined;
            if (persistedRevision > currentRevision) {
              // Explicit newer metadata revision has independent authority,
              // even when the persisted content itself is stale.
              nextProjectionActive = persisted.projectionActive;
            } else if (persistedRevision === currentRevision) {
              if (currentRevision === 0 && contentDisposition !== 'stale') {
                // Legacy metadata without a revision: apply only with accepted
                // content. A conflicting duplicate fails closed (active wins).
                nextProjectionActive =
                  contentDisposition === 'duplicate' &&
                  latest.projectionActive !== persisted.projectionActive
                    ? true
                    : persisted.projectionActive;
              } else if (
                currentRevision > 0 &&
                latest.projectionActive !== persisted.projectionActive
              ) {
                // Conflicting metadata at the same explicit revision: fail
                // closed so update activation is never wrongly enabled.
                nextProjectionActive = true;
              }
            }
            if (nextProjectionActive !== undefined) {
              updates.projectionActive = nextProjectionActive;
              updates.projectionRevision = persistedRevision;
              metadataApplied = true;
            }
          }
          return updates;
        });
        if (metadataApplied) projectionStateEpoch += 1;
        if (contentApplied && stateForMedia) syncPublishedMedia(stateForMedia);
      } finally {
        if (restoreGeneration === generation) {
          restoring = false;
          restorePromise = null;
        }
      }
    })();
    restorePromise = operation;
    return operation;
  },

  replayLatest: () => {
    const client = clientForCurrentSettings();
    client.replayLatestState();
  },

  setRelayConnected: (connected) => {
    set({ relayConnected: connected, status: connected ? 'connected' : 'disconnected' });
    if (connected) {
      // The relay may have restarted (clearing its in-memory latest output and
      // media cache). Replay persisted state (never stale) and re-sync media.
      resetMediaRelayState();
      void restoreLatestOutputFromStorage().then((record) => {
        const current = get();
        if (!record || restoring) return;
        const state = record.envelope.state ?? null;
        // Only adopt the latest persisted envelope if nothing newer was
        // published while reconnect was in flight.
        const order = record.order;
        if (!order) return;
        // Session-aware ordering: sequence numbers are only comparable within
        // one session. A newer valid persisted state from another session is
        // allowed; an older session can never overwrite a newer accepted state.
        if (classifyAudienceEnvelope(order, current.lastMessage) !== 'apply') return;
        set({
          publishedState: state,
          outputCleared: record.envelope.op === 'CLEAR',
          lastMessage: {
            session: order.session,
            seq: order.seq,
            ts: order.ts,
            messageId: order.messageId,
          },
        });
        if (state) syncPublishedMedia(state);
        get().replayLatest();
      });
    }
  },

  setError: (error) => set({ error }),
}));

/** Clean up only the current relay client's subscriptions. */
function detachClientSubscriptions(): void {
  for (const cleanup of clientCleanups) cleanup();
  clientCleanups = [];
}

/**
 * Wire the single audience-output channel to the current relay setting.
 * Only relay-client subscriptions are recreated; the application-settings
 * subscription is owned separately by initAudienceOutput() and stays alive
 * for the lifetime of the initialized store.
 */
function attachOutputSync(options: { restore?: boolean } = {}): void {
  const relayUrl = useAppStore.getState().data.settings.relayUrl || null;
  relayUrlApplied = relayUrl;
  detachClientSubscriptions();
  const generation = ++syncGeneration;
  const client = getLiveSync('operator', relayUrl);
  // Reflect the new client's initial status immediately (the previous client
  // has been cleaned up/closed).
  const initialStatus = client.getStatus();
  useAudienceOutputStore.setState({
    relayConnected: initialStatus === 'connected',
    status: initialStatus,
  });
  const statusUnsubscribe = client.onStatus((status) => {
    if (generation !== syncGeneration) return;
    useAudienceOutputStore.getState().setRelayConnected(status === 'connected');
  });
  const outputUnsubscribe = client.onOutput(() => {
    // Keep the published state consistent when another path (restore) updated
    // the client; never treat this as display acknowledgement.
  });
  clientCleanups = [statusUnsubscribe, outputUnsubscribe];
  if (options.restore) void useAudienceOutputStore.getState().restore();
}

/** Initialise audience-output sync and restart-safe restore. */
export function initAudienceOutput(): void {
  if (initialized) return;
  initialized = true;
  attachOutputSync({ restore: true });
  // Keep exactly one settings subscription for the lifetime of the store.
  settingsUnsubscribe = useAppStore.subscribe((state, prev) => {
    if (state.data.settings.relayUrl === prev.data.settings.relayUrl) return;
    const nextRelay = state.data.settings.relayUrl || null;
    if (nextRelay === relayUrlApplied) return;
    // Recreate only the relay client; projection state and persisted output
    // are preserved and the settings subscription stays attached.
    attachOutputSync();
  });
}

/** Test/diagnostic view of relay subscription lifecycle state. */
export function getAudienceOutputSyncState(): {
  initialized: boolean;
  settingsSubscribed: boolean;
  clientSubscriptionCount: number;
  relayUrlApplied: string | null;
} {
  return {
    initialized,
    settingsSubscribed: settingsUnsubscribe !== null,
    clientSubscriptionCount: clientCleanups.length,
    relayUrlApplied,
  };
}

/** Tear down sync wiring and reset store state (tests / teardown). */
export function resetAudienceOutputStore(): void {
  syncGeneration += 1;
  projectionStateEpoch += 1;
  restoreGeneration += 1;
  restoring = false;
  restorePromise = null;
  detachClientSubscriptions();
  if (settingsUnsubscribe) settingsUnsubscribe();
  settingsUnsubscribe = null;
  initialized = false;
  relayUrlApplied = null;
  useAudienceOutputStore.setState({ ...initialAudienceState });
}

// Keep tests able to seed the store cleanly without leaking projection state.
export function _setAudienceOutputForTests(patch: Partial<AudienceOutputState>): void {
  useAudienceOutputStore.setState(patch);
}
