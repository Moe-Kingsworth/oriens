// @vitest-environment node
import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { defaultData, defaultPrayerCategories, defaultSettings } from '../src/lib/defaults';
import { normalizeAppData } from '../src/lib/storage/normalize';
import {
  IndexedDbRepository,
  MemoryRepository,
  setRepository,
} from '../src/lib/storage/repository';
import { flushPersist, useAppStore } from '../src/store/appStore';
import { resetAppStore } from './helpers';

describe('repository persistence', () => {
  it('round-trips app data through IndexedDB', async () => {
    const repo = new IndexedDbRepository();
    const data = defaultData();
    data.announcements.push({
      id: 'a1',
      title: 'Persisted announcement',
      description: 'Text',
      date: '2026-01-01',
      expiryDate: '',
      urgent: true,
      createdAt: '',
      updatedAt: '',
    });
    await repo.saveData(data);
    const loaded = await repo.loadData();
    expect(loaded?.announcements[0].title).toBe('Persisted announcement');
    expect(loaded?.prayerCategories.map((c) => c.name)).toEqual([
      'Intercession 1',
      'Intercession 2',
      'Intercession 3',
      'Intercession 4',
      'Intercession 5',
    ]);
  });

  it('round-trips media blobs and translations through IndexedDB', async () => {
    const repo = new IndexedDbRepository();
    const blob = new Blob(['hello media'], { type: 'text/plain' });
    await repo.saveMediaBlob('m1', blob);
    const loadedBlob = await repo.loadMediaBlob('m1');
    expect(loadedBlob).not.toBeNull();
    expect(await loadedBlob!.text()).toBe('hello media');
    await repo.deleteMediaBlob('m1');
    expect(await repo.loadMediaBlob('m1')).toBeNull();

    await repo.saveTranslation({
      meta: {
        id: 'tr1',
        name: 'Demo',
        abbreviation: 'DEM',
        language: 'English',
        licence: 'Public Domain',
        sourceUrl: '',
        verseCount: 1,
        importedAt: '',
        availability: 'imported',
      },
      books: { john: { '3': ['For God so loved the world.'] } },
    });
    const loadedTranslation = await repo.loadTranslation('tr1');
    expect(loadedTranslation?.books.john['3'][0]).toBe('For God so loved the world.');
    await repo.deleteTranslation('tr1');
    expect(await repo.loadTranslation('tr1')).toBeNull();
  });
});

describe('app store persistence', () => {
  beforeEach(async () => {
    await resetAppStore(new MemoryRepository());
  });

  it('hydrates defaults on first run including exactly five intercession categories', async () => {
    const state = useAppStore.getState();
    expect(state.hydrated).toBe(true);
    expect(state.data.prayerCategories).toHaveLength(5);
    expect(state.data.prayerCategories.map((c) => c.name)).toEqual([
      'Intercession 1',
      'Intercession 2',
      'Intercession 3',
      'Intercession 4',
      'Intercession 5',
    ]);
    expect(
      state.data.prayerCategories.every(
        (c) => !/monday|tuesday|wednesday|thursday|friday|saturday|sunday/i.test(c.name),
      ),
    ).toBe(true);
  });

  it('persists mutations and reloads them', async () => {
    const repo = new MemoryRepository();
    setRepository(repo);
    useAppStore.setState({ data: defaultData(), hydrated: true, storageError: null });

    const store = useAppStore.getState();
    const hymn = store.addHymn({ title: 'Saved Hymn', verses: ['Verse one'] });
    const category = useAppStore.getState().data.prayerCategories[0];
    store.addPrayerPoint(category.id, {
      title: 'Pray for peace',
      description: 'Let there be peace.',
      reference: 'John 14:27',
      scriptureText: 'Peace I leave with you.',
    });
    store.renamePrayerCategory(category.id, 'Nation');
    store.updateTheme({ fontSize: 70 });
    await flushPersist();

    // Simulate a fresh app start with the same repository.
    useAppStore.setState({ data: defaultData(), hydrated: false });
    setRepository(repo);
    await useAppStore.getState().hydrate();
    const reloaded = useAppStore.getState().data;
    expect(reloaded.hymns.some((h) => h.id === hymn.id && h.title === 'Saved Hymn')).toBe(true);
    expect(reloaded.prayerCategories[0].name).toBe('Nation');
    expect(reloaded.prayerCategories[0].points[0].title).toBe('Pray for peace');
    expect(reloaded.settings.theme.fontSize).toBe(70);
    expect(reloaded.settings.themeId).toBe('custom');
  });

  it('supports CRUD and reordering for programmes', () => {
    const store = useAppStore.getState();
    const programme = store.addProgramme({
      title: 'Sunday Service',
      type: 'sunday',
      date: '2026-06-14',
      startTime: '09:00',
    });
    expect(useAppStore.getState().data.activeProgrammeId).toBe(programme.id);
    useAppStore.getState().addProgrammeItem(programme.id, { kind: 'section', title: 'Opening' });
    useAppStore.getState().addProgrammeItem(programme.id, { kind: 'hymn', title: 'Amazing Grace' });
    useAppStore.getState().addProgrammeItem(programme.id, { kind: 'sermon', title: 'Faith' });
    let items = useAppStore.getState().data.programmes[0].items;
    expect(items.map((i) => i.title)).toEqual(['Opening', 'Amazing Grace', 'Faith']);

    useAppStore.getState().moveProgrammeItem(programme.id, 2, 0);
    items = useAppStore.getState().data.programmes[0].items;
    expect(items.map((i) => i.title)).toEqual(['Faith', 'Opening', 'Amazing Grace']);

    useAppStore.getState().removeProgrammeItem(programme.id, items[1].id);
    items = useAppStore.getState().data.programmes[0].items;
    expect(items).toHaveLength(2);

    useAppStore.getState().deleteProgramme(programme.id);
    expect(useAppStore.getState().data.programmes).toHaveLength(0);
    expect(useAppStore.getState().data.activeProgrammeId).toBeNull();
  });

  it('applies theme presets and marks edits as custom', () => {
    useAppStore.getState().applyThemePreset('daylight');
    expect(useAppStore.getState().data.settings.themeId).toBe('daylight');
    expect(useAppStore.getState().data.settings.theme.backgroundColor).toBe('#f8f5ef');
    useAppStore.getState().updateTheme({ fontSize: 48 });
    expect(useAppStore.getState().data.settings.themeId).toBe('custom');
    expect(useAppStore.getState().data.settings.theme.backgroundColor).toBe('#f8f5ef');
  });
});

describe('normalizeAppData', () => {
  it('fills in missing fields from defaults', () => {
    const normalized = normalizeAppData({ hymns: [] });
    expect(normalized.hymns).toEqual([]);
    expect(normalized.prayerCategories).toHaveLength(5);
    expect(normalized.settings.obs.port).toBe(defaultSettings().obs.port);
    expect(normalized.settings.theme.backgroundColor).toBe(
      defaultData().settings.theme.backgroundColor,
    );
    expect(normalized.schemaVersion).toBe(1);
  });

  it('returns defaults for invalid input', () => {
    expect(normalizeAppData(null).prayerCategories).toEqual(defaultPrayerCategories());
  });
});
