import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import 'fake-indexeddb/auto';
import { resetAudienceOutputStore, useAudienceOutputStore } from '../src/store/audienceOutputStore';
import {
  flushProjectionStatePersistence,
  resetOutputDbHandleForTests,
  resetPersistedAudienceOutput,
  savePersistedAudienceOutput,
} from '../src/lib/live/outputState';
import { getLiveSync, resetLiveSyncClients } from '../src/lib/live/sync';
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

async function seedPersisted(
  title: string,
  seq: number,
  ts: number,
  projectionActive: boolean,
  projectionRevision: number,
) {
  await savePersistedAudienceOutput({
    state: state(title),
    order: {
      session: 'control-A',
      seq,
      ts,
      messageId: `control-A:${seq}`,
    },
    cleared: false,
    updatedAt: ts,
    projectionActive,
    projectionRevision,
  });
  await flushProjectionStatePersistence();
}

function deferred<T = void>() {
  let resolve!: (value: T | PromiseLike<T>) => void;
  const promise = new Promise<T>((res) => {
    resolve = res;
  });
  return { promise, resolve };
}

beforeEach(async () => {
  resetAudienceOutputStore();
  resetLiveSyncClients();
  await resetPersistedAudienceOutput();
  resetOutputDbHandleForTests();
  await resetAppStore();
  resetLiveStore();
});

afterEach(() => {
  vi.restoreAllMocks();
  resetAudienceOutputStore();
  resetLiveSyncClients();
});

