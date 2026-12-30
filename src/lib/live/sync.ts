import type { LiveState } from '../../types';
import { configureMediaRelay, setSameOriginRelayAvailable } from './mediaRelay';
import { normalizeRelayUrl, type RelayEndpoint } from './relayUrl';
export { parseEnvelope };
export type { SyncEnvelope } from './protocol';
import {
  classifyAudienceEnvelope,
  createSessionId,
  envelopeFromOrder,
  isDisplayStateOperation,
  messageIdFor,
  parseEnvelope,
  type EnvelopeOrder,
  type SyncEnvelope,
  type SyncOperation,
} from './protocol';
import {
  loadPersistedAudienceOutput,
  loadPersistedAudienceOutputSync,
  persistAudienceClear,
  savePersistedAudienceOutput,
  type OutputOrder,
  type PersistedAudienceOutput,
} from './outputState';

export type SyncRole = 'operator' | 'output';
export type SyncStatus = 'connected' | 'disconnected';

const BROADCAST_CHANNEL_NAME = 'oriens-live';
const LEGACY_BROADCAST_NAME = 'shiloh-live';

export interface DeliveryAck {
  session: string;
  messageId: string;
  seq: number;
  ts: number;
  displayId?: string;
  receivedAt: number;
}

export interface OutputEnvelopeRecord {
  envelope: SyncEnvelope;
  order: OutputOrder;
}

/** Latest in-memory published envelope per role (single persistent channel). */
let latestPublishedEnvelope: OutputEnvelopeRecord | null = null;
/** Latest state seen by an audience display and latest delivery ack (status). */
let displayLatestState: LiveState | null = null;
let displayLatestEnvelope: SyncEnvelope | null = null;
let latestDeliveryAck: DeliveryAck | null = null;

export function getDisplayLatestState(): LiveState | null {
  return displayLatestState;
}

export function getDisplayLatestEnvelope(): SyncEnvelope | null {
  return displayLatestEnvelope;
}

export function getLatestDeliveryAck(): DeliveryAck | null {
  return latestDeliveryAck;
}

type OutputListener = (state: LiveState | null, envelope: SyncEnvelope) => void;
const outputListeners = new Set<OutputListener>();
const ackListeners = new Set<(ack: DeliveryAck) => void>();

/** Subscribe to output state changes (e.g. for operator-side store sync). */
export function onAudienceOutput(listener: OutputListener): () => void {
  outputListeners.add(listener);
  return () => outputListeners.delete(listener);
}

/** Subscribe to delivery acknowledgements forwarded from audience displays. */
export function onDeliveryAck(listener: (ack: DeliveryAck) => void): () => void {
  ackListeners.add(listener);
  return () => ackListeners.delete(listener);
}

function notifyOutput(envelope: SyncEnvelope): void {
  const state = envelope.state ?? null;
  for (const listener of outputListeners) listener(state, envelope);
}

function notifyAck(ack: DeliveryAck): void {
  for (const listener of ackListeners) listener(ack);
}

/** Latest persisted audience output envelope (synchronous mirror). */
export function getLatestPublishedEnvelope(): OutputEnvelopeRecord | null {
  if (latestPublishedEnvelope) return latestPublishedEnvelope;
  const stored = loadPersistedAudienceOutputSync();
  if (stored?.order && (stored.state || stored.cleared)) {
    const envelope: SyncEnvelope = {
      op: stored.cleared ? 'CLEAR' : 'PROJECT',
      session: stored.order.session,
      seq: stored.order.seq,
      ts: stored.order.ts,
      messageId: stored.order.messageId,
      state: stored.state ?? null,
    };
    latestPublishedEnvelope = { envelope, order: stored.order };
    return latestPublishedEnvelope;
  }
  return null;
}

/** Latest audience state (null when never published or explicitly cleared). */
export function getLatestPublishedState(): LiveState | null {
  return getLatestPublishedEnvelope()?.envelope.state ?? null;
}

function envelopeRecordFromPersisted(
  stored: PersistedAudienceOutput | null | undefined,
): OutputEnvelopeRecord | null {
  if (!stored || (!stored.state && !stored.cleared)) return null;
  const envelope: SyncEnvelope = {
    op: stored.cleared ? 'CLEAR' : 'PROJECT',
    session: stored.order?.session ?? 'persisted',
    seq: stored.order?.seq ?? 0,
    ts: stored.order?.ts ?? stored.updatedAt,
    messageId: stored.order?.messageId ?? messageIdFor(stored.order?.session ?? 'persisted', 0),
    state: stored.state ?? null,
  };
  return {
    envelope,
    order: {
      session: envelope.session,
      seq: envelope.seq,
      ts: envelope.ts,
      messageId: envelope.messageId ?? '',
    },
  };
}

