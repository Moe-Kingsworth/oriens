import { beforeEach, describe, expect, it } from 'vitest';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { App } from '../src/App';
import { SlideRenderer } from '../src/components/presentation/SlideRenderer';
import { PresentationStage } from '../src/components/presentation/PresentationStage';
import { defaultSettings, makeTheme } from '../src/lib/defaults';
import { makeFeatureStyle } from '../src/lib/features';
import {
  announcementsToFeatureSlides,
  biblePassageToFeatureSlides,
  hymnToFeatureSlides,
  notesToFullscreenSlides,
  prayerToSlide,
  prayersToSlides,
  snapshotSlidesForLive,
} from '../src/lib/slides/features';
import { useAppStore } from '../src/store/appStore';
import { useBibleStore } from '../src/store/bibleStore';
import { useLiveStore } from '../src/store/liveStore';
import { buildPreviewPresentation, usePreviewStore } from '../src/store/previewStore';
import { useAudienceOutputStore } from '../src/store/audienceOutputStore';
import { projectSelected } from '../src/lib/live/previewBridge';
import { syncPreviewOutput } from '../src/lib/live/previewBridge';
import { lfcCounterText, lfcTemplateRoot, resetAppStore, resetLiveStore } from './helpers';
import type { Announcement, Hymn, Note, Prayer } from '../src/types';

const announcement: Announcement = {
  id: 'ann-1',
  title: 'Thanksgiving <em>Service</em>',
  description: 'Join us next Sunday at 9 AM for our thanksgiving service.',
  label: 'This Week',
  subtitle: 'All are welcome',
  slideType: 'content',
  bgVariant: 2,
  items: [
    { label: 'Date', description: 'Sunday · 9:00 AM' },
    { label: 'Venue', description: 'Main Auditorium' },
  ],
  date: '',
  expiryDate: '',
  urgent: false,
  createdAt: '',
  updatedAt: '',
};

const hymn: Hymn = {
  id: 'hymn-1',
  title: 'Amazing Grace',
  author: 'John Newton',
  composer: 'New Britain',
  verses: ['Verse one line', 'Verse two line'],
  refrain: 'Refrain line',
  tags: [],
  collection: '',
  createdAt: '',
  updatedAt: '',
};

const prayer = (id: string, title: string): Prayer => ({
  id,
  title,
  text: 'Father, we pray for Your church.',
  reference: 'Ephesians 4:1-3',
  scriptureText: 'Walk worthy of the vocation wherewith ye are called.',
  createdAt: '',
  updatedAt: '',
});

const note = (id: string, heading: string): Note => ({
  id,
  heading,
  text: 'But without faith it is impossible to please him.',
  createdAt: '',
  updatedAt: '',
});

beforeEach(async () => {
  window.location.hash = '#/';
  await resetAppStore();
  resetLiveStore();
  document.documentElement.dataset.uiTheme = 'dark';
});

