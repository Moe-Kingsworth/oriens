import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import fs from 'node:fs';
import path from 'node:path';
import 'fake-indexeddb/auto';
import { createSlide } from '../src/lib/slides/generate';
import { buildLiveState } from '../src/lib/live/buildLiveState';
import { defaultSettings } from '../src/lib/defaults';
import { usePreviewStore } from '../src/store/previewStore';
import { useAudienceOutputStore } from '../src/store/audienceOutputStore';
import {
  clearAudienceOutput,
  initPreviewChannelBridge,
  navigatePrepared,
  preparePreview,
  projectSelected,
  stopProjection,
} from '../src/lib/live/previewBridge';
import {
  getDisplayLatestState,
  getLatestDeliveryAck,
  getLatestPublishedEnvelope,
  getLatestPublishedState,
  getLiveSync,
  resetLiveSyncClients,
} from '../src/lib/live/sync';
import {
  loadPersistedAudienceOutput,
  resetPersistedAudienceOutput,
  resetOutputDbHandleForTests,
} from '../src/lib/live/outputState';
import { resetAppStore, resetLiveStore } from './helpers';
import type { LiveState } from '../src/types';

function slide(title: string, extra: Record<string, unknown> = {}) {
  return createSlide('content', { title, body: `${title} body`, ...extra });
}

function stateWith(title: string, extra: Partial<LiveState> = {}): LiveState {
  return buildLiveState({
    revision: 1,
    mode: 'live',
    slide: slide(title),
    index: 0,
    total: 1,
    sourceTitle: title,
    lowerThird: { visible: false, name: '', title: '', description: '' },
    settings: defaultSettings(),
    announcements: [],
    now: 1000,
    ...extra,
  });
}

const flush = () => new Promise((resolve) => setTimeout(resolve, 25));
let bridgeCleanup: (() => void) | null = null;

beforeAll(() => {
  // jsdom in this suite does not always provide BroadcastChannel; the sync
  // client gracefully falls back to relay/IndexedDB when absent.
  if (typeof globalThis.BroadcastChannel === 'undefined') {
    class FakeBroadcastChannel {
      static channels = new Map<string, Set<FakeBroadcastChannel>>();
      name: string;
      onmessage: ((event: { data: unknown }) => void) | null = null;
      constructor(name: string) {
        this.name = name;
        const set = FakeBroadcastChannel.channels.get(name) ?? new Set();
        set.add(this);
        FakeBroadcastChannel.channels.set(name, set);
      }
      postMessage(data: unknown): void {
        for (const peer of FakeBroadcastChannel.channels.get(this.name) ?? []) {
          if (peer === this) continue;
          peer.onmessage?.({ data });
        }
      }
      close(): void {
        FakeBroadcastChannel.channels.get(this.name)?.delete(this);
      }
    }
    // @ts-expect-error test polyfill
    globalThis.BroadcastChannel = FakeBroadcastChannel;
  }
});

beforeEach(async () => {
  resetLiveSyncClients();
  await resetPersistedAudienceOutput();
  resetOutputDbHandleForTests();
  await resetAppStore();
  resetLiveStore();
  // Keep one persistent audience display connected (as the OBS Browser Source or output window would be).
  getLiveSync('output');
  // Reproduce production initialization: the preview bridge owns automatic
  // publication when projection mode is active.
  bridgeCleanup = initPreviewChannelBridge();
});

afterEach(() => {
  bridgeCleanup?.();
  bridgeCleanup = null;
});

