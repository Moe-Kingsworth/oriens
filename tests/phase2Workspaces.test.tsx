import { beforeEach, describe, expect, it } from 'vitest';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { App } from '../src/App';
import { PresentationStage } from '../src/components/presentation/PresentationStage';
import {
  announcementToFeatureSlides,
  choirLyricsToSlides,
  hymnToFeatureSlides,
  noteToFullscreenSlide,
  prayerToFeatureSlides,
} from '../src/lib/slides/features';
import { buildPreviewPresentation, usePreviewStore } from '../src/store/previewStore';
import { useAudienceOutputStore } from '../src/store/audienceOutputStore';
import { useLiveStore } from '../src/store/liveStore';
import { useObsStore } from '../src/store/obsStore';
import { useAppStore } from '../src/store/appStore';
import { syncPreviewOutput } from '../src/lib/live/previewBridge';
import { defaultNoteSectionStyles, makeFeatureStyle } from '../src/lib/features';
import { createSlide } from '../src/lib/slides/generate';
import { resetAppStore, resetLiveStore } from './helpers';

function seedProgram() {
  act(() => {
    useLiveStore
      .getState()
      .presentSlides(
        [
          createSlide('title', { title: 'Program One' }),
          createSlide('title', { title: 'Program Two' }),
        ],
        'Program Deck',
      );
    useLiveStore.getState().showLowerThird({
      name: 'Program Speaker',
      title: 'Host',
      description: '',
    });
  });
  const s = useLiveStore.getState();
  return {
    mode: s.mode,
    index: s.index,
    queue: s.queue.length,
    sourceTitle: s.sourceTitle,
    lowerThirdVisible: s.lowerThird.visible,
  };
}

function expectProgramUnchanged(before: ReturnType<typeof seedProgram>) {
  const s = useLiveStore.getState();
  expect(s.mode).toBe(before.mode);
  expect(s.index).toBe(before.index);
  expect(s.queue).toHaveLength(before.queue);
  expect(s.sourceTitle).toBe(before.sourceTitle);
  expect(s.lowerThird.visible).toBe(before.lowerThirdVisible);
}

beforeEach(async () => {
  window.location.hash = '#/';
  await resetAppStore();
  resetLiveStore();
  useObsStore.setState({
    status: 'disconnected',
    error: null,
    sceneName: null,
    obsVersion: null,
    studioModeEnabled: null,
    previewSceneName: null,
    outputSourceFound: false,
    outputSourceNames: [],
    lastMessage: null,
  });
  document.documentElement.dataset.uiTheme = 'dark';
});

