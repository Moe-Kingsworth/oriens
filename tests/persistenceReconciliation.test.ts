import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import 'fake-indexeddb/auto';
import {
  flushProjectionStatePersistence,
  isProjectionActivePersisted,
  loadPersistedAudienceOutput,
  loadPersistedAudienceOutputSync,
  persistProjectionActive,
  resetOutputDbHandleForTests,
  resetPersistedAudienceOutput,
  savePersistedAudienceOutput,
} from '../src/lib/live/outputState';
import { resetAudienceOutputStore, useAudienceOutputStore } from '../src/store/audienceOutputStore';
import { resetLiveSyncClients } from '../src/lib/live/sync';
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

function makeRecord(options: {
  title?: string;
  cleared?: boolean;
  session?: string;
  seq?: number;
  ts?: number;
  projectionActive?: boolean;
  projectionRevision?: number;
}) {
  const session = options.session ?? 'control-A';
  const seq = options.seq ?? 1;
  const ts = options.ts ?? 1000;
  const cleared = options.cleared === true;
  return {
    state: cleared ? null : state(options.title ?? 'Output'),
    order: { session, seq, ts, messageId: `${session}:${seq}` },
    cleared,
    updatedAt: ts,
    ...(typeof options.projectionActive === 'boolean'
      ? { projectionActive: options.projectionActive }
      : {}),
    ...(typeof options.projectionRevision === 'number'
      ? { projectionRevision: options.projectionRevision }
      : {}),
  };
}

function openRawDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('oriens-output', 1);
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains('output')) {
        request.result.createObjectStore('output');
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function putRawIdb(record: unknown): Promise<void> {
  const db = await openRawDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction('output', 'readwrite');
    tx.objectStore('output').put(record, 'oriens-output');
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  db.close();
}

function putRawLocal(record: unknown): void {
  localStorage.setItem('oriens-output', JSON.stringify(record));
}

async function reloadControlPanel() {
  resetAudienceOutputStore();
  resetLiveSyncClients();
  await useAudienceOutputStore.getState().restore();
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
});

