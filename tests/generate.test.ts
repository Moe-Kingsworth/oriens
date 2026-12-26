import { describe, expect, it } from 'vitest';
import {
  announcementToSlides,
  biblePassageToSlides,
  createSlide,
  documentedTestimonyToSlides,
  hymnToSlides,
  ordinaryTestimonyToSlides,
  prayerPointToSlides,
  sermonSectionToSlides,
  sermonToSlides,
  testimonyToSlides,
} from '../src/lib/slides/generate';
import type { Announcement, Hymn, PrayerPoint, Sermon, Testimony } from '../src/types';

const hymn: Hymn = {
  id: 'h1',
  title: 'Amazing Grace',
  author: 'John Newton',
  composer: 'New Britain',
  verses: [
    'Amazing grace! how sweet the sound\nThat saved a wretch like me!',
    'Twas grace that taught my heart to fear\nAnd grace my fears relieved.',
  ],
  refrain: 'Praise the Lord,\nPraise the Lord.',
  tags: [],
  collection: 'Hymns',
  createdAt: '',
  updatedAt: '',
};

describe('hymnToSlides', () => {
  it('creates a title slide, verse slides and a refrain after each verse', () => {
    const slides = hymnToSlides(hymn);
    expect(slides.map((s) => s.layout)).toEqual(['title', 'hymn', 'hymn', 'hymn', 'hymn']);
    expect(slides[0]).toMatchObject({ kicker: 'HYMN', title: 'Amazing Grace' });
    expect(slides[0].body).toContain('Words: John Newton');
    expect(slides[1]).toMatchObject({ kicker: 'Amazing Grace', footer: 'Verse 1' });
    expect(slides[2].footer).toBe('Refrain');
    expect(slides[3].footer).toBe('Verse 2');
  });

  it('supports selecting individual verses and omitting the refrain/title', () => {
    const slides = hymnToSlides(hymn, {
      verses: [1],
      includeRefrain: false,
      includeTitleSlide: false,
    });
    expect(slides).toHaveLength(1);
    expect(slides[0].footer).toBe('Verse 2');
    expect(slides[0].body).toContain('Twas grace');
  });

  it('returns no verse slides when an explicit empty selection is given', () => {
    expect(hymnToSlides(hymn, { verses: [], includeTitleSlide: false })).toHaveLength(0);
    expect(hymnToSlides(hymn, { verses: [], includeTitleSlide: true })).toHaveLength(1);
  });

  it('splits a long verse across multiple slides with part labels', () => {
    const longHymn: Hymn = {
      ...hymn,
      verses: [
        Array.from({ length: 12 }, (_, i) => `Line number ${i + 1} with some words`).join('\n'),
      ],
      refrain: '',
    };
    const slides = hymnToSlides(longHymn, { includeTitleSlide: false });
    expect(slides.length).toBeGreaterThan(1);
    expect(slides[0].footer).toBe(`Verse 1 (1/${slides.length})`);
    expect(slides[slides.length - 1].footer).toBe(`Verse 1 (${slides.length}/${slides.length})`);
  });
});