describe('Phase 2 Notes workspace', () => {
  it('exposes exactly Heading, Notes and Scriptural References sections with independent styles', () => {
    const title = noteToFullscreenSlide(
      {
        id: 'n1',
        heading: 'Faith pleases God',
        text: 'But without faith it is impossible to please him.',
        references: ['Hebrews 11:6', 'Romans 10:17'],
        createdAt: '',
        updatedAt: '',
      },
      0,
      1,
    );
    expect(title.title).toBe('Faith pleases God');
    expect(title.body).toContain('without faith');
    expect(title.references).toEqual(['Hebrews 11:6', 'Romans 10:17']);

    const settings = useAppStore.getState().data.settings;
    const notesStyle = makeFeatureStyle('notes', {
      noteSections: {
        ...defaultNoteSectionStyles(),
        heading: { ...defaultNoteSectionStyles().heading, fontSize: 96, textColor: '#ff0000' },
        notes: { ...defaultNoteSectionStyles().notes, fontSize: 40, textColor: '#00ff00' },
        references: {
          ...defaultNoteSectionStyles().references,
          fontSize: 28,
          textColor: '#0000ff',
        },
      },
    });
    const state = buildPreviewPresentation(
      {
        slides: [title],
        index: 0,
        title: 'Notes',
        feature: 'notes',
        format: 'fullscreen',
        contentKey: 'note-style',
      },
      { ...settings, featureStyles: { ...settings.featureStyles, notes: notesStyle } },
      [],
      null,
    );
    const { container } = render(<PresentationStage state={state} variant="preview" />);
    const heading = container.querySelector('.ref-note-heading') as HTMLElement;
    const notes = container.querySelector('.ref-note-text') as HTMLElement;
    const refs = container.querySelector('.ref-note-references') as HTMLElement;
    expect(heading.style.fontSize).toBe('96px');
    expect(heading.style.color).toBe('rgb(255, 0, 0)');
    expect(notes.style.fontSize).toBe('40px');
    expect(notes.style.color).toBe('rgb(0, 255, 0)');
    expect(refs.style.fontSize).toBe('28px');
    expect(refs.style.color).toBe('rgb(0, 0, 255)');
    expect(refs.textContent).toContain('Hebrews 11:6');
    expect(refs.textContent).toContain('Romans 10:17');
  });

  it('validates notes through the UI, prepares OBS Preview only and preserves Sermons data', async () => {
    const program = seedProgram();
    const store = useAppStore.getState();
    const existingSermon = store.addSermon({
      title: 'Existing Sermon',
      date: '2026-12-20',
      speaker: 'Pastor John',
      sections: [
        { id: 'sec1', heading: 'Faith', body: 'Trust God.', references: ['Hebrews 11:6'] },
      ],
    });
    window.location.hash = '#/notes';
    render(<App />);

    fireEvent.click(screen.getAllByRole('button', { name: 'New note' })[0]);
    fireEvent.change(screen.getByPlaceholderText('e.g. Faith pleases God'), {
      target: { value: 'Grace note' },
    });
    fireEvent.change(screen.getByPlaceholderText('Write the note to display as a lower third.'), {
      target: { value: 'Grace abounds.' },
    });
    fireEvent.change(screen.getByPlaceholderText('e.g. Hebrews 11:6, Romans 10:17'), {
      target: { value: 'Ephesians 2:8, Romans 5:20' },
    });
    await waitFor(() => {
      expect(usePreviewStore.getState().slides[0]?.references).toEqual([
        'Ephesians 2:8',
        'Romans 5:20',
      ]);
    });
    expect(usePreviewStore.getState().feature).toBe('notes');
    const previewState = buildPreviewPresentation(
      usePreviewStore.getState(),
      useAppStore.getState().data.settings,
      [],
      null,
    );
    expect(previewState.lowerThird.kind).toBe('note');
    expect(previewState.lowerThird.noteReferences).toEqual(['Ephesians 2:8', 'Romans 5:20']);
    expect(useAudienceOutputStore.getState().publishedState).toBeNull();
    expectProgramUnchanged(program);

    // Consolidated Sermons functionality is available inside Notes and keeps records.
    fireEvent.click(screen.getByRole('tab', { name: /Sermon notes/ }));
    expect(screen.getAllByText('Existing Sermon').length).toBeGreaterThan(0);
    expect(useAppStore.getState().data.sermons).toHaveLength(1);
    fireEvent.click(screen.getByRole('button', { name: 'Preview selected' }));
    expect(usePreviewStore.getState().title).toBe('Existing Sermon');
    expect(usePreviewStore.getState().slides.some((s) => s.title === 'Faith')).toBe(true);
    expect(
      useAppStore.getState().data.sermons.find((s) => s.id === existingSermon.id),
    ).toBeTruthy();
    expectProgramUnchanged(program);
  });
});

describe('Phase 2 Prayers workspace', () => {
  it('creates and edits prayers with parts, navigates parts and updates Preview only', async () => {
    const program = seedProgram();
    window.location.hash = '#/prayer';
    render(<App />);

    fireEvent.click(screen.getAllByRole('button', { name: 'New prayer' })[0]);
    const dialog = screen.getByRole('dialog');
    fireEvent.change(within(dialog).getByPlaceholderText('e.g. Pray for the church family'), {
      target: { value: 'Covenant Prayer' },
    });
    fireEvent.change(within(dialog).getByLabelText('Prayer parts'), {
      target: { value: 'Part one\n\nPart two\n\nPart three\n\nPart four' },
    });
    fireEvent.change(within(dialog).getByPlaceholderText('e.g. Ephesians 4:1-3'), {
      target: { value: 'John 14:27' },
    });
    fireEvent.click(within(dialog).getByRole('button', { name: /Save & preview/ }));

    const saved = useAppStore.getState().data.prayers[0];
    expect(saved.title).toBe('Covenant Prayer');
    expect(saved.parts).toHaveLength(4);

    // Saving while the prayers workspace is active prepares Preview.
    await waitFor(() => {
      expect(usePreviewStore.getState().feature).toBe('prayers');
    });
    expect(usePreviewStore.getState().slides.map((s) => s.part?.index)).toEqual([1, 2, 3, 4]);
    expect(usePreviewStore.getState().slides[0]?.part).toEqual({ index: 1, total: 4 });

    // Rendered part indicator in the audience-facing slide.
    const settings = useAppStore.getState().data.settings;
    const state = buildPreviewPresentation(usePreviewStore.getState(), settings, [], null);
    const { container } = render(<PresentationStage state={state} variant="preview" />);
    expect(container.querySelector('.part-indicator')?.textContent).toBe('1/4');

    // Operator navigates parts; every change updates OBS Preview only.
    act(() => {
      usePreviewStore.getState().next();
      syncPreviewOutput();
    });
    expect(usePreviewStore.getState().index).toBe(1);
    expect(
      buildPreviewPresentation(usePreviewStore.getState(), settings, [], null).slide?.part,
    ).toEqual({ index: 2, total: 4 });
    const nextState = buildPreviewPresentation(usePreviewStore.getState(), settings, [], null);
    const second = render(<PresentationStage state={nextState} variant="preview" />);
    expect(second.container.querySelector('.part-indicator')?.textContent).toBe('2/4');
    expect(useLiveStore.getState().queue).toHaveLength(program.queue);
    expectProgramUnchanged(program);

    // Single-part prayer has no part indicator.
    const single = prayerToFeatureSlides({
      id: 'p-single',
      title: 'Single',
      text: 'Short prayer.',
      reference: '',
      scriptureText: '',
      createdAt: '',
      updatedAt: '',
    });
    expect(single).toHaveLength(1);
    expect(single[0].part).toBeUndefined();

    // Editing an existing prayer preserves it and refreshes Preview.
    act(() => {
      useAppStore.getState().updatePrayer(saved.id, { title: 'Covenant Prayer updated' });
    });
    expect(useAppStore.getState().data.prayers[0].title).toBe('Covenant Prayer updated');
    expect(useAppStore.getState().data.prayers).toHaveLength(1);

    expectProgramUnchanged(program);
  });
});