/**
 * Restore the latest reconciled persisted audience output into memory
 * (control-panel reload / display reconnect), seeding the synchronous mirror.
 * An optional already-reconciled snapshot can be supplied so the store and
 * client apply the exact same authoritative record.
 */
export async function restoreLatestOutputFromStorage(
  persisted?: PersistedAudienceOutput | null,
): Promise<OutputEnvelopeRecord | null> {
  const stored = persisted === undefined ? await loadPersistedAudienceOutput() : persisted;
  const record = envelopeRecordFromPersisted(stored);
  if (!record) return latestPublishedEnvelope;
  // Never let older persisted state replace a newer in-memory accepted state.
  if (latestPublishedEnvelope) {
    const disposition = classifyAudienceEnvelope(record.order, latestPublishedEnvelope.order);
    if (disposition !== 'apply') return latestPublishedEnvelope;
  }
  latestPublishedEnvelope = record;
  return record;
}

/** Clear the in-memory latest published envelope (tests / teardown). */
export function clearLatestPublishedEnvelope(): void {
  latestPublishedEnvelope = null;
  for (const entry of clients.values()) entry.client.resetTracking();
}

interface ChannelMessage {
  op?: SyncOperation;
  session?: string;
  seq?: number;
  ts?: number;
  messageId?: string;
  replyTo?: string;
  displayId?: string;
  role?: string;
  state?: LiveState | null;
}

const CONTROL_SESSION_STORAGE_KEY = 'oriens-control-session';
const CONTROL_SEQ_STORAGE_KEY = 'oriens-control-seq';

/** Session identity for the control panel survives page reload in this tab. */
function controlSessionId(): string {
  try {
    if (typeof sessionStorage !== 'undefined') {
      const existing = sessionStorage.getItem(CONTROL_SESSION_STORAGE_KEY);
      if (existing) return existing;
      const created = createSessionId('control');
      sessionStorage.setItem(CONTROL_SESSION_STORAGE_KEY, created);
      return created;
    }
  } catch {
    /* fall through */
  }
  return createSessionId('control');
}

function readStoredControlSeq(session: string): number {
  try {
    if (typeof localStorage !== 'undefined') {
      const raw = localStorage.getItem(`${CONTROL_SEQ_STORAGE_KEY}:${session}`);
      const parsed = raw ? Number(raw) : 0;
      if (Number.isInteger(parsed) && parsed > 0) return parsed;
    }
    if (typeof sessionStorage !== 'undefined') {
      const raw = sessionStorage.getItem(`${CONTROL_SEQ_STORAGE_KEY}:${session}`);
      const parsed = raw ? Number(raw) : 0;
      if (Number.isInteger(parsed) && parsed > 0) return parsed;
    }
  } catch {
    /* ignore */
  }
  return 0;
}

function storeControlSeq(session: string, seq: number): void {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(`${CONTROL_SEQ_STORAGE_KEY}:${session}`, String(seq));
    }
    if (typeof sessionStorage !== 'undefined') {
      sessionStorage.setItem(`${CONTROL_SEQ_STORAGE_KEY}:${session}`, String(seq));
    }
  } catch {
    /* ignore */
  }
}

/**
 * Connects the control panel or an audience display to the single persistent
 * communication channel.
 *
 * Transports used together, all resilient to reconnects:
 *  - BroadcastChannel — same-browser control panel <-> audience display,
 *    including when no relay or internet is available.
 *  - Local relay WebSocket — separate browser/OBS Browser Source contexts and
 *    custom static deployments (e.g. Vercel + local relay at 127.0.0.1:4173).
 *  - IndexedDB persistent output state — latest valid audience snapshot used
 *    for state replay on reconnect/reload and delivery verification.
 */