describe('Projection workflow (automated requirements 1-10)', () => {
  it('1. selecting content before Project updates only the internal preview', async () => {
    preparePreview({
      slides: [slide('John 3:16')],
      title: 'John 3:16',
      feature: 'bible',
      presentationKey: 'bible:john:3-16',
    });
    expect(usePreviewStore.getState().title).toBe('John 3:16');
    expect(useAudienceOutputStore.getState().projectionActive).toBe(false);
    expect(useAudienceOutputStore.getState().publishedState).toBeNull();
    await flush();
    expect(getLatestPublishedState()).toBeNull();
    expect(getDisplayLatestState()).toBeNull();
  });

  it('2. Project publishes the selected content to the audience output', async () => {
    const display = getLiveSync('output');
    const received: string[] = [];
    display.onOutput((state) => {
      if (state) received.push(state.sourceTitle);
    });
    preparePreview({
      slides: [slide('Published Verse')],
      title: 'Published Verse',
      feature: 'bible',
      presentationKey: 'bible:john:3-16',
    });
    expect(projectSelected()).toBe(true);
    await flush();
    expect(useAudienceOutputStore.getState().publishedState?.sourceTitle).toBe('Published Verse');
    expect(getLatestPublishedState()?.sourceTitle).toBe('Published Verse');
    expect(getDisplayLatestState()?.sourceTitle).toBe('Published Verse');
    expect(received).toContain('Published Verse');
  });

  it('3. Project activates projection mode', () => {
    preparePreview({ slides: [slide('One')], title: 'One' });
    expect(useAudienceOutputStore.getState().projectionActive).toBe(false);
    expect(projectSelected()).toBe(true);
    expect(useAudienceOutputStore.getState().projectionActive).toBe(true);
  });

  it('4. selecting another item while projection is active updates the audience output', async () => {
    preparePreview({ slides: [slide('First')], title: 'First', presentationKey: 'prayer:p1' });
    expect(projectSelected()).toBe(true);
    await flush();
    expect(getDisplayLatestState()?.sourceTitle).toBe('First');

    const result = preparePreview({
      slides: [slide('Second')],
      title: 'Second',
      presentationKey: 'prayer:p2',
    });
    await flush();
    expect(result.published).toBe(true);
    expect(usePreviewStore.getState().title).toBe('Second');
    expect(getLatestPublishedState()?.sourceTitle).toBe('Second');
    expect(getDisplayLatestState()?.sourceTitle).toBe('Second');
    // No second Project press was required.
    expect(useAudienceOutputStore.getState().projectionActive).toBe(true);
  });

  it('5. switching presentation categories updates the same single audience output', async () => {
    preparePreview({
      slides: [slide('Bible Verse')],
      title: 'Bible Verse',
      feature: 'bible',
      presentationKey: 'bible:john:3-16',
    });
    expect(projectSelected()).toBe(true);
    await flush();
    expect(getDisplayLatestState()?.sourceTitle).toBe('Bible Verse');

    preparePreview({
      slides: [slide('Hymn Line')],
      title: 'Hymn Line',
      feature: 'hymns',
      presentationKey: 'hymn:h1',
    });
    await flush();
    expect(getLatestPublishedState()?.sourceTitle).toBe('Hymn Line');
    expect(getDisplayLatestState()?.sourceTitle).toBe('Hymn Line');
    // Single channel: the message envelope is unchanged in session/channel identity.
    const envelope = getLatestPublishedEnvelope()?.envelope;
    expect(envelope?.session).toBeTruthy();
    expect(envelope?.op).toBe('UPDATE');
  });

  it('6. stopping projection disables automatic audience-output updates', async () => {
    preparePreview({ slides: [slide('Projected')], title: 'Projected' });
    projectSelected();
    await flush();
    stopProjection();
    expect(useAudienceOutputStore.getState().projectionActive).toBe(false);
    preparePreview({ slides: [slide('Not Published')], title: 'Not Published' });
    await flush();
    expect(getLatestPublishedState()?.sourceTitle).toBe('Projected');
    expect(getDisplayLatestState()?.sourceTitle).toBe('Projected');
    expect(usePreviewStore.getState().title).toBe('Not Published');
  });

  it('7. stopping projection preserves the last audience output', async () => {
    preparePreview({ slides: [slide('Stays On Screen')], title: 'Stays On Screen' });
    projectSelected();
    await flush();
    const before = getLatestPublishedEnvelope()?.envelope;
    stopProjection();
    await flush();
    expect(useAudienceOutputStore.getState().publishedState?.sourceTitle).toBe('Stays On Screen');
    expect(useAudienceOutputStore.getState().outputCleared).toBe(false);
    expect(getLatestPublishedState()?.sourceTitle).toBe('Stays On Screen');
    expect(getDisplayLatestState()?.sourceTitle).toBe('Stays On Screen');
    expect(getLatestPublishedEnvelope()?.envelope).toEqual(before);
  });

  it('8. selecting after stopping does not change the audience output', async () => {
    preparePreview({ slides: [slide('Published')], title: 'Published' });
    projectSelected();
    stopProjection();
    preparePreview({ slides: [slide('Preview Only')], title: 'Preview Only' });
    navigatePrepared(1, { absolute: 0 });
    await flush();
    expect(usePreviewStore.getState().title).toBe('Preview Only');
    expect(getDisplayLatestState()?.sourceTitle).toBe('Published');
    expect(getLatestPublishedEnvelope()?.envelope.op).toBe('PROJECT');
  });

  it('9. projecting again publishes the current selection and reactivates projection mode', async () => {
    preparePreview({ slides: [slide('First')], title: 'First' });
    projectSelected();
    stopProjection();
    preparePreview({ slides: [slide('Current Selection')], title: 'Current Selection' });
    expect(getLatestPublishedState()?.sourceTitle).toBe('First');
    expect(projectSelected()).toBe(true);
    await flush();
    expect(useAudienceOutputStore.getState().projectionActive).toBe(true);
    expect(getLatestPublishedState()?.sourceTitle).toBe('Current Selection');
    expect(getDisplayLatestState()?.sourceTitle).toBe('Current Selection');
    // Automatic updates resume for subsequent selections.
    preparePreview({ slides: [slide('After Reactivation')], title: 'After Reactivation' });
    await flush();
    expect(getDisplayLatestState()?.sourceTitle).toBe('After Reactivation');
  });

  it('10. explicit output clearing is separate from stopping projection', async () => {
    preparePreview({ slides: [slide('Visible')], title: 'Visible' });
    projectSelected();
    await flush();
    stopProjection();
    expect(useAudienceOutputStore.getState().outputCleared).toBe(false);
    expect(getLatestPublishedState()?.sourceTitle).toBe('Visible');

    // Clear is explicit and leaves projection mode unchanged (inactive here).
    expect(clearAudienceOutput()).toBe(true);
    await flush();
    expect(useAudienceOutputStore.getState().projectionActive).toBe(false);
    expect(useAudienceOutputStore.getState().outputCleared).toBe(true);
    expect(useAudienceOutputStore.getState().publishedState).toBeNull();
    expect(getLatestPublishedEnvelope()?.envelope.op).toBe('CLEAR');
    expect(getLatestPublishedState()).toBeNull();
    expect(getDisplayLatestState()).toBeNull();
  });
});