describe('Phase 2 Announcements workspace', () => {
  it('manages parts, part indicators and urgent scrolling text on Preview only', async () => {
    const program = seedProgram();
    const store = useAppStore.getState();
    const created = store.addAnnouncement({
      title: 'Thanksgiving Sunday',
      description: 'Come and worship with us on Sunday at 8 AM and 10 AM.',
      label: 'This Week',
      slideType: 'content',
      bgVariant: 2,
      date: '',
      expiryDate: '',
      urgent: true,
      parts: ['First slide part', 'Second slide part', 'Third slide part'],
      scrollText: 'Thanksgiving service Sunday at 8 AM and 10 AM',
    });

    const slides = announcementToFeatureSlides(created, 0);
    expect(slides).toHaveLength(3);
    expect(slides.map((s) => s.part)).toEqual([
      { index: 1, total: 3 },
      { index: 2, total: 3 },
      { index: 3, total: 3 },
    ]);

    // Urgent scrolling text is included in the ticker text.
    const settings = useAppStore.getState().data.settings;
    act(() => {
      useAppStore.getState().updateTickerSettings({ enabled: true, includeUrgent: true });
      usePreviewStore.getState().setPreview({
        slides,
        title: 'Thanksgiving Sunday',
        feature: 'announcements',
        format: 'fullscreen',
      });
      syncPreviewOutput();
    });
    const state = buildPreviewPresentation(
      usePreviewStore.getState(),
      { ...settings, ticker: { enabled: true, text: '', includeUrgent: true } },
      [],
      null,
    );
    expect(state.ticker.enabled).toBe(true);
    expect(state.ticker.text).toContain('Thanksgiving service Sunday at 8 AM and 10 AM');
    const { container } = render(<PresentationStage state={state} variant="preview" />);
    expect(container.querySelector('.part-indicator')?.textContent).toBe('1/3');
    expect(container.querySelector('.ticker-item')?.textContent).toContain(
      'Thanksgiving service Sunday',
    );

    // Single-part announcements do not get a part indicator.
    const single = announcementToFeatureSlides(
      {
        id: 'single',
        title: 'Single Notice',
        description: 'One slide only.',
        label: 'Notice',
        date: '',
        expiryDate: '',
        urgent: false,
        createdAt: '',
        updatedAt: '',
      },
      0,
    );
    expect(single).toHaveLength(1);
    expect(single[0].part).toBeUndefined();

    // UI workflow: edit announcement parts and urgent scrolling text.
    window.location.hash = '#/announcements';
    render(<App />);
    const listItem = document.querySelector('.production-list-item') as HTMLElement;
    fireEvent.click(listItem.querySelector('.production-item-main') as HTMLElement);
    await waitFor(() => {
      expect(usePreviewStore.getState().feature).toBe('announcements');
    });
    const scrollInput = screen.getByPlaceholderText(
      'e.g. Youth Vigil this Friday at 10 PM — all are welcome',
    );
    fireEvent.change(scrollInput, { target: { value: 'Updated urgent scroll' } });
    await waitFor(() => {
      expect(useAppStore.getState().data.announcements[0].scrollText).toBe('Updated urgent scroll');
    });
    // Urgent scrolling preview action prepares the urgent text in Preview.
    fireEvent.click(screen.getByRole('button', { name: /Urgent scrolling preview/i }));
    expect(usePreviewStore.getState().title).toBe('Urgent Announcements');
    expect(usePreviewStore.getState().slides[0]?.body).toContain('Updated urgent scroll');
    expect(
      buildPreviewPresentation(
        usePreviewStore.getState(),
        useAppStore.getState().data.settings,
        [],
        null,
      ).slide?.body,
    ).toContain('Updated urgent scroll');
    expectProgramUnchanged(program);
  });
});

