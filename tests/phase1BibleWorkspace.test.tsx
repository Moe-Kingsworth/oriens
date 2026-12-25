import { beforeEach, describe, expect, it } from 'vitest';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { App } from '../src/App';
import { PresentationStage } from '../src/components/presentation/PresentationStage';
import { SlideRenderer } from '../src/components/presentation/SlideRenderer';
import { LowerThird } from '../src/components/presentation/LowerThird';
import { defaultSettings, makeTheme } from '../src/lib/defaults';
import { snapshotSlidesForLive } from '../src/lib/slides/features';
import { createSlide } from '../src/lib/slides/generate';
import { buildPreviewPresentation, usePreviewStore } from '../src/store/previewStore';
import { usePreviewChannelStore } from '../src/store/previewChannelStore';
import { syncPreviewToChannel } from '../src/lib/live/previewBridge';
import { useAppStore } from '../src/store/appStore';
import { useBibleStore } from '../src/store/bibleStore';
import { useLiveStore } from '../src/store/liveStore';
import { useBibleWorkspaceStore } from '../src/store/bibleWorkspaceStore';
import { resetAppStore, resetLiveStore } from './helpers';

function mockTranslationFetch(): typeof fetch {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    const match = /translations\/([a-z0-9-]+\.json)/i.exec(String(input));
    if (match) {
      const text = readFileSync(
        path.resolve(process.cwd(), 'public/translations', match[1]),
        'utf8',
      );
      return { ok: true, status: 200, json: async () => JSON.parse(text) } as Response;
    }
    return originalFetch(input);
  }) as typeof fetch;
  return originalFetch;
}

beforeEach(async () => {
  window.location.hash = '#/';
  await resetAppStore();
  resetLiveStore();
  document.documentElement.dataset.uiTheme = 'dark';
});