describe('prayerPointToSlides', () => {
  const point: PrayerPoint = {
    id: 'p1',
    title: 'Pray for the Church',
    description: 'Pray for unity and love among believers.',
    reference: 'Ephesians 4:1-3',
    scriptureText: 'Walk worthy of the vocation wherewith ye are called.',
  };

  it('generates a prayer slide and a scripture slide', () => {
    const slides = prayerPointToSlides('Intercession 1', point);
    expect(slides).toHaveLength(2);
    expect(slides[0]).toMatchObject({
      layout: 'prayer',
      kicker: 'Intercession 1',
      title: 'Pray for the Church',
    });
    expect(slides[1]).toMatchObject({
      layout: 'scripture',
      reference: 'Ephesians 4:1-3',
      body: 'Walk worthy of the vocation wherewith ye are called.',
    });
  });

  it('splits lengthy prayer descriptions and scripture across multiple slides', () => {
    const long = 'Lord, we pray for your church around the world. '.repeat(40);
    const slides = prayerPointToSlides('Intercession 2', {
      ...point,
      description: long,
      scriptureText: long,
    });
    const prayerSlides = slides.filter((s) => s.layout === 'prayer');
    const scriptureSlides = slides.filter((s) => s.layout === 'scripture');
    expect(prayerSlides.length).toBeGreaterThan(1);
    expect(scriptureSlides.length).toBeGreaterThan(1);
    expect(prayerSlides[0].title).toBe('Pray for the Church');
    expect(prayerSlides[1].title).toBeUndefined();
    expect(prayerSlides[1].footer).toContain('(2/');
  });

  it('creates a reference-only scripture slide when no scripture text exists', () => {
    const slides = prayerPointToSlides('Intercession 3', {
      ...point,
      scriptureText: '',
    });
    expect(slides).toHaveLength(2);
    expect(slides[1]).toMatchObject({ layout: 'scripture', reference: 'Ephesians 4:1-3' });
    expect(slides[1].body).toBeUndefined();
  });
});

describe('biblePassageToSlides', () => {
  it('groups short verses onto one slide with a combined reference', () => {
    const slides = biblePassageToSlides({
      bookId: 'john',
      chapter: 3,
      reference: 'John 3:16-18',
      verses: [
        { number: 16, text: 'For God so loved the world.' },
        { number: 17, text: 'For God sent not his Son into the world to condemn the world.' },
        { number: 18, text: 'He that believeth on him is not condemned.' },
      ],
      translationLabel: 'KJV',
    });
    expect(slides).toHaveLength(1);
    expect(slides[0].layout).toBe('scripture');
    expect(slides[0].reference).toBe('John 3:16-18');
    expect(slides[0].body).toContain('For God so loved the world.');
    expect(slides[0].footer).toBe('KJV');
  });

  it('splits verses across slides and computes the reference per slide', () => {
    const slides = biblePassageToSlides(
      {
        bookId: 'john',
        chapter: 3,
        reference: 'John 3:16-18',
        verses: [
          { number: 16, text: 'A'.repeat(60) },
          { number: 17, text: 'B'.repeat(60) },
          { number: 18, text: 'C'.repeat(60) },
        ],
        translationLabel: 'WEB',
      },
      { maxChars: 80 },
    );
    expect(slides).toHaveLength(3);
    expect(slides.map((s) => s.reference)).toEqual(['John 3:16', 'John 3:17', 'John 3:18']);
    expect(slides[0].footer).toBe('WEB • 1/3');
  });

  it('keeps the same verse reference when a single long verse is split', () => {
    const slides = biblePassageToSlides(
      {
        bookId: 'psalms',
        chapter: 119,
        reference: 'Psalms 119:105',
        verses: [{ number: 105, text: 'Thy word is a lamp unto my feet. '.repeat(20) }],
        translationLabel: 'KJV',
      },
      { maxChars: 100 },
    );
    expect(slides.length).toBeGreaterThan(1);
    for (const slide of slides) expect(slide.reference).toBe('Psalms 119:105');
  });

  it('supports reference-only slides', () => {
    const slides = biblePassageToSlides({ reference: 'John 3:16', verses: [] });
    expect(slides).toHaveLength(1);
    expect(slides[0].reference).toBe('John 3:16');
  });
});

describe('announcementToSlides', () => {
  const announcement: Announcement = {
    id: 'a1',
    title: 'Thanksgiving Service',
    description: 'Join us next Sunday at 9 AM for our thanksgiving service.',
    date: '2026-01-01',
    expiryDate: '',
    urgent: false,
    createdAt: '',
    updatedAt: '',
  };

  it('creates an announcement slide', () => {
    const slides = announcementToSlides(announcement);
    expect(slides).toHaveLength(1);
    expect(slides[0]).toMatchObject({
      layout: 'announcement',
      kicker: 'ANNOUNCEMENT',
      title: 'Thanksgiving Service',
    });
  });

  it('splits long announcements and keeps the image on the first slide', () => {
    const slides = announcementToSlides(
      { ...announcement, description: 'Long announcement text. '.repeat(60), imageMediaId: 'm1' },
      { maxChars: 120 },
    );
    expect(slides.length).toBeGreaterThan(1);
    expect(slides[0].mediaId).toBe('m1');
    expect(slides[1].mediaId).toBeUndefined();
    expect(slides[1].title).toBeUndefined();
  });
});