describe('Phase 2 Hymns/Songs workspace', () => {
  it('keeps verse and chorus sections, part numbering and Preview updates', async () => {
    const program = seedProgram();
    const hymn = useAppStore.getState().addHymn({
      title: 'Structured Hymn',
      author: 'Test Author',
      verses: [],
      sections: [
        { id: 's1', label: 'Verse 1', text: 'First verse line' },
        { id: 's2', label: 'Chorus', text: 'Chorus line' },
        { id: 's3', label: 'Verse 2', text: 'Second verse line' },
        { id: 's4', label: 'Bridge', text: 'Bridge line' },
      ],
    });
    const slides = hymnToFeatureSlides(hymn, { includeTitleSlide: false, hymnNumber: 1 });
    expect(slides.map((s) => s.footer)).toEqual(['Verse 1', 'Chorus', 'Verse 2', 'Bridge']);
    expect(slides.map((s) => s.part)).toEqual([
      { index: 1, total: 4 },
      { index: 2, total: 4 },
      { index: 3, total: 4 },
      { index: 4, total: 4 },
    ]);

    window.location.hash = '#/hymns';
    render(<App />);
    const result = screen.getByText('Structured Hymn');
    fireEvent.click(result.closest('button') as HTMLElement);
    await waitFor(() => {
      expect(usePreviewStore.getState().slides.some((s) => s.footer === 'Verse 1')).toBe(true);
    });
    expect(usePreviewStore.getState().feature).toBe('hymns');
    const settings = useAppStore.getState().data.settings;
    const state = buildPreviewPresentation(usePreviewStore.getState(), settings, [], null);
    const { container } = render(<PresentationStage state={state} variant="preview" />);
    // Title + 4 lyric sections = 5 parts; the indicator reflects the current part.
    expect(usePreviewStore.getState().slides).toHaveLength(5);
    expect(container.querySelector('.part-indicator')?.textContent).toBe('1/5');

    act(() => {
      usePreviewStore.getState().goTo(2);
      syncPreviewOutput();
    });
    expect(
      buildPreviewPresentation(usePreviewStore.getState(), settings, [], null).slide?.footer,
    ).toBe('Chorus');
    expect(
      buildPreviewPresentation(usePreviewStore.getState(), settings, [], null).slide?.part,
    ).toEqual({ index: 3, total: 5 });
    const chorusState = buildPreviewPresentation(usePreviewStore.getState(), settings, [], null);
    const chorus = render(<PresentationStage state={chorusState} variant="preview" />);
    expect(chorus.container.querySelector('.part-indicator')?.textContent).toBe('3/5');
    expectProgramUnchanged(program);

    // Hymns with a single part show no part indicator.
    const single = hymnToFeatureSlides(
      { ...hymn, sections: [{ id: 'only', label: 'Verse 1', text: 'Only line' }] },
      { includeTitleSlide: false },
    );
    expect(single).toHaveLength(1);
    expect(single[0].part).toBeUndefined();
  });
});

