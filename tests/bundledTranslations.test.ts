import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  BUNDLED_TRANSLATIONS,
  DEFAULT_TRANSLATION_ID,
  bundledTranslationMetas,
  getBundledInfo,
  isBundledTranslationId,
  loadBundledTranslation,
  parseBundledTranslationFile,
} from '../src/lib/bible/bundled';
import {
  formatTranslationLabel,
  getAvailableVerseNumbers,
  getPassage,
  getVerse,
  parseTranslationJson,
  serializeTranslation,
} from '../src/lib/bible/translations';
import { searchTranslation, tokenizeSearchQuery } from '../src/lib/bible/search';
import { biblePassageToSlides } from '../src/lib/slides/generate';
import { slidesForProgrammeItem } from '../src/lib/slides/fromProgramme';
import { defaultData } from '../src/lib/defaults';
import { MemoryRepository } from '../src/lib/storage/repository';
import { normalizeAppData } from '../src/lib/storage/normalize';
import { useAppStore } from '../src/store/appStore';
import {
  clearTranslationCache,
  loadTranslationCached,
  useBibleStore,
} from '../src/store/bibleStore';
import { resetAppStore } from './helpers';
import type { BibleTranslation } from '../src/types';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const TRANSLATIONS_DIR = path.join(ROOT, 'public/translations');
const STORAGE_KEY = 'shiloh-active-translation';
const realFetch = globalThis.fetch;

function stubBundledFetch(options: { fail?: boolean } = {}) {
  const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
    const url = String(input);
    const match = /translations\/([a-z0-9-]+\.json)(?:\?.*)?$/i.exec(url);
    if (!options.fail && match) {
      const file = path.join(TRANSLATIONS_DIR, match[1]);
      if (fs.existsSync(file)) {
        const text = fs.readFileSync(file, 'utf8');
        return {
          ok: true,
          status: 200,
          json: async () => JSON.parse(text),
        } as unknown as Response;
      }
    }
    return {
      ok: false,
      status: options.fail ? 503 : 404,
      json: async () => ({}),
    } as unknown as Response;
  });
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

function resetBibleStore(): void {
  clearTranslationCache();
  useBibleStore.setState({
    translationId: null,
    translation: null,
    loading: false,
    error: null,
  });
}

async function load(id: string): Promise<BibleTranslation> {
  const translation = await loadTranslationCached(id);
  if (!translation) throw new Error(`Failed to load ${id}`);
  return translation;
}

beforeEach(async () => {
  stubBundledFetch();
  localStorage.removeItem(STORAGE_KEY);
  await resetAppStore(new MemoryRepository());
  resetBibleStore();
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  globalThis.fetch = realFetch;
});

