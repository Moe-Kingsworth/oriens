import { describe, expect, it } from 'vitest';
import { getOutputUrl, getPreviewOutputUrl } from '../src/lib/output';
import { getLiveSync, resetLiveSyncClients, type LiveSyncClient } from '../src/lib/live/sync';
import type { LiveState } from '../src/types';
import { buildLiveState } from '../src/lib/live/buildLiveState';
import { defaultSettings } from '../src/lib/defaults';
import { usePreviewChannelStore } from '../src/store/previewChannelStore';
import { useLiveStore } from '../src/store/liveStore';
import { usePreviewStore } from '../src/store/previewStore';
import { useAppStore } from '../src/store/appStore';
import { createSlide } from '../src/lib/slides/generate';
import { resetAppStore, resetLiveStore } from './helpers';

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
  send(data: string) {
    this.sent.push(data);
  }
  close() {
    this.readyState = 3;
    this.onclose?.();
  }
  open() {
    this.readyState = 1;
    this.onopen?.();
  }
  emitMessage(payload: unknown) {
    this.onmessage?.({ data: JSON.stringify(payload) });
  }
}

function sampleLiveState(revision: number, title = 'Live'): LiveState {
  const settings = defaultSettings();
  return buildLiveState({
    revision,
    mode: 'live',
    slide: { id: `s-${revision}`, layout: 'title', title },
    index: 0,
    total: 1,
    sourceTitle: title,
    lowerThird: { visible: false, name: '', title: '', description: '' },
    settings,
    announcements: [],
  });
}

describe('preview output URL and channel wiring', () => {
  it('builds a separate preview output URL with the same relay parameter', () => {
    const live = getOutputUrl('ws://127.0.0.1:4173');
    const preview = getPreviewOutputUrl('ws://127.0.0.1:4173');
    expect(live).toContain('#/output?relay=');
    expect(preview).toBe(
      `${window.location.origin}${window.location.pathname}#/output?view=preview&relay=${encodeURIComponent('ws://127.0.0.1:4173')}`,
    );
    expect(preview).not.toBe(live);
  });

  it('opens a websocket on the preview channel that is distinct from live', () => {
    resetLiveSyncClients();
    FakeWebSocket.instances = [];
    // @ts-expect-error test stub
    globalThis.WebSocket = FakeWebSocket;
    globalThis.fetch = (async () => ({ status: 404, ok: false }) as Response) as typeof fetch;
    const liveClient: LiveSyncClient = getLiveSync('operator', 'ws://127.0.0.1:4173', 'live');
    const previewClient: LiveSyncClient = getLiveSync('operator', 'ws://127.0.0.1:4173', 'preview');
    expect(liveClient).not.toBe(previewClient);
    expect(FakeWebSocket.instances).toHaveLength(2);
    expect(FakeWebSocket.instances[0].url).toBe('ws://127.0.0.1:4173/live?role=operator');
    expect(FakeWebSocket.instances[1].url).toBe(
      'ws://127.0.0.1:4173/live?role=operator&channel=preview',
    );
  });

  it('publishes preview snapshots only on the preview channel and preserves live independently', async () => {
    resetLiveSyncClients();
    FakeWebSocket.instances = [];
    // @ts-expect-error test stub
    globalThis.WebSocket = FakeWebSocket;
    globalThis.fetch = (async () => ({ status: 404, ok: false }) as Response) as typeof fetch;
    await resetAppStore();
    resetLiveStore();
    // Configure the app's relay URL so store publishes use the same relay client.
    useAppStore.getState().updateSettings({ relayUrl: 'ws://127.0.0.1:4173' });

    const liveClient = getLiveSync('operator', 'ws://127.0.0.1:4173', 'live');
    const previewOperator = getLiveSync('operator', 'ws://127.0.0.1:4173', 'preview');
    FakeWebSocket.instances.forEach((socket) => socket.open());
    void previewOperator;
    const previewOut = getLiveSync('output', 'ws://127.0.0.1:4173', 'preview');
    const liveOut = getLiveSync('output', 'ws://127.0.0.1:4173', 'live');

    const liveReceived: LiveState[] = [];
    const previewReceived: LiveState[] = [];
    liveOut.subscribe((s) => liveReceived.push(s));
    previewOut.subscribe((s) => previewReceived.push(s));
    void liveClient;

    // Publish a live slide and a preview snapshot through their stores.
    useLiveStore.getState().presentSlides([createSlide('title', { title: 'LIVE' })], 'LIVE');
    usePreviewStore.getState().setPreview({
      slides: [createSlide('scripture', { reference: 'John 3:16', body: 'Preview only' })],
      title: 'John 3:16',
      feature: 'bible',
    });
    const previewSlide = usePreviewStore.getState().slides[0];
    usePreviewChannelStore.getState().publish({
      ...sampleLiveState(99, 'PREVIEW'),
      slide: previewSlide,
    });

    const liveSocket = FakeWebSocket.instances.find(
      (s) => s.url.includes('role=operator') && !s.url.includes('channel=preview'),
    )!;
    const previewSocket = FakeWebSocket.instances.find(
      (s) => s.url.includes('role=operator') && s.url.includes('channel=preview'),
    )!;
    expect(previewSocket).toBeTruthy();
    const liveMessages = liveSocket.sent
      .map((raw) => JSON.parse(raw) as { type: string; channel?: string; state?: LiveState })
      .filter((m) => m.type === 'state' && (m.channel ?? 'live') === 'live');
    const previewMessages = previewSocket.sent
      .map((raw) => JSON.parse(raw) as { type: string; channel?: string; state?: LiveState })
      .filter((m) => m.type === 'state');
    expect(liveMessages.length).toBeGreaterThan(0);
    expect(liveMessages.every((m) => (m.state?.slide?.title ?? '') !== 'PREVIEW')).toBe(true);
    expect(
      previewMessages.some(
        (m) => m.channel === 'preview' && m.state?.slide?.reference === 'John 3:16',
      ),
    ).toBe(true);
    // Live store was never invoked by preview publishing, so live is not the preview content.
    expect(useLiveStore.getState().liveState.slide?.reference).toBeUndefined();
    expect(liveReceived.some((s) => s.slide?.title === 'PREVIEW')).toBe(false);
    void liveReceived;
    void previewReceived;
  });
});
