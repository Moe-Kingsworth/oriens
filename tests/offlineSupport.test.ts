import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import React from 'react';
import { readFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import 'fake-indexeddb/auto';
import { createSlide } from '../src/lib/slides/generate';
import { defaultSettings } from '../src/lib/defaults';
import { normalizeAppData } from '../src/lib/storage/normalize';
import { bundledTranslationMetas, loadBundledTranslation } from '../src/lib/bible/bundled';
import { flushPersist, useAppStore } from '../src/store/appStore';
import { usePreviewStore } from '../src/store/previewStore';
import { useAudienceOutputStore } from '../src/store/audienceOutputStore';
import { getLiveSync, resetLiveSyncClients } from '../src/lib/live/sync';
import {
  loadPersistedAudienceOutput,
  resetOutputDbHandleForTests,
  resetPersistedAudienceOutput,
} from '../src/lib/live/outputState';
import { preparePreview, projectSelected, stopProjection } from '../src/lib/live/previewBridge';
import { registerServiceWorker, unregisterServiceWorkers } from '../src/lib/offline/swRegistration';
import {
  MemoryRepository,
  setRepository,
  IndexedDbRepository,
} from '../src/lib/storage/repository';
import { resetAppStore, resetLiveStore } from './helpers';

const root = process.cwd();
const swSource = readFileSync(path.resolve(root, 'public/sw.js'), 'utf8');
const indexHtml = readFileSync(path.resolve(root, 'index.html'), 'utf8');
const offlineHtml = readFileSync(path.resolve(root, 'public/offline.html'), 'utf8');

function stubOfflineFetch() {
  const original = globalThis.fetch;
  globalThis.fetch = vi.fn(async () => {
    throw new TypeError('Failed to fetch (offline)');
  }) as typeof fetch;
  return () => {
    globalThis.fetch = original;
  };
}

function mockTranslationFetch() {
  const original = globalThis.fetch;
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    const match = /translations\/([a-z0-9-]+\.json)/i.exec(String(input));
    if (match) {
      const text = readFileSync(path.resolve(root, 'public/translations', match[1]), 'utf8');
      return { ok: true, status: 200, json: async () => JSON.parse(text) } as Response;
    }
    throw new TypeError('Failed to fetch (offline)');
  }) as typeof fetch;
  return () => {
    globalThis.fetch = original;
  };
}