describe('Bible workspace UI', () => {
  it('parses full references typed into the top input (ranges, lists, chapter ranges, spaced)', async () => {
    const originalFetch = mockTranslationFetch();
    await useBibleStore.getState().init();
    window.location.hash = '#/bible';
    render(<App />);
    const input = screen.getByLabelText('Bible reference') as HTMLInputElement;
    await waitFor(() => {
      expect(usePreviewStore.getState().slides[0]?.body).toContain('For God so loved');
    });
    fireEvent.change(input, { target: { value: 'John 3:16-18,21' } });
    await waitFor(() => {
      expect(usePreviewStore.getState().slides.length).toBeGreaterThan(0);
    });
    expect(usePreviewStore.getState().feature).toBe('bible');
    // With two lines per page the 4 verses become 2 pages.
    expect(usePreviewStore.getState().slides).toHaveLength(2);
    expect(usePreviewStore.getState().slides[0].reference).toBe('John 3:16-17');
    expect(usePreviewStore.getState().slides[1].reference).toBe('John 3:18,21');
    // A verse past the selected translation is rejected clearly on Enter.
    fireEvent.change(input, { target: { value: 'John 3:99' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(screen.getByRole('alert').textContent).toMatch(/not available|verse/i);
    globalThis.fetch = originalFetch;
  });

  it('completes a unique book with Space and moves to chapter entry', async () => {
    const originalFetch = mockTranslationFetch();
    await useBibleStore.getState().init();
    window.location.hash = '#/bible';
    render(<App />);
    const input = screen.getByLabelText('Bible reference') as HTMLInputElement;
    fireEvent.focus(input);
    fireEvent.change(input, { target: { value: 'Jon' } });
    const space = new KeyboardEvent('keydown', { key: ' ', bubbles: true, cancelable: true });
    act(() => {
      input.dispatchEvent(space);
    });
    expect(space.defaultPrevented).toBe(true);
    expect(input.value).toBe('Jonah ');
    expect(document.querySelector('.ref-stage-chip.active')?.textContent).toContain('Chapter');
    globalThis.fetch = originalFetch;
  });

  it('offers visual book/chapter/verse selection reflecting the translation', async () => {
    const originalFetch = mockTranslationFetch();
    await useBibleStore.getState().init();
    window.location.hash = '#/bible';
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: 'Visual picker' }));
    const picker = screen.getByRole('group', { name: 'Visual Bible picker' });
    // Testament tabs and book filter.
    expect(within(picker).getByRole('tab', { name: 'Old Testament' })).toBeInTheDocument();
    expect(within(picker).getByRole('tab', { name: 'New Testament' })).toBeInTheDocument();
    fireEvent.change(within(picker).getByLabelText('Filter Bible books'), {
      target: { value: '1 Samuel' },
    });
    expect(within(picker).getByRole('option', { name: /1 Samuel/ })).toBeInTheDocument();
    // Select book, chapter then verse.
    fireEvent.click(within(picker).getByRole('option', { name: /1 Samuel/ }));
    const chapterList = within(picker).getByRole('listbox', { name: '1 Samuel chapters' });
    expect(within(chapterList).getByRole('option', { name: '1' })).toBeInTheDocument();
    fireEvent.click(within(chapterList).getByRole('option', { name: '3' }));
    const verseList = within(picker).getByRole('listbox', { name: '1 Samuel 3 verses' });
    fireEvent.click(within(verseList).getByRole('option', { name: '10' }));
    await waitFor(() => {
      expect(usePreviewStore.getState().slides[0]?.reference).toBe('1 Samuel 3:10');
    });
    expect(usePreviewStore.getState().slides[0]?.body).toContain('Samuel');
    globalThis.fetch = originalFetch;
  });

  it('searches the active translation with an optional book restriction and retrieves a result', async () => {
    const originalFetch = mockTranslationFetch();
    await useBibleStore.getState().init();
    window.location.hash = '#/bible';
    render(<App />);
    const search = screen.getByLabelText('Search Bible text');
    fireEvent.change(search, { target: { value: 'shepherd' } });
    await waitFor(() => {
      expect(document.querySelector('.production-more .list-item')).toBeTruthy();
    });
    fireEvent.change(screen.getByLabelText('Restrict search to book'), {
      target: { value: 'psalms' },
    });
    await waitFor(() => {
      expect(document.querySelector('.production-more .list-item-title')?.textContent).toMatch(
        /Psalms/,
      );
    });
    fireEvent.click(document.querySelector('.production-more .list-item-title') as HTMLElement);
    await waitFor(() => {
      expect(usePreviewStore.getState().slides[0]?.reference).toMatch(/Psalms/);
    });
    globalThis.fetch = originalFetch;
  });

  it('preserves the Bible workspace across navigation and switching back restores Preview without touching Live', async () => {
    const originalFetch = mockTranslationFetch();
    await useBibleStore.getState().init();
    window.location.hash = '#/bible';
    render(<App />);
    const input = screen.getByLabelText('Bible reference') as HTMLInputElement;
    fireEvent.change(input, { target: { value: 'Romans 8:28' } });
    await waitFor(() => {
      expect(usePreviewStore.getState().slides[0]?.reference).toBe('Romans 8:28');
    });
    act(() => {
      useLiveStore
        .getState()
        .presentSlides([createSlide('title', { title: 'Live stays' })], 'Live stays');
    });
    const liveKey = useLiveStore.getState().contentKey;
    act(() => {
      useBibleWorkspaceStore.getState().patch({ searchQuery: 'grace', pickerTestament: 'new' });
      window.location.hash = '#/announcements';
      window.dispatchEvent(new HashChangeEvent('hashchange'));
    });
    await waitFor(() => {
      expect(usePreviewStore.getState().feature).not.toBe('bible');
    });
    expect(useLiveStore.getState().contentKey).toBe(liveKey);
    act(() => {
      window.location.hash = '#/bible';
      window.dispatchEvent(new HashChangeEvent('hashchange'));
    });
    await waitFor(() => {
      expect(usePreviewStore.getState().slides[0]?.reference).toBe('Romans 8:28');
    });
    const restoredInput = screen.getByLabelText('Bible reference') as HTMLInputElement;
    expect(restoredInput.value).toBe('Romans 8:28');
    expect(useBibleWorkspaceStore.getState().searchQuery).toBe('grace');
    expect(useLiveStore.getState().sourceTitle).toBe('Live stays');
    globalThis.fetch = originalFetch;
  });

  it('supports dual translation comparison matched by reference with a missing-verse notice', async () => {
    const originalFetch = mockTranslationFetch();
    await useBibleStore.getState().init();
    await useBibleStore.getState().setSecondaryTranslationId('web');
    act(() => {
      useAppStore.getState().updateBibleSettings({
        secondaryEnabled: true,
        secondaryTranslationId: 'web',
        linesPerPage: 1,
      });
    });
    window.location.hash = '#/bible';
    render(<App />);
    const input = screen.getByLabelText('Bible reference') as HTMLInputElement;
    fireEvent.change(input, { target: { value: 'John 3:16' } });
    await waitFor(() => {
      expect(document.querySelector('.ref-bible-dual-text')?.textContent).toMatch(
        /only born Son|only Son|begotten/,
      );
    });
    const slide = usePreviewStore.getState().slides[0];
    expect(slide.bible?.dual?.translationAbbreviation).toBe('WEB');
    expect(slide.bible?.dual?.translationId).toBe('web');
    expect(slide.bible?.dual?.verses[0]).toMatchObject({ chapter: 3, verse: 16 });
    expect(slide.bible?.translationId).toBe('kjv');
    globalThis.fetch = originalFetch;
  });

  it('edits Bible quick actions without changing Live', async () => {
    const originalFetch = mockTranslationFetch();
    await useBibleStore.getState().init();
    window.location.hash = '#/bible';
    render(<App />);
    act(() => {
      useLiveStore.getState().presentSlides([createSlide('title', { title: 'On air' })], 'On air');
    });
    const liveKey = useLiveStore.getState().contentKey;
    fireEvent.click(screen.getByRole('button', { name: 'Quick actions' }));
    const panel = screen.getByRole('region', { name: 'Bible quick actions' });
    fireEvent.click(within(panel).getByRole('tab', { name: 'Lower Third' }));
    expect(useAppStore.getState().data.settings.bible.mode).toBe('lower-third');
    fireEvent.click(within(panel).getByLabelText('Book name'));
    expect(useAppStore.getState().data.settings.featureStyles.bible.bibleShowBookName).toBe(false);
    // Live snapshot untouched.
    expect(useLiveStore.getState().contentKey).toBe(liveKey);
    expect(useLiveStore.getState().liveState.slide?.title).toBe('On air');
    globalThis.fetch = originalFetch;
  });
});

