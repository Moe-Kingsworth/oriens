import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import 'fake-indexeddb/auto';
import { useAppStore } from '../src/store/appStore';
import {
  getAudienceOutputSyncState,
  initAudienceOutput,
  resetAudienceOutputStore,
  useAudienceOutputStore,
} from '../src/store/audienceOutputStore';
import { getLiveSync, resetLiveSyncClients } from '../src/lib/live/sync';
import {
  resetOutputDbHandleForTests,
  resetPersistedAudienceOutput,
} from '../src/lib/live/outputState';
import { createSlide } from '../src/lib/slides/generate';
import { buildLiveState } from '../src/lib/live/buildLiveState';
import { defaultSettings } from '../src/lib/defaults';
import { resetAppStore, resetLiveStore } from './helpers';

class FakeWebSocket {
  static instances: FakeWebSocket[] = [];
  url: string;
  readyState = 0;
  closed = false;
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
    if (this.closed) return;
    this.closed = true;
    this.readyState = 3;
    this.onclose?.();
  }
  open(): void {
    this.readyState = 1;
    this.onopen?.();
  }
}

function sampleState(title = 'Preserved Output') {
  return buildLiveState({
    revision: 1,
    mode: 'live',
    slide: createSlide('content', { title, body: 'Body' }),
    index: 0,
    total: 1,
    sourceTitle: title,
    lowerThird: { visible: false, name: '', title: '', description: '' },
    settings: defaultSettings(),
    announcements: [],
    now: 1000,
  });
}

const flush = () => new Promise((resolve) => setTimeout(resolve, 15));

beforeEach(async () => {
  resetAudienceOutputStore();
  resetLiveSyncClients();
  await resetPersistedAudienceOutput();
  resetOutputDbHandleForTests();
  await resetAppStore();
  resetLiveStore();
  FakeWebSocket.instances = [];
  // @ts-expect-error test stub
  globalThis.WebSocket = FakeWebSocket;
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => ({ status: 404, ok: false }) as Response),
  );
  useAppStore.getState().updateSettings({ relayUrl: '' });
});