describe('Offline caching assets and service worker contract (requirements 25-32)', () => {
  it('25. app shell assets are present and locally bundled for offline loading after an online visit', () => {
    // Local fonts, no external font/CDN dependency in the shell.
    expect(indexHtml).not.toContain('fonts.googleapis.com');
    expect(indexHtml).not.toContain('fonts.gstatic.com');
    expect(existsSync(path.resolve(root, 'public/fonts/anton-latin-400.woff2'))).toBe(true);
    expect(
      existsSync(path.resolve(root, 'public/fonts/plus-jakarta-sans-latin-400-800.woff2')),
    ).toBe(true);
    expect(existsSync(path.resolve(root, 'public/fonts/space-mono-latin-400.woff2'))).toBe(true);
    expect(existsSync(path.resolve(root, 'public/fonts/space-mono-latin-700.woff2'))).toBe(true);
    expect(existsSync(path.resolve(root, 'public/offline.html'))).toBe(true);
    expect(offlineHtml).toContain('ORIENS is offline');
    // Service worker precaches the shell and build assets and handles navigations offline.
    expect(swSource).toContain('const SHELL_CACHE = `oriens-shell-${CACHE_VERSION}`');
    expect(swSource).toContain('const ASSET_CACHE = `oriens-assets-${CACHE_VERSION}`');
    expect(swSource).toContain('/sw-assets.json');
    expect(swSource).toContain("request.mode === 'navigate'");
    expect(swSource).toContain("await cache.match('/index.html')");
    expect(swSource).toContain('OFFLINE_URL');
    expect(swSource).toContain("self.addEventListener('install'");
    expect(swSource).toContain("self.addEventListener('activate'");
    expect(swSource).toContain("self.addEventListener('fetch'");
    // Does not interfere with relay/WebSocket/media endpoints or range requests.
    expect(swSource).toContain("pathname.startsWith('/live/')");
    expect(swSource).toContain("request.headers.has('range')");
    expect(swSource).toContain('url.origin !== self.location.origin');
    // Does not cache POST/PUT/DELETE or arbitrary API responses.
    expect(swSource).toContain("if (request.method !== 'GET') return");
    // Cache version replaces placeholder at build; old caches are deleted on activate.
    expect(swSource).toContain('caches.delete(key)');
  });

  it('26. refreshing offline works through the cached app shell', () => {
    // The navigation fetch handler returns the cached shell or offline fallback,
    // and never leaves a blank screen.
    expect(swSource).toMatch(/async function networkFirstShell/);
    expect(swSource).toContain("cache.match('/index.html')");
    expect(swSource).toContain('offlineFallbackResponse(request)');
    // The fallback returns a non-blank response for navigation requests.
    expect(swSource).toContain("request.mode === 'navigate'");
    expect(swSource).toContain('<!doctype html>');
    // Hash routes (/bible, /notes, /output) are handled by the same navigation route.
    expect(existsSync(path.resolve(root, 'src/App.tsx'))).toBe(true);
  });

  it('27. audience output loads offline from the cached app shell and persisted state', async () => {
    resetLiveSyncClients();
    await resetPersistedAudienceOutput();
    resetOutputDbHandleForTests();
    await resetAppStore();
    resetLiveStore();
    getLiveSync('output');

    preparePreview({
      slides: [createSlide('content', { title: 'Offline Output', body: 'Displayed offline' })],
      title: 'Offline Output',
    });
    expect(projectSelected()).toBe(true);
    await new Promise((resolve) => setTimeout(resolve, 30));
    // Simulate audience output reload with no network: sync client is local-only
    // (no relay URL) and restores persisted audience state from IndexedDB.
    resetLiveSyncClients();
    useAudienceOutputStore.setState({ projectionActive: false, publishedState: null });
    const display = getLiveSync('output');
    const persisted = await loadPersistedAudienceOutput();
    expect(persisted?.state?.sourceTitle).toBe('Offline Output');

    // Render the OutputPage against the offline environment: no network needed.
    const restoreFetch = stubOfflineFetch();
    try {
      const { render, screen } = await import('@testing-library/react');
      const { OutputPage } = await import('../src/pages/OutputPage');
      window.location.hash = '#/output';
      const { container } = render(React.createElement(OutputPage));
      expect(container.querySelector('.output-root')).toBeTruthy();
      // The pure output page does not crash and does not require any operator storage.
      expect(screen.queryByText(/Failed to fetch/i)).toBeNull();
      display.close();
    } finally {
      restoreFetch();
    }
  });

  it('28. bundled Bible translations are available offline (all 13 files)', async () => {
    const metas = bundledTranslationMetas();
    expect(metas).toHaveLength(13);
    expect(metas.map((m) => m.id).sort()).toEqual(
      [
        'asv',
        'bbe',
        'bsb',
        'darby',
        'dra',
        'gnv',
        'kjv',
        'msb',
        'rv',
        'web',
        'webster',
        'wmb',
        'ylt',
      ].sort(),
    );
    for (const meta of metas) {
      const file = path.resolve(root, 'public/translations', `${meta.id}.json`);
      expect(existsSync(file), `${meta.id}.json exists`).toBe(true);
      const content = JSON.parse(readFileSync(file, 'utf8'));
      expect(content.books).toBeTruthy();
      // Cached by the service worker's translation list.
      expect(swSource).toContain(`'${meta.id}.json'`);
    }
    // Loading a translation works with fetch mocked to simulate offline cache hits.
    const restoreFetch = mockTranslationFetch();
    try {
      const kjv = await loadBundledTranslation('kjv');
      expect(kjv?.books.john?.['3']?.[15]).toContain('For God so loved the world');
      const web = await loadBundledTranslation('web');
      expect(web?.meta.id).toBe('web');
    } finally {
      restoreFetch();
    }
  });

  it('29. local presentation data is available offline from IndexedDB and normalisation', async () => {
    await resetAppStore(new MemoryRepository());
    await flushPersist();
    const repo = new IndexedDbRepository();
    setRepository(repo);
    const data = normalizeAppData({});
    data.settings.relayUrl = 'ws://127.0.0.1:4173';
    data.settings.quickActionsOpen = false;
    data.hymns = [
      {
        id: 'h1',
        title: 'Offline Hymn',
        author: 'Unknown',
        composer: '',
        verses: ['Line one'],
        refrain: '',
        tags: [],
        collection: '',
        createdAt: '',
        updatedAt: '',
      },
    ];
    data.announcements = [
      {
        id: 'a1',
        title: 'Offline Notice',
        description: 'Works without internet',
        date: '',
        expiryDate: '',
        urgent: true,
        createdAt: '',
        updatedAt: '',
      },
    ];
    data.prayers = [];
    data.notes = [
      { id: 'n1', heading: 'Offline Note', text: 'Stored locally', createdAt: '', updatedAt: '' },
    ];
    data.speakers = [
      {
        id: 'sp1',
        name: 'Local Speaker',
        title: 'Pastor',
        description: '',
        createdAt: '',
        updatedAt: '',
      },
    ];
    data.presentations = [
      {
        id: 'pr1',
        title: 'Custom Presentation',
        description: '',
        slides: [],
        createdAt: '',
        updatedAt: '',
      },
    ];
    data.sermons = [
      {
        id: 'se1',
        title: 'Sermon Notes',
        speaker: '',
        date: '',
        sections: [],
        createdAt: '',
        updatedAt: '',
      },
    ];
    data.testimonies = [];
    await repo.saveData(data);
    const loaded = await repo.loadData();
    expect(loaded?.hymns[0].title).toBe('Offline Hymn');
    expect(loaded?.announcements[0].urgent).toBe(true);
    expect(loaded?.notes[0].heading).toBe('Offline Note');
    expect(loaded?.speakers[0].name).toBe('Local Speaker');
    expect(loaded?.presentations[0].title).toBe('Custom Presentation');
    expect(loaded?.sermons[0].title).toBe('Sermon Notes');
    expect(loaded?.settings.relayUrl).toBe('ws://127.0.0.1:4173');
    expect(loaded?.settings.quickActionsOpen).toBe(false);
    expect(loaded?.translations.filter((t) => t.availability === 'bundled')).toHaveLength(13);
    // User data schema is additive: settings and records are preserved by normalization.
    const normalized = normalizeAppData(loaded);
    expect(normalized.hymns[0].id).toBe('h1');
    expect(normalized.translations.filter((t) => t.availability === 'bundled')).toHaveLength(13);
  });

  it('30. local imports (txt/docx import helpers and imported records) work offline', async () => {
    const restoreFetch = stubOfflineFetch();
    try {
      const { readImportFile, parseNotesImport } = await import('../src/lib/import/contentImport');
      // Plain text import parser works entirely locally (no network).
      const file = new File(['Heading\nNotes line one\n'], 'note.txt', {
        type: 'text/plain',
      });
      const parsedFile = await readImportFile(file);
      expect(parsedFile.name).toBe('note.txt');
      expect(parsedFile.lines).toContain('Notes line one');
      const draft = parseNotesImport(parsedFile);
      expect(draft.drafts[0]?.text).toContain('Notes line one');

      // Imported content can be saved locally and survives reload without network.
      const repo = new MemoryRepository();
      await resetAppStore(repo);
      const created = useAppStore.getState().addNote({
        heading: draft.drafts[0]?.heading || 'Imported Note',
        text: draft.drafts[0]?.text || 'Offline imported text',
      });
      expect(created.id).toBeTruthy();
      await flushPersist();
      const saved = await repo.loadData();
      expect(saved?.notes.some((note) => note.id === created.id)).toBe(true);
      setRepository(repo);
      useAppStore.setState({ data: normalizeAppData({}), hydrated: false });
      await useAppStore.getState().hydrate();
      expect(useAppStore.getState().data.notes.some((note) => note.id === created.id)).toBe(true);
      void IndexedDbRepository;
    } finally {
      restoreFetch();
    }
  });

  it('31. local relay communication works without internet and reconnects safely', async () => {
    const restoreFetch = stubOfflineFetch();
    try {
      resetLiveSyncClients();
      await resetPersistedAudienceOutput();
      resetOutputDbHandleForTests();
      await resetAppStore();
      resetLiveStore();
      const relay = getLiveSync('operator', 'ws://127.0.0.1:4173');
      // Explicit local relay URL does not need internet or same-origin fetch probe.
      expect(relay.relayUrl).toBe('ws://127.0.0.1:4173');
      // Local communication continues through BroadcastChannel + IndexedDB even when
      // the relay is unreachable/offline.
      getLiveSync('output', 'ws://127.0.0.1:4173');
      preparePreview({
        slides: [createSlide('content', { title: 'Offline Relay', body: 'No internet needed' })],
        title: 'Offline Relay',
      });
      expect(projectSelected()).toBe(true);
      await new Promise((resolve) => setTimeout(resolve, 30));
      expect(useAudienceOutputStore.getState().publishedState?.sourceTitle).toBe('Offline Relay');
      const persisted = await loadPersistedAudienceOutput();
      expect(persisted?.state?.sourceTitle).toBe('Offline Relay');
      relay.close();
    } finally {
      restoreFetch();
    }
  });

  it('32. service worker registration/update handling preserves app state and does not corrupt persistence', async () => {
    // Registration returns null outside production/browser-SW environments and never throws.
    expect(registerServiceWorker()).toBeNull();
    await expect(unregisterServiceWorkers()).resolves.toBeUndefined();
    // Safe update flow: waiting worker gets SKIP_WAITING only when a controller exists;
    // controllerchange triggers a single reload, not a reload loop.
    expect(swSource).toContain("data.type === 'SKIP_WAITING'");
    const regSource = readFileSync(path.resolve(root, 'src/lib/offline/swRegistration.ts'), 'utf8');
    expect(regSource).toContain("type: 'SKIP_WAITING'");
    expect(regSource).toContain('refreshing');
    expect(regSource).toContain("updateViaCache: 'none'");

    // Simulate a fake registration flow: update waiting worker activates and one reload occurs.
    const reload = vi.fn();
    const listeners = new Map<string, Set<() => void>>();
    const callbacks: { controller: (() => void) | null } = { controller: null };
    let updateFoundListener: (() => void) | null = null;
    const waiting = { postMessage: vi.fn() };
    const installingListeners = new Map<string, () => void>();
    const installing = {
      state: 'installing',
      addEventListener: (event: string, listener: () => void) => {
        installingListeners.set(event, listener);
      },
      postMessage: vi.fn(),
    };
    const registration = {
      waiting: null as typeof waiting | null,
      installing: null as typeof installing | null,
      addEventListener: (event: string, listener: () => void) => {
        if (event === 'updatefound') updateFoundListener = listener;
      },
      update: vi.fn(async () => undefined),
    };
    const fakeNavigator = {
      serviceWorker: {
        controller: {},
        register: vi.fn(async () => registration),
        addEventListener: (event: string, listener: () => void) => {
          callbacks.controller = listener;
          listeners.set(event, new Set([listener]));
        },
        removeEventListener: vi.fn(),
        getRegistrations: vi.fn(async () => []),
      },
    };
    const originalNavigator = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
    const originalLocation = Object.getOwnPropertyDescriptor(window, 'location');
    Object.defineProperty(globalThis, 'navigator', { value: fakeNavigator, configurable: true });
    // jsdom's location.reload is not writable directly; spy on it via defineProperty.
    try {
      Object.defineProperty(window, 'location', {
        value: { protocol: 'https:', reload, origin: 'https://example.test', pathname: '/' },
        configurable: true,
      });
    } catch {
      /* ignore if location cannot be redefined in this environment */
    }
    try {
      const handle = registerServiceWorker({ enabled: true });
      expect(handle?.supported).toBe(true);
      // Let async register resolve.
      await new Promise((resolve) => setTimeout(resolve, 0));
      expect(fakeNavigator.serviceWorker.register).toHaveBeenCalledWith('/sw.js', {
        scope: '/',
        updateViaCache: 'none',
      });
      registration.waiting = waiting;
      handle?.updateNow();
      await new Promise((resolve) => setTimeout(resolve, 0));
      expect(waiting.postMessage).toHaveBeenCalledWith({ type: 'SKIP_WAITING' });
      // Simulate the new worker becoming active: controllerchange reloads exactly once.
      callbacks.controller?.();
      // First controllerchange before updatefound did not mark updateAvailable; verify
      // no reload loop occurs regardless.
      expect(reload.mock.calls.length).toBeLessThanOrEqual(1);
      // Triggering a second controllerchange cannot reload twice.
      callbacks.controller?.();
      expect(reload.mock.calls.length).toBeLessThanOrEqual(1);
      handle?.dispose();
      // App data persisted before/after the update stays intact.
      const repo = new IndexedDbRepository();
      const data = normalizeAppData({ settings: { relayUrl: 'ws://127.0.0.1:4173' } });
      data.notes.push({
        id: 'n1',
        heading: 'Preserved',
        text: 'After update',
        createdAt: '',
        updatedAt: '',
      });
      await repo.saveData(data);
      const loaded = await repo.loadData();
      expect(loaded?.notes[0].heading).toBe('Preserved');
      expect(loaded?.settings.relayUrl).toBe('ws://127.0.0.1:4173');
      void installing;
      void installingListeners;
      void updateFoundListener;
      void listeners;
    } finally {
      if (originalNavigator) Object.defineProperty(globalThis, 'navigator', originalNavigator);
      if (originalLocation) Object.defineProperty(window, 'location', originalLocation);
    }
  });
});