describe('bundled translation catalogue and data files', () => {
  it('includes KJV as the default plus a broad set of public-domain translations', () => {
    expect(BUNDLED_TRANSLATIONS.length).toBeGreaterThanOrEqual(10);
    expect(DEFAULT_TRANSLATION_ID).toBe('kjv');
    const kjv = getBundledInfo('kjv');
    expect(kjv).toMatchObject({
      name: 'King James Version',
      abbreviation: 'KJV',
      isDefault: true,
      licence: expect.stringContaining('Public Domain'),
    });
    expect(kjv?.territorialRestrictions).toMatch(/United Kingdom/);
    const ids = BUNDLED_TRANSLATIONS.map((t) => t.id);
    for (const expected of ['kjv', 'web', 'asv', 'ylt', 'darby', 'dra', 'bsb']) {
      expect(ids).toContain(expected);
    }
    for (const info of BUNDLED_TRANSLATIONS) {
      expect(info.name.length).toBeGreaterThan(2);
      expect(info.abbreviation.length).toBeGreaterThan(1);
      expect(info.licence.toLowerCase()).toContain('public domain');
      expect(info.copyrightNotice.length).toBeGreaterThan(10);
      expect(info.sourceUrl).toMatch(/^https:\/\//);
      expect(info.sourceArchiveUrl).toMatch(/^https:\/\/ebible\.org\//);
      expect(info.sourceArchiveSha256).toMatch(/^[0-9a-f]{64}$/);
      expect(info.verseCount).toBeGreaterThan(30000);
    }
    const bundledMetas = bundledTranslationMetas();
    expect(bundledMetas.every((m) => m.availability === 'bundled')).toBe(true);
    expect(bundledMetas.find((m) => m.id === 'kjv')?.isDefault).toBe(true);
    expect(isBundledTranslationId('kjv')).toBe(true);
    expect(isBundledTranslationId('not-a-real-translation')).toBe(false);
  });

  it('ships complete, valid 66-book files for every bundled translation', () => {
    for (const info of BUNDLED_TRANSLATIONS) {
      const file = path.join(TRANSLATIONS_DIR, info.file);
      expect(fs.existsSync(file), `${info.id} file missing`).toBe(true);
      const raw = JSON.parse(fs.readFileSync(file, 'utf8')) as unknown;
      const translation = parseBundledTranslationFile(raw, info);
      expect(translation.meta.id).toBe(info.id);
      expect(translation.meta.availability).toBe('bundled');
      expect(translation.meta.licence).toBe(info.licence);
      expect(translation.meta.verseCount).toBe(info.verseCount);
      expect(Object.keys(translation.books)).toHaveLength(66);
      expect(getVerse(translation, 'genesis', 1, 1)).toBeTruthy();
      expect(getVerse(translation, 'john', 3, 16)).toBeTruthy();
      expect(getVerse(translation, 'psalms', 23, 1)).toBeTruthy();
      expect(getVerse(translation, 'revelation', 22, 21)).toBeTruthy();
    }
  });

  it('extracts accurate KJV text without paragraph marks or fabricated content', () => {
    const raw = JSON.parse(fs.readFileSync(path.join(TRANSLATIONS_DIR, 'kjv.json'), 'utf8'));
    const kjv = parseBundledTranslationFile(raw, getBundledInfo('kjv'));
    expect(getVerse(kjv, 'genesis', 1, 1)).toBe(
      'In the beginning God created the heaven and the earth.',
    );
    expect(getVerse(kjv, 'john', 3, 16)).toBe(
      'For God so loved the world, that he gave his only begotten Son, that whosoever believeth in him should not perish, but have everlasting life.',
    );
    const psalm23 = getPassage(kjv, 'psalms', 23);
    expect(psalm23?.verses).toHaveLength(6);
    expect(psalm23?.verses[0].number).toBe(1);
    expect(psalm23?.text).not.toContain('¶');
    expect(kjv.meta.verseCount).toBe(31102);
  });

  it('keeps DRA within the 66-book protocanonical structure', () => {
    const raw = JSON.parse(fs.readFileSync(path.join(TRANSLATIONS_DIR, 'dra.json'), 'utf8'));
    const dra = parseBundledTranslationFile(raw, getBundledInfo('dra'));
    expect(Object.keys(dra.books)).toHaveLength(66);
    expect(Object.keys(dra.books.esther)).toHaveLength(10);
    expect(Object.keys(dra.books.daniel)).toHaveLength(12);
    expect(getVerse(dra, 'john', 3, 16)).toContain('only begotten Son');
    // DRA retains its own (Vulgate) verse numbering and chapter text.
    expect(getVerse(dra, 'psalms', 23, 1)).toBeTruthy();
  });
});

describe('bundled translation loading and switching', () => {
  it('defaults to KJV on a fresh start and retrieves verses offline from local assets', async () => {
    const fetchMock = stubBundledFetch();
    await useBibleStore.getState().init();
    const state = useBibleStore.getState();
    expect(state.translationId).toBe('kjv');
    expect(state.translation?.meta.abbreviation).toBe('KJV');
    expect(state.translation?.meta.availability).toBe('bundled');
    expect(fetchMock).toHaveBeenCalled();
    const requestedUrl = String(fetchMock.mock.calls[0][0]);
    expect(requestedUrl).toContain('translations/kjv.json');

    const translation = state.translation!;
    const passage = getPassage(translation, 'john', 3, 16, 16);
    expect(passage?.reference).toBe('John 3:16');
    expect(passage?.text).toContain('For God so loved the world');
    expect(getVerse(translation, 'john', 3, 16)).toContain('only begotten Son');
    expect(getVerse(translation, 'john', 3, 999)).toBeNull();
  });

  it('switches between translations and reuses cached text', async () => {
    const fetchMock = stubBundledFetch();
    await useBibleStore.getState().init();
    const kjv = useBibleStore.getState().translation!;

    await useBibleStore.getState().setTranslationId('web');
    const web = useBibleStore.getState().translation!;
    expect(web.meta.abbreviation).toBe('WEB');
    expect(getVerse(web, 'john', 3, 16)).toContain('only born Son');
    expect(getVerse(web, 'john', 3, 16)).not.toBe(getVerse(kjv, 'john', 3, 16));

    await useBibleStore.getState().setTranslationId('bsb');
    const bsb = useBibleStore.getState().translation!;
    expect(bsb.meta.abbreviation).toBe('BSB');
    expect(getVerse(bsb, 'john', 3, 16)).toContain('one and only Son');

    await useBibleStore.getState().setTranslationId('ylt');
    const ylt = useBibleStore.getState().translation!;
    expect(ylt.meta.abbreviation).toBe('YLT');
    expect(getVerse(ylt, 'john', 3, 16)).toMatch(/for God did so love the world/);

    const callsBeforeReturn = fetchMock.mock.calls.length;
    await useBibleStore.getState().setTranslationId('kjv');
    expect(useBibleStore.getState().translation?.meta.abbreviation).toBe('KJV');
    // KJV was loaded at startup and served from the in-memory cache.
    expect(fetchMock.mock.calls.length).toBe(callsBeforeReturn);
  });

  it('restores a previously selected translation but falls back to KJV', async () => {
    stubBundledFetch();
    await useBibleStore.getState().init();
    await useBibleStore.getState().setTranslationId('asv');
    expect(localStorage.getItem(STORAGE_KEY)).toBe('asv');

    // Simulate a fresh app session with the same stored preference.
    useBibleStore.setState({ translationId: null, translation: null, loading: false, error: null });
    await useBibleStore.getState().init();
    expect(useBibleStore.getState().translationId).toBe('asv');
    expect(useBibleStore.getState().translation?.meta.abbreviation).toBe('ASV');

    // A removed/invalid stored id falls back to KJV, never to another translation.
    localStorage.setItem(STORAGE_KEY, 'removed-translation');
    useBibleStore.setState({ translationId: null, translation: null, loading: false, error: null });
    await useBibleStore.getState().init();
    expect(useBibleStore.getState().translationId).toBe('kjv');
  });

  it('reports a clear error when a bundled file cannot be fetched, then recovers', async () => {
    stubBundledFetch({ fail: true });
    await useBibleStore.getState().setTranslationId('web');
    expect(useBibleStore.getState().translation).toBeNull();
    expect(useBibleStore.getState().error).toMatch(/Could not load bundled translation WEB/);
    expect(useBibleStore.getState().loading).toBe(false);

    stubBundledFetch();
    await useBibleStore.getState().setTranslationId('web');
    expect(useBibleStore.getState().error).toBeNull();
    expect(useBibleStore.getState().translation?.meta.abbreviation).toBe('WEB');
  });

  it('protects bundled translations from removal while imported translations remain removable', async () => {
    await resetAppStore(new MemoryRepository());
    const metas = useAppStore.getState().data.translations;
    expect(metas.some((m) => m.id === 'kjv' && m.availability === 'bundled')).toBe(true);
    await useAppStore.getState().removeTranslation('kjv');
    expect(useAppStore.getState().data.translations.some((m) => m.id === 'kjv')).toBe(true);

    await useAppStore.getState().addTranslation({
      meta: {
        id: 'tr_custom',
        name: 'Custom Licensed',
        abbreviation: 'CL',
        language: 'English',
        licence: 'Used by permission',
        sourceUrl: '',
        verseCount: 1,
        importedAt: '',
        availability: 'imported',
      },
      books: { john: { '3': ['Custom text.'] } },
    });
    expect(useAppStore.getState().data.translations.some((m) => m.id === 'tr_custom')).toBe(true);
    await useAppStore.getState().removeTranslation('tr_custom');
    expect(useAppStore.getState().data.translations.some((m) => m.id === 'tr_custom')).toBe(false);
    expect(useAppStore.getState().data.translations.some((m) => m.id === 'kjv')).toBe(true);
  });

  it('normalises legacy imported metadata and always merges bundled metas', () => {
    const normalized = normalizeAppData({
      translations: [
        {
          id: 'tr_legacy',
          name: 'Legacy Import',
          abbreviation: 'LEG',
          language: 'English',
          licence: 'Public Domain',
          sourceUrl: '',
          verseCount: 10,
          importedAt: '',
        },
      ],
    });
    expect(normalized.translations.filter((m) => m.availability === 'bundled').length).toBe(
      BUNDLED_TRANSLATIONS.length,
    );
    const legacy = normalized.translations.find((m) => m.id === 'tr_legacy');
    expect(legacy?.availability).toBe('imported');
    expect(normalized.translations[0].id).toBe('kjv');
  });
});

describe('verse retrieval, availability and full-text search', () => {
  it('retrieves ranges and whole chapters and knows omitted verses', async () => {
    const kjv = await load('kjv');
    const range = getPassage(kjv, 'john', 3, 16, 18);
    expect(range?.reference).toBe('John 3:16-18');
    expect(range?.verses.map((v) => v.number)).toEqual([16, 17, 18]);
    expect(range?.verses[1].text).toContain('For God sent not his Son');
    expect(getAvailableVerseNumbers(kjv, 'psalms', 119)).toHaveLength(176);

    const bsb = await load('bsb');
    // BSB omits Matthew 17:21 (as do several other modern/older versions).
    const bsbMatthew17 = getAvailableVerseNumbers(bsb, 'matthew', 17);
    expect(bsbMatthew17).not.toContain(21);
    expect(bsbMatthew17).toContain(20);
    expect(bsbMatthew17).toContain(22);
    expect(getVerse(bsb, 'matthew', 17, 21)).toBeNull();
    const bsbRange = getPassage(bsb, 'matthew', 17, 20, 22);
    expect(bsbRange?.reference).toBe('Matthew 17:20-22');
    expect(bsbRange?.verses.map((v) => v.number)).toEqual([20, 22]);
  });

  it('searches the active translation full text with case-insensitive AND and quoted phrases', async () => {
    const kjv = await load('kjv');
    const love = searchTranslation(kjv, 'For God so loved the world');
    expect(love.total).toBeGreaterThanOrEqual(1);
    expect(love.results[0]).toMatchObject({
      bookId: 'john',
      chapter: 3,
      verse: 16,
      reference: 'John 3:16',
    });
    expect(love.results[0].text).toContain('For God so loved the world');

    const shepherd = searchTranslation(kjv, 'SHEPHERD');
    expect(shepherd.results.some((r) => r.reference === 'Psalms 23:1')).toBe(true);

    const phrase = searchTranslation(kjv, '"still waters"');
    expect(phrase.results.some((r) => r.reference === 'Psalms 23:2')).toBe(true);
    expect(phrase.total).toBeLessThan(searchTranslation(kjv, 'waters').total);

    const andSearch = searchTranslation(kjv, 'still waters');
    expect(andSearch.results.some((r) => r.reference === 'Psalms 23:2')).toBe(true);
    expect(andSearch.results.some((r) => r.reference === 'Psalms 23:1')).toBe(false);

    const limited = searchTranslation(kjv, 'the', { limit: 5 });
    expect(limited.results).toHaveLength(5);
    expect(limited.total).toBeGreaterThan(5);
    expect(limited.truncated).toBe(true);

    expect(searchTranslation(kjv, 'zzzznotinthetext').total).toBe(0);
    expect(searchTranslation(kjv, '').total).toBe(0);
    expect(searchTranslation(null, 'God').total).toBe(0);

    const scoped = searchTranslation(kjv, 'God', { bookId: 'john', limit: 500 });
    expect(scoped.results.length).toBeGreaterThan(0);
    expect(scoped.results.every((r) => r.bookId === 'john')).toBe(true);
  });

  it('searches translation-specific wording and returns each translation’s own text', async () => {
    const web = await load('web');
    const webHit = searchTranslation(web, 'only born Son');
    expect(webHit.results.some((r) => r.reference === 'John 3:16')).toBe(true);
    expect(
      searchTranslation(web, 'only begotten Son').results.some((r) => r.reference === 'John 3:16'),
    ).toBe(false);

    const ylt = await load('ylt');
    const yltHit = searchTranslation(ylt, 'did so love the world');
    expect(yltHit.results.find((r) => r.reference === 'John 3:16')?.text).toMatch(
      /^for God did so love the world/,
    );

    const asv = await load('asv');
    const asvHit = searchTranslation(asv, 'shepherd');
    expect(asvHit.results.some((r) => r.reference === 'Psalms 23:1')).toBe(true);
    expect(
      searchTranslation(asv, 'shepherd').results.find((r) => r.reference === 'Psalms 23:1')?.text,
    ).toContain('Jehovah is my shepherd');
  });

  it('tokenises search queries including quoted phrases', () => {
    expect(tokenizeSearchQuery('  God   so   loved ')).toEqual(['god', 'so', 'loved']);
    expect(tokenizeSearchQuery('"still waters" shepherd')).toEqual(['still waters', 'shepherd']);
    expect(tokenizeSearchQuery('')).toEqual([]);
  });
});

describe('projecting passages preserves reference and translation attribution', () => {
  it('includes the reference and translation name in projected slides', async () => {
    const kjv = await load('kjv');
    expect(formatTranslationLabel(kjv.meta)).toBe('KJV · King James Version');
    const passage = getPassage(kjv, 'john', 3, 16, 17)!;
    const slides = biblePassageToSlides({
      bookId: 'john',
      chapter: 3,
      reference: passage.reference,
      verses: passage.verses,
      translationLabel: formatTranslationLabel(kjv.meta),
    });
    expect(slides).toHaveLength(1);
    expect(slides[0].reference).toBe('John 3:16-17');
    expect(slides[0].footer).toBe('KJV · King James Version');
    expect(slides[0].body).toContain('For God so loved the world');

    const web = await load('web');
    const webPassage = getPassage(web, 'john', 3, 16, 17)!;
    const webSlides = biblePassageToSlides({
      bookId: 'john',
      chapter: 3,
      reference: webPassage.reference,
      verses: webPassage.verses,
      translationLabel: formatTranslationLabel(web.meta),
    });
    expect(webSlides[0].reference).toBe('John 3:16-17');
    expect(webSlides[0].footer).toBe('WEB · World English Bible');
    expect(webSlides[0].body).toContain('only born Son');
    expect(webSlides[0].body).not.toBe(slides[0].body);
  });

  it('resolves programme Bible items using the selected translation and labels slides with it', async () => {
    const data = defaultData();
    const item = {
      id: 'item_1',
      kind: 'bible' as const,
      title: 'John 3:16-17',
      reference: 'John 3:16-17',
    };
    const kjvSlides = await slidesForProgrammeItem(item, data, 'kjv');
    expect(kjvSlides).toHaveLength(1);
    expect(kjvSlides[0]).toMatchObject({
      layout: 'scripture',
      reference: 'John 3:16-17',
      footer: 'KJV · King James Version',
    });
    expect(kjvSlides[0].body).toContain('For God so loved the world');

    const webSlides = await slidesForProgrammeItem(item, data, 'web');
    expect(webSlides[0].footer).toBe('WEB · World English Bible');
    expect(webSlides[0].body).toContain('only born Son');
    expect(webSlides[0].reference).toBe('John 3:16-17');

    // With no explicit selection, the default KJV translation is used.
    const defaultSlides = await slidesForProgrammeItem(item, data, null);
    expect(defaultSlides[0].footer).toBe('KJV · King James Version');
  });

  it('preserves import/export compatibility for bundled translations', async () => {
    const kjv = await load('kjv');
    const exported = serializeTranslation(kjv);
    const reparsed = parseTranslationJson(exported);
    expect(reparsed.meta.name).toBe('King James Version');
    expect(reparsed.meta.abbreviation).toBe('KJV');
    expect(reparsed.meta.licence).toBe(kjv.meta.licence);
    expect(reparsed.meta.availability).toBe('imported');
    expect(getVerse(reparsed, 'john', 3, 16)).toBe(getVerse(kjv, 'john', 3, 16));
    expect(Object.keys(reparsed.books)).toHaveLength(66);
  });

  it('loads a bundled translation directly through loadBundledTranslation', async () => {
    const web = await loadBundledTranslation('web');
    expect(web?.meta.abbreviation).toBe('WEB');
    expect(await loadBundledTranslation('unknown-id')).toBeNull();
    expect(await loadTranslationCached('web')).not.toBeNull();
  });
});