afterEach(() => {
  resetAudienceOutputStore();
  resetLiveSyncClients();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('Audience-output relay subscription lifecycle', () => {
  it('reconnects on the first relay URL change', async () => {
    initAudienceOutput();
    await flush();
    expect(FakeWebSocket.instances).toHaveLength(0);
    useAppStore.getState().updateSettings({ relayUrl: 'ws://127.0.0.1:4101' });
    await flush();
    expect(FakeWebSocket.instances).toHaveLength(1);
    expect(FakeWebSocket.instances[0].url).toBe('ws://127.0.0.1:4101/live?role=operator');
    expect(getAudienceOutputSyncState()).toMatchObject({
      initialized: true,
      settingsSubscribed: true,
      relayUrlApplied: 'ws://127.0.0.1:4101',
    });
  });

  it('reconnects on a second relay URL change after the first', async () => {
    initAudienceOutput();
    await flush();
    useAppStore.getState().updateSettings({ relayUrl: 'ws://127.0.0.1:4101' });
    await flush();
    useAppStore.getState().updateSettings({ relayUrl: 'ws://127.0.0.1:4102' });
    await flush();
    expect(FakeWebSocket.instances).toHaveLength(2);
    expect(FakeWebSocket.instances[0].closed).toBe(true);
    expect(FakeWebSocket.instances[1].url).toBe('ws://127.0.0.1:4102/live?role=operator');
    expect(FakeWebSocket.instances[1].closed).toBe(false);
    expect(getAudienceOutputSyncState().relayUrlApplied).toBe('ws://127.0.0.1:4102');
  });

  it('handles multiple and rapid successive relay URL changes with one live client', async () => {
    initAudienceOutput();
    await flush();
    const urls = [
      'ws://127.0.0.1:4201',
      'ws://127.0.0.1:4202',
      'ws://127.0.0.1:4203',
      'ws://127.0.0.1:4204',
      'ws://127.0.0.1:4205',
    ];
    for (const url of urls) {
      useAppStore.getState().updateSettings({ relayUrl: url });
    }
    await flush();
    // One new client per distinct URL change, all previous sockets closed.
    expect(FakeWebSocket.instances).toHaveLength(urls.length);
    expect(FakeWebSocket.instances.slice(0, -1).every((socket) => socket.closed)).toBe(true);
    expect(FakeWebSocket.instances.at(-1)?.closed).toBe(false);
    expect(FakeWebSocket.instances.at(-1)?.url).toBe('ws://127.0.0.1:4205/live?role=operator');
    expect(getAudienceOutputSyncState().relayUrlApplied).toBe('ws://127.0.0.1:4205');
    // Only one relay client exists for the operator role.
    expect(getLiveSync('operator')).toBe(getLiveSync('operator', 'ws://127.0.0.1:4205'));
    expect(getLiveSync('operator', 'ws://127.0.0.1:4205')).toBe(
      getLiveSync('operator', 'ws://127.0.0.1:4205'),
    );
  });

  it('keeps one settings subscription alive and cleans up only client subscriptions', async () => {
    const subscribeSpy = vi.spyOn(useAppStore, 'subscribe');
    initAudienceOutput();
    await flush();
    expect(subscribeSpy).toHaveBeenCalledTimes(1);
    for (const url of ['ws://127.0.0.1:4301', 'ws://127.0.0.1:4302', 'ws://127.0.0.1:4303']) {
      useAppStore.getState().updateSettings({ relayUrl: url });
    }
    await flush();
    // No additional settings subscriptions were created by relay changes.
    expect(subscribeSpy).toHaveBeenCalledTimes(1);
    const state = getAudienceOutputSyncState();
    expect(state.settingsSubscribed).toBe(true);
    expect(state.clientSubscriptionCount).toBe(2);
    // Calling init again is idempotent (no duplicate subscription).
    initAudienceOutput();
    expect(subscribeSpy).toHaveBeenCalledTimes(1);
    // A further URL change still reconnects because the settings listener lives.
    useAppStore.getState().updateSettings({ relayUrl: 'ws://127.0.0.1:4304' });
    await flush();
    expect(FakeWebSocket.instances.at(-1)?.url).toBe('ws://127.0.0.1:4304/live?role=operator');
  });

  it('cleans up the previous connection and reconnects using the latest configured URL', async () => {
    initAudienceOutput();
    await flush();
    useAppStore.getState().updateSettings({ relayUrl: 'ws://127.0.0.1:4401' });
    await flush();
    const first = FakeWebSocket.instances[0];
    first.open();
    expect(useAudienceOutputStore.getState().relayConnected).toBe(true);
    useAppStore.getState().updateSettings({ relayUrl: 'ws://127.0.0.1:4402' });
    await flush();
    expect(first.closed).toBe(true);
    const second = FakeWebSocket.instances[1];
    expect(second.url).toBe('ws://127.0.0.1:4402/live?role=operator');
    expect(useAudienceOutputStore.getState().relayConnected).toBe(false);
    second.open();
    await flush();
    expect(useAudienceOutputStore.getState().relayConnected).toBe(true);
    expect(useAudienceOutputStore.getState().status).toBe('connected');
  });

  it('preserves the last published output and projection state while changing relay configuration', async () => {
    const state = sampleState('Keep Across Relay Changes');
    useAudienceOutputStore.setState({
      projectionActive: true,
      publishedState: state,
      outputCleared: false,
      lastMessage: {
        session: 'control-1',
        seq: 3,
        ts: 1234,
        messageId: 'control-1:3',
      },
      delivered: true,
    });
    initAudienceOutput();
    await flush();
    for (const url of ['ws://127.0.0.1:4501', 'ws://127.0.0.1:4502', 'ws://127.0.0.1:4503']) {
      useAppStore.getState().updateSettings({ relayUrl: url });
      await flush();
    }
    const current = useAudienceOutputStore.getState();
    expect(current.projectionActive).toBe(true);
    expect(current.publishedState?.sourceTitle).toBe('Keep Across Relay Changes');
    expect(current.lastMessage).toEqual({
      session: 'control-1',
      seq: 3,
      ts: 1234,
      messageId: 'control-1:3',
    });
    expect(current.delivered).toBe(true);
    // Latest connection is the only active one.
    expect(FakeWebSocket.instances.filter((socket) => !socket.closed)).toHaveLength(1);
    expect(FakeWebSocket.instances.at(-1)?.url).toBe('ws://127.0.0.1:4503/live?role=operator');
  });

  it('resets cleanly and removes the settings subscription on teardown', async () => {
    initAudienceOutput();
    await flush();
    expect(getAudienceOutputSyncState().settingsSubscribed).toBe(true);
    resetAudienceOutputStore();
    expect(getAudienceOutputSyncState()).toMatchObject({
      initialized: false,
      settingsSubscribed: false,
      clientSubscriptionCount: 0,
      relayUrlApplied: null,
    });
    const before = FakeWebSocket.instances.length;
    useAppStore.getState().updateSettings({ relayUrl: 'ws://127.0.0.1:4601' });
    await flush();
    expect(FakeWebSocket.instances.length).toBe(before);
  });
});