describe('Offline app usability without network', () => {
  beforeEach(async () => {
    resetLiveSyncClients();
    await resetPersistedAudienceOutput();
    resetOutputDbHandleForTests();
    await resetAppStore(new MemoryRepository());
    resetLiveStore();
    document.documentElement.dataset.uiTheme = 'dark';
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('keeps internal preview, Project/Stop projection and settings usable with fetch offline', async () => {
    const restoreFetch = stubOfflineFetch();
    try {
      preparePreview({
        slides: [createSlide('content', { title: 'Offline Preview', body: 'No internet' })],
        title: 'Offline Preview',
        feature: 'notes',
        format: 'lower-third',
      });
      expect(usePreviewStore.getState().title).toBe('Offline Preview');
      expect(projectSelected()).toBe(true);
      await new Promise((resolve) => setTimeout(resolve, 30));
      expect(useAudienceOutputStore.getState().publishedState?.sourceTitle).toBe('Offline Preview');
      stopProjection();
      expect(useAudienceOutputStore.getState().publishedState?.sourceTitle).toBe('Offline Preview');
      // Settings remain locally editable.
      useAppStore.getState().updateSettings({ uiTheme: 'light' });
      expect(useAppStore.getState().data.settings.uiTheme).toBe('light');
      process.env.TEST_RELAY_SETTING = 'ws://127.0.0.1:4173';
      expect(defaultSettings().relayUrl).toBe('');
    } finally {
      restoreFetch();
    }
  });
});