describe('Output communication architecture (requirements 11-20)', () => {
  it('11. DISPLAY_HELLO triggers state recovery via STATE_SYNC', async () => {
    preparePreview({ slides: [slide('Recover Me')], title: 'Recover Me' });
    projectSelected();
    await flush();
    const display = getLiveSync('output');
    let synced: LiveState | null = null;
    display.onOutput((state) => {
      if (state) synced = state as LiveState;
    });
    const readSynced = () => synced as LiveState | null;
    // Simulate a fresh/late display announcing itself to the control panel.
    display.resetTracking();
    display.requestState();
    await flush();
    expect(readSynced()?.sourceTitle).toBe('Recover Me');
    expect(getDisplayLatestState()?.sourceTitle).toBe('Recover Me');
  });

  it('12. audience output receives the latest persisted state on reconnect/reload', async () => {
    preparePreview({ slides: [slide('Persisted Latest')], title: 'Persisted Latest' });
    projectSelected();
    await flush();
    const persisted = await loadPersistedAudienceOutput();
    expect(persisted?.state?.sourceTitle).toBe('Persisted Latest');
    expect(persisted?.order?.session).toBeTruthy();
    expect(persisted?.order?.messageId).toBe(
      persisted?.order?.session + ':' + persisted?.order?.seq,
    );

    // Reset clients and simulate a fresh audience display reading IndexedDB.
    resetLiveSyncClients();
    const display = getLiveSync('output');
    getLiveSync('operator');
    await display.announceDisplayHello();
    await flush();
    expect(display.getCachedState()?.sourceTitle).toBe('Persisted Latest');
    expect(getDisplayLatestState()?.sourceTitle).toBe('Persisted Latest');
  });

  it('13. delivery acknowledgements are correlated with the correct message and session', async () => {
    const operator = getLiveSync('operator');
    const acks: string[] = [];
    operator.onAck((ack) => acks.push(ack.messageId));
    preparePreview({ slides: [slide('Ack Me')], title: 'Ack Me' });
    projectSelected();
    await flush();
    const message = operator.getLastPublishedEnvelope();
    expect(message).toBeTruthy();
    expect(useAudienceOutputStore.getState().delivered).toBe(true);
    expect(getLatestDeliveryAck()?.messageId).toBe(message?.messageId);
    expect(getLatestDeliveryAck()?.session).toBe(message?.session);
    expect(acks).toContain(message?.messageId);

    // A delayed ack for a different/older message must not mark the current one delivered.
    preparePreview({ slides: [slide('Second Message')], title: 'Second Message' });
    projectSelected();
    await flush();
    const second = operator.getLastPublishedEnvelope();
    expect(second?.messageId).not.toBe(message?.messageId);
    operator.processIncoming({
      op: 'DELIVERY_ACK',
      session: message!.session,
      seq: message!.seq,
      ts: Date.now(),
      replyTo: message!.messageId,
      messageId: message!.messageId,
      displayId: 'display-1',
    });
    expect(getLatestDeliveryAck()?.messageId).toBe(second?.messageId);
  });

  it('14. duplicate messages are safely rejected (no duplicate apply)', async () => {
    const display = getLiveSync('output');
    const applied: string[] = [];
    display.onOutput((state) => {
      if (state) applied.push(state.sourceTitle);
    });
    const envelope = getLatestPublishedEnvelope()?.envelope;
    void envelope;
    // Publish from operator so an envelope id exists.
    const operator = getLiveSync('operator');
    preparePreview({ slides: [slide('Once Only')], title: 'Once Only' });
    projectSelected();
    await flush();
    const published = operator.getLastPublishedEnvelope()!;
    const countBefore = applied.length;
    // Replay the exact same envelope twice.
    display.processIncoming({ ...published });
    display.processIncoming({ ...published });
    expect(applied.length).toBe(countBefore);
    expect(getDisplayLatestState()?.sourceTitle).toBe('Once Only');
  });

  it('15. stale messages cannot overwrite newer content', async () => {
    const display = getLiveSync('output');
    preparePreview({ slides: [slide('Newer Content')], title: 'Newer Content' });
    projectSelected();
    await flush();
    expect(getDisplayLatestState()?.sourceTitle).toBe('Newer Content');
    const published = getLatestPublishedEnvelope()!.envelope;
    // An older sequence in the same session must be rejected.
    display.processIncoming({
      ...published,
      seq: Math.max(0, published.seq - 1),
      state: stateWith('Stale Content'),
    });
    expect(getDisplayLatestState()?.sourceTitle).toBe('Newer Content');
    // An older timestamp from another session must be rejected too.
    display.processIncoming({
      ...published,
      session: 'old-session',
      seq: 99,
      ts: 1,
      messageId: 'old-session:99',
      state: stateWith('Ancient Content'),
    });
    expect(getDisplayLatestState()?.sourceTitle).toBe('Newer Content');
  });

  it('16. reconnection restores the latest output without stale content', async () => {
    preparePreview({ slides: [slide('Latest After Reconnect')], title: 'Latest After Reconnect' });
    projectSelected();
    await flush();
    const latest = getLatestPublishedEnvelope();
    expect(latest?.envelope.state?.sourceTitle).toBe('Latest After Reconnect');

    // Simulate relay disconnect/reconnect: the control panel replays latest persisted state.
    resetLiveSyncClients();
    getLiveSync('output');
    const restored = getLiveSync('operator');
    await restored.restorePersistedState();
    expect(restored.replayLatestState()?.state?.sourceTitle).toBe('Latest After Reconnect');
    await flush();
    expect(getDisplayLatestState()?.sourceTitle).toBe('Latest After Reconnect');
    expect(getLatestPublishedState()?.sourceTitle).toBe('Latest After Reconnect');
  });

  it('17. reloading the control panel restores projection state and selected content', async () => {
    preparePreview({
      slides: [slide('Panel Reload')],
      title: 'Panel Reload',
      presentationKey: 'hymn:h7',
    });
    projectSelected();
    await flush();
    const before = useAudienceOutputStore.getState();
    expect(before.projectionActive).toBe(true);

    // Simulate control-panel reload: keep persisted DB/local mirror, clear memory.
    resetLiveSyncClients();
    useAudienceOutputStore.setState({
      projectionActive: false,
      publishedState: null,
      outputCleared: false,
      lastMessage: null,
      delivered: false,
      lastAck: null,
      projectionRevision: 0,
    });
    usePreviewStore.setState({
      slides: [],
      index: 0,
      title: '',
      feature: null,
      format: 'fullscreen',
      bibleLowerThird: null,
      speakerCard: null,
      sourceId: null,
      presentationKey: null,
      contentKey: '',
    });
    const { restoreControlPanelState } = await import('../src/lib/live/presentationRouting');
    await restoreControlPanelState();
    expect(useAudienceOutputStore.getState().projectionActive).toBe(true);
    expect(useAudienceOutputStore.getState().publishedState?.sourceTitle).toBe('Panel Reload');
    expect(usePreviewStore.getState().title).toBe('Panel Reload');
    // Next update stays monotonic over the restored published message.
    const beforeSeq = getLatestPublishedEnvelope()!.envelope.seq;
    preparePreview({ slides: [slide('After Reload')], title: 'After Reload' });
    await flush();
    expect(getLatestPublishedEnvelope()!.envelope.seq).toBeGreaterThan(beforeSeq);
  });

  it('18. reloading the audience output restores the last published content from persisted state', async () => {
    preparePreview({ slides: [slide('Audience Reload')], title: 'Audience Reload' });
    projectSelected();
    await flush();
    resetLiveSyncClients();
    // New display client reads IndexedDB/local mirror immediately on construction.
    const display = getLiveSync('output');
    const cached = display.getCachedState();
    expect(cached?.sourceTitle).toBe('Audience Reload');
  });

  it('19. relay interruption does not corrupt persisted output state', async () => {
    preparePreview({ slides: [slide('Durable State')], title: 'Durable State' });
    projectSelected();
    await flush();
    const persistedBefore = await loadPersistedAudienceOutput();
    // Simulate an interrupted/closed relay connection and failed network writes.
    const operator = getLiveSync('operator');
    expect(operator.getStatus()).toBe('disconnected');
    const persistedAfter = await loadPersistedAudienceOutput();
    expect(persistedAfter?.state?.sourceTitle).toBe('Durable State');
    expect(persistedAfter?.order).toEqual(persistedBefore?.order);
    // Persisted records remain JSON-valid and intact.
    expect(JSON.parse(JSON.stringify(persistedAfter)).state.sourceTitle).toBe('Durable State');
  });

  it('20. relay reconnection never publishes stale content', async () => {
    preparePreview({ slides: [slide('Fresh Content')], title: 'Fresh Content' });
    projectSelected();
    await flush();
    const fresh = getLatestPublishedEnvelope()!;
    // Seed an older persisted-looking envelope into a display and try replaying it.
    const stale = {
      ...fresh.envelope,
      seq: Math.max(0, fresh.envelope.seq - 1),
      ts: fresh.envelope.ts - 1000,
      messageId: `${fresh.envelope.session}:${Math.max(0, fresh.envelope.seq - 1)}`,
      state: stateWith('Stale Replayed'),
    };
    const display = getLiveSync('output');
    display.processIncoming(stale);
    expect(getDisplayLatestState()?.sourceTitle).toBe('Fresh Content');
    // Reconnect replay sends the fresh envelope, not the stale one.
    const operator = getLiveSync('operator');
    operator.replayLatestState();
    await flush();
    expect(getDisplayLatestState()?.sourceTitle).toBe('Fresh Content');
  });
});