describe('sermon notes slides', () => {
  const sermon: Sermon = {
    id: 's1',
    title: 'Walking in Faith',
    date: '2026-01-04',
    speaker: 'Pastor John',
    sections: [
      {
        id: 'sec1',
        heading: 'Faith pleases God',
        body: '# Key truth\nBut without faith it is impossible to please him (Hebrews 11:6).\n- Trust **daily**',
        references: ['Hebrews 11:6'],
      },
      {
        id: 'sec2',
        heading: 'Faith acts',
        body: 'Faith without works is dead. '.repeat(40),
        references: [],
      },
    ],
    createdAt: '',
    updatedAt: '',
  };

  it('creates a title slide and one or more slides per section', () => {
    const slides = sermonToSlides(sermon);
    expect(slides[0]).toMatchObject({
      layout: 'title',
      kicker: 'SERMON',
      title: 'Walking in Faith',
    });
    expect(slides.some((s) => s.title === 'Faith pleases God')).toBe(true);
    const section2Slides = slides.filter((s) => s.source?.label === 'Faith acts');
    expect(section2Slides.length).toBeGreaterThan(1);
  });

  it('preserves formatting and separate references on section slides', () => {
    const slides = sermonSectionToSlides(sermon, sermon.sections[0]);
    expect(slides).toHaveLength(1);
    expect(slides[0].body).toContain('**daily**');
    expect(slides[0].reference).toBe('Hebrews 11:6');
  });

  it('supports selecting individual sections', () => {
    const slides = sermonToSlides(sermon, ['sec2']);
    expect(slides.some((s) => s.title === 'Faith pleases God')).toBe(false);
    expect(slides.some((s) => s.source?.label === 'Faith acts')).toBe(true);
    expect(sermonToSlides(sermon, []).every((s) => s.layout === 'title')).toBe(true);
  });
});

describe('testimonies', () => {
  const baseTestimony: Testimony = {
    id: 't1',
    kind: 'ordinary',
    testifierName: 'Sister Grace',
    details: 'PRIVATE: Very sensitive medical details that must never be shown.',
    documentMediaIds: ['doc1'],
    imageMediaIds: ['img1'],
    slides: [],
    createdAt: '',
    updatedAt: '',
  };

  it('ordinary testimony shows only TESTIMONY and the testifier name', () => {
    const slides = ordinaryTestimonyToSlides(baseTestimony);
    expect(slides).toHaveLength(1);
    expect(slides[0]).toMatchObject({
      layout: 'title',
      kicker: 'TESTIMONY',
      title: 'Sister Grace',
    });
    expect(slides[0].body).toBeUndefined();
    expect(slides[0].footer).toBeUndefined();
    const serialized = JSON.stringify(slides);
    expect(serialized).not.toContain('PRIVATE');
    expect(serialized).not.toContain('doc1');
    expect(serialized).not.toContain('img1');
  });

  it('documented testimony projects only explicitly selected slides', () => {
    const documented: Testimony = {
      ...baseTestimony,
      kind: 'documented',
      slides: [
        { id: 'ts1', kind: 'title', text: '' },
        { id: 'ts2', kind: 'text', text: 'God is faithful.' },
        { id: 'ts3', kind: 'image', mediaId: 'img1', text: '' },
      ],
    };
    const slides = documentedTestimonyToSlides(documented);
    expect(slides).toHaveLength(3);
    expect(slides[0].kicker).toBe('TESTIMONY');
    expect(slides[1]).toMatchObject({ layout: 'content', body: 'God is faithful.' });
    expect(slides[2]).toMatchObject({ layout: 'media', mediaId: 'img1' });
    const serialized = JSON.stringify(slides);
    expect(serialized).not.toContain('PRIVATE');
    expect(serialized).not.toContain('doc1');
    expect(testimonyToSlides(documented)).toHaveLength(3);
  });

  it('documented testimony with no chosen slides projects nothing', () => {
    const documented: Testimony = { ...baseTestimony, kind: 'documented', slides: [] };
    expect(testimonyToSlides(documented)).toEqual([]);
  });
});

