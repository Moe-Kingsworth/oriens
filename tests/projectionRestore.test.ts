import { beforeEach, describe, expect, it } from 'vitest';
import 'fake-indexeddb/auto';
import { resetAudienceOutputStore, useAudienceOutputStore } from '../src/store/audienceOutputStore';
import {
  loadPersistedAudienceOutput,
  resetOutputDbHandleForTests,
  resetPersistedAudienceOutput,
  savePersistedAudienceOutput,
} from '../src/lib/live/outputState';
import { getDisplayLatestState, getLiveSync, resetLiveSyncClients } from '../src/lib/live/sync';
import { createSlide } from '../src/lib/slides/generate';
import { buildLiveState } from '../src/lib/live/buildLiveState';
import { defaultSettings } from '../src/lib/defaults';
import { resetAppStore, resetLiveStore } from './helpers';
import type { LiveState } from '../src/types';

function state(title: string, revision = 1): LiveState {
  return buildLiveState({
    revision,
    mode: 'live',
    slide: createSlide('content', { title, body: `${title} body` }),
    index: 0,
    total: 1,
    sourceTitle: title,
    lowerThird: { visible: false, name: '', title: '', description: '' },
    settings: defaultSettings(),
    announcements: [],
    now: 1000,
  });
}

async function persistSnapshot(input: {
  title: string;
  session: string;
  seq: number;
  ts: number;
  projectionActive: boolean;
}) {
  await savePersistedAudienceOutput({
    state: state(input.title),
    order: {
      session: input.session,
      seq: input.seq,
      ts: input.ts,
      messageId: `${input.session}:${input.seq}`,
    },
    cleared: false,
    updatedAt: input.ts,
    projectionActive: input.projectionActive,
  });
}

beforeEach(async () => {
  resetAudienceOutputStore();
  resetLiveSyncClients();
  await resetPersistedAudienceOutput();
  resetOutputDbHandleForTests();
  await resetAppStore();
  resetLiveStore();
});

