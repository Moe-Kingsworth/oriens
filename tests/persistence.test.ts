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
    expect(loaded?.prayers).toEqual([]);
    expect(loaded?.notes).toEqual([]);
    expect(loaded?.settings.featureStyles.bible.backgroundType).toBe('broadcast');
  });

  it('migrates legacy centre-aligned choir settings to bottom without losing customizations', () => {
    const legacy = defaultData();
    legacy.settings.featureStyles.choir = {
      ...legacy.settings.featureStyles.choir,
      contentVertical: 'center',
      fontSize: 77,
      backgroundColor: '#123456',
      contentHorizontal: 'right',
    };
    const normalized = normalizeAppData(legacy);
    expect(normalized.settings.featureStyles.choir.contentVertical).toBe('bottom');
    // Unrelated saved user customizations are preserved.
    expect(normalized.settings.featureStyles.choir.fontSize).toBe(77);
    expect(normalized.settings.featureStyles.choir.backgroundColor).toBe('#123456');
    expect(normalized.settings.featureStyles.choir.contentHorizontal).toBe('right');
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

  it('hydrates flat prayers defaults with no forced categories', async () => {
    const state = useAppStore.getState();
    expect(state.hydrated).toBe(true);
    expect(state.data.prayerCategories).toEqual([]);
    expect(state.data.prayers).toEqual([]);
    expect(state.data.notes).toEqual([]);
    expect(state.data.settings.uiTheme).toBe('dark');
    expect(state.data.settings.presets.map((p) => p.name)).toEqual(
      expect.arrayContaining(['Sunday Service', 'Midweek Service', 'CHOP', 'Special Programme']),
    );
  });

  it('persists mutations and reloads them', async () => {
    const repo = new MemoryRepository();
    setRepository(repo);
    useAppStore.setState({ data: defaultData(), hydrated: true, storageError: null });

    const store = useAppStore.getState();
    const hymn = store.addHymn({ title: 'Saved Hymn', verses: ['Verse one'] });
    store.addPrayer({
      title: 'Pray for peace',
      text: 'Let there be peace.',
      reference: 'John 14:27',
      scriptureText: 'Peace I leave with you.',
    });
    store.addNote({ heading: 'Faith note', text: 'Trust God today.' });
    store.updateFeatureStyle('hymns', { fontSize: 72, backgroundType: 'gradient' });
    store.updateFeatureStyle('bible', { referenceHighlightStyle: 'box' });
    store.updateFeatureAnimation('announcements', { type: 'zoom-in', durationMs: 700 });
    store.setUiTheme('light');
    store.createStylePreset('My Sunday', 'Saved configuration');
    store.updateTheme({ fontSize: 70 });
    await flushPersist();

    // Simulate a fresh app start with the same repository.
    useAppStore.setState({ data: defaultData(), hydrated: false });
    setRepository(repo);
    await useAppStore.getState().hydrate();
    const reloaded = useAppStore.getState().data;
    expect(reloaded.hymns.some((h) => h.id === hymn.id && h.title === 'Saved Hymn')).toBe(true);
    expect(reloaded.prayers[0].title).toBe('Pray for peace');
    expect(reloaded.notes[0].heading).toBe('Faith note');
    expect(reloaded.settings.theme.fontSize).toBe(70);
    expect(reloaded.settings.themeId).toBe('custom');
    expect(reloaded.settings.uiTheme).toBe('light');
    expect(reloaded.settings.featureStyles.hymns.fontSize).toBe(72);
    expect(reloaded.settings.featureStyles.hymns.backgroundType).toBe('gradient');
    expect(reloaded.settings.featureStyles.bible.referenceHighlightStyle).toBe('box');
    expect(reloaded.settings.featureStyles.hymns.referenceHighlightStyle).toBe('pill');
    expect(reloaded.settings.featureStyles.prayers.referenceHighlightStyle).toBe('bar');
    expect(reloaded.settings.featureStyles.announcements.animation.type).toBe('zoom-in');
    expect(reloaded.settings.featureStyles.announcements.animation.durationMs).toBe(700);
    expect(reloaded.settings.featureStyles.announcements.animation.applyMode).toBe('every-slide');
    expect(reloaded.settings.presets.some((p) => p.name === 'My Sunday')).toBe(true);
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
    expect(normalized.prayerCategories).toEqual([]);
    expect(normalized.prayers).toEqual([]);
    expect(normalized.notes).toEqual([]);
    expect(normalized.settings.obs.port).toBe(defaultSettings().obs.port);
    expect(normalized.settings.theme.backgroundColor).toBe(
      defaultData().settings.theme.backgroundColor,
    );
    expect(normalized.settings.featureStyles.bible.referenceFontWeight).toBe(700);
    expect(normalized.settings.featureStyles.announcements.slideNumberEnabled).toBe(true);
    expect(normalized.schemaVersion).toBe(1);
  });

  it('returns defaults for invalid input', () => {
    expect(normalizeAppData(null).prayerCategories).toEqual(defaultPrayerCategories());
    expect(normalizeAppData(null).prayers).toEqual([]);
  });

  it('migrates legacy category prayer points into the flat prayer list without forcing categories', () => {
    const legacy = defaultData();
    legacy.prayerCategories = [
      {
        id: 'cat1',
        name: 'Intercession 1',
        points: [
          {
            id: 'p1',
            title: 'For the nation',
            description: 'Lord, bless our nation.',
            reference: 'Psalm 33:12',
            scriptureText: 'Blessed is the nation whose God is the LORD.',
          },
        ],
      },
    ];
    delete (legacy as Partial<typeof legacy>).prayers;
    const migrated = normalizeAppData(legacy);
    expect(migrated.prayers).toHaveLength(1);
    expect(migrated.prayers[0]).toMatchObject({
      id: 'p1',
      title: 'For the nation',
      text: 'Lord, bless our nation.',
      reference: 'Psalm 33:12',
      scriptureText: 'Blessed is the nation whose God is the LORD.',
    });
  });
});