describe('createSlide', () => {
  it('creates unique ids', () => {
    expect(createSlide('content').id).not.toBe(createSlide('content').id);
  });
});

describe('Phase 2 part indicators', () => {
  it('adds part numbers for explicit multi-part prayers and none for single-part prayers', async () => {
    const { prayerToFeatureSlides } = await import('../src/lib/slides/features');
    const base = {
      id: 'p1',
      title: 'Prayer',
      text: 'Text',
      reference: 'John 14:27',
      scriptureText: 'Peace I leave with you.',
      createdAt: '',
      updatedAt: '',
    };
    const multi = prayerToFeatureSlides({ ...base, parts: ['Part one', 'Part two', 'Part three'] });
    expect(multi).toHaveLength(3);
    expect(multi.map((s) => s.part)).toEqual([
      { index: 1, total: 3 },
      { index: 2, total: 3 },
      { index: 3, total: 3 },
    ]);
    const single = prayerToFeatureSlides({ ...base, parts: [] });
    expect(single).toHaveLength(1);
    expect(single[0].part).toBeUndefined();
  });

  it('adds part numbers for multi-part announcements only', async () => {
    const { announcementsToFeatureSlides } = await import('../src/lib/slides/features');
    const base: Announcement = {
      id: 'a1',
      title: 'Notice',
      description: 'Body',
      date: '',
      expiryDate: '',
      urgent: false,
      createdAt: '',
      updatedAt: '',
    };
    const multi = announcementsToFeatureSlides([
      { ...base, parts: ['First part', 'Second part', 'Third part'] },
    ]);
    expect(multi.map((s) => s.part)).toEqual([
      { index: 1, total: 3 },
      { index: 2, total: 3 },
      { index: 3, total: 3 },
    ]);
    const single = announcementsToFeatureSlides([base]);
    expect(single).toHaveLength(1);
    expect(single[0].part).toBeUndefined();
  });

  it('keeps structured hymn sections in written order with part numbers', async () => {
    const { hymnToFeatureSlides } = await import('../src/lib/slides/features');
    const structured: Hymn = {
      ...hymn,
      sections: [
        { id: 's1', label: 'Verse 1', text: 'First verse line' },
        { id: 's2', label: 'Chorus', text: 'Chorus line' },
        { id: 's3', label: 'Verse 2', text: 'Second verse line' },
        { id: 's4', label: 'Bridge', text: 'Bridge line' },
      ],
    };
    const slides = hymnToFeatureSlides(structured, { includeTitleSlide: false });
    expect(slides.map((s) => s.footer)).toEqual(['Verse 1', 'Chorus', 'Verse 2', 'Bridge']);
    expect(slides.map((s) => s.part)).toEqual([
      { index: 1, total: 4 },
      { index: 2, total: 4 },
      { index: 3, total: 4 },
      { index: 4, total: 4 },
    ]);
  });

  it('never adds part numbers to choir lyrics lines', async () => {
    const { choirLyricsToSlides } = await import('../src/lib/slides/features');
    const slides = choirLyricsToSlides({
      id: 'c1',
      title: 'Choir',
      lines: ['Line one', 'Line two', 'Line three'],
      createdAt: '',
      updatedAt: '',
    });
    expect(slides.map((s) => s.body)).toEqual(['Line one', 'Line two', 'Line three']);
    expect(slides.every((s) => s.part === undefined)).toBe(true);
  });
});