describe('OBS Preview and Live separation', () => {
  it('publishes to an independent preview channel and never modifies Live', () => {
    const settings = defaultSettings();
    const previewSlides = [
      createSlide('scripture', { reference: 'John 3:16', body: 'For God so loved the world.' }),
    ];
    act(() => {
      usePreviewStore.getState().setPreview({
        slides: previewSlides,
        title: 'John 3:16',
        feature: 'bible',
      });
    });
    act(() => {
      useLiveStore
        .getState()
        .presentSlides([createSlide('title', { title: 'Live slide' })], 'Live');
    });
    const liveBefore = useLiveStore.getState().liveState;
    const revBefore = liveBefore.revision;

    // Publish preview to the independent channel.
    act(() => {
      const preview = usePreviewStore.getState();
      const state = buildPreviewPresentation(
        preview,
        useAppStore.getState().data.settings,
        useAppStore.getState().data.media,
        null,
      );
      usePreviewChannelStore.getState().publish(state);
    });
    expect(usePreviewChannelStore.getState().active).toBe(true);
    expect(usePreviewChannelStore.getState().state.slide?.reference).toBe('John 3:16');
    // Live is untouched (same revision and content).
    expect(useLiveStore.getState().liveState.revision).toBe(revBefore);
    expect(useLiveStore.getState().liveState.slide?.title).toBe('Live slide');

    // Clearing Preview/channel never clears Live.
    act(() => {
      usePreviewStore.getState().clearPreview();
      usePreviewChannelStore.getState().clear();
    });
    expect(usePreviewChannelStore.getState().active).toBe(false);
    expect(useLiveStore.getState().liveState.slide?.title).toBe('Live slide');
    expect(useLiveStore.getState().mode).toBe('live');
    void settings;
  });

  it('preview updates and clearing never replace OBS Program (Live)', () => {
    act(() => {
      useLiveStore
        .getState()
        .presentSlides([createSlide('title', { title: 'Old live' })], 'Old live');
      usePreviewStore.getState().setPreview({
        slides: [
          createSlide('scripture', {
            reference: 'John 3:16',
            body: 'For God so loved the world.',
          }),
        ],
        title: 'John 3:16',
        feature: 'bible',
      });
    });
    expect(useLiveStore.getState().liveState.slide?.title).toBe('Old live');
    act(() => {
      syncPreviewToChannel({ force: true });
    });
    // Preview is published on its own channel while Live/Program stays untouched.
    expect(usePreviewChannelStore.getState().state.slide?.reference).toBe('John 3:16');
    expect(useLiveStore.getState().queue).toHaveLength(1);
    expect(useLiveStore.getState().liveState.slide?.title).toBe('Old live');
    expect(useLiveStore.getState().mode).toBe('live');

    act(() => {
      usePreviewStore.getState().clearPreview();
      syncPreviewToChannel();
    });
    expect(usePreviewChannelStore.getState().active).toBe(false);
    expect(useLiveStore.getState().liveState.slide?.title).toBe('Old live');
    expect(useLiveStore.getState().mode).toBe('live');
  });

  it('renders Bible lower third in Lower Third mode with configurable layout and readable wrapping', () => {
    const settings = defaultSettings();
    const slides = snapshotSlidesForLive(
      [createSlide('scripture', { reference: 'John 3:16', body: 'For God so loved the world.' })],
      settings.featureStyles,
    );
    const lower = {
      ...settings.bible.lowerThird,
      width: 70,
      anchor: 'top' as const,
      align: 'center' as const,
      radius: 22,
      scriptureFontSize: 52,
      referenceFontSize: 28,
    };
    const state = buildPreviewPresentation(
      {
        slides,
        index: 0,
        title: 'John 3:16',
        feature: 'bible',
        format: 'lower-third',
        contentKey: 'k1',
        bibleLowerThird: lower,
      },
      { ...settings, bible: { ...settings.bible, lowerThird: lower } },
      [],
      null,
    );
    const { container } = render(<PresentationStage state={state} variant="preview" />);
    const panel = container.querySelector('.bible-lt-panel') as HTMLElement;
    expect(panel).toBeTruthy();
    expect(container.querySelector('.bible-lower-third.bible-lt-anchor-top')).toBeTruthy();
    expect(container.querySelector('.bible-lt-align-center')).toBeTruthy();
    expect(panel.style.getPropertyValue('--blt-width')).toContain('0.7');
    expect(panel.style.getPropertyValue('--blt-scripture-size')).toContain('0.04815');
    expect(panel.style.getPropertyValue('--blt-reference-size')).toContain('0.02593');
    expect(container.querySelector('.bible-lt-scripture')?.textContent).toBe(
      'For God so loved the world.',
    );
    expect(container.querySelector('.bible-lt-reference')?.textContent).toBe('John 3:16');
    // Lower third mode does not render the fullscreen slide behind the overlay.
    expect(container.querySelector('.slide.feature-bible')).toBeNull();
    expect(container.querySelector('.stage-canvas')?.getAttribute('data-presentation')).toBe(
      'lower-third',
    );
  });

  it('keeps the current Notes lower-third-over-slide behaviour intact', () => {
    const settings = defaultSettings();
    const state = buildPreviewPresentation(
      {
        slides: [createSlide('content', { title: 'Note', body: 'Text' })],
        index: 0,
        title: 'Notes',
        feature: 'notes',
        format: 'lower-third',
        contentKey: 'n1',
      },
      settings,
      [],
      {
        ...useLiveStore.getState().liveState,
        mode: 'live',
        slide: createSlide('title', { title: 'Behind' }),
      },
    );
    const { container } = render(<PresentationStage state={state} variant="preview" />);
    expect(container.querySelector('.note-lower-third')).toBeTruthy();
    expect(container.querySelector('.slide')).toBeTruthy();
  });

  it('renders Bible lower third via the shared LowerThird component and preserves dual identities', () => {
    const settings = defaultSettings();
    const slide = snapshotSlidesForLive(
      [
        createSlide('scripture', {
          reference: 'John 3:16',
          body: 'For God so loved the world.',
          bible: {
            bookId: 'john',
            bookName: 'John',
            chapter: 3,
            chapterEnd: 3,
            verses: [{ chapter: 3, verse: 16, text: 'For God so loved the world.' }],
            startVerse: 16,
            verseCount: 1,
            rawText: 'For God so loved the world.',
            renderedText: 'For God so loved the world.',
            reference: 'John 3:16',
            translationId: 'kjv',
            translationAbbreviation: 'KJV',
            translationName: 'King James Version',
            translationLabel: 'KJV · King James Version',
            dual: {
              translationId: 'web',
              translationAbbreviation: 'WEB',
              translationName: 'World English Bible',
              translationLabel: 'WEB · World English Bible',
              verses: [{ chapter: 3, verse: 16, text: 'For God loved the world so much.' }],
              missing: [],
              notice: null,
            },
          },
        }),
      ],
      settings.featureStyles,
    );
    const { container } = render(
      <LowerThird
        lowerThird={{
          visible: true,
          kind: 'bible',
          name: 'John 3:16',
          title: '',
          description: '',
          options: settings.lowerThird,
          appearance: settings.theme.lowerThird,
          bible: {
            slide: slide[0],
            settings: settings.bible.lowerThird,
            pageIndex: 0,
            pageTotal: 1,
          },
        }}
      />,
    );
    expect(container.querySelector('.bible-lower-third')).toBeTruthy();
    expect(container.querySelector('.bible-lt-dual-label')?.textContent).toBe(
      'WEB · World English Bible',
    );
    expect(container.querySelector('.bible-lt-dual-text')?.textContent).toContain(
      'For God loved the world so much.',
    );
  });

  it('shows a missing-verse notice in dual fullscreen comparison', () => {
    const slide = snapshotSlidesForLive(
      [
        {
          ...createSlide('scripture', {
            reference: 'John 3:16',
            body: 'For God so loved the world.',
            bible: {
              bookId: 'john',
              bookName: 'John',
              chapter: 3,
              chapterEnd: 3,
              verses: [{ chapter: 3, verse: 16, text: 'For God so loved the world.' }],
              startVerse: 16,
              verseCount: 1,
              rawText: 'For God so loved the world.',
              renderedText: 'For God so loved the world.',
              reference: 'John 3:16',
              translationId: 'kjv',
              translationAbbreviation: 'KJV',
              translationName: 'King James Version',
              translationLabel: 'KJV · King James Version',
              dual: {
                translationId: 'sec',
                translationAbbreviation: 'SEC',
                translationName: 'Secondary',
                translationLabel: 'SEC · Secondary',
                verses: [],
                missing: [{ chapter: 3, verse: 16 }],
                notice: 'This verse is not available in SEC.',
              },
            },
          }),
          feature: 'bible',
        },
      ],
      defaultSettings().featureStyles,
    );
    const { container } = render(
      <SlideRenderer slide={slide[0]} theme={makeTheme()} mediaTypes={{}} />,
    );
    expect(container.querySelector('.ref-bible-dual-missing')?.textContent).toBe(
      'This verse is not available in SEC.',
    );
    expect(container.querySelector('.ref-bible-dual-text')).toBeNull();
  });
});
