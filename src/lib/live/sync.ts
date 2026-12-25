import type { LiveState } from '../../types';
import { configureMediaRelay, setSameOriginRelayAvailable } from './mediaRelay';
import { normalizeRelayUrl, type RelayEndpoint } from './relayUrl';

export type SyncRole = 'operator' | 'output';
export type SyncStatus = 'connected' | 'disconnected';
/** Independent presentation channels: broadcast Live and OBS Preview. */
export type SyncChannel = 'live' | 'preview';
type StateListener = (state: LiveState) => void;
type StatusListener = (status: SyncStatus) => void;

const CHANNEL_NAME = 'oriens-live';
const LEGACY_CHANNEL_NAME = 'shiloh-live';
const PREVIEW_CHANNEL_NAME = 'oriens-preview';
const STORAGE_KEY = 'oriens-live-state';
/** Previous SHILOH key; read as a fallback so late-opening outputs keep working. */
const LEGACY_STORAGE_KEY = 'shiloh-live-state';
const PREVIEW_STORAGE_KEY = 'oriens-preview-state';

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
      const channelName = channel === 'preview' ? PREVIEW_CHANNEL_NAME : CHANNEL_NAME;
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
    try {
      localStorage.setItem(storageKeyFor(this.channel), JSON.stringify(state));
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
    const url =
      this.channel === 'preview'
        ? `${baseWsUrl}?role=${this.role}&channel=preview`
        : `${baseWsUrl}?role=${this.role}`;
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
      } else if (this.role === 'output') {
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
    // Operators are the source of truth; only outputs consume remote states.
    if (this.role !== 'output') return;
    this.lastReceived = state;
    try {
      localStorage.setItem(storageKeyFor(this.channel), JSON.stringify(state));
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

function storageKeyFor(channel: SyncChannel): string {
  return channel === 'preview' ? PREVIEW_STORAGE_KEY : STORAGE_KEY;
}

function readStoredState(channel: SyncChannel = 'live'): LiveState | null {
  try {
    if (typeof localStorage === 'undefined') return null;
    const raw =
      channel === 'preview'
        ? localStorage.getItem(PREVIEW_STORAGE_KEY)
        : (localStorage.getItem(STORAGE_KEY) ?? localStorage.getItem(LEGACY_STORAGE_KEY));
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
export function resetLiveSyncClients(): void {
  for (const entry of clients.values()) entry.client.close();
  clients.clear();
}
