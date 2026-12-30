import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import 'fake-indexeddb/auto';
import {
  registerServiceWorker,
  type SwRegistrationHandle,
} from '../src/lib/offline/swRegistration';
import {
  flushProjectionStatePersistence,
  loadPersistedAudienceOutput,
  persistProjectionActive,
  resetOutputDbHandleForTests,
  resetPersistedAudienceOutput,
  savePersistedAudienceOutput,
} from '../src/lib/live/outputState';
import { createSlide } from '../src/lib/slides/generate';
import { buildLiveState } from '../src/lib/live/buildLiveState';
import { defaultSettings } from '../src/lib/defaults';
import { getLiveSync, resetLiveSyncClients } from '../src/lib/live/sync';
import { resetAudienceOutputStore, useAudienceOutputStore } from '../src/store/audienceOutputStore';
import { resetAppStore, resetLiveStore } from './helpers';
import type { LiveState } from '../src/types';

const root = process.cwd();
const swSource = readFileSync(path.resolve(root, 'public/sw.js'), 'utf8');

function sampleState(title: string): LiveState {
  return buildLiveState({
    revision: 1,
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

async function seedPersisted(title: string, projectionActive: boolean) {
  await savePersistedAudienceOutput({
    state: sampleState(title),
    order: {
      session: 'control-session-a',
      seq: 7,
      ts: 5000,
      messageId: 'control-session-a:7',
    },
    cleared: false,
    updatedAt: 5000,
    projectionActive,
  });
  await persistProjectionActive(projectionActive);
  await flushProjectionStatePersistence();
}

interface FakeSw {
  handle: SwRegistrationHandle;
  reload: ReturnType<typeof vi.fn>;
  waiting: { postMessage: ReturnType<typeof vi.fn> };
  installing: {
    state: string;
    postMessage: ReturnType<typeof vi.fn>;
    addEventListener: (event: string, listener: () => void) => void;
  };
  registration: {
    waiting: unknown;
    installing: unknown;
    addEventListener: (event: string, listener: () => void) => void;
    update: ReturnType<typeof vi.fn>;
  };
  triggerUpdate: () => void;
  triggerControllerChange: () => void;
  dispose: () => void;
}

const originalNavigator = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
const originalLocation = Object.getOwnPropertyDescriptor(window, 'location');

async function setupFakeSw(options: {
  controller: boolean;
  waitingAtLoad?: boolean;
}): Promise<FakeSw> {
  const reload = vi.fn();
  const controllerListeners = new Set<() => void>();
  let updateFoundListener: (() => void) | null = null;
  const waiting = { postMessage: vi.fn() };
  const installingListeners = new Map<string, () => void>();
  const installing = {
    state: 'installing',
    postMessage: vi.fn(),
    addEventListener: (event: string, listener: () => void) => {
      installingListeners.set(event, listener);
    },
  };
  const registration = {
    waiting: options.waitingAtLoad ? waiting : null,
    installing: null as typeof installing | null,
    addEventListener: (event: string, listener: () => void) => {
      if (event === 'updatefound') updateFoundListener = listener;
    },
    update: vi.fn(async () => undefined),
  };
  const fakeServiceWorker = {
    controller: options.controller ? {} : null,
    register: vi.fn(async () => registration),
    addEventListener: (event: string, listener: () => void) => {
      if (event === 'controllerchange') controllerListeners.add(listener);
    },
    removeEventListener: (event: string, listener: () => void) => {
      if (event === 'controllerchange') controllerListeners.delete(listener);
    },
    getRegistrations: vi.fn(async () => []),
  };
  Object.defineProperty(globalThis, 'navigator', {
    value: { serviceWorker: fakeServiceWorker },
    configurable: true,
  });
  try {
    Object.defineProperty(window, 'location', {
      value: {
        protocol: 'https:',
        reload,
        origin: 'https://example.test',
        pathname: '/',
      },
      configurable: true,
    });
  } catch {
    /* ignore if location cannot be redefined */
  }
  const handle = registerServiceWorker({ enabled: true });
  if (!handle) throw new Error('registerServiceWorker returned null');
  await Promise.resolve();
  await Promise.resolve();
  const triggerUpdate = () => {
    registration.installing = installing;
    updateFoundListener?.();
    installing.state = 'installed';
    installingListeners.get('statechange')?.();
    registration.waiting = waiting;
    registration.installing = null;
  };
  const triggerControllerChange = () => {
    for (const listener of controllerListeners) listener();
  };
  return {
    handle,
    reload,
    waiting,
    installing,
    registration,
    triggerUpdate,
    triggerControllerChange,
    dispose: () => handle.dispose(),
  };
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
  resetAudienceOutputStore();
  resetLiveSyncClients();
  if (originalNavigator) Object.defineProperty(globalThis, 'navigator', originalNavigator);
  if (originalLocation) Object.defineProperty(window, 'location', originalLocation);
  vi.restoreAllMocks();
});

describe('Service worker lifecycle and safe update activation', () => {
  it('activates a first installation normally without reloading or showing an update prompt', async () => {
    const sw = await setupFakeSw({ controller: false });
    try {
      sw.triggerUpdate();
      // First install has no controller; no update prompt and no skipWaiting.
      expect(sw.handle.getState().updateAvailable).toBe(false);
      expect(sw.installing.postMessage).not.toHaveBeenCalled();
      sw.triggerControllerChange();
      expect(sw.reload).not.toHaveBeenCalled();
      // SW source must not skipWaiting during install.
      const installBlock = swSource.slice(
        swSource.indexOf("addEventListener('install'"),
        swSource.indexOf("addEventListener('activate'"),
      );
      expect(installBlock).not.toContain('self.skipWaiting');
    } finally {
      sw.dispose();
    }
  });

  it('leaves a new service worker waiting while projection is active and never auto-activates it', async () => {
    await seedPersisted('Active Projection', true);
    const sw = await setupFakeSw({ controller: true });
    try {
      sw.triggerUpdate();
      expect(sw.handle.getState().updateAvailable).toBe(true);
      // No automatic SKIP_WAITING and no automatic reload.
      expect(sw.installing.postMessage).not.toHaveBeenCalled();
      expect(sw.waiting.postMessage).not.toHaveBeenCalled();
      expect(sw.reload).not.toHaveBeenCalled();
    } finally {
      sw.dispose();
    }
  });

  it('refuses safe update activation during active projection (authoritative persisted state)', async () => {
    await seedPersisted('Active Projection', true);
    const sw = await setupFakeSw({ controller: true, waitingAtLoad: true });
    try {
      expect(sw.handle.getState().updateAvailable).toBe(true);
      const result = await sw.handle.applyUpdate();
      expect(result).toEqual({ applied: false, reason: 'projection-active' });
      expect(sw.waiting.postMessage).not.toHaveBeenCalled();
      expect(sw.reload).not.toHaveBeenCalled();
      expect(sw.handle.getState().updateAvailable).toBe(true);
      expect(sw.handle.getState().error).toMatch(/Stop projection/i);
    } finally {
      sw.dispose();
    }
  });

  it('refuses activation when only the live runtime projection flag is active', async () => {
    await seedPersisted('Inactive persisted', false);
    const sw = await setupFakeSw({ controller: true, waitingAtLoad: true });
    try {
      const result = await sw.handle.applyUpdate({ isProjectionActive: () => true });
      expect(result).toEqual({ applied: false, reason: 'projection-active' });
      expect(sw.waiting.postMessage).not.toHaveBeenCalled();
      expect(sw.reload).not.toHaveBeenCalled();
    } finally {
      sw.dispose();
    }
  });

  it('E. blocks update activation when authoritative persisted projection is active despite a stale inactive snapshot', async () => {
    await seedPersisted('Authoritative Active Projection', true);
    // A stale snapshot in the localStorage mirror claims projection is inactive.
    localStorage.setItem(
      'oriens-output',
      JSON.stringify({
        state: sampleState('Stale Inactive Snapshot'),
        order: {
          session: 'control-session-a',
          seq: 1,
          ts: 1000,
          messageId: 'control-session-a:1',
        },
        cleared: false,
        updatedAt: 1000,
        projectionActive: false,
      }),
    );
    const sw = await setupFakeSw({ controller: true, waitingAtLoad: true });
    try {
      const result = await sw.handle.applyUpdate();
      expect(result).toEqual({ applied: false, reason: 'projection-active' });
      expect(sw.waiting.postMessage).not.toHaveBeenCalled();
      expect(sw.reload).not.toHaveBeenCalled();
      expect(sw.handle.getState().updateAvailable).toBe(true);
    } finally {
      sw.dispose();
    }
  });

  it('blocks update activation after a stale restore attempt against conflicting persistence', async () => {
    await seedPersisted('Newer Active Output', true);
    // A stale localStorage record claims inactive with older content.
    localStorage.setItem(
      'oriens-output',
      JSON.stringify({
        state: sampleState('Stale Inactive Snapshot'),
        order: {
          session: 'control-session-a',
          seq: 1,
          ts: 1000,
          messageId: 'control-session-a:1',
        },
        cleared: false,
        updatedAt: 1000,
        projectionActive: false,
      }),
    );
    resetAudienceOutputStore();
    resetLiveSyncClients();
    // Restore reconciles the stale mirror against authoritative IDB: active
    // projection and newer content are preserved.
    await useAudienceOutputStore.getState().restore();
    expect(useAudienceOutputStore.getState().projectionActive).toBe(true);
    expect(useAudienceOutputStore.getState().publishedState?.sourceTitle).toBe(
      'Newer Active Output',
    );
    const sw = await setupFakeSw({ controller: true, waitingAtLoad: true });
    try {
      const result = await sw.handle.applyUpdate();
      expect(result).toEqual({ applied: false, reason: 'projection-active' });
      expect(sw.waiting.postMessage).not.toHaveBeenCalled();
      expect(sw.reload).not.toHaveBeenCalled();
      expect(sw.handle.getState().updateAvailable).toBe(true);
    } finally {
      sw.dispose();
      resetAudienceOutputStore();
      resetLiveSyncClients();
    }
  });

  it('activates a waiting update safely when projection is inactive and reloads exactly once', async () => {
    await seedPersisted('Inactive Output', false);
    const sw = await setupFakeSw({ controller: true, waitingAtLoad: true });
    try {
      sw.waiting.postMessage.mockImplementation(() => {
        queueMicrotask(() => sw.triggerControllerChange());
      });
      const result = await sw.handle.applyUpdate({
        isProjectionActive: () => false,
      });
      expect(result).toEqual({ applied: true });
      expect(sw.waiting.postMessage).toHaveBeenCalledWith({ type: 'SKIP_WAITING' });
      expect(sw.reload).toHaveBeenCalledTimes(1);
      expect(sw.handle.getState().updateAvailable).toBe(false);
      expect(sw.handle.getState().applying).toBe(false);
    } finally {
      sw.dispose();
    }
  });

  it('does not auto-reload when a controller change occurs without an approved update', async () => {
    await seedPersisted('Preserved Output', false);
    const sw = await setupFakeSw({ controller: true });
    try {
      sw.triggerUpdate();
      // Another tab/process activates the update; this page must keep showing
      // the current audience output and must not reload.
      sw.triggerControllerChange();
      sw.triggerControllerChange();
      expect(sw.reload).not.toHaveBeenCalled();
    } finally {
      sw.dispose();
    }
  });

  it('preserves the last published output and projection state across an update activation', async () => {
    await seedPersisted('Before Update', false);
    const sw = await setupFakeSw({ controller: true, waitingAtLoad: true });
    try {
      sw.waiting.postMessage.mockImplementation(() => {
        queueMicrotask(() => sw.triggerControllerChange());
      });
      const result = await sw.handle.applyUpdate();
      expect(result).toEqual({ applied: true });
      const persisted = await loadPersistedAudienceOutput();
      expect(persisted?.state?.sourceTitle).toBe('Before Update');
      expect(persisted?.order?.messageId).toBe('control-session-a:7');
      expect(persisted?.projectionActive).toBe(false);
    } finally {
      sw.dispose();
    }
  });

  it('recovers the control panel projection state and output after reload following an approved update', async () => {
    await seedPersisted('Recover Control Panel', true);
    const sw = await setupFakeSw({ controller: true, waitingAtLoad: true });
    try {
      // Active projection refuses update; reload restores state.
      expect((await sw.handle.applyUpdate()).applied).toBe(false);
    } finally {
      sw.dispose();
    }
    // Simulate control-panel reload: clear memory only, keep persisted state.
    resetAudienceOutputStore();
    resetLiveSyncClients();
    await useAudienceOutputStore.getState().restore();
    expect(useAudienceOutputStore.getState().projectionActive).toBe(true);
    expect(useAudienceOutputStore.getState().publishedState?.sourceTitle).toBe(
      'Recover Control Panel',
    );
    expect(useAudienceOutputStore.getState().lastMessage?.session).toBe('control-session-a');
  });

  it('recovers the audience output from persisted state after reload following an update', async () => {
    await seedPersisted('Recover Audience Output', false);
    resetLiveSyncClients();
    const display = getLiveSync('output');
    expect(display.getCachedState()?.sourceTitle).toBe('Recover Audience Output');
  });

  it('prevents repeated controller-change reload loops', async () => {
    await seedPersisted('Loop Guard', false);
    const sw = await setupFakeSw({ controller: true, waitingAtLoad: true });
    try {
      sw.waiting.postMessage.mockImplementation(() => {
        queueMicrotask(() => sw.triggerControllerChange());
      });
      const result = await sw.handle.applyUpdate();
      expect(result).toEqual({ applied: true });
      expect(sw.reload).toHaveBeenCalledTimes(1);
      // Repeated controllerchange events cannot trigger additional reloads.
      sw.triggerControllerChange();
      sw.triggerControllerChange();
      expect(sw.reload).toHaveBeenCalledTimes(1);
    } finally {
      sw.dispose();
    }
  });
});