describe('Projection state restoration ordering', () => {
  it('A. rejects a stale same-session snapshot and preserves active projection', async () => {
    const accepted = state('Newer Accepted A');
    useAudienceOutputStore.setState({
      projectionActive: true,
      publishedState: accepted,
      outputCleared: false,
      lastMessage: {
        session: 'control-A',
        seq: 10,
        ts: 2000,
        messageId: 'control-A:10',
      },
    });
    await persistSnapshot({
      title: 'Older Stale A',
      session: 'control-A',
      seq: 5,
      ts: 1000,
      projectionActive: false,
    });
    await useAudienceOutputStore.getState().restore();
    const restored = useAudienceOutputStore.getState();
    expect(restored.publishedState).toBe(accepted);
    expect(restored.publishedState?.sourceTitle).toBe('Newer Accepted A');
    expect(restored.lastMessage).toEqual({
      session: 'control-A',
      seq: 10,
      ts: 2000,
      messageId: 'control-A:10',
    });
    expect(restored.projectionActive).toBe(true);
  });

  it('B. rejects a stale different-session snapshot and preserves active projection', async () => {
    const accepted = state('Newer Accepted B');
    useAudienceOutputStore.setState({
      projectionActive: true,
      publishedState: accepted,
      outputCleared: false,
      lastMessage: {
        session: 'control-B',
        seq: 1,
        ts: 3000,
        messageId: 'control-B:1',
      },
    });
    await persistSnapshot({
      title: 'Older Stale Session A',
      session: 'control-A',
      seq: 99,
      ts: 1000,
      projectionActive: false,
    });
    await useAudienceOutputStore.getState().restore();
    const restored = useAudienceOutputStore.getState();
    expect(restored.publishedState).toBe(accepted);
    expect(restored.lastMessage).toEqual({
      session: 'control-B',
      seq: 1,
      ts: 3000,
      messageId: 'control-B:1',
    });
    expect(restored.projectionActive).toBe(true);
  });

  it('C. restores content and projection state from a valid newer authoritative snapshot', async () => {
    useAudienceOutputStore.setState({
      projectionActive: false,
      publishedState: state('Older Accepted'),
      lastMessage: {
        session: 'control-A',
        seq: 1,
        ts: 1000,
        messageId: 'control-A:1',
      },
    });
    await persistSnapshot({
      title: 'Newer Valid Active',
      session: 'control-A',
      seq: 2,
      ts: 2000,
      projectionActive: true,
    });
    await useAudienceOutputStore.getState().restore();
    const restored = useAudienceOutputStore.getState();
    expect(restored.publishedState?.sourceTitle).toBe('Newer Valid Active');
    expect(restored.projectionActive).toBe(true);
    expect(restored.lastMessage).toEqual({
      session: 'control-A',
      seq: 2,
      ts: 2000,
      messageId: 'control-A:2',
    });
  });

  it('D. restores a valid newer stopped snapshot and preserves the last published output', async () => {
    useAudienceOutputStore.setState({
      projectionActive: true,
      publishedState: state('Older Active'),
      lastMessage: {
        session: 'control-A',
        seq: 1,
        ts: 1000,
        messageId: 'control-A:1',
      },
    });
    await persistSnapshot({
      title: 'Newer Stopped Output',
      session: 'control-A',
      seq: 2,
      ts: 2000,
      projectionActive: false,
    });
    await useAudienceOutputStore.getState().restore();
    const restored = useAudienceOutputStore.getState();
    expect(restored.projectionActive).toBe(false);
    expect(restored.publishedState?.sourceTitle).toBe('Newer Stopped Output');
    expect(restored.outputCleared).toBe(false);
    expect(restored.lastMessage).toEqual({
      session: 'control-A',
      seq: 2,
      ts: 2000,
      messageId: 'control-A:2',
    });
  });

  it('E. stale restore cannot make persisted active projection look inactive for update checks', async () => {
    const { isProjectionActivePersisted } = await import('../src/lib/live/outputState');
    await persistSnapshot({
      title: 'Authoritative Active',
      session: 'control-A',
      seq: 10,
      ts: 2000,
      projectionActive: true,
    });
    // A stale snapshot in the localStorage mirror reports projection inactive.
    localStorage.setItem(
      'oriens-output',
      JSON.stringify({
        state: state('Stale Inactive Mirror'),
        order: {
          session: 'control-A',
          seq: 5,
          ts: 1000,
          messageId: 'control-A:5',
        },
        cleared: false,
        updatedAt: 1000,
        projectionActive: false,
      }),
    );
    useAudienceOutputStore.setState({
      projectionActive: true,
      publishedState: state('Authoritative Active'),
      lastMessage: {
        session: 'control-A',
        seq: 10,
        ts: 2000,
        messageId: 'control-A:10',
      },
    });
    await useAudienceOutputStore.getState().restore();
    expect(useAudienceOutputStore.getState().projectionActive).toBe(true);
    expect(await isProjectionActivePersisted()).toBe(true);
    const persisted = await loadPersistedAudienceOutput();
    expect(persisted?.projectionActive).toBe(true);
  });

  it('F. control-panel reload restores active projection and rejects an older inactive snapshot', async () => {
    await persistSnapshot({
      title: 'Persisted Active On Reload',
      session: 'control-A',
      seq: 10,
      ts: 2000,
      projectionActive: true,
    });
    // Reload: clear in-memory state only.
    resetAudienceOutputStore();
    resetLiveSyncClients();
    await useAudienceOutputStore.getState().restore();
    expect(useAudienceOutputStore.getState().projectionActive).toBe(true);
    expect(useAudienceOutputStore.getState().publishedState?.sourceTitle).toBe(
      'Persisted Active On Reload',
    );

    // An older inactive snapshot appears later; it must not disable projection.
    await persistSnapshot({
      title: 'Older Inactive Snapshot',
      session: 'control-A',
      seq: 5,
      ts: 1000,
      projectionActive: false,
    });
    await useAudienceOutputStore.getState().restore();
    const restored = useAudienceOutputStore.getState();
    expect(restored.projectionActive).toBe(true);
    expect(restored.publishedState?.sourceTitle).toBe('Persisted Active On Reload');
    expect(restored.lastMessage).toEqual({
      session: 'control-A',
      seq: 10,
      ts: 2000,
      messageId: 'control-A:10',
    });
  });

  it('G. audience output content and projection state stay consistent when stale metadata is attempted', async () => {
    const accepted = state('Audience Output Latest');
    useAudienceOutputStore.setState({
      projectionActive: true,
      publishedState: accepted,
      outputCleared: false,
      lastMessage: {
        session: 'control-A',
        seq: 10,
        ts: 2000,
        messageId: 'control-A:10',
      },
    });
    // Output display accepts the latest envelope.
    const display = getLiveSync('output');
    display.processIncoming({
      op: 'UPDATE',
      session: 'control-A',
      seq: 10,
      ts: 2000,
      messageId: 'control-A:10',
      state: accepted,
    });
    expect(getDisplayLatestState()?.sourceTitle).toBe('Audience Output Latest');

    // Older persisted metadata with inactive projection is attempted.
    await persistSnapshot({
      title: 'Stale Display Content',
      session: 'control-A',
      seq: 9,
      ts: 1500,
      projectionActive: false,
    });
    await useAudienceOutputStore.getState().restore();
    display.processIncoming({
      op: 'UPDATE',
      session: 'control-A',
      seq: 9,
      ts: 1500,
      messageId: 'control-A:9',
      state: state('Stale Display Content'),
    });

    const restored = useAudienceOutputStore.getState();
    expect(restored.projectionActive).toBe(true);
    expect(restored.publishedState).toBe(accepted);
    expect(restored.publishedState?.sourceTitle).toBe('Audience Output Latest');
    expect(getDisplayLatestState()?.sourceTitle).toBe('Audience Output Latest');
  });
});