describe('Restoration concurrency and single-flight behaviour', () => {
  it('a Stop during asynchronous restoration keeps projection inactive while restoring valid newer content', async () => {
    await seedPersisted('Persisted Newer Content', 2, 2000, true, 5);
    useAudienceOutputStore.setState({
      projectionActive: true,
      publishedState: state('Runtime Older Content'),
      outputCleared: false,
      lastMessage: {
        session: 'control-A',
        seq: 1,
        ts: 1000,
        messageId: 'control-A:1',
      },
      projectionRevision: 0,
    });
    const client = getLiveSync('operator');
    const entered = deferred();
    const gate = deferred();
    const restoreSpy = vi.spyOn(client, 'restorePersistedState').mockImplementation(async () => {
      entered.resolve();
      await gate.promise;
    });

    const restoring = useAudienceOutputStore.getState().restore();
    await entered.promise;
    expect(restoreSpy).toHaveBeenCalledTimes(1);
    expect(useAudienceOutputStore.getState().projectionActive).toBe(true);

    // Stop while restoration is awaiting the client mirror.
    useAudienceOutputStore.getState().stopProjection();
    expect(useAudienceOutputStore.getState().projectionActive).toBe(false);
    gate.resolve();
    await restoring;
    await flushProjectionStatePersistence();

    const restored = useAudienceOutputStore.getState();
    // Stop's newer runtime projection state is preserved (not reactivated by
    // the older persisted active snapshot).
    expect(restored.projectionActive).toBe(false);
    // Valid newer audience content is still restored independently.
    expect(restored.publishedState?.sourceTitle).toBe('Persisted Newer Content');
    expect(restored.lastMessage).toEqual({
      session: 'control-A',
      seq: 2,
      ts: 2000,
      messageId: 'control-A:2',
    });
  });

  it('a Project during asynchronous restoration remains authoritative over the older snapshot', async () => {
    await seedPersisted('Persisted Snapshot', 2, 2000, false, 5);
    useAudienceOutputStore.setState({
      projectionActive: false,
      publishedState: state('Runtime Older Content'),
      outputCleared: false,
      lastMessage: {
        session: 'control-A',
        seq: 1,
        ts: 1000,
        messageId: 'control-A:1',
      },
      projectionRevision: 0,
    });
    const client = getLiveSync('operator');
    const entered = deferred();
    const gate = deferred();
    vi.spyOn(client, 'restorePersistedState').mockImplementation(async () => {
      entered.resolve();
      await gate.promise;
    });

    const restoring = useAudienceOutputStore.getState().restore();
    await entered.promise;
    const projectState = state('Newer Runtime Project');
    expect(useAudienceOutputStore.getState().project(projectState)).toBe(true);
    const publishedEnvelope = client.getLastPublishedEnvelope();
    expect(useAudienceOutputStore.getState().projectionActive).toBe(true);
    gate.resolve();
    await restoring;
    await flushProjectionStatePersistence();

    const latest = useAudienceOutputStore.getState();
    expect(latest.projectionActive).toBe(true);
    expect(latest.publishedState?.sourceTitle).toBe('Newer Runtime Project');
    expect(latest.lastMessage?.messageId).toBe(publishedEnvelope?.messageId);
    expect(latest.publishedState).toBe(projectState);
  });

  it('overlapping restore() calls share one authoritative restoration operation', async () => {
    await seedPersisted('Single Flight Content', 4, 4000, true, 8);
    const client = getLiveSync('operator');
    const entered = deferred();
    const gate = deferred();
    const restoreSpy = vi.spyOn(client, 'restorePersistedState').mockImplementation(async () => {
      entered.resolve();
      await gate.promise;
    });

    const first = useAudienceOutputStore.getState().restore();
    const second = useAudienceOutputStore.getState().restore();
    expect(first).toBe(second);
    await entered.promise;
    expect(restoreSpy).toHaveBeenCalledTimes(1);
    gate.resolve();
    await Promise.all([first, second]);

    const restored = useAudienceOutputStore.getState();
    expect(restored.publishedState?.sourceTitle).toBe('Single Flight Content');
    expect(restored.projectionActive).toBe(true);
    expect(restored.projectionRevision).toBe(8);
  });

  it('a later restore can still apply valid newer metadata after an earlier Stop', async () => {
    await seedPersisted('Stop Then Restore Content', 3, 3000, false, 9);
    const client = getLiveSync('operator');
    const entered = deferred();
    const gate = deferred();
    vi.spyOn(client, 'restorePersistedState').mockImplementation(async () => {
      entered.resolve();
      await gate.promise;
    });
    useAudienceOutputStore.setState({
      projectionActive: true,
      projectionRevision: 1,
      publishedState: state('Old Active'),
      lastMessage: {
        session: 'control-A',
        seq: 2,
        ts: 2000,
        messageId: 'control-A:2',
      },
    });
    const restoring = useAudienceOutputStore.getState().restore();
    await entered.promise;
    useAudienceOutputStore.getState().stopProjection();
    gate.resolve();
    await restoring;
    await flushProjectionStatePersistence();
    expect(useAudienceOutputStore.getState().projectionActive).toBe(false);

    // A subsequent restore (new epoch) observes the persisted stopped state.
    resetAudienceOutputStore();
    resetLiveSyncClients();
    await useAudienceOutputStore.getState().restore();
    expect(useAudienceOutputStore.getState().projectionActive).toBe(false);
    expect(useAudienceOutputStore.getState().publishedState?.sourceTitle).toBe(
      'Stop Then Restore Content',
    );
  });

  it('restores newer projection metadata independently of stale persisted content', async () => {
    await seedPersisted('Stale Persisted Content', 1, 1000, false, 5);
    const accepted = state('Newer In-Memory Content');
    useAudienceOutputStore.setState({
      projectionActive: true,
      projectionRevision: 1,
      publishedState: accepted,
      lastMessage: {
        session: 'control-A',
        seq: 2,
        ts: 2000,
        messageId: 'control-A:2',
      },
    });
    await useAudienceOutputStore.getState().restore();
    const restored = useAudienceOutputStore.getState();
    // Stale persisted content is rejected...
    expect(restored.publishedState).toBe(accepted);
    expect(restored.lastMessage).toEqual({
      session: 'control-A',
      seq: 2,
      ts: 2000,
      messageId: 'control-A:2',
    });
    // ...but the newer projection metadata revision still applies.
    expect(restored.projectionActive).toBe(false);
    expect(restored.projectionRevision).toBe(5);
  });
});