export class LiveSyncClient {
  readonly role: SyncRole;
  readonly relayUrl: string | null;
  readonly session: string;
  private endpoint: RelayEndpoint | null = null;
  private broadcast: BroadcastChannel | null = null;
  private legacyChannel: BroadcastChannel | null = null;
  private ws: WebSocket | null = null;
  private listeners = new Set<(state: LiveState) => void>();
  private statusListeners = new Set<(status: SyncStatus) => void>();
  private outputListeners = new Set<OutputListener>();
  private ackListeners = new Set<(ack: DeliveryAck) => void>();
  private seq = 0;
  private lastPublishedEnvelope: SyncEnvelope | null = null;
  private lastAcceptedOrder: EnvelopeOrder | null = null;
  /** Highest delivery ack received for the current published message. */
  private latestAck: DeliveryAck | null = null;
  private lastReceivedState: LiveState | null = null;
  private lastReceivedEnvelope: SyncEnvelope | null = null;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private reconnectDelay = 1000;
  private closed = false;
  private status: SyncStatus = 'disconnected';
  private relayReady = false;
  private relayChecked = false;
  private sameOriginProbe: Promise<void> | null = null;

  constructor(role: SyncRole, relayUrl: string | null = null) {
    this.role = role;
    this.relayUrl = relayUrl?.trim() || null;
    this.session = role === 'operator' ? controlSessionId() : createSessionId('display');
    this.endpoint = normalizeRelayUrl(this.relayUrl);
    if (typeof window !== 'undefined') {
      configureMediaRelay(this.relayUrl);
    }
    // Seed from persisted state so a reloaded control panel or display has
    // immediate content before async storage completes.
    const persisted = loadPersistedAudienceOutputSync();
    if (persisted) {
      if (persisted.order) this.lastAcceptedOrder = persisted.order;
      this.lastReceivedState = persisted.state;
      if (this.role === 'operator' && persisted.order) {
        // Resume the same control session's monotonic sequence after reload.
        this.seq = Math.max(
          this.seq,
          persisted.order.session === this.session ? persisted.order.seq : 0,
          readStoredControlSeq(this.session),
        );
        if (persisted.state || persisted.cleared) {
          const lastEnvelope: SyncEnvelope = {
            op: persisted.cleared ? 'CLEAR' : 'PROJECT',
            session: persisted.order.session,
            seq: persisted.order.seq,
            ts: persisted.order.ts,
            messageId: persisted.order.messageId,
            state: persisted.state ?? null,
          };
          this.lastPublishedEnvelope = lastEnvelope;
          latestPublishedEnvelope = {
            envelope: lastEnvelope,
            order: persisted.order,
          };
        }
      }
      if (persisted.order && persisted.state) {
        this.lastReceivedEnvelope = {
          op: 'STATE_SYNC',
          session: persisted.order.session,
          seq: persisted.order.seq,
          ts: persisted.order.ts,
          messageId: persisted.order.messageId,
          state: persisted.state,
        };
        if (this.role === 'output') {
          displayLatestState = persisted.state;
          displayLatestEnvelope = this.lastReceivedEnvelope;
        }
      }
    } else if (this.role === 'operator') {
      this.seq = Math.max(this.seq, readStoredControlSeq(this.session));
    }
    if (typeof window === 'undefined') return;
    if (typeof BroadcastChannel !== 'undefined') {
      const onChannelMessage = (event: MessageEvent<ChannelMessage>) => {
        const envelope = parseEnvelope(event.data);
        if (!envelope) return;
        this.handleEnvelope(envelope);
      };
      try {
        this.broadcast = new BroadcastChannel(BROADCAST_CHANNEL_NAME);
        this.broadcast.onmessage = onChannelMessage;
      } catch {
        this.broadcast = null;
      }
      if (this.role === 'operator' || this.role === 'output') {
        try {
          this.legacyChannel = new BroadcastChannel(LEGACY_BROADCAST_NAME);
          this.legacyChannel.onmessage = onChannelMessage;
        } catch {
          this.legacyChannel = null;
        }
      }
    }
    window.addEventListener('online', this.handleOnline);
    if (role === 'output') {
      // Displays announce themselves on start and request state recovery.
      void this.announceDisplayHello();
    } else {
      void this.probeRelay();
    }
  }

  private handleOnline = (): void => {
    if (this.closed) return;
    if (this.endpoint || this.relayReady) {
      if (!this.ws) {
        this.reconnectDelay = 1000;
        this.connect();
      }
    } else if (!this.relayChecked) {
      void this.probeRelay();
    }
  };