describe('Persistence reconciliation of content and projection metadata', () => {
  it('A. restores newer localStorage content when IndexedDB is older', async () => {
    await putRawIdb(
      makeRecord({
        title: 'IDB Older',
        session: 'control-A',
        seq: 1,
        ts: 1000,
        projectionActive: false,
        projectionRevision: 1,
      }),
    );
    putRawLocal(
      makeRecord({
        title: 'LocalStorage Newer',
        session: 'control-A',
        seq: 2,
        ts: 2000,
        projectionActive: true,
        projectionRevision: 2,
      }),
    );
    resetOutputDbHandleForTests();
    const reconciled = await loadPersistedAudienceOutput();
    expect(reconciled?.state?.sourceTitle).toBe('LocalStorage Newer');
    expect(reconciled?.order?.seq).toBe(2);
    expect(reconciled?.projectionActive).toBe(true);
    await reloadControlPanel();
    expect(useAudienceOutputStore.getState().publishedState?.sourceTitle).toBe(
      'LocalStorage Newer',
    );
    expect(useAudienceOutputStore.getState().projectionActive).toBe(true);
  });

  it('B. restores newer IndexedDB content when localStorage is older', async () => {
    await putRawIdb(
      makeRecord({
        title: 'IDB Newer',
        session: 'control-A',
        seq: 3,
        ts: 3000,
        projectionActive: true,
        projectionRevision: 3,
      }),
    );
    putRawLocal(
      makeRecord({
        title: 'LocalStorage Older',
        session: 'control-A',
        seq: 2,
        ts: 2000,
        projectionActive: false,
        projectionRevision: 1,
      }),
    );
    resetOutputDbHandleForTests();
    const reconciled = await loadPersistedAudienceOutput();
    expect(reconciled?.state?.sourceTitle).toBe('IDB Newer');
    expect(reconciled?.order?.seq).toBe(3);
    expect(reconciled?.projectionActive).toBe(true);
    await reloadControlPanel();
    expect(useAudienceOutputStore.getState().publishedState?.sourceTitle).toBe('IDB Newer');
    expect(useAudienceOutputStore.getState().projectionActive).toBe(true);
  });

  it('C. adopts newer projection metadata revision for the same output envelope', async () => {
    const base = {
      title: 'Same Envelope',
      session: 'control-A',
      seq: 5,
      ts: 5000,
    };
    await putRawIdb(
      makeRecord({
        ...base,
        projectionActive: false,
        projectionRevision: 1,
      }),
    );
    putRawLocal(
      makeRecord({
        ...base,
        projectionActive: true,
        projectionRevision: 2,
      }),
    );
    resetOutputDbHandleForTests();
    let reconciled = await loadPersistedAudienceOutput();
    expect(reconciled?.projectionActive).toBe(true);
    expect(reconciled?.projectionRevision).toBe(2);
    expect(reconciled?.state?.sourceTitle).toBe('Same Envelope');

    // Reverse: newer stopped metadata revision on IndexedDB wins.
    await putRawIdb(
      makeRecord({
        ...base,
        projectionActive: false,
        projectionRevision: 5,
      }),
    );
    putRawLocal(
      makeRecord({
        ...base,
        projectionActive: true,
        projectionRevision: 4,
      }),
    );
    resetOutputDbHandleForTests();
    reconciled = await loadPersistedAudienceOutput();
    expect(reconciled?.projectionActive).toBe(false);
    expect(reconciled?.projectionRevision).toBe(5);
    expect(await isProjectionActivePersisted()).toBe(false);
  });

  it('D. older inactive metadata cannot disable a newer active projection', async () => {
    await putRawIdb(
      makeRecord({
        title: 'Active Newer',
        session: 'control-A',
        seq: 10,
        ts: 5000,
        projectionActive: true,
        projectionRevision: 10,
      }),
    );
    putRawLocal(
      makeRecord({
        title: 'Active Older',
        session: 'control-A',
        seq: 8,
        ts: 4000,
        projectionActive: false,
        projectionRevision: 3,
      }),
    );
    resetOutputDbHandleForTests();
    expect(await isProjectionActivePersisted()).toBe(true);
    await reloadControlPanel();
    expect(useAudienceOutputStore.getState().projectionActive).toBe(true);
    expect(useAudienceOutputStore.getState().publishedState?.sourceTitle).toBe('Active Newer');
    expect(useAudienceOutputStore.getState().projectionRevision).toBe(10);
  });

  it('E. older active metadata cannot undo a newer stopped projection', async () => {
    await putRawIdb(
      makeRecord({
        title: 'Stopped Newer',
        session: 'control-A',
        seq: 10,
        ts: 5000,
        projectionActive: false,
        projectionRevision: 10,
      }),
    );
    putRawLocal(
      makeRecord({
        title: 'Active Older',
        session: 'control-A',
        seq: 8,
        ts: 4000,
        projectionActive: true,
        projectionRevision: 3,
      }),
    );
    resetOutputDbHandleForTests();
    expect(await isProjectionActivePersisted()).toBe(false);
    await reloadControlPanel();
    const restored = useAudienceOutputStore.getState();
    expect(restored.projectionActive).toBe(false);
    expect(restored.publishedState?.sourceTitle).toBe('Stopped Newer');
    expect(restored.projectionRevision).toBe(10);
  });

  it('F. projection metadata write does not roll back newer audience content', async () => {
    await putRawIdb(
      makeRecord({
        title: 'Newer Content',
        session: 'control-A',
        seq: 10,
        ts: 5000,
        projectionActive: true,
        projectionRevision: 10,
      }),
    );
    putRawLocal(
      makeRecord({
        title: 'Older Mirror Content',
        session: 'control-A',
        seq: 5,
        ts: 2000,
        projectionActive: true,
        projectionRevision: 4,
      }),
    );
    resetOutputDbHandleForTests();
    const revision = await persistProjectionActive(false);
    await flushProjectionStatePersistence();
    expect(revision).toBeGreaterThan(10);
    const reconciled = await loadPersistedAudienceOutput();
    expect(reconciled?.state?.sourceTitle).toBe('Newer Content');
    expect(reconciled?.order?.seq).toBe(10);
    expect(reconciled?.projectionActive).toBe(false);
    expect(reconciled?.projectionRevision).toBe(revision);
    // The localStorage mirror was healed with the newer content as well.
    expect(loadPersistedAudienceOutputSync()?.state?.sourceTitle).toBe('Newer Content');
    expect(JSON.parse(localStorage.getItem('oriens-output') ?? '{}').state.sourceTitle).toBe(
      'Newer Content',
    );
  });

  it('G. content save preserves newer projection metadata and rejects older content', async () => {
    await putRawIdb(
      makeRecord({
        title: 'Content Base',
        session: 'control-A',
        seq: 1,
        ts: 1000,
        projectionActive: true,
        projectionRevision: 7,
      }),
    );
    putRawLocal(
      makeRecord({
        title: 'Content Base',
        session: 'control-A',
        seq: 1,
        ts: 1000,
        projectionActive: true,
        projectionRevision: 7,
      }),
    );
    resetOutputDbHandleForTests();
    await savePersistedAudienceOutput({
      state: state('Content Newer'),
      order: { session: 'control-A', seq: 2, ts: 2000, messageId: 'control-A:2' },
      cleared: false,
      updatedAt: 2000,
    });
    let reconciled = await loadPersistedAudienceOutput();
    expect(reconciled?.state?.sourceTitle).toBe('Content Newer');
    expect(reconciled?.order?.seq).toBe(2);
    expect(reconciled?.projectionActive).toBe(true);
    expect(reconciled?.projectionRevision).toBe(7);

    // Saving older content must not roll back the newer content or metadata.
    await savePersistedAudienceOutput({
      state: state('Stale Content'),
      order: { session: 'control-A', seq: 1, ts: 1000, messageId: 'control-A:1' },
      cleared: false,
      updatedAt: 1000,
    });
    reconciled = await loadPersistedAudienceOutput();
    expect(reconciled?.state?.sourceTitle).toBe('Content Newer');
    expect(reconciled?.projectionActive).toBe(true);
    expect(reconciled?.projectionRevision).toBe(7);
  });

  it('H. explicit CLEAR remains authoritative and is never resurrected by stale output', async () => {
    await putRawIdb(
      makeRecord({
        title: 'Should Stay Cleared',
        cleared: true,
        session: 'control-A',
        seq: 5,
        ts: 5000,
        projectionActive: true,
        projectionRevision: 2,
      }),
    );
    putRawLocal(
      makeRecord({
        title: 'Old Output',
        cleared: false,
        session: 'control-A',
        seq: 4,
        ts: 4000,
        projectionActive: false,
        projectionRevision: 1,
      }),
    );
    resetOutputDbHandleForTests();
    let reconciled = await loadPersistedAudienceOutput();
    expect(reconciled?.cleared).toBe(true);
    expect(reconciled?.state).toBeNull();
    expect(reconciled?.order?.seq).toBe(5);
    expect(reconciled?.projectionActive).toBe(true);

    // Writing an older output after CLEAR must not resurrect content.
    await savePersistedAudienceOutput({
      state: state('Resurrected Attempt'),
      order: { session: 'control-A', seq: 3, ts: 3000, messageId: 'control-A:3' },
      cleared: false,
      updatedAt: 3000,
    });
    reconciled = await loadPersistedAudienceOutput();
    expect(reconciled?.cleared).toBe(true);
    expect(reconciled?.state).toBeNull();

    await reloadControlPanel();
    expect(useAudienceOutputStore.getState().outputCleared).toBe(true);
    expect(useAudienceOutputStore.getState().publishedState).toBeNull();
    expect(useAudienceOutputStore.getState().projectionActive).toBe(true);
  });

  it('I. one failing persistence backend does not corrupt the other', async () => {
    // localStorage write fails; IndexedDB remains available.
    const setItemSpy = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('localStorage quota exceeded');
    });
    try {
      const saved = await savePersistedAudienceOutput({
        state: state('Survives Local Failure'),
        order: { session: 'control-A', seq: 6, ts: 6000, messageId: 'control-A:6' },
        cleared: false,
        updatedAt: 6000,
        projectionActive: true,
      });
      expect(saved).toBe(true);
      const reconciled = await loadPersistedAudienceOutput();
      expect(reconciled?.state?.sourceTitle).toBe('Survives Local Failure');
      expect(reconciled?.projectionActive).toBe(true);
    } finally {
      setItemSpy.mockRestore();
    }

    // Reset and simulate IndexedDB failure; localStorage remains available.
    await resetPersistedAudienceOutput();
    resetOutputDbHandleForTests();
    const originalIndexedDb = globalThis.indexedDB;
    const failingIndexedDb = {
      open: () => {
        throw new Error('IndexedDB unavailable');
      },
    } as unknown as IDBFactory;
    Object.defineProperty(globalThis, 'indexedDB', {
      value: failingIndexedDb,
      configurable: true,
    });
    resetOutputDbHandleForTests();
    try {
      const saved = await savePersistedAudienceOutput({
        state: state('Survives IndexedDB Failure'),
        order: { session: 'control-A', seq: 7, ts: 7000, messageId: 'control-A:7' },
        cleared: false,
        updatedAt: 7000,
        projectionActive: false,
      });
      expect(saved).toBe(true);
      const reconciled = await loadPersistedAudienceOutput();
      expect(reconciled?.state?.sourceTitle).toBe('Survives IndexedDB Failure');
      expect(reconciled?.projectionActive).toBe(false);
      expect(loadPersistedAudienceOutputSync()?.state?.sourceTitle).toBe(
        'Survives IndexedDB Failure',
      );
    } finally {
      Object.defineProperty(globalThis, 'indexedDB', {
        value: originalIndexedDb,
        configurable: true,
      });
      resetOutputDbHandleForTests();
    }
  });

  it('J. reload restores the same authoritative content and projection state deterministically', async () => {
    await putRawIdb(
      makeRecord({
        title: 'Authoritative Reload Content',
        session: 'control-B',
        seq: 1,
        ts: 9000,
        projectionActive: true,
        projectionRevision: 12,
      }),
    );
    putRawLocal(
      makeRecord({
        title: 'Stale Reload Mirror',
        session: 'control-A',
        seq: 99,
        ts: 1000,
        projectionActive: false,
        projectionRevision: 2,
      }),
    );
    resetOutputDbHandleForTests();
    await reloadControlPanel();
    const first = useAudienceOutputStore.getState();
    expect(first.publishedState?.sourceTitle).toBe('Authoritative Reload Content');
    expect(first.projectionActive).toBe(true);
    expect(first.lastMessage?.session).toBe('control-B');
    await reloadControlPanel();
    const second = useAudienceOutputStore.getState();
    expect(second.publishedState?.sourceTitle).toBe('Authoritative Reload Content');
    expect(second.projectionActive).toBe(true);
    expect(second.lastMessage).toEqual(first.lastMessage);
    expect(await isProjectionActivePersisted()).toBe(true);
  });

  it('K. stale content write still applies newer projection metadata independently', async () => {
    await savePersistedAudienceOutput({
      state: state('Current Content'),
      order: { session: 'control-A', seq: 5, ts: 5000, messageId: 'control-A:5' },
      cleared: false,
      updatedAt: 5000,
      projectionActive: true,
      projectionRevision: 4,
    });
    await flushProjectionStatePersistence();
    await savePersistedAudienceOutput({
      state: state('Stale Content'),
      order: { session: 'control-A', seq: 3, ts: 3000, messageId: 'control-A:3' },
      cleared: false,
      updatedAt: 3000,
      projectionActive: false,
      projectionRevision: 5,
    });
    await flushProjectionStatePersistence();
    const reconciled = await loadPersistedAudienceOutput();
    expect(reconciled?.state?.sourceTitle).toBe('Current Content');
    expect(reconciled?.order?.seq).toBe(5);
    expect(reconciled?.projectionActive).toBe(false);
    expect(reconciled?.projectionRevision).toBe(5);
  });

  it('L. a duplicate envelope cannot resurrect explicitly cleared output', async () => {
    const order = { session: 'control-A', seq: 5, ts: 5000, messageId: 'control-A:5' };
    await savePersistedAudienceOutput({
      state: null,
      order,
      cleared: true,
      updatedAt: 5000,
    });
    await flushProjectionStatePersistence();
    await savePersistedAudienceOutput({
      state: state('Resurrection Attempt'),
      order,
      cleared: false,
      updatedAt: 6000,
    });
    await flushProjectionStatePersistence();
    const reconciled = await loadPersistedAudienceOutput();
    expect(reconciled?.cleared).toBe(true);
    expect(reconciled?.state).toBeNull();
  });
});
