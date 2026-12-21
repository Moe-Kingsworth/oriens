import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { LiveState } from '../src/types';
import { getLiveSync, resetLiveSyncClients, type LiveSyncClient } from '../src/lib/live/sync';
import { buildLiveState } from '../src/lib/live/buildLiveState';
import { defaultSettings } from '../src/lib/defaults';
import { getRelayMediaUrl, resetMediaRelayState } from '../src/lib/live/mediaRelay';

class FakeWebSocket {
  static instances: FakeWebSocket[] = [];
  url: string;
  readyState = 0;
  sent: string[] = [];
  onopen: (() => void) | null = null;
  onmessage: ((event: { data: string }) => void) | null = null;
  onerror: (() => void) | null = null;
  onclose: (() => void) | null = null;

  constructor(url: string) {
    this.url = url;
    FakeWebSocket.instances.push(this);
  }

  send(data: string): void {
    this.sent.push(data);
  }

  close(): void {
    this.readyState = 3;
    this.onclose?.();
  }

  open(): void {
    this.readyState = 1;
    this.onopen?.();
  }

  emitMessage(payload: unknown): void {
    this.onmessage?.({ data: JSON.stringify(payload) });
  }
}

function sampleLiveState(revision = 1): LiveState {
  const settings = defaultSettings();
  return buildLiveState({
    revision,
    mode: 'live',
    slide: { id: 's1', layout: 'title', title: 'Hello Church' },
    index: 0,
    total: 1,
    sourceTitle: 'Test',
    lowerThird: { visible: false, name: '', title: '', description: '' },
    settings,
    announcements: [],
  });
}

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

function stubFetchStatus(status: number) {
  const fetchMock = vi.fn(async () => ({ status, ok: status === 204 }) as Response);
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

describe('LiveSyncClient relay probing and custom relays', () => {
  beforeEach(() => {
    resetLiveSyncClients();
    resetMediaRelayState();
    FakeWebSocket.instances = [];
    vi.stubGlobal('WebSocket', FakeWebSocket);
    localStorage.clear();
  });

  afterEach(() => {
    resetLiveSyncClients();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('on static hosting (no same-origin relay) falls back to local sync without opening a WebSocket', async () => {
    const fetchMock = stubFetchStatus(200);
    const client = getLiveSync('operator', null);
    await flush();
    expect(fetchMock).toHaveBeenCalledWith(
      '/live/media/_ping',
      expect.objectContaining({ method: 'HEAD' }),
    );
    expect(FakeWebSocket.instances).toHaveLength(0);
    expect(client.getStatus()).toBe('disconnected');
    expect(getRelayMediaUrl('img1')).toBeNull();

    const state = sampleLiveState(2);
    client.publish(state);
    expect(JSON.parse(localStorage.getItem('shiloh-live-state') ?? '{}').revision).toBe(2);
  });

  it('uses the same-origin relay when the health probe returns 204', async () => {
    stubFetchStatus(204);
    const client = getLiveSync('operator', null);
    await flush();
    expect(FakeWebSocket.instances).toHaveLength(1);
    const socket = FakeWebSocket.instances[0];
    expect(socket.url).toMatch(/\/live\?role=operator$/);
    expect(getRelayMediaUrl('img1')).toBe('/live/media/img1');

    socket.open();
    expect(client.getStatus()).toBe('connected');
    const state = sampleLiveState(3);
    client.publish(state);
    const sent = socket.sent.map((raw) => JSON.parse(raw));
    expect(sent.some((m) => m.type === 'state' && m.state.revision === 3)).toBe(true);
  });

  it('connects directly to a configured relay URL without same-origin probing', () => {
    const fetchMock = stubFetchStatus(404);
    const client = getLiveSync('operator', 'ws://127.0.0.1:4173');
    expect(fetchMock).not.toHaveBeenCalled();
    expect(FakeWebSocket.instances).toHaveLength(1);
    const socket = FakeWebSocket.instances[0];
    expect(socket.url).toBe('ws://127.0.0.1:4173/live?role=operator');
    expect(getRelayMediaUrl('img1')).toBe('http://127.0.0.1:4173/live/media/img1');

    socket.open();
    expect(client.getStatus()).toBe('connected');
  });

  it('reconfigures when the relay URL changes', async () => {
    stubFetchStatus(200);
    const first = getLiveSync('operator', null);
    await flush();
    const second = getLiveSync('operator', 'ws://127.0.0.1:4173');
    expect(second).not.toBe(first);
    expect(FakeWebSocket.instances).toHaveLength(1);
    expect(FakeWebSocket.instances[0].url).toBe('ws://127.0.0.1:4173/live?role=operator');
    // Same URL returns the same client.
    expect(getLiveSync('operator', 'ws://127.0.0.1:4173')).toBe(second);
    // Publishing without a URL reuses the configured client.
    expect(getLiveSync('operator')).toBe(second);
  });

  it('output clients request state and receive live updates over a custom relay', () => {
    stubFetchStatus(404);
    const client: LiveSyncClient = getLiveSync('output', 'ws://127.0.0.1:4173');
    const socket = FakeWebSocket.instances[0];
    expect(socket.url).toBe('ws://127.0.0.1:4173/live?role=output');
    const received: LiveState[] = [];
    client.subscribe((state) => received.push(state));
    socket.open();
    expect(socket.sent.map((raw) => JSON.parse(raw).type)).toContain('request-state');

    const state = sampleLiveState(4);
    socket.emitMessage({ type: 'state', state });
    expect(received).toHaveLength(1);
    expect(received[0].slide?.title).toBe('Hello Church');
    expect(client.getCachedState()?.revision).toBe(4);
  });
});
