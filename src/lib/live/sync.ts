import type { LiveState } from '../../types';
import { configureMediaRelay, setSameOriginRelayAvailable } from './mediaRelay';
import { normalizeRelayUrl, type RelayEndpoint } from './relayUrl';

export type SyncRole = 'operator' | 'output';
export type SyncStatus = 'connected' | 'disconnected';
/** Independent presentation channels: broadcast Live and OBS Preview. */
export type SyncChannel = 'live' | 'preview' | `preview:${number}`;

/** True for a preview channel used by OBS Preview Browser Sources. */
export function isPreviewChannel(channel: SyncChannel): channel is 'preview' | `preview:${number}` {
  return channel === 'preview' || /^preview:\d+$/.test(channel);
}

/** Parse a channel query value safely; invalid values fall back to live. */
export function parseChannel(value: string | null | undefined): SyncChannel {
  if (!value) return 'live';
  if (value === 'preview') return 'preview';
  if (/^preview:\d+$/.test(value)) return value as `preview:${number}`;
  return value === 'live' ? 'live' : 'live';
}
type StateListener = (state: LiveState) => void;
type StatusListener = (status: SyncStatus) => void;

const LEGACY_CHANNEL_NAME = 'shiloh-live';
const STORAGE_KEY = 'oriens-live-state';
/** Previous SHILOH key; read as a fallback so late-opening outputs keep working. */
const LEGACY_STORAGE_KEY = 'shiloh-live-state';

/** Latest state published by this operator per channel (in-memory identity registry). */
const latestPublished = new Map<string, LiveState>();

type RecoveryListener = (channel: SyncChannel, state: LiveState) => void;
const recoveryListeners = new Set<RecoveryListener>();

/** Subscribe to states recovered from relay/reconnect or persisted storage. */
export function onRecoveredLiveState(listener: RecoveryListener): () => void {
  recoveryListeners.add(listener);
  return () => recoveryListeners.delete(listener);
}

function notifyRecovered(channel: SyncChannel, state: LiveState): void {
  for (const listener of recoveryListeners) listener(channel, state);
}

/**
 * Latest published state for a channel. Falls back to the persisted channel
 * snapshot so operator-page reloads and reconnections can restore the latest
 * published content and presentation identity without relying only on memory.
 */
export function getLatestPublishedState(channel: SyncChannel): LiveState | null {
  const inMemory = latestPublished.get(channel);
  if (inMemory) return inMemory;
  const stored = readStoredState(channel);
  if (stored) latestPublished.set(channel, stored);
  return stored;
}

/** Latest state published by this operator on any channel. */
export function setLatestPublishedState(channel: SyncChannel, state: LiveState | null): void {
  if (state) latestPublished.set(channel, state);
  else latestPublished.delete(channel);
}

export function clearLatestPublishedStates(): void {
  latestPublished.clear();
}

/** Storage keys for channels that can hold recoverable snapshot/identity data. */
export function recoverableChannels(): SyncChannel[] {
  const channels: SyncChannel[] = ['live', 'preview'];
  try {
    if (typeof localStorage === 'undefined') return channels;
    for (let index = 0; index < localStorage.length; index += 1) {
      const key = localStorage.key(index);
      if (key && key.startsWith('oriens-preview:') && key.endsWith('-state')) {
        const channel = key.slice('oriens-'.length, -'-state'.length);
        if (/^preview:\d+$/.test(channel)) channels.push(channel as SyncChannel);
      }
    }
  } catch {
    /* ignore unavailable storage */
  }
  return [...new Set(channels)];
}

function storageKey(channel: SyncChannel): string {
  return channel === 'live'
    ? 'oriens-live-state'
    : channel === 'preview'
      ? 'oriens-preview-state'
      : `oriens-${channel}-state`;
}

function broadcastName(channel: SyncChannel): string {
  return channel === 'live'
    ? 'oriens-live'
    : channel === 'preview'
      ? 'oriens-preview'
      : `oriens-${channel}`;
}

interface ChannelMessage {
  type: 'state' | 'request-state';
  channel?: SyncChannel;
  state?: LiveState;
}

/**
 * Connects the operator to audience outputs.
 *
 * Transports used together:
 *  - A relay WebSocket — either a same-origin relay (`/live`, provided by
 *    `npm run dev`, `npm run preview` and `npm start`) or an explicit relay
 *    URL configured for static deployments (e.g. Vercel + the existing local
 *    relay server). This bridges across browsers and into an OBS Browser
 *    Source. On static hosting without a relay, the same-origin probe marks
 *    the relay unavailable and no WebSocket retries occur.
 *  - BroadcastChannel + localStorage — lets the app work fully independently
 *    in a single browser with no relay at all.
 */
