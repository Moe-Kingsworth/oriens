import { beforeEach, describe, expect, it } from 'vitest';
import { readBlobArrayBuffer } from '../src/lib/bytes';
import {
  dataUrlToBlob,
  exportBackup,
  exportHymnCollection,
  importBackup,
  parseHymnCollection,
} from '../src/lib/importExport';
import { MemoryRepository } from '../src/lib/storage/repository';
import { useAppStore } from '../src/store/appStore';
import { defaultSettings } from '../src/lib/defaults';
import { resetAppStore } from './helpers';

describe('backup export / import', () => {
  let repo: MemoryRepository;

  beforeEach(async () => {
    repo = await resetAppStore(new MemoryRepository());
  });

  it('round-trips libraries, settings, media and translations', async () => {
    const store = useAppStore.getState();
    const hymn = store.addHymn({ title: 'Grace Hymn', verses: ['Line one'] });
    store.addAnnouncement({ title: 'Big Notice', description: 'Details', urgent: true });
    store.addPresentation({ title: 'Deck', slides: [] });
    const blob = new Blob(['image-bytes'], { type: 'image/png' });
    await repo.saveMediaBlob('media_1', blob);
    store.addMediaAsset({
      id: 'media_1',
      name: 'photo.png',
      category: 'image',
      mime: 'image/png',
      size: blob.size,
      hash: 'hash1',
      tags: [],
    });
    await useAppStore.getState().addTranslation({
      meta: {
        id: 'tr_demo',
        name: 'Demo Translation',
        abbreviation: 'DEM',
        language: 'English',
        licence: 'Public Domain',
        sourceUrl: '',
        verseCount: 1,
        importedAt: '2026-01-01T00:00:00.000Z',
        availability: 'imported',
      },
      books: { john: { '3': ['For God so loved the world.'] } },
    });
    useAppStore.getState().updateTheme({ fontSize: 77 });

    const { backup, json } = await exportBackup(useAppStore.getState().data, repo, {
      includeMedia: true,
      includeTranslations: true,
    });
    expect(backup.app).toBe('oriens');
    expect(backup.kind).toBe('backup');
    expect(backup.media).toHaveLength(1);
    expect(backup.media[0].dataUrl).toMatch(/^data:image\/png;base64,/);
    expect(backup.translations).toHaveLength(1);

    const freshRepo = new MemoryRepository();
    const result = await importBackup(json, freshRepo);
    expect(result.mediaImported).toBe(1);
    expect(result.translationsImported).toBe(1);
    expect(result.data.hymns.some((h) => h.id === hymn.id && h.title === 'Grace Hymn')).toBe(true);
    expect(result.data.announcements[0].title).toBe('Big Notice');
    expect(result.data.presentations[0].title).toBe('Deck');
    expect(result.data.settings.theme.fontSize).toBe(77);
    expect(result.data.media).toHaveLength(1);
    expect(result.data.translations.find((t) => t.id === 'tr_demo')?.abbreviation).toBe('DEM');
    // Bundled translations are always present after normalisation as well.
    expect(
      result.data.translations.some((t) => t.id === 'kjv' && t.availability === 'bundled'),
    ).toBe(true);

    const restoredBlob = await freshRepo.loadMediaBlob('media_1');
    expect(restoredBlob).not.toBeNull();
    expect(new TextDecoder().decode(await readBlobArrayBuffer(restoredBlob!))).toBe('image-bytes');
    const restoredTranslation = await freshRepo.loadTranslation('tr_demo');
    expect(restoredTranslation?.books.john['3'][0]).toBe('For God so loved the world.');
  });

  it('reports large media as skipped instead of failing', async () => {
    const store = useAppStore.getState();
    const bigBlob = new Blob(['1234567890'], { type: 'image/png' });
    await repo.saveMediaBlob('big', bigBlob);
    store.addMediaAsset({
      id: 'big',
      name: 'big.png',
      category: 'image',
      mime: 'image/png',
      size: 10,
      hash: 'h',
      tags: [],
    });
    const { backup } = await exportBackup(useAppStore.getState().data, repo, {
      includeMedia: true,
      includeTranslations: false,
      maxInlineMediaBytes: 5,
    });
    expect(backup.media).toHaveLength(0);
    expect(backup.skippedMedia).toHaveLength(1);
    expect(backup.skippedMedia[0].name).toBe('big.png');
  });

  it('rejects files that are not ORIENS backups', async () => {
    await expect(importBackup('not json', repo)).rejects.toThrow(/valid JSON/);
    await expect(importBackup(JSON.stringify({ app: 'other' }), repo)).rejects.toThrow(
      /not an ORIENS backup/,
    );
    await expect(
      importBackup(JSON.stringify({ app: 'oriens', kind: 'backup', version: 99, data: {} }), repo),
    ).rejects.toThrow(/Unsupported backup version/);
  });

  it('converts data URLs back to blobs', () => {
    const blob = dataUrlToBlob('data:text/plain;base64,aGVsbG8=');
    expect(blob.type).toBe('text/plain');
  });
});

describe('hymn collections', () => {
  it('exports and re-imports hymns with fresh ids', async () => {
    await resetAppStore(new MemoryRepository());
    const created = useAppStore.getState().addHymn({
      title: 'Imported Grace',
      author: 'Public Domain',
      verses: ['Verse one', 'Verse two'],
      refrain: 'Refrain line',
      tags: ['worship'],
      collection: 'Choir',
    });
    const json = exportHymnCollection([created]);
    const { hymns, skipped } = parseHymnCollection(json);
    expect(skipped).toBe(0);
    expect(hymns).toHaveLength(1);
    expect(hymns[0].title).toBe('Imported Grace');
    expect(hymns[0].verses).toEqual(['Verse one', 'Verse two']);
    expect(hymns[0].refrain).toBe('Refrain line');
    expect(hymns[0].id).not.toBe(created.id);
  });

  it('accepts a plain array and skips invalid entries', () => {
    const { hymns, skipped } = parseHymnCollection(
      JSON.stringify([
        { title: 'Valid', verses: 'Line A\n\nLine B', chorus: 'Chorus', tags: ['x', 5] },
        { verses: ['No title'] },
      ]),
    );
    expect(hymns).toHaveLength(1);
    expect(skipped).toBe(1);
    expect(hymns[0].verses).toEqual(['Line A', 'Line B']);
    expect(hymns[0].refrain).toBe('Chorus');
    expect(hymns[0].tags).toEqual(['x']);
  });

  it('throws helpful errors for invalid collections', () => {
    expect(() => parseHymnCollection('nope')).toThrow(/valid JSON/);
    expect(() => parseHymnCollection(JSON.stringify({ app: 'oriens', hymns: [] }))).toThrow(
      /No valid hymns/,
    );
    expect(() => parseHymnCollection(JSON.stringify({ app: 'other', hymns: [] }))).toThrow(
      /not an ORIENS/,
    );
  });
});

describe('backup excludes translations when requested', () => {
  it('does not load translation payloads', async () => {
    const repo = await resetAppStore(new MemoryRepository());
    const { backup } = await exportBackup(useAppStore.getState().data, repo, {
      includeMedia: false,
      includeTranslations: false,
    });
    expect(backup.translations).toEqual([]);
    expect(backup.media).toEqual([]);
    expect(backup.data.settings.display.aspectRatio).toEqual(defaultSettings().display.aspectRatio);
  });
});