describe('reference presentation renderers', () => {
  it('renders the announcement bulletin slide from the original HTML template', () => {
    const settings = defaultSettings();
    const slides = snapshotSlidesForLive(
      announcementsToFeatureSlides([announcement]),
      settings.featureStyles,
    );
    const { container, rerender } = render(
      <SlideRenderer
        slide={slides[0]}
        theme={makeTheme()}
        mediaTypes={{}}
        deckTotal={slides.length}
      />,
    );
    const root = container.querySelector('.slide.feature-announcements') as HTMLElement;
    expect(root).toBeTruthy();
    expect(root.className).toContain('show-slide-number');
    expect(root.className).toContain('slide-bg-b2');
    expect(root.getAttribute('data-n')).toBe('01');
    expect(root.style.getPropertyValue('--num-size')).toBe('22cqw');
    expect(root.style.getPropertyValue('--num-outline')).toBe('rgba(255, 255, 255, 0.13)');
    expect(root.style.getPropertyValue('--num-outline-width')).toBe('2px');
    const template = lfcTemplateRoot(container)!;
    expect(template).toBeTruthy();
    // Original reference markup and CSS are preserved inside the template.
    expect(template.querySelector('.sd.ct.on')).toBeTruthy();
    expect(template.querySelector('.lbl')?.textContent).toBe('This Week');
    expect(template.querySelector('h2')?.textContent).toBe('Thanksgiving Service');
    expect(template.querySelector('h2 em')?.textContent).toBe('Service');
    expect(template.querySelectorAll('.it2')).toHaveLength(2);
    const bodyLines = [...template.querySelectorAll('.bd')].map((el) => el.textContent);
    expect(bodyLines[0]).toContain('Join us next Sunday');
    expect(bodyLines.at(-1)).toBe('All are welcome');
    expect(template.querySelector('.sd')?.getAttribute('data-n')).toBe('01');
    expect(lfcCounterText(container)).toBe('1 / 1');
    expect(template.querySelector('style')?.textContent).toContain('.sd.ct');

    rerender(
      <SlideRenderer
        slide={{ ...slides[0], id: 'second', slideNumber: '02' }}
        theme={makeTheme()}
        mediaTypes={{}}
        deckTotal={2}
      />,
    );
    expect(container.querySelector('.slide')?.getAttribute('data-n')).toBe('02');
  });

  it('renders hymns in the reference order and structure from the original HTML template', () => {
    const slides = snapshotSlidesForLive(
      hymnToFeatureSlides(hymn, { hymnNumber: 1 }),
      defaultSettings().featureStyles,
    );
    expect(slides.map((s) => s.hymn?.frame)).toEqual(['title', 'verse', 'refrain', 'verse']);
    expect(slides.map((s) => s.slideNumber)).toEqual(['01', '02', '03', '04']);

    const titleRender = render(
      <SlideRenderer
        slide={slides[0]}
        theme={makeTheme()}
        mediaTypes={{}}
        deckTotal={slides.length}
      />,
    );
    const title = lfcTemplateRoot(titleRender.container)!;
    expect(title.querySelector('.ttl')?.textContent).toBe('Amazing Grace');
    expect(title.querySelector('.lbl')?.textContent).toBe('Hymn 1');
    expect(title.querySelector('.auth')?.textContent).toContain('John Newton');
    expect(lfcCounterText(titleRender.container)).toBe('1 / 4');
    titleRender.unmount();

    const verse1 = render(
      <SlideRenderer
        slide={slides[1]}
        theme={makeTheme()}
        mediaTypes={{}}
        deckTotal={slides.length}
      />,
    );
    const verseOne = lfcTemplateRoot(verse1.container)!;
    expect(verseOne.querySelector('.tg2')?.textContent).toBe('Verse 1');
    expect(verseOne.querySelector('.ly')?.textContent).toBe('Verse one line');
    expect(verseOne.querySelector('.ft')).toBeNull();
    expect(lfcCounterText(verse1.container)).toBe('2 / 4');
    verse1.unmount();

    const refrain = render(
      <SlideRenderer
        slide={slides[2]}
        theme={makeTheme()}
        mediaTypes={{}}
        deckTotal={slides.length}
      />,
    );
    const refrainRoot = lfcTemplateRoot(refrain.container)!;
    expect(refrainRoot.querySelector('.tg2.rt')?.textContent).toBe('Refrain');
    expect(refrainRoot.querySelector('.ly.rfr')?.textContent).toBe('Refrain line');
    expect(lfcCounterText(refrain.container)).toBe('3 / 4');
    refrain.unmount();

    const verse2 = render(
      <SlideRenderer
        slide={slides[3]}
        theme={makeTheme()}
        mediaTypes={{}}
        deckTotal={slides.length}
      />,
    );
    const verseTwo = lfcTemplateRoot(verse2.container)!;
    expect(verseTwo.querySelector('.ft')?.textContent).toContain('Then sing the refrain');
    expect(verse2.container.querySelector('.slide')?.getAttribute('data-n')).toBe('04');
    expect(lfcCounterText(verse2.container)).toBe('4 / 4');
  });

  it('renders prayer and Bible slides with configurable reference appearance', () => {
    const styles = defaultSettings().featureStyles;
    const prayerSlide = snapshotSlidesForLive(
      [prayerToSlide(prayer('p1', 'For the Church'))],
      styles,
    )[0];
    const prayerRender = render(
      <SlideRenderer slide={prayerSlide} theme={makeTheme()} mediaTypes={{}} deckTotal={1} />,
    );
    const prayerRoot = lfcTemplateRoot(prayerRender.container)!;
    expect(prayerRoot.querySelector('.svl')?.textContent).toBe('For the Church');
    expect(prayerRoot.querySelector('.tg')?.textContent).toBe('Intercession 1');
    expect(prayerRoot.querySelector('.sp')?.textContent).toContain('Father, we pray');
    expect(prayerRoot.querySelector('.sc3 .rf')?.textContent).toBe('Ephesians 4:1-3');
    expect(prayerRoot.querySelector('.sc3 q')?.textContent).toContain('Walk worthy');
    const tag = prayerRoot.querySelector('.tg');
    const bodyText = prayerRoot.querySelector('.sp');
    expect(
      tag && bodyText && tag.compareDocumentPosition(bodyText) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(lfcCounterText(prayerRender.container)).toBe('1 / 1');
    prayerRender.unmount();

    const bibleSlides = biblePassageToFeatureSlides({
      reference: 'John 3:16',
      verses: [{ number: 16, text: 'For God so loved the world.' }],
      translationLabel: 'KJV',
    });
    const customStyle = makeFeatureStyle('bible', {
      referencePosition: 'bottom',
      referenceHighlightEnabled: true,
      referenceHighlightStyle: 'box',
      referenceFontSize: 28,
      referenceTextColor: '#ffd24a',
    });
    const bibleSlide = snapshotSlidesForLive(bibleSlides, {
      ...styles,
      bible: customStyle,
    })[0];
    const bibleRender = render(
      <SlideRenderer slide={bibleSlide} theme={makeTheme()} mediaTypes={{}} />,
    );
    const ref = bibleRender.container.querySelector('.feature-reference');
    expect(ref?.className).toContain('ref-hl-box');
    expect((ref as HTMLElement).style.fontSize).toBe('28px');
    expect((ref as HTMLElement).style.fontWeight).toBe('700');
    const bibleBody = bibleRender.container.querySelector('.ref-bible-body');
    expect(
      bibleBody && ref && bibleBody.compareDocumentPosition(ref) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(bibleRender.container.querySelector('.show-slide-number')).toBeNull();

    const topSlide = snapshotSlidesForLive(bibleSlides, {
      ...styles,
      bible: { ...customStyle, referencePosition: 'top', referenceHighlightStyle: 'pill' },
    })[0];
    bibleRender.rerender(<SlideRenderer slide={topSlide} theme={makeTheme()} mediaTypes={{}} />);
    const topRef = bibleRender.container.querySelector('.feature-reference');
    const topBody = bibleRender.container.querySelector('.ref-bible-body');
    expect(
      topRef &&
        topBody &&
        topRef.compareDocumentPosition(topBody) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(topRef?.className).toContain('ref-hl-pill');
  });

  it('keeps the exact reference outlined-number defaults and CSS values', () => {
    const settings = defaultSettings();
    const ann = settings.featureStyles.announcements;
    expect(ann.slideNumberEnabled).toBe(true);
    expect(ann.slideNumberTextColor).toBe('transparent');
    expect(ann.slideNumberOutlineColor).toBe('#ffffff');
    expect(ann.slideNumberOutlineOpacity).toBe(0.13);
    expect(ann.slideNumberLightOutlineColor).toBe('#78140a');
    expect(ann.slideNumberLightOutlineOpacity).toBe(0.14);
    expect(ann.slideNumberOutlineWidth).toBe(2);
    expect(ann.slideNumberSize).toBe(22);
    expect(ann.slideNumberRight).toBe(4);
    expect(ann.slideNumberBottom).toBe(-6);
    expect(settings.featureStyles.hymns.slideNumberEnabled).toBe(true);
    expect(settings.featureStyles.notes.slideNumberEnabled).toBe(true);
    expect(settings.featureStyles.bible.slideNumberEnabled).toBe(false);
    expect(settings.featureStyles.prayers.slideNumberEnabled).toBe(false);
    for (const style of Object.values(settings.featureStyles)) {
      expect(style.referenceFontWeight).toBe(700);
    }

    const css = readFileSync(path.resolve(process.cwd(), 'src/styles/stage.css'), 'utf8').replace(
      /\s+/g,
      ' ',
    );
    for (const needle of [
      '.show-slide-number::after',
      'content: attr(data-n)',
      'font: 400 var(--num-size, 22cqw) Anton',
      '-webkit-text-stroke: var(--num-outline-width, 2px) var(--num-outline, rgba(255, 255, 255, 0.13))',
      'right: var(--num-right, 4%)',
      'bottom: var(--num-bottom, -6%)',
      'var(--num-light-outline, rgba(120, 20, 10, 0.14))',
    ]) {
      expect(css).toContain(needle);
    }
  });
});

describe('preview and live separation', () => {
  it('publishes Preview to the shared Preview channel and never sends or switches Live', () => {
    const state = defaultSettings();
    const slides = prayersToSlides([prayer('p1', 'First'), prayer('p2', 'Second')]);
    act(() => {
      useAppStore
        .getState()
        .updateFeatureStyle('prayers', { textColor: state.featureStyles.prayers.textColor });
    });
    const preview = usePreviewStore.getState();
    act(() => preview.setPreview({ slides, title: 'Prayers', feature: 'prayers' }));
    expect(useLiveStore.getState().queue).toHaveLength(0);
    expect(useLiveStore.getState().mode).toBe('hidden');

    act(() => usePreviewStore.getState().next());
    expect(usePreviewStore.getState().index).toBe(1);
    expect(useLiveStore.getState().queue).toHaveLength(0);

    // Before Project, the selection remains internal preview only.
    expect(useAudienceOutputStore.getState().publishedState).toBeNull();
    const previewBeforeProject = buildPreviewPresentation(
      usePreviewStore.getState(),
      useAppStore.getState().data.settings,
      useAppStore.getState().data.media,
      useLiveStore.getState().liveState,
    );
    expect(previewBeforeProject.slide?.title).toBe('Second');
    expect(previewBeforeProject.slide?.featureStyle?.textColor).toBe(
      state.featureStyles.prayers.textColor,
    );
    act(() => {
      projectSelected();
    });
    const published = useAudienceOutputStore.getState().publishedState!;
    expect(useAudienceOutputStore.getState().projectionActive).toBe(true);
    expect(published.slide?.title).toBe('Second');
    expect(published.slide?.featureStyle?.textColor).toBe(state.featureStyles.prayers.textColor);
    // Rendering Preview through the shared Preview channel never touches Live.
    expect(useLiveStore.getState().queue).toHaveLength(0);
    expect(useLiveStore.getState().mode).toBe('hidden');
    expect(usePreviewStore.getState().slides).toHaveLength(2);

    // Editing settings refreshes the projected audience output while projection is active.
    act(() => {
      useAppStore.getState().updateFeatureStyle('prayers', { textColor: '#ff0000' });
      syncPreviewOutput();
    });
    expect(useLiveStore.getState().queue).toHaveLength(0);
    const previewState = buildPreviewPresentation(
      usePreviewStore.getState(),
      useAppStore.getState().data.settings,
      useAppStore.getState().data.media,
      useLiveStore.getState().liveState,
    );
    expect(previewState.slide?.featureStyle?.textColor).toBe('#ff0000');
    expect(useAudienceOutputStore.getState().publishedState?.slide?.featureStyle?.textColor).toBe(
      '#ff0000',
    );

    // Clearing Preview leaves Live untouched; clearing Live leaves Preview untouched.
    act(() => {
      usePreviewStore.getState().clearPreview();
      syncPreviewOutput();
    });
    expect(usePreviewStore.getState().slides).toHaveLength(0);
    expect(useLiveStore.getState().queue).toHaveLength(0);

    act(() => {
      usePreviewStore.getState().setPreview({ slides, title: 'Prayers', feature: 'prayers' });
      useLiveStore.getState().presentSlides(slides, 'On air');
      useLiveStore.getState().stop();
      useLiveStore.getState().clearLowerThird();
    });
    expect(usePreviewStore.getState().slides).toHaveLength(2);
    expect(useLiveStore.getState().queue).toHaveLength(0);
    expect(useLiveStore.getState().mode).toBe('hidden');
  });

  it('shows Notes as lower thirds by default and supports fullscreen switching and outlined numbers', () => {
    const notes = [note('n1', 'Faith pleases God'), note('n2', 'Trust the Lord')];
    const slides = notesToFullscreenSlides(notes);
    act(() => {
      usePreviewStore.getState().setPreview({
        slides,
        title: 'Notes',
        feature: 'notes',
        format: 'lower-third',
      });
    });
    const settings = useAppStore.getState().data.settings;
    const media = useAppStore.getState().data.media;
    const live = useLiveStore.getState().liveState;
    const firstState = buildPreviewPresentation(usePreviewStore.getState(), settings, media, live);
    const { container, rerender } = render(
      <PresentationStage state={firstState} variant="preview" />,
    );
    const panel = container.querySelector('.note-lt-panel.show-slide-number') as HTMLElement;
    expect(panel).toBeTruthy();
    expect(panel.getAttribute('data-n')).toBe('01');
    expect(container.querySelector('.note-lt-heading')?.textContent).toBe('Faith pleases God');

    act(() => usePreviewStore.getState().next());
    const secondState = buildPreviewPresentation(usePreviewStore.getState(), settings, media, live);
    rerender(<PresentationStage state={secondState} variant="preview" />);
    expect(
      container.querySelector('.note-lt-panel.show-slide-number')?.getAttribute('data-n'),
    ).toBe('02');
    expect(container.querySelector('.note-lt-heading')?.textContent).toBe('Trust the Lord');

    const noteChannel = secondState;
    expect(noteChannel.lowerThird.kind).toBe('note');
    expect(noteChannel.lowerThird.noteSlideNumber).toBe('02');
    expect(noteChannel.lowerThird.noteStyle?.fontSize).toBe(settings.featureStyles.notes.fontSize);
    expect(useLiveStore.getState().lowerThird.visible).toBe(false);
    expect(useLiveStore.getState().queue).toHaveLength(0);

    act(() => usePreviewStore.getState().setFormat('fullscreen'));
    const fullState = buildPreviewPresentation(
      usePreviewStore.getState(),
      settings,
      media,
      useLiveStore.getState().liveState,
    );
    rerender(<PresentationStage state={fullState} variant="preview" />);
    expect(container.querySelector('.slide.feature-notes.show-slide-number')).toBeTruthy();
    expect(container.querySelector('.slide.feature-notes')?.getAttribute('data-n')).toBe('02');

    expect(fullState.slide?.feature).toBe('notes');
    expect(fullState.slide?.slideNumber).toBe('02');
    expect(useLiveStore.getState().queue).toHaveLength(0);
    expect(useLiveStore.getState().mode).toBe('hidden');
  });
});

describe('production browser workflows', () => {
  it('creates, edits, reorders and previews announcements through the UI', async () => {
    window.location.hash = '#/announcements';
    render(<App />);
    fireEvent.click(screen.getAllByRole('button', { name: 'New announcement' })[0]);
    expect(useAppStore.getState().data.announcements).toHaveLength(1);
    expect(usePreviewStore.getState().feature).toBe('announcements');
    expect(usePreviewStore.getState().slides).toHaveLength(1);

    const titleInput = await screen.findByLabelText(/^Title/);
    fireEvent.change(titleInput, { target: { value: 'Thanksgiving <em>Service</em>' } });
    await waitFor(() => {
      expect(usePreviewStore.getState().slides[0]?.title).toBe('Thanksgiving <em>Service</em>');
    });

    act(() => {
      useAppStore.getState().addAnnouncement({
        title: 'Second notice',
        description: 'Youth vigil Friday.',
        date: '',
      });
    });
    expect(useAppStore.getState().data.announcements.map((a) => a.title)).toEqual([
      'Thanksgiving <em>Service</em>',
      'Second notice',
    ]);

    const firstCheckbox = screen.getByRole('checkbox', {
      name: /Select slide 1: Thanksgiving/,
    });
    fireEvent.click(firstCheckbox);
    fireEvent.click(screen.getByRole('button', { name: /Send 1 selected to Preview/i }));
    expect(usePreviewStore.getState().slides).toHaveLength(1);
    expect(usePreviewStore.getState().slides[0].title).toBe('Thanksgiving <em>Service</em>');

    // Reorder slides using the list arrows.
    fireEvent.click(screen.getByRole('button', { name: /Move Thanksgiving.* down/i }));
    expect(useAppStore.getState().data.announcements.map((a) => a.title)).toEqual([
      'Second notice',
      'Thanksgiving <em>Service</em>',
    ]);
  });

  it('searches hymns, selects one, and builds slides in reference order', async () => {
    window.location.hash = '#/hymns';
    render(<App />);
    const searchInput = screen.getByLabelText('Search hymns');
    expect(document.activeElement).toBe(searchInput);
    fireEvent.change(searchInput, { target: { value: 'Blessed Assurance' } });
    fireEvent.click(document.querySelector('.hymn-result-main') as HTMLElement);

    const preview = usePreviewStore.getState();
    expect(preview.feature).toBe('hymns');
    expect(preview.slides.map((s) => s.hymn?.frame)).toEqual([
      'title',
      'verse',
      'refrain',
      'verse',
      'verse',
    ]);
    expect(preview.slides[0].title).toBe('Blessed Assurance');
    expect(
      Array.from(document.querySelectorAll('.slide-preview-check')).map((el) => el.textContent),
    ).toEqual(['01Title', '02Verse 1', '03Refrain', '04Verse 2', '05Verse 3']);
  });

  it('provides Bible reference autocomplete and keyboard progression into Preview', async () => {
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
    await useBibleStore.getState().init();
    window.location.hash = '#/bible';
    render(<App />);
    const input = screen.getByLabelText('Bible reference') as HTMLInputElement;
    expect(input.value).toBe('John 3:16');
    await waitFor(() => {
      expect(usePreviewStore.getState().slides[0]?.body).toContain('For God so loved');
    });

    fireEvent.focus(input);
    fireEvent.change(input, { target: { value: 'Mat' } });
    const suggestions = screen.getByRole('listbox', { name: 'Matching Bible books' });
    expect(within(suggestions).getByText('Matthew')).toBeInTheDocument();
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(input.value.startsWith('Matthew')).toBe(true);

    fireEvent.change(input, { target: { value: 'Matthew 5:3-4' } });
    expect(usePreviewStore.getState().slides[0]?.reference).toBe('Matthew 5:3-4');
    expect(usePreviewStore.getState().feature).toBe('bible');
    globalThis.fetch = originalFetch;
  });

  it('edits notes as lower thirds and publishes them to OBS Preview without touching Live', async () => {
    window.location.hash = '#/notes';
    render(<App />);
    fireEvent.click(screen.getAllByRole('button', { name: 'New note' })[0]);
    fireEvent.change(screen.getByPlaceholderText('e.g. Faith pleases God'), {
      target: { value: 'Faith pleases God' },
    });
    fireEvent.change(screen.getByPlaceholderText('Write the note to display as a lower third.'), {
      target: { value: 'Trust God today.' },
    });
    await waitFor(() => {
      expect(usePreviewStore.getState().slides[0]?.title).toBe('Faith pleases God');
    });
    expect(useLiveStore.getState().lowerThird.visible).toBe(false);
    expect(
      buildPreviewPresentation(
        usePreviewStore.getState(),
        useAppStore.getState().data.settings,
        [],
        null,
      ).lowerThird.kind,
    ).toBe('note');
    expect(
      buildPreviewPresentation(
        usePreviewStore.getState(),
        useAppStore.getState().data.settings,
        [],
        null,
      ).lowerThird.noteHeading,
    ).toBe('Faith pleases God');
    expect(screen.queryByRole('button', { name: /Send to Live/i })).toBeNull();

    fireEvent.keyDown(document.body, { key: 'Enter' });
    expect(
      buildPreviewPresentation(
        usePreviewStore.getState(),
        useAppStore.getState().data.settings,
        [],
        null,
      ).lowerThird.kind,
    ).toBe('note');
    expect(
      buildPreviewPresentation(
        usePreviewStore.getState(),
        useAppStore.getState().data.settings,
        [],
        null,
      ).lowerThird.noteHeading,
    ).toBe('Faith pleases God');
    expect(usePreviewStore.getState().slides).toHaveLength(1);
    expect(useLiveStore.getState().lowerThird.visible).toBe(false);
    expect(useLiveStore.getState().queue).toHaveLength(0);

    fireEvent.click(screen.getByRole('button', { name: 'Clear preview' }));
    expect(usePreviewStore.getState().slides).toHaveLength(0);
    // Clearing the internal preview never clears the published audience output.
    expect(useAudienceOutputStore.getState().publishedState?.lowerThird.kind).toBe('note');
    expect(useLiveStore.getState().lowerThird.visible).toBe(false);
    expect(screen.queryByRole('button', { name: 'Clear live' })).toBeNull();
    expect(useLiveStore.getState().lowerThird.visible).toBe(false);
    expect(useLiveStore.getState().queue).toHaveLength(0);
  });

  it('keeps feature settings independent, persists presets and switches Light Mode', async () => {
    window.location.hash = '#/settings';
    render(<App />);
    expect(screen.getByText('Interface theme')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Light Mode/i }));
    expect(useAppStore.getState().data.settings.uiTheme).toBe('light');
    await waitFor(() => {
      expect(document.documentElement.dataset.uiTheme).toBe('light');
    });

    const nav = document.querySelector('.settings-nav') as HTMLElement;
    fireEvent.click(within(nav).getByRole('tab', { name: 'Feature appearance' }));
    fireEvent.click(screen.getByRole('tab', { name: 'Bible' }));
    expect(screen.getByText('Scripture reference appearance')).toBeInTheDocument();
    expect(screen.getByText('Bold · 700')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('radio', { name: /Outlined box/i }));
    expect(useAppStore.getState().data.settings.featureStyles.bible.referenceHighlightStyle).toBe(
      'box',
    );
    expect(useAppStore.getState().data.settings.featureStyles.prayers.referenceHighlightStyle).toBe(
      'bar',
    );

    const animationSelect = screen.getByLabelText('Animation') as HTMLSelectElement;
    fireEvent.change(animationSelect, { target: { value: 'zoom-in' } });
    expect(useAppStore.getState().data.settings.featureStyles.announcements.animation.type).toBe(
      'zoom-in',
    );
    expect(useAppStore.getState().data.settings.featureStyles.hymns.animation.type).toBe('fade');

    fireEvent.click(within(nav).getByRole('tab', { name: 'Presentation & presets' }));
    fireEvent.change(screen.getByLabelText('New preset name'), {
      target: { value: 'Test Service' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Save current settings as preset' }));
    const preset = useAppStore
      .getState()
      .data.settings.presets.find((p) => p.name === 'Test Service');
    expect(preset).toBeTruthy();
    expect(preset?.featureStyles.bible.referenceHighlightStyle).toBe('box');
    expect(preset?.featureStyles.announcements.animation.type).toBe('zoom-in');

    let copyName: string | undefined;
    act(() => {
      useAppStore.getState().renameStylePreset(preset!.id, 'Renamed Service');
      const copy = useAppStore.getState().duplicateStylePreset(preset!.id);
      copyName = copy?.name;
      useAppStore.getState().deleteStylePreset(preset!.id);
    });
    expect(copyName).toContain('Renamed Service copy');
    expect(useAppStore.getState().data.settings.presets.some((p) => p.id === preset!.id)).toBe(
      false,
    );
  });

  it('clears the previous feature preview when switching features but leaves Live intact', async () => {
    window.location.hash = '#/bible';
    const { rerender } = render(<App />);
    act(() => {
      useLiveStore.getState().presentSlides([prayerToSlide(prayer('live', 'Live prayer'))], 'Live');
      usePreviewStore.getState().setPreview({
        slides: [prayerToSlide(prayer('p1', 'Preview prayer'))],
        title: 'Preview',
        feature: 'prayers',
      });
    });
    expect(usePreviewStore.getState().feature).toBe('prayers');
    expect(useLiveStore.getState().queue).toHaveLength(1);

    act(() => {
      window.location.hash = '#/announcements';
      window.dispatchEvent(new HashChangeEvent('hashchange'));
    });
    rerender(<App />);
    await waitFor(() => {
      expect(usePreviewStore.getState().slides).toHaveLength(0);
    });
    expect(useLiveStore.getState().queue).toHaveLength(1);
    expect(useLiveStore.getState().mode).toBe('live');
  });
});
