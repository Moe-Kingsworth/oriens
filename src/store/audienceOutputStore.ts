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
import { loadPersistedAudienceOutput, persistProjectionActive } from '../lib/live/outputState';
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
};

let initialized = false;
let unsubscribed: (() => void) | null = null;
let ackUnsubscribed: (() => void) | null = null;
let relayUrlApplied: string | null = null;
let restoring = false;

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
// Receive delivery acknowledgements through the protocol-level listener even
// before initAudienceOutput() is called (e.g. in isolated tests or before app
// bootstrap completes). handleAck is idempotent.
onDeliveryAck(handleAck);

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
    void persistProjectionActive(true);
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
    set({ projectionActive: false });
    void persistProjectionActive(false);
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

  restore: async () => {
    restoring = true;
    try {
      const client = clientForCurrentSettings();
      await client.restorePersistedState();
      const persisted = await loadPersistedAudienceOutput();
      if (!persisted) return;
      set((current) => ({
        projectionActive:
          typeof persisted.projectionActive === 'boolean'
            ? persisted.projectionActive
            : current.projectionActive,
        publishedState: persisted.state ?? (persisted.cleared ? null : current.publishedState),
        outputCleared: persisted.cleared,
        lastMessage: persisted.order
          ? {
              session: persisted.order.session,
              seq: persisted.order.seq,
              ts: persisted.order.ts,
              messageId: persisted.order.messageId,
            }
          : current.lastMessage,
      }));
      if (persisted.state) syncPublishedMedia(persisted.state);
    } finally {
      restoring = false;
    }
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
        if (current.lastMessage && current.lastMessage.seq > order.seq) return;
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

/** Wire the single audience-output channel to the current relay setting. */
function attachOutputSync(): void {
  const relayUrl = useAppStore.getState().data.settings.relayUrl || null;
  relayUrlApplied = relayUrl;
  if (unsubscribed) unsubscribed();
  if (ackUnsubscribed) ackUnsubscribed();
  const client = getLiveSync('operator', relayUrl);
  const statusUnsubscribe = client.onStatus((status) => {
    useAudienceOutputStore.getState().setRelayConnected(status === 'connected');
  });
  const outputUnsubscribe = client.onOutput(() => {
    // Keep the published state consistent when another path (restore) updated
    // the client; never treat this as display acknowledgement.
  });
  const localAckUnsubscribe = client.onAck((ack) => {
    // Ack can arrive synchronously (same-browser BroadcastChannel) before the
    // publish action stores its lastMessage; process on the next microtask.
    queueMicrotask(() => handleAck(ack));
  });
  unsubscribed = () => {
    statusUnsubscribe();
    outputUnsubscribe();
  };
  ackUnsubscribed = localAckUnsubscribe;
  void useAudienceOutputStore.getState().restore();
}

/** Initialise audience-output sync and restart-safe restore. */
export function initAudienceOutput(): void {
  if (initialized) return;
  initialized = true;
  attachOutputSync();
  void onDeliveryAck(handleAck);
  const appUnsubscribe = useAppStore.subscribe((state) => {
    const nextRelay = state.data.settings.relayUrl || null;
    if (nextRelay !== relayUrlApplied) {
      attachOutputSync();
    }
  });
  const previousUnsubscribe = unsubscribed;
  unsubscribed = () => {
    previousUnsubscribe?.();
    appUnsubscribe();
  };
}

/** Re-wire after relay URL changes is handled by initAudienceOutput subscription. */
export function resetAudienceOutputStore(): void {
  if (unsubscribed) unsubscribed();
  if (ackUnsubscribed) ackUnsubscribed();
  unsubscribed = null;
  ackUnsubscribed = null;
  initialized = false;
  relayUrlApplied = null;
  useAudienceOutputStore.setState({ ...initialAudienceState });
}

// Keep tests able to seed the store cleanly without leaking projection state.
export function _setAudienceOutputForTests(patch: Partial<AudienceOutputState>): void {
  useAudienceOutputStore.setState(patch);
}