  /** The last state seen or stored locally (useful for late-opening outputs). */
  getCachedState(): LiveState | null {
    return this.lastReceivedState ?? getLatestPublishedState();
  }

  getStatus(): SyncStatus {
    return this.status;
  }

  isRelayConnected(): boolean {
    return this.status === 'connected';
  }

  onStatus(listener: (status: SyncStatus) => void): () => void {
    this.statusListeners.add(listener);
    return () => this.statusListeners.delete(listener);
  }

  subscribe(listener: (state: LiveState) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  /** Subscribe to every applied audience-output state (including clear -> null). */
  onOutput(listener: OutputListener): () => void {
    this.outputListeners.add(listener);
    return () => this.outputListeners.delete(listener);
  }

  /** Subscribe to delivery acknowledgements for this control session. */
  onAck(listener: (ack: DeliveryAck) => void): () => void {
    this.ackListeners.add(listener);
    return () => this.ackListeners.delete(listener);
  }

  getLastPublishedEnvelope(): SyncEnvelope | null {
    return this.lastPublishedEnvelope;
  }

  getLastReceivedEnvelope(): SyncEnvelope | null {
    return this.lastReceivedEnvelope;
  }

  getLastAck(): DeliveryAck | null {
    return this.latestAck;
  }

  /**
   * Seed the control session from persisted state (after reload). When an
   * already-reconciled snapshot is supplied, the client and store apply the
   * same authoritative record rather than reading storage independently.
   */
  async restorePersistedState(persisted?: PersistedAudienceOutput | null): Promise<void> {
    const record = await restoreLatestOutputFromStorage(persisted);
    if (!record) return;
    // Adopt the persisted state only when no newer accepted envelope exists.
    const current = this.lastPublishedEnvelope;
    const shouldAdopt =
      !current ||
      classifyAudienceEnvelope(record.order, {
        session: current.session,
        seq: current.seq,
        ts: current.ts,
        messageId: current.messageId,
      }) === 'apply';
    if (shouldAdopt) {
      this.lastReceivedEnvelope = record.envelope;
      this.lastReceivedState = record.envelope.state ?? null;
      this.lastAcceptedOrder = record.order;
      this.lastPublishedEnvelope = record.envelope;
      // Only same-session sequences are comparable; a new session keeps its
      // own monotonic counter and relies on the newer timestamp for authority.
      this.seq = Math.max(this.seq, record.order.session === this.session ? record.order.seq : 0);
    }
  }

  /** Build a monotonic envelope for a new output publish from the operator. */
  private nextOperatorEnvelope(
    op: 'PROJECT' | 'UPDATE' | 'CLEAR',
    state: LiveState | null,
  ): SyncEnvelope {
    this.seq += 1;
    const ts = Date.now();
    const messageId = messageIdFor(this.session, this.seq);
    const envelope: SyncEnvelope = {
      op,
      session: this.session,
      seq: this.seq,
      ts,
      messageId,
      state: op === 'CLEAR' ? null : state,
    };
    this.lastPublishedEnvelope = envelope;
    this.latestAck = null;
    storeControlSeq(this.session, this.seq);
    latestPublishedEnvelope = {
      envelope,
      order: { session: envelope.session, seq: envelope.seq, ts: envelope.ts, messageId },
    };
    return envelope;
  }

  /** Publish the selected content to the persistent audience output. */
  publishOutput(op: 'PROJECT' | 'UPDATE' | 'CLEAR', state: LiveState | null): SyncEnvelope | null {
    if (this.role !== 'operator') return null;
    if (op !== 'CLEAR' && !state) return null;
    const envelope = this.nextOperatorEnvelope(op, state);
    this.dispatchEnvelope(envelope);
    // Persist latest valid audience state for reload/reconnect recovery.
    if (op === 'CLEAR') {
      void persistAudienceClear(envelope as OutputOrder).then(() => undefined);
    } else {
      void savePersistedAudienceOutput({
        state: envelope.state ?? null,
        order: {
          session: envelope.session,
          seq: envelope.seq,
          ts: envelope.ts,
          messageId: envelope.messageId ?? '',
        },
        cleared: false,
        updatedAt: envelope.ts,
      }).then(() => undefined);
    }
    // Same-session ordering: keep the accepted order in sync for the display
    // role only; the operator ignores echoes of its own messages.
    return envelope;
  }

  /** Backward-compatible publish used by stores/tests: publishes an UPDATE. */
  publish(state: LiveState): SyncEnvelope | null {
    return this.publishOutput('UPDATE', state);
  }

  /** Publish a new projection to the audience output. */
  project(state: LiveState): SyncEnvelope | null {
    return this.publishOutput('PROJECT', state);
  }

  /** Explicitly clear the audience output (separate from stopping projection). */
  clearOutput(): SyncEnvelope | null {
    return this.publishOutput('CLEAR', null);
  }

  /** Internal preview update — never sent to other clients or audience outputs. */
  publishPreviewUpdate(state: LiveState): void {
    if (this.role !== 'operator') return;
    void state;
    // Preview is internal only; nothing is transmitted over the network.
  }

  publishPreviewClear(): void {
    /* internal preview is cleared locally by the preview store; nothing to send */
  }

  /** Output display announces itself so control panels replay latest state. */
  async announceDisplayHello(): Promise<void> {
    if (this.role !== 'output') return;
    const envelope: SyncEnvelope = {
      op: 'DISPLAY_HELLO',
      session: this.session,
      seq: 0,
      ts: Date.now(),
      messageId: messageIdFor(this.session, 0),
      displayId: this.session,
      role: 'output',
    };
    this.broadcastEnvelope(envelope);
    // Wait for relay probe connection then send hello over WebSocket too.
    if (this.endpoint) {
      this.relayReady = true;
      this.connect();
    } else {
      await this.probeRelay();
    }
    this.sendWs(envelope);
    // Apply persisted local state immediately while waiting for STATE_SYNC.
    const persisted = await loadPersistedAudienceOutput();
    if (persisted && (persisted.state || persisted.cleared)) {
      const sync: SyncEnvelope = {
        op: 'STATE_SYNC',
        session: persisted.order?.session ?? 'persisted',
        seq: persisted.order?.seq ?? 0,
        ts: persisted.order?.ts ?? persisted.updatedAt,
        messageId: persisted.order?.messageId ?? messageIdFor('persisted', 0),
        state: persisted.state,
        role: 'output',
      };
      this.handleEnvelope(sync);
    }
  }

  /** Control panel request for the latest audience state (after reconnect/reload). */
  requestState(): void {
    if (this.role === 'operator') {
      // Operator asks its own persisted store + relays latest valid state via
      // STATE_SYNC only when a display is present. Implemented by re-sending
      // STATE_SYNC on display hello and relay connect; here we just ensure the
      // relay connection exists.
      if (!this.ws && !this.closed) {
        if (this.endpoint) this.connect();
        else if (!this.relayChecked) void this.probeRelay();
      }
      return;
    }
    const hello: SyncEnvelope = {
      op: 'DISPLAY_HELLO',
      session: this.session,
      seq: 0,
      ts: Date.now(),
      messageId: messageIdFor(this.session, 0),
      displayId: this.session,
      role: 'output',
    };
    this.broadcastEnvelope(hello);
    this.sendWs(hello);
  }

  /**
   * Re-send the latest persisted audience output envelope to displays without
   * advancing sequence or content. Used after control-panel reload or relay
   * reconnect so a display can re-ack and restore its state safely.
   */
  replayLatestState(): SyncEnvelope | null {
    if (this.role !== 'operator') return null;
    const latest = this.lastPublishedEnvelope ?? getLatestPublishedEnvelope()?.envelope ?? null;
    if (!latest) return null;
    const order: EnvelopeOrder = {
      session: latest.session,
      seq: latest.seq,
      ts: latest.ts,
      messageId: latest.messageId,
    };
    const sync = envelopeFromOrder(order, {
      op: 'STATE_SYNC',
      state: latest.state ?? null,
      role: 'operator',
    });
    this.broadcastEnvelope(sync);
    this.sendWs(sync);
    return sync;
  }

  close(): void {
    this.closed = true;
    if (this.reconnectTimer) clearTimeout(this.reconnectTimer);
    this.reconnectTimer = null;
    this.broadcast?.close();
    this.broadcast = null;
    this.legacyChannel?.close();
    this.legacyChannel = null;
    if (this.ws) {
      this.ws.onclose = null;
      this.ws.onerror = null;
      this.ws.onmessage = null;
      try {
        this.ws.close();
      } catch {
        /* ignore */
      }
      this.ws = null;
    }
    if (typeof window !== 'undefined') window.removeEventListener('online', this.handleOnline);
    this.setStatus('disconnected');
    this.listeners.clear();
    this.statusListeners.clear();
    this.outputListeners.clear();
    this.ackListeners.clear();
  }

  resetTracking(): void {
    this.lastPublishedEnvelope = null;
    this.lastAcceptedOrder = null;
    this.latestAck = null;
    this.lastReceivedState = null;
    this.lastReceivedEnvelope = null;
    this.seq = 0;
  }

  private async probeRelay(): Promise<void> {
    if (this.closed) return;
    if (this.endpoint) {
      this.relayChecked = true;
      this.relayReady = true;
      this.connect();
      return;
    }
    if (this.sameOriginProbe) return this.sameOriginProbe;
    this.sameOriginProbe = (async () => {
      this.relayChecked = true;
      if (
        typeof fetch !== 'function' ||
        typeof window === 'undefined' ||
        !['http:', 'https:'].includes(window.location.protocol)
      ) {
        this.relayReady = false;
        setSameOriginRelayAvailable(false);
        return;
      }
      try {
        // The relay's media middleware returns 204 for this health probe; a
        // static host (Vercel SPA fallback) returns 200 HTML or 404, so we fall
        // back to BroadcastChannel/IndexedDB without WebSocket retries.
        const res = await fetch('/live/media/_ping', {
          method: 'HEAD',
          cache: 'no-store',
        });
        if (this.closed) return;
        const available = res.status === 204;
        this.relayReady = available;
        setSameOriginRelayAvailable(available);
        if (available) this.connect();
      } catch {
        if (this.closed) return;
        this.relayReady = false;
        setSameOriginRelayAvailable(false);
      } finally {
        this.sameOriginProbe = null;
      }
    })();
    return this.sameOriginProbe;
  }

  private connect(): void {
    if (this.closed || this.ws) return;
    if (typeof WebSocket === 'undefined' || typeof window === 'undefined') return;
    if (!['http:', 'https:'].includes(window.location.protocol)) return;
    if (!this.endpoint && !(this.relayReady && this.relayChecked)) return;
    let baseWsUrl: string;
    if (this.endpoint) {
      baseWsUrl = this.endpoint.wsUrl;
    } else {
      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      baseWsUrl = `${protocol}//${window.location.host}/live`;
    }
    const url = `${baseWsUrl}?role=${this.role}`;
    let socket: WebSocket;
    try {
      socket = new WebSocket(url);
    } catch {
      this.scheduleReconnect();
      return;
    }
    this.ws = socket;
    socket.onopen = () => {
      if (this.ws !== socket) return;
      this.reconnectDelay = 1000;
      this.setStatus('connected');
      if (this.role === 'output') {
        // Announce display presence and request state recovery.
        this.sendWs({
          op: 'DISPLAY_HELLO',
          session: this.session,
          seq: 0,
          ts: Date.now(),
          messageId: messageIdFor(this.session, 0),
          displayId: this.session,
          role: 'output',
        });
      } else {
        // Control panel reconnect: replay latest persisted audience state so a
        // relay that restarted (and lost its in-memory state) restores the
        // display without ever sending stale content.
        const latest = this.lastPublishedEnvelope ?? getLatestPublishedEnvelope()?.envelope ?? null;
        if (latest) {
          const order: EnvelopeOrder = {
            session: latest.session,
            seq: latest.seq,
            ts: latest.ts,
            messageId: latest.messageId,
          };
          this.sendWs(
            envelopeFromOrder(order, {
              op: 'STATE_SYNC',
              state: latest.state ?? null,
              role: 'operator',
            }),
          );
        }
      }
    };
    socket.onmessage = (event) => {
      try {
        const envelope = parseEnvelope(event.data);
        if (!envelope) return;
        this.handleEnvelope(envelope);
      } catch {
        /* ignore malformed frames */
      }
    };
    socket.onerror = () => {
      /* onclose follows */
    };
    socket.onclose = () => {
      if (this.ws === socket) this.ws = null;
      if (this.status !== 'disconnected') this.setStatus('disconnected');
      if (!this.closed) this.scheduleReconnect();
    };
  }

  private scheduleReconnect(): void {
    if (this.closed || this.reconnectTimer) return;
    if (!this.endpoint && !this.relayReady) return;
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      this.connect();
    }, this.reconnectDelay);
    this.reconnectDelay = Math.min(this.reconnectDelay * 2, 15000);
  }

  private sendWs(envelope: SyncEnvelope): void {
    if (this.ws && this.ws.readyState === 1 /* OPEN */) {
      try {
        this.ws.send(JSON.stringify(envelope));
      } catch {
        /* ignore */
      }
    }
  }

  private broadcastEnvelope(envelope: SyncEnvelope): void {
    try {
      this.broadcast?.postMessage(envelope);
    } catch {
      /* ignore */
    }
    try {
      this.legacyChannel?.postMessage(envelope);
    } catch {
      /* ignore */
    }
  }

  private sendAck(envelope: SyncEnvelope): void {
    if (this.role !== 'output') return;
    const ack: SyncEnvelope = {
      op: 'DELIVERY_ACK',
      session: envelope.session,
      seq: envelope.seq,
      ts: Date.now(),
      messageId: envelope.messageId ?? messageIdFor(envelope.session, envelope.seq),
      replyTo: envelope.messageId ?? messageIdFor(envelope.session, envelope.seq),
      displayId: this.session,
      role: 'output',
    };
    this.broadcastEnvelope(ack);
    this.sendWs(ack);
  }

  /** Route a newly created operator envelope across every transport. */
  private dispatchEnvelope(envelope: SyncEnvelope): void {
    this.broadcastEnvelope(envelope);
    this.sendWs(envelope);
    if (this.role === 'operator') {
      // The control panel itself records the latest audience output state so
      // internal status (projection active, last published) is consistent even
      // with no display connected.
      this.lastReceivedState = envelope.state ?? null;
      this.lastReceivedEnvelope = envelope;
      notifyOutput(envelope);
    }
  }

  /** Test/diagnostics helper: simulate receiving a raw wire frame. */
  processIncoming(raw: unknown): void {
    const envelope = parseEnvelope(raw);
    if (envelope) this.handleEnvelope(envelope);
  }

  private handleEnvelope(envelope: SyncEnvelope): void {
    if (envelope.op === 'PREVIEW_UPDATE' || envelope.op === 'PREVIEW_CLEAR') {
      // Internal preview must never affect the audience output.
      return;
    }
    if (envelope.op === 'DISPLAY_HELLO') {
      if (this.role === 'operator') {
        this.handleDisplayHello(envelope);
      }
      return;
    }
    if (envelope.op === 'DELIVERY_ACK') {
      this.handleAck(envelope);
      return;
    }
    if (envelope.op === 'STATE_SYNC' && this.role === 'operator') {
      // Control panel handles display hello/state sync itself; ignore echoes
      // of its own STATE_SYNC or old relay snapshots. Operators can recover
      // captured state only when no newer local publish exists.
      if (envelope.role === 'relay' && envelope.session === this.session) return;
      return;
    }
    if (!isDisplayStateOperation(envelope.op)) return;
    const order: EnvelopeOrder = {
      session: envelope.session,
      seq: envelope.seq,
      ts: envelope.ts,
      messageId: envelope.messageId,
    };
    const disposition = classifyAudienceEnvelope(order, this.lastAcceptedOrder);
    if (disposition !== 'apply') {
      // Duplicate content is rejected (no listener/state change), but an
      // audience display still confirms it already holds that exact message.
      if (
        disposition === 'duplicate' &&
        this.role === 'output' &&
        (envelope.op === 'PROJECT' ||
          envelope.op === 'UPDATE' ||
          envelope.op === 'CLEAR' ||
          envelope.op === 'STATE_SYNC') &&
        envelope.messageId &&
        envelope.messageId === order.messageId
      ) {
        this.sendAck(envelope);
      }
      return;
    }
    this.lastAcceptedOrder = order;
    this.lastReceivedEnvelope = envelope;
    const state = envelope.op === 'CLEAR' ? null : (envelope.state ?? null);
    this.lastReceivedState = state;
    if (this.role === 'operator') {
      // Echo of our own message over BroadcastChannel/relay: keep ordering in
      // sync but do not fire duplicate delivery logic. Also does not count as
      // display acknowledgement.
      return;
    }
    // Audience display: persist the accepted latest valid output (its own
    // storage context in OBS Browser Sources) so reload/reconnect offline
    // restores it, then notify and acknowledge receipt.
    displayLatestState = state;
    displayLatestEnvelope = envelope;
    void savePersistedAudienceOutput({
      state,
      order: {
        session: envelope.session,
        seq: envelope.seq,
        ts: envelope.ts,
        messageId: envelope.messageId ?? messageIdFor(envelope.session, envelope.seq),
      },
      cleared: envelope.op === 'CLEAR',
      updatedAt: envelope.ts,
    });
    for (const listener of this.listeners) {
      if (state) listener(state);
    }
    for (const listener of this.outputListeners) listener(state, envelope);
    notifyOutput(envelope);
    this.sendAck(envelope);
  }

  private handleDisplayHello(envelope: SyncEnvelope): void {
    const latest = this.lastPublishedEnvelope ?? getLatestPublishedEnvelope()?.envelope ?? null;
    if (!latest) return;
    const order: EnvelopeOrder = {
      session: latest.session,
      seq: latest.seq,
      ts: latest.ts,
      messageId: latest.messageId,
    };
    const sync = envelopeFromOrder(order, {
      op: 'STATE_SYNC',
      state: latest.state ?? null,
      role: 'operator',
    });
    // Reply to the display that announced itself. BroadcastChannel is shared,
    // so the display re-checks ordering; the relay forwards the WebSocket reply
    // to outputs (the display itself acknowledges once the state is applied).
    this.sendWs(sync);
    this.broadcastEnvelope({
      ...sync,
      displayId: envelope.displayId,
    });
  }

  private handleAck(envelope: SyncEnvelope): void {
    if (this.role !== 'operator') return;
    if (envelope.session !== this.session) return;
    const messageId = envelope.replyTo ?? envelope.messageId ?? '';
    // Only the acknowledgement for the latest published message updates the
    // operator's delivery status. Delayed acks for older messages are ignored.
    if (this.lastPublishedEnvelope && this.lastPublishedEnvelope.messageId !== messageId) {
      return;
    }
    const ack: DeliveryAck = {
      session: envelope.session,
      messageId,
      seq: envelope.seq,
      ts: envelope.ts,
      displayId: envelope.displayId,
      receivedAt: Date.now(),
    };
    this.latestAck = ack;
    latestDeliveryAck = ack;
    for (const listener of this.ackListeners) listener(ack);
    notifyAck(ack);
  }

  private setStatus(status: SyncStatus): void {
    if (this.status === status) return;
    this.status = status;
    for (const listener of this.statusListeners) listener(status);
  }
}