export class LiveSyncClient {
  readonly role: SyncRole;
  readonly relayUrl: string | null;
  readonly channel: SyncChannel;
  private endpoint: RelayEndpoint | null = null;
  private broadcast: BroadcastChannel | null = null;
  private legacyChannel: BroadcastChannel | null = null;
  private ws: WebSocket | null = null;
  private listeners = new Set<StateListener>();
  private statusListeners = new Set<StatusListener>();
  private lastPublished: LiveState | null = null;
  private lastReceived: LiveState | null = null;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private reconnectDelay = 1000;
  private closed = false;
  private status: SyncStatus = 'disconnected';
  private relayReady = false;
  private relayChecked = false;

  constructor(role: SyncRole, relayUrl: string | null = null, channel: SyncChannel = 'live') {
    this.role = role;
    this.relayUrl = relayUrl?.trim() || null;
    this.channel = channel;
    this.endpoint = normalizeRelayUrl(this.relayUrl);
    if (typeof window !== 'undefined') {
      configureMediaRelay(this.relayUrl);
    }
    if (typeof window === 'undefined') return;
    this.lastReceived = readStoredState(channel);
    if (typeof BroadcastChannel !== 'undefined') {
      const onChannelMessage = (event: MessageEvent<ChannelMessage>) => {
        const msg = event.data;
        if (!msg || typeof msg !== 'object') return;
        const msgChannel = msg.channel ?? 'live';
        if (msgChannel !== this.channel) return;
        if (msg.type === 'state' && msg.state) this.handleIncoming(msg.state);
        else if (msg.type === 'request-state' && this.role === 'operator' && this.lastPublished) {
          const reply = {
            type: 'state',
            channel: this.channel,
            state: this.lastPublished,
          } satisfies ChannelMessage;
          try {
            this.broadcast?.postMessage(reply);
          } catch {
            /* ignore */
          }
          try {
            this.legacyChannel?.postMessage(reply);
          } catch {
            /* ignore */
          }
        }
      };
      const channelName = broadcastName(channel);
      try {
        this.broadcast = new BroadcastChannel(channelName);
        this.broadcast.onmessage = onChannelMessage;
      } catch {
        this.broadcast = null;
      }
      // Also listen on the previous SHILOH live channel so an output tab/window
      // opened during the upgrade keeps receiving live updates.
      if (channel === 'live') {
        try {
          this.legacyChannel = new BroadcastChannel(LEGACY_CHANNEL_NAME);
          this.legacyChannel.onmessage = onChannelMessage;
        } catch {
          this.legacyChannel = null;
        }
      }
    }
    window.addEventListener('online', this.handleOnline);
    void this.probeRelay();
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
    return this.lastReceived ?? readStoredState(this.channel);
  }

  getStatus(): SyncStatus {
    return this.status;
  }

  onStatus(listener: StatusListener): () => void {
    this.statusListeners.add(listener);
    return () => this.statusListeners.delete(listener);
  }