describe('Phase 2 Choir Lyrics workspace', () => {
  it('navigates lines manually with no automatic progression and no part numbers', async () => {
    const program = seedProgram();
    window.location.hash = '#/choir-lyrics';
    render(<App />);

    fireEvent.click(screen.getAllByRole('button', { name: 'New choir lyrics' })[0]);
    await waitFor(() => {
      expect(useAppStore.getState().data.choirLyrics).toHaveLength(1);
    });
    const created = useAppStore.getState().data.choirLyrics[0];
    fireEvent.change(screen.getByPlaceholderText('e.g. Great Is Thy Faithfulness — Choir'), {
      target: { value: 'Choir Song' },
    });
    fireEvent.change(screen.getByLabelText('Paste choir lyric lines'), {
      target: { value: 'Line one\nLine two\nLine three' },
    });

    await waitFor(() => {
      expect(useAppStore.getState().data.choirLyrics[0].lines).toEqual([
        'Line one',
        'Line two',
        'Line three',
      ]);
    });
    const set = useAppStore.getState().data.choirLyrics[0];
    const slides = choirLyricsToSlides(set);
    expect(slides.map((s) => s.body)).toEqual(['Line one', 'Line two', 'Line three']);
    expect(slides.every((s) => s.part === undefined)).toBe(true);

    // Selecting the set prepares the first line in OBS Preview.
    fireEvent.click(screen.getAllByRole('button', { name: /Choir Song/ })[0]);
    await waitFor(() => {
      expect(usePreviewStore.getState().slides[0]?.body).toBe('Line one');
    });
    expect(usePreviewStore.getState().feature).toBe('choir');
    expect(
      buildPreviewPresentation(
        usePreviewStore.getState(),
        useAppStore.getState().data.settings,
        [],
        null,
      ).slide?.body,
    ).toBe('Line one');

    const settings = useAppStore.getState().data.settings;
    const firstState = buildPreviewPresentation(usePreviewStore.getState(), settings, [], null);
    const { container, rerender } = render(
      <PresentationStage state={firstState} variant="preview" />,
    );
    // Only the selected line is displayed; no part indicator exists for Choir Lyrics.
    expect(container.querySelector('.ref-choir-line')?.textContent).toBe('Line one');
    expect(container.textContent).not.toContain('Line two');
    expect(container.querySelector('.part-indicator')).toBeNull();

    // No automatic progression: waiting does not change the prepared line.
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 60));
    });
    expect(usePreviewStore.getState().index).toBe(0);

    fireEvent.click(screen.getByRole('button', { name: 'Next line' }));
    expect(usePreviewStore.getState().index).toBe(1);
    expect(
      buildPreviewPresentation(usePreviewStore.getState(), settings, [], null).slide?.body,
    ).toBe('Line two');
    const secondState = buildPreviewPresentation(usePreviewStore.getState(), settings, [], null);
    rerender(<PresentationStage state={secondState} variant="preview" />);
    expect(container.querySelector('.ref-choir-line')?.textContent).toBe('Line two');
    expect(container.textContent).not.toContain('Line one');

    fireEvent.click(screen.getByRole('button', { name: 'Previous line' }));
    expect(usePreviewStore.getState().index).toBe(0);
    expect(
      buildPreviewPresentation(
        usePreviewStore.getState(),
        useAppStore.getState().data.settings,
        [],
        null,
      ).slide?.body,
    ).toBe('Line one');

    // Selecting a specific line is supported.
    fireEvent.click(screen.getByRole('button', { name: 'Next line' }));
    fireEvent.click(screen.getByRole('button', { name: 'Next line' }));
    expect(usePreviewStore.getState().index).toBe(2);
    expect(
      buildPreviewPresentation(usePreviewStore.getState(), settings, [], null).slide?.body,
    ).toBe('Line three');

    // Editing lyrics must not modify Program.
    act(() => {
      useAppStore.getState().updateChoirLyrics(created.id, { title: 'Choir Song edited' });
    });
    expectProgramUnchanged(program);
    expect(useLiveStore.getState().queue).toHaveLength(program.queue);

    // No Send to Live control anywhere in the workspace.
    expect(screen.queryByRole('button', { name: /Send to Live/i })).toBeNull();
  });
});

describe('Phase 2 OBS Preview-only safety across all five workspaces', () => {
  it('never modifies Program or triggers transitions when switching, clearing or navigating', async () => {
    const program = seedProgram();
    for (const route of ['#/notes', '#/prayer', '#/announcements', '#/hymns', '#/choir-lyrics']) {
      window.location.hash = route;
      const { unmount } = render(<App />);
      expect(screen.queryByRole('button', { name: /Send to Live/i })).toBeNull();
      expect(screen.queryByRole('button', { name: /Take Live/i })).toBeNull();
      expectProgramUnchanged(program);
      // Switching workspace must not modify Program.
      unmount();
      expectProgramUnchanged(program);
    }

    // Clearing Preview never modifies Program.
    act(() => {
      usePreviewStore.getState().setPreview({
        slides: [createSlide('content', { title: 'Preview', body: 'Only preview' })],
        title: 'Preview',
        feature: 'notes',
      });
      syncPreviewOutput();
    });
    act(() => {
      usePreviewStore.getState().clearPreview();
      syncPreviewOutput();
    });
    expect(usePreviewStore.getState().slides).toHaveLength(0);
    expect(useAudienceOutputStore.getState().publishedState).toBeNull();
    expectProgramUnchanged(program);

    // No transition/Program-scene methods exist on the OBS controller/store.
    const obs = useObsStore.getState();
    expect('triggerStudioTransition' in obs).toBe(false);
  });
});
