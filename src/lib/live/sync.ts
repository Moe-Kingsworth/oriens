import type { LiveState } from '../../types';

export type SyncRole = 'operator' | 'output';
export type SyncStatus = 'connected' | 'disconnected';
type StateListener = (state: LiveState) => void;
type StatusListener = (status: SyncStatus) => void;

const CHANNEL_NAME = 'shiloh-live';
const STORAGE_KEY = 'shiloh-live-state';

interface ChannelMessage {
  type: 'state' | 'request-state';
  state?: LiveState;
}

/**
 * Connects the operator to audience outputs.
 *
 * Two transports are used together:
 *  - The optional local relay WebSocket (`/live`) — bridges across browsers
 *    and into an OBS Browser Source.
 *  - BroadcastChannel + localStorage — lets the app work fully independently
 *    in a single browser with no server relay at all.
 */
export class LiveSyncClient {
  readonly role: SyncRole;
  private channel: BroadcastChannel | null = null;
  private ws: WebSocket | null = null;
  private listeners = new Set<StateListener>();
  private statusListeners = new Set<StatusListener>();
  private lastPublished: LiveState | null = null;
  private lastReceived: LiveState | null = null;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private reconnectDelay = 1000;
  private closed = false;
  private status: SyncStatus = 'disconnected';
  private hasConnectedOnce = false;

  constructor(role: SyncRole) {
    this.role = role;
    if (typeof window === 'undefined') return;
    this.lastReceived = readStoredState();
    if (typeof BroadcastChannel !== 'undefined') {
      try {
        this.channel = new BroadcastChannel(CHANNEL_NAME);
        this.channel.onmessage = (event: MessageEvent<ChannelMessage>) => {
          const msg = event.data;
          if (!msg || typeof msg !== 'object') return;
          if (msg.type === 'state' && msg.state) this.handleIncoming(msg.state);
          else if (msg.type === 'request-state' && this.role === 'operator' && this.lastPublished) {
            this.channel?.postMessage({
              type: 'state',
              state: this.lastPublished,
            } satisfies ChannelMessage);
          }
        };
      } catch {
        this.channel = null;
      }
    }
    this.connect();
    window.addEventListener('online', this.handleOnline);
  }

  private handleOnline = (): void => {
    if (!this.closed && !this.ws) {
      this.reconnectDelay = 1000;
      this.connect();
    }
  };

  /** The last state seen or stored locally (useful for late-opening outputs). */
  getCachedState(): LiveState | null {
    return this.lastReceived ?? readStoredState();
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
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      /* storage may be full or unavailable — live sync still works */
    }
    try {
      this.channel?.postMessage({ type: 'state', state } satisfies ChannelMessage);
    } catch {
      /* ignore */
    }
    this.sendWs({ type: 'state', state });
  }

  requestState(): void {
    try {
      this.channel?.postMessage({ type: 'request-state' } satisfies ChannelMessage);
    } catch {
      /* ignore */
    }
    this.sendWs({ type: 'request-state' });
  }

  close(): void {
    this.closed = true;
    if (this.reconnectTimer) clearTimeout(this.reconnectTimer);
    this.reconnectTimer = null;
    if (this.role === 'operator') {
      try {
        this.channel?.postMessage({ type: 'request-state' } satisfies ChannelMessage);
      } catch {
        /* ignore */
      }
    }
    this.channel?.close();
    this.channel = null;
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

  private connect(): void {
    if (this.closed || this.ws) return;
    if (typeof WebSocket === 'undefined' || typeof window === 'undefined') return;
    if (!['http:', 'https:'].includes(window.location.protocol)) return;
    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const url = `${protocol}//${window.location.host}/live?role=${this.role}`;
    let socket: WebSocket;
    try {
      socket = new WebSocket(url);
    } catch {
      this.scheduleReconnect();
      return;
    }
    this.ws = socket;
    let opened = false;
    socket.onopen = () => {
      if (this.ws !== socket) return;
      opened = true;
      this.hasConnectedOnce = true;
      this.reconnectDelay = 1000;
      this.setStatus('connected');
      if (this.role === 'operator' && this.lastPublished) {
        socket.send(JSON.stringify({ type: 'state', state: this.lastPublished }));
      } else if (this.role === 'output') {
        socket.send(JSON.stringify({ type: 'request-state' }));
      }
    };
    socket.onmessage = (event) => {
      try {
        const msg = JSON.parse(String(event.data)) as ChannelMessage;
        if (msg && msg.type === 'state' && msg.state) this.handleIncoming(msg.state);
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
      if (!this.closed && opened) this.scheduleReconnect();
      else if (!this.closed && !opened) this.scheduleReconnect();
      void this.hasConnectedOnce;
    };
  }

  private scheduleReconnect(): void {
    if (this.closed || this.reconnectTimer) return;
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
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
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

function readStoredState(): LiveState | null {
  try {
    if (typeof localStorage === 'undefined') return null;
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as LiveState;
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch {
    return null;
  }
}

const clients = new Map<SyncRole, LiveSyncClient>();

export function getLiveSync(role: SyncRole): LiveSyncClient {
  let client = clients.get(role);
  if (!client) {
    client = new LiveSyncClient(role);
    clients.set(role, client);
  }
  return client;
}

/** Reset cached clients (used by tests). */
export function resetLiveSyncClients(): void {
  for (const client of clients.values()) client.close();
  clients.clear();
}