  subscribe(listener: StateListener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  publish(state: LiveState): void {
    if (this.role !== 'operator') return;
    this.lastPublished = state;
    latestPublished.set(this.channel, state);
    try {
      localStorage.setItem(storageKey(this.channel), JSON.stringify(state));
    } catch {
      /* storage may be full or unavailable — live sync still works */
    }
    try {
      this.broadcast?.postMessage({
        type: 'state',
        channel: this.channel,
        state,
      } satisfies ChannelMessage);
    } catch {
      /* ignore */
    }
    try {
      this.legacyChannel?.postMessage({
        type: 'state',
        channel: 'live',
        state,
      } satisfies ChannelMessage);
    } catch {
      /* ignore */
    }
    this.sendWs({ type: 'state', channel: this.channel, state });
  }

  requestState(): void {
    try {
      this.broadcast?.postMessage({
        type: 'request-state',
        channel: this.channel,
      } satisfies ChannelMessage);
    } catch {
      /* ignore */
    }
    try {
      this.legacyChannel?.postMessage({
        type: 'request-state',
        channel: 'live',
      } satisfies ChannelMessage);
    } catch {
      /* ignore */
    }
    this.sendWs({ type: 'request-state', channel: this.channel });
  }

  close(): void {
    this.closed = true;
    if (this.reconnectTimer) clearTimeout(this.reconnectTimer);
    this.reconnectTimer = null;
    if (this.role === 'operator') {
      try {
        this.broadcast?.postMessage({
          type: 'request-state',
          channel: this.channel,
        } satisfies ChannelMessage);
      } catch {
        /* ignore */
      }
    }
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
  }

  getLastPublished(): LiveState | null {
    return this.lastPublished;
  }

  /** Force reconnection to a new channel is handled by getLiveSync; request the latest state. */
  private async probeRelay(): Promise<void> {
    this.relayChecked = true;
    if (this.closed) return;
    if (this.endpoint) {
      this.relayReady = true;
      this.connect();
      return;
    }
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
      // back to BroadcastChannel/localStorage without WebSocket retries.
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
    }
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
    const channel = this.channel === 'live' ? '' : `&channel=${encodeURIComponent(this.channel)}`;
    const url = `${baseWsUrl}?role=${this.role}${channel}`;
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
      if (this.role === 'operator' && this.lastPublished) {
        socket.send(
          JSON.stringify({ type: 'state', channel: this.channel, state: this.lastPublished }),
        );
      } else if (this.role === 'output' || this.role === 'operator') {
        // Operators without a local published state (fresh page reload /
        // reconnection) ask the relay for the latest channel snapshot so
        // presentation identity and content can be restored.
        socket.send(JSON.stringify({ type: 'request-state', channel: this.channel }));
      }
    };
    socket.onmessage = (event) => {
      try {
        const msg = JSON.parse(String(event.data)) as ChannelMessage;
        if (!msg || msg.type !== 'state' || !msg.state) return;
        const msgChannel = msg.channel ?? 'live';
        if (msgChannel === this.channel) this.handleIncoming(msg.state);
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

  private sendWs(msg: ChannelMessage): void {
    if (this.ws && this.ws.readyState === 1 /* OPEN */) {
      try {
        this.ws.send(JSON.stringify(msg));
      } catch {
        /* ignore */
      }
    }
  }

  private handleIncoming(state: LiveState): void {
    if (!state || typeof state !== 'object') return;
    if (this.role === 'operator') {
      // Operators are authoritative. Accept a relay/stored snapshot only when
      // this operator session has not published anything yet (reload/reconnect).
      if (this.lastPublished) return;
      this.lastReceived = state;
      latestPublished.set(this.channel, state);
      try {
        localStorage.setItem(storageKey(this.channel), JSON.stringify(state));
      } catch {
        /* ignore */
      }
      notifyRecovered(this.channel, state);
      return;
    }
    this.lastReceived = state;
    try {
      localStorage.setItem(storageKey(this.channel), JSON.stringify(state));
    } catch {
      /* ignore */
    }
    for (const listener of this.listeners) listener(state);
  }

  private setStatus(status: SyncStatus): void {
    if (this.status === status) return;
    this.status = status;
    for (const listener of this.statusListeners) listener(status);
  }
}

function readStoredState(channel: SyncChannel = 'live'): LiveState | null {
  try {
    if (typeof localStorage === 'undefined') return null;
    const raw =
      channel === 'live'
        ? (localStorage.getItem(STORAGE_KEY) ?? localStorage.getItem(LEGACY_STORAGE_KEY))
        : localStorage.getItem(storageKey(channel));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as LiveState;
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch {
    return null;
  }
}

interface ClientEntry {
  client: LiveSyncClient;
  relayKey: string;
  channel: SyncChannel;
}

const clients = new Map<string, ClientEntry>();

function clientKey(role: SyncRole, channel: SyncChannel): string {
  return `${role}:${channel}`;
}

function relayKey(relayUrl: string | null | undefined): string {
  const endpoint = normalizeRelayUrl(relayUrl);
  return endpoint ? endpoint.wsUrl : '';
}

/**
 * Return the sync client for a role. Passing `relayUrl` reconfigures the
 * client when the relay target changes; omitting it returns the existing
 * client (used for repeated publishes).
 */
export function getLiveSync(
  role: SyncRole,
  relayUrl?: string | null,
  channel: SyncChannel = 'live',
): LiveSyncClient {
  const key = clientKey(role, channel);
  const existing = clients.get(key);
  if (relayUrl === undefined) {
    if (existing) return existing.client;
    const client = new LiveSyncClient(role, null, channel);
    clients.set(key, { client, relayKey: '', channel });
    return client;
  }
  const rKey = relayKey(relayUrl);
  if (existing && existing.relayKey === rKey) return existing.client;
  existing?.client.close();
  const client = new LiveSyncClient(role, relayUrl ?? null, channel);
  clients.set(key, { client, relayKey: rKey, channel });
  return client;
}

/** Reset cached clients (used by tests). */
/**
 * Ask the relay for the latest snapshot of every recoverable channel. Used on
 * operator reload/reconnection to restore presentation identity and content.
 */
export function requestRecoverableChannelStates(relayUrl?: string | null): void {
  for (const channel of recoverableChannels()) {
    getLiveSync('operator', relayUrl ?? null, channel).requestState();
  }
}

export function resetLiveSyncClients(): void {
  for (const entry of clients.values()) entry.client.close();
  clients.clear();
  latestPublished.clear();
}