interface ClientEntry {
  client: LiveSyncClient;
  relayKey: string;
}

const clients = new Map<string, ClientEntry>();

function relayKey(relayUrl: string | null | undefined): string {
  const endpoint = normalizeRelayUrl(relayUrl);
  return endpoint ? endpoint.wsUrl : '';
}

/**
 * Return the single persistent channel client for a role. Passing `relayUrl`
 * reconfigures the client when the relay target changes; omitting it returns
 * the existing client (used for repeated publishes).
 */
export function getLiveSync(role: SyncRole, relayUrl?: string | null): LiveSyncClient {
  const existing = clients.get(role);
  if (relayUrl === undefined) {
    if (existing) return existing.client;
    const client = new LiveSyncClient(role, null);
    clients.set(role, { client, relayKey: '' });
    return client;
  }
  const rKey = relayKey(relayUrl);
  if (existing && existing.relayKey === rKey) return existing.client;
  existing?.client.close();
  const client = new LiveSyncClient(role, relayUrl ?? null);
  clients.set(role, { client, relayKey: rKey });
  return client;
}

/** Reset cached clients (used by tests). */
export function resetLiveSyncClients(): void {
  for (const entry of clients.values()) entry.client.close();
  clients.clear();
  latestPublishedEnvelope = null;
  displayLatestState = null;
  displayLatestEnvelope = null;
  latestDeliveryAck = null;
}

/**
 * Compatibility helper retained for callers that explicitly want to seed the
 * latest published state in memory (tests / recovery). Persisted output state
 * remains the durable source of truth.
 */
export function setLatestPublishedState(state: LiveState | null): void {
  if (!state) {
    latestPublishedEnvelope = null;
    return;
  }
  const envelope: SyncEnvelope = {
    op: 'UPDATE',
    session: 'manual',
    seq: 1,
    ts: Date.now(),
    messageId: 'manual:1',
    state,
  };
  latestPublishedEnvelope = {
    envelope,
    order: {
      session: envelope.session,
      seq: envelope.seq,
      ts: envelope.ts,
      messageId: envelope.messageId ?? '',
    },
  };
}