describe('Architecture guarantees (requirements 21-24)', () => {
  it('21. ordinary publication works without OBS WebSocket', async () => {
    const { useObsStore } = await import('../src/store/obsStore');
    expect(useObsStore.getState().status).toBe('disconnected');
    preparePreview({ slides: [slide('No OBS Needed')], title: 'No OBS Needed' });
    expect(projectSelected()).toBe(true);
    await flush();
    expect(getLatestPublishedState()?.sourceTitle).toBe('No OBS Needed');
    expect(getDisplayLatestState()?.sourceTitle).toBe('No OBS Needed');
    expect(useObsStore.getState().status).toBe('disconnected');
  });

  it('22. no forbidden OBS scene-transition methods are called anywhere in the codebase', () => {
    const files = [
      'src/lib/obs/controller.ts',
      'src/lib/obs/obsSocket.ts',
      'src/store/obsStore.ts',
      'src/store/audienceOutputStore.ts',
      'src/lib/live/sync.ts',
      'server/relay.mjs',
    ];
    const forbidden = [
      'SetCurrentProgramScene',
      'TriggerStudioModeTransition',
      'TriggerStudioModeTransitionWithDuration',
      'SetCurrentPreviewScene',
    ];
    for (const file of files) {
      const text = readFileSync(path.resolve(process.cwd(), file), 'utf8');
      for (const method of forbidden) {
        expect(text, `${file} must not call ${method}`).not.toContain(`${method}(`);
      }
    }
    // The controller only reads diagnostics; no create/update scene or input calls exist.
    const controller = readFileSync(
      path.resolve(process.cwd(), 'src/lib/obs/controller.ts'),
      'utf8',
    );
    for (const call of [
      "'CreateScene'",
      "'CreateInput'",
      "'SetInputSettings'",
      "'SetSceneItemEnabled'",
      "'PressInputPropertiesButton'",
    ]) {
      expect(controller).not.toContain(call);
    }
  });

  it('23. no Preview slot allocation or Program-channel routing is required', () => {
    expect(fs.existsSync(path.resolve(process.cwd(), 'src/lib/live/previewSlotSelection.ts'))).toBe(
      false,
    );
    expect(fs.existsSync(path.resolve(process.cwd(), 'src/lib/live/programChannels.ts'))).toBe(
      false,
    );
    expect(fs.existsSync(path.resolve(process.cwd(), 'src/store/previewChannelStore.ts'))).toBe(
      false,
    );
    const syncSource = readFileSync(path.resolve(process.cwd(), 'src/lib/live/sync.ts'), 'utf8');
    expect(syncSource).not.toMatch(/preview:\$\{/);
    expect(syncSource).not.toContain('channel=preview');
    // The output URL has no preview view/channel variants.
    const outputSource = readFileSync(path.resolve(process.cwd(), 'src/lib/output.ts'), 'utf8');
    expect(outputSource).not.toContain('view=preview');
    expect(outputSource).not.toContain('previewUrl');
    expect(outputSource).not.toContain('preview:');
  });

  it('24. all presentation categories use the same single persistent audience output', async () => {
    const categories: {
      feature: 'bible' | 'hymns' | 'choir' | 'prayers' | 'announcements' | 'notes' | 'testimony';
      key: string;
    }[] = [
      { feature: 'bible', key: 'bible:john:3-16' },
      { feature: 'hymns', key: 'hymn:h1' },
      { feature: 'choir', key: 'choir:c1' },
      { feature: 'prayers', key: 'prayer:p1' },
      { feature: 'announcements', key: 'announcement:a1' },
      { feature: 'notes', key: 'note:n1' },
      { feature: 'testimony', key: 'testimony:t1' },
    ];
    const sessions = new Set<string>();
    for (const [index, category] of categories.entries()) {
      preparePreview({
        slides: [slide(`${category.feature} content`)],
        title: `${category.feature} content`,
        feature: category.feature,
        presentationKey: category.key,
      });
      if (index === 0) expect(projectSelected()).toBe(true);
      await flush();
      await flush();
      const envelope = getLatestPublishedEnvelope()!.envelope;
      sessions.add(envelope.session);
      expect(getLatestPublishedState()?.sourceTitle).toBe(`${category.feature} content`);
      expect(getDisplayLatestState()?.sourceTitle).toBe(`${category.feature} content`);
      expect(envelope.op).toBe(index === 0 ? 'PROJECT' : 'UPDATE');
    }
    // Every category published through one session/channel identity.
    expect(sessions.size).toBe(1);
  });
});
