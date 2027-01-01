import { beforeEach, describe, expect, it } from 'vitest';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { App } from '../src/App';
import { SlideRenderer } from '../src/components/presentation/SlideRenderer';
import { defaultSettings, makeTheme } from '../src/lib/defaults';
import { makeFeatureStyle } from '../src/lib/features';
import { snapshotSlidesForLive, testimonyToFeatureSlides } from '../src/lib/slides/features';
import { useAppStore } from '../src/store/appStore';
import { useBibleStore } from '../src/store/bibleStore';
import { useLiveStore } from '../src/store/liveStore';
import { buildPreviewPresentation, usePreviewStore } from '../src/store/previewStore';
import { useAudienceOutputStore } from '../src/store/audienceOutputStore';
import { projectSelected } from '../src/lib/live/previewBridge';
import { resetAppStore, resetLiveStore } from './helpers';
import type { Testimony } from '../src/types';

const testimony = (overrides: Partial<Testimony> = {}): Testimony => ({
  id: 'testimony-1',
  kind: 'ordinary',
  title: 'Healed by His grace',
  content:
    'The Lord touched my life in a way I will never forget. He gave me strength when I had none and restored my joy.',
  scriptureReference: 'Psalm 103:2-3',
  testifierName: 'Sister Grace',
  details: 'Private operator note — never projected.',
  documentMediaIds: ['private-doc'],
  imageMediaIds: [],
  slides: [],
  createdAt: '',
  updatedAt: '',
  ...overrides,
});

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

describe('Bible Space-bar reference workflow', () => {
  it('enters John 3:16-17 using book autocomplete, chapter, Space, verse, Space, end verse, Enter', async () => {
    const originalFetch = mockTranslationFetch();
    await useBibleStore.getState().init();
    window.location.hash = '#/bible';
    render(<App />);
    const input = screen.getByLabelText('Bible reference') as HTMLInputElement;

    // Stage 1: first three letters show vertical book suggestions.
    fireEvent.focus(input);
    fireEvent.change(input, { target: { value: 'Joh' } });
    const suggestions = screen.getByRole('listbox', { name: 'Matching Bible books' });
    expect(within(suggestions).getByText('John')).toBeInTheDocument();
    expect(within(suggestions).getByText('1 John')).toBeInTheDocument();
    expect(document.querySelector('.ref-stage-chip.active')?.textContent).toContain('Book');

    // Keyboard-select the matching book.
    fireEvent.keyDown(input, { key: 'ArrowDown' });
    expect(within(suggestions).getByText('John').closest('.ref-suggestion')?.className).toContain(
      'active',
    );
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(input.value).toBe('John ');
    expect(document.querySelector('.ref-stage-chip.active')?.textContent).toContain('Chapter');

    // Stage 2: chapter entry; Space advances to verse without inserting a space.
    fireEvent.change(input, { target: { value: '3' } });
    expect(input.value).toBe('John 3');
    const previewBeforeSpace = usePreviewStore.getState().index;
    const slidesBeforeSpace = usePreviewStore.getState().slides.length;
    const space = new KeyboardEvent('keydown', { key: ' ', bubbles: true, cancelable: true });
    act(() => {
      input.dispatchEvent(space);
    });
    expect(space.defaultPrevented).toBe(true);
    expect(input.value).toBe('John 3:');
    expect(input.value).not.toContain('  ');
    expect(document.querySelector('.ref-stage-chip.active')?.textContent).toContain('Verse');
    // Space did not trigger a global preview/live action.
    expect(usePreviewStore.getState().index).toBe(previewBeforeSpace);
    expect(usePreviewStore.getState().slides).toHaveLength(slidesBeforeSpace);
    expect(useLiveStore.getState().queue).toHaveLength(0);

    // Stage 3: verse entry; Space advances to ending-verse entry.
    fireEvent.change(input, { target: { value: '16' } });
    expect(input.value).toBe('John 3:16');
    const secondSpace = new KeyboardEvent('keydown', { key: ' ', bubbles: true, cancelable: true });
    act(() => {
      input.dispatchEvent(secondSpace);
    });
    expect(secondSpace.defaultPrevented).toBe(true);
    expect(input.value).toBe('John 3:16-');
    expect(document.querySelector('.ref-stage-chip.active')?.textContent).toContain('End verse');

    // Stage 4: ending verse; Enter confirms and fetches the passage.
    fireEvent.change(input, { target: { value: '17' } });
    expect(input.value).toBe('John 3:16-17');
    fireEvent.keyDown(input, { key: 'Enter' });

    await waitFor(() => {
      expect(usePreviewStore.getState().slides[0]?.reference).toBe('John 3:16-17');
    });
    expect(usePreviewStore.getState().feature).toBe('bible');
    expect(usePreviewStore.getState().slides[0]?.body).toContain('For God so loved the world');
    // Workflow resets for the next entry.
    expect(document.querySelector('.ref-stage-chip.active')?.textContent).toContain('Book');
    globalThis.fetch = originalFetch;
  });

  it('enters a single verse with Enter directly after verse entry and rejects invalid chapter before advancing', async () => {
    const originalFetch = mockTranslationFetch();
    await useBibleStore.getState().init();
    window.location.hash = '#/bible';
    render(<App />);
    const input = screen.getByLabelText('Bible reference') as HTMLInputElement;

    fireEvent.focus(input);
    fireEvent.change(input, { target: { value: 'Gen' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(input.value).toBe('Genesis ');

    // Invalid chapter cannot advance with Space.
    fireEvent.change(input, { target: { value: '99' } });
    fireEvent.keyDown(input, { key: ' ' });
    expect(document.querySelector('.ref-stage-chip.active')?.textContent).toContain('Chapter');
    expect(screen.getByRole('alert').textContent).toContain('chapter between 1 and 50');

    fireEvent.change(input, { target: { value: '1' } });
    fireEvent.keyDown(input, { key: ' ' });
    expect(input.value).toBe('Genesis 1:');

    fireEvent.change(input, { target: { value: '1' } });
    expect(input.value).toBe('Genesis 1:1');
    fireEvent.keyDown(input, { key: 'Enter' });

    await waitFor(() => {
      expect(usePreviewStore.getState().slides[0]?.reference).toBe('Genesis 1:1');
    });
    expect(usePreviewStore.getState().slides[0]?.body).toContain('In the beginning');
    globalThis.fetch = originalFetch;
  });

  it('selecting a book alone never generates or publishes John 1:1', async () => {
    const originalFetch = mockTranslationFetch();
    try {
      await useBibleStore.getState().init();
      window.location.hash = '#/bible';
      render(<App />);
      const input = screen.getByLabelText('Bible reference') as HTMLInputElement;
      await waitFor(() => {
        expect(usePreviewStore.getState().slides[0]?.reference).toBe('John 3:16');
      });
      // Project the existing passage so any accidental publication is visible.
      act(() => {
        expect(projectSelected()).toBe(true);
      });
      const publishedBefore = useAudienceOutputStore.getState().lastMessage;
      // Clear the internal preview; selecting a book must not regenerate 1:1.
      act(() => {
        usePreviewStore.getState().clearPreview();
      });
      expect(usePreviewStore.getState().slides).toHaveLength(0);

      fireEvent.focus(input);
      fireEvent.change(input, { target: { value: 'Joh' } });
      fireEvent.keyDown(input, { key: 'Enter' });
      expect(input.value).toBe('John ');
      expect(document.querySelector('.ref-stage-chip.active')?.textContent).toContain('Chapter');
      expect(usePreviewStore.getState().slides).toHaveLength(0);
      expect(usePreviewStore.getState().slides[0]?.reference).not.toBe('John 1:1');
      expect(useAudienceOutputStore.getState().lastMessage).toEqual(publishedBefore);
      expect(useAudienceOutputStore.getState().publishedState?.slide?.reference).not.toBe(
        'John 1:1',
      );

      // Pressing Enter with no chapter is incomplete and must not resolve.
      fireEvent.keyDown(input, { key: 'Enter' });
      expect(screen.getByRole('alert').textContent).toMatch(/chapter/i);
      expect(usePreviewStore.getState().slides).toHaveLength(0);
      expect(useAudienceOutputStore.getState().lastMessage).toEqual(publishedBefore);
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  it('resolves chapter-only references and rejects invalid verses without preparing a passage', async () => {
    const originalFetch = mockTranslationFetch();
    try {
      await useBibleStore.getState().init();
      window.location.hash = '#/bible';
      render(<App />);
      const input = screen.getByLabelText('Bible reference') as HTMLInputElement;
      await waitFor(() => {
        expect(usePreviewStore.getState().slides[0]?.reference).toBe('John 3:16');
      });
      const before = usePreviewStore.getState().slides[0]?.reference;

      fireEvent.focus(input);
      fireEvent.change(input, { target: { value: 'Joh' } });
      fireEvent.keyDown(input, { key: 'Enter' });
      // Invalid verse cannot resolve.
      fireEvent.change(input, { target: { value: '3' } });
      fireEvent.keyDown(input, { key: ' ' });
      expect(input.value).toBe('John 3:');
      fireEvent.change(input, { target: { value: '999' } });
      fireEvent.keyDown(input, { key: 'Enter' });
      expect(screen.getByRole('alert').textContent).toMatch(/verse between 1 and/i);
      expect(usePreviewStore.getState().slides[0]?.reference).toBe(before);

      // Chapter-only reference resolves the whole chapter.
      fireEvent.change(input, { target: { value: '3' } });
      fireEvent.keyDown(input, { key: ' ' });
      fireEvent.change(input, { target: { value: '' } });
      // Return to chapter stage via Escape/reset and enter chapter only.
      fireEvent.keyDown(input, { key: 'Escape' });
      fireEvent.change(input, { target: { value: 'Joh' } });
      fireEvent.keyDown(input, { key: 'Enter' });
      fireEvent.change(input, { target: { value: '3' } });
      fireEvent.keyDown(input, { key: 'Enter' });
      await waitFor(() => {
        expect(usePreviewStore.getState().slides[0]?.reference).toMatch(/^John 3/);
      });
      expect(usePreviewStore.getState().slides[0]?.body?.length ?? 0).toBeGreaterThan(100);
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  it('preserves normal spaces while typing numbered book names', () => {
    window.location.hash = '#/bible';
    render(<App />);
    const input = screen.getByLabelText('Bible reference') as HTMLInputElement;
    fireEvent.focus(input);
    fireEvent.change(input, { target: { value: '1 ' } });
    const space = new KeyboardEvent('keydown', { key: ' ', bubbles: true, cancelable: true });
    act(() => {
      input.dispatchEvent(space);
    });
    // A space in the book stage is not swallowed.
    expect(space.defaultPrevented).toBe(false);
  });
});

describe('Testimony production feature', () => {
  it('renders testimony slides with the outlined bottom-right slide number', () => {
    const settings = defaultSettings();
    const slides = snapshotSlidesForLive(
      testimonyToFeatureSlides(testimony()),
      settings.featureStyles,
    );
    expect(slides.length).toBeGreaterThan(1);
    expect(slides.map((s) => s.slideNumber)).toEqual(
      slides.map((_, i) => String(i + 1).padStart(2, '0')),
    );
    const { container } = render(
      <SlideRenderer slide={slides[0]} theme={makeTheme()} mediaTypes={{}} />,
    );
    const root = container.querySelector('.slide.feature-testimony') as HTMLElement;
    expect(root).toBeTruthy();
    expect(root.className).toContain('show-slide-number');
    expect(root.getAttribute('data-n')).toBe('01');
    expect(container.querySelector('.ref-lb')?.textContent).toBe('TESTIMONY');
    expect(container.querySelector('.ref-h2')?.textContent).toBe('Healed by His grace');
    const reference = container.querySelector('.feature-reference');
    expect(reference?.textContent).toBe('Psalm 103:2-3');
    expect((reference as HTMLElement).style.fontWeight).toBe('700');
    // Private operator details are never rendered.
    expect(container.textContent).not.toContain('Private operator note');

    const second = render(<SlideRenderer slide={slides[1]} theme={makeTheme()} mediaTypes={{}} />);
    expect(second.container.querySelector('.slide')?.getAttribute('data-n')).toBe('02');
    expect(second.container.querySelector('.ref-testimony-text')?.textContent).toContain(
      'The Lord touched my life',
    );
  });

  it('keeps Testimony feature settings independent from Notes and includes the slide number defaults', () => {
    const settings = defaultSettings();
    expect(settings.featureStyles.testimony.slideNumberEnabled).toBe(true);
    expect(settings.featureStyles.testimony.slideNumberTextColor).toBe('transparent');
    expect(settings.featureStyles.testimony.slideNumberOutlineOpacity).toBe(0.13);
    expect(settings.featureStyles.testimony.slideNumberSize).toBe(22);

    const beforeNotes = settings.featureStyles.notes.fontSize;
    act(() => {
      useAppStore
        .getState()
        .updateFeatureStyle('testimony', { fontSize: 74, textColor: '#ffe4a0' });
    });
    expect(useAppStore.getState().data.settings.featureStyles.testimony.fontSize).toBe(74);
    expect(useAppStore.getState().data.settings.featureStyles.notes.fontSize).toBe(beforeNotes);

    const custom = makeFeatureStyle('testimony', { textAlign: 'center' });
    expect(custom.slideNumberEnabled).toBe(true);
  });

  it('exposes Testimony in the Settings Feature appearance section', () => {
    window.location.hash = '#/settings';
    render(<App />);
    const nav = document.querySelector('.settings-nav') as HTMLElement;
    fireEvent.click(within(nav).getByRole('tab', { name: 'Feature appearance' }));
    fireEvent.click(screen.getAllByRole('tab', { name: 'Testimony' })[0]);
    expect(screen.getByText('Testimony presentation appearance')).toBeInTheDocument();
    expect(screen.getByText('Outlined slide number')).toBeInTheDocument();
  });

  it('opens the workspaces from the single grouped navigation (no duplicate quick-access menu)', () => {
    window.location.hash = '#/';
    const { container } = render(<App />);
    expect(container.querySelector('#quick-access-navigation')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Toggle quick access navigation' })).toBeNull();
    const nav = container.querySelector('nav.dock-pills') as HTMLElement;
    for (const label of [
      'Bible',
      'Prayers',
      'Announcements',
      'Hymns & Songs',
      'Notes',
      'Testimonies',
    ]) {
      expect(within(nav).getByText(label)).toBeInTheDocument();
    }
  });

  it('creates, edits, searches, previews and sends a testimony to Live without direct publishing', async () => {
    window.location.hash = '#/testimonies';
    render(<App />);

    fireEvent.click(screen.getAllByRole('button', { name: 'New testimony' })[0]);
    expect(useAppStore.getState().data.testimonies).toHaveLength(1);
    const created = useAppStore.getState().data.testimonies[0];
    expect(created.title).toBe('New Testimony');

    const titleInput = screen.getByPlaceholderText('e.g. Healed by His grace');
    fireEvent.change(titleInput, { target: { value: 'Healed by His grace' } });
    fireEvent.change(screen.getByPlaceholderText('e.g. Sister Grace'), {
      target: { value: 'Sister Grace' },
    });
    fireEvent.change(screen.getByPlaceholderText('e.g. Psalm 103:2-3'), {
      target: { value: 'Psalm 103:2-3' },
    });
    fireEvent.change(screen.getByPlaceholderText('Write the testimony to display on screen…'), {
      target: { value: 'God is faithful in every season of life.' },
    });

    await waitFor(() => {
      expect(usePreviewStore.getState().slides.length).toBeGreaterThan(1);
    });
    expect(usePreviewStore.getState().feature).toBe('testimony');
    expect(
      buildPreviewPresentation(
        usePreviewStore.getState(),
        useAppStore.getState().data.settings,
        [],
        null,
      ).slide?.feature,
    ).toBe('testimony');
    // Nothing is published by previewing; content stays in the internal preview.
    expect(useLiveStore.getState().queue).toHaveLength(0);
    expect(useLiveStore.getState().mode).toBe('hidden');
    expect(usePreviewStore.getState().feature).toBe('testimony');
    expect(usePreviewStore.getState().slides[0]?.slideNumber).toBe('01');
    expect(useAudienceOutputStore.getState().publishedState).toBeNull();
    expect(screen.queryByRole('button', { name: /Send to Live/i })).toBeNull();

    // Enter projects the selected testimony to the audience output.
    fireEvent.keyDown(document.body, { key: 'Enter' });
    expect(useAudienceOutputStore.getState().projectionActive).toBe(true);
    expect(useAudienceOutputStore.getState().publishedState?.slide?.feature).toBe('testimony');
    expect(useLiveStore.getState().queue).toHaveLength(0);

    // Clearing the internal preview never clears the published audience output.
    fireEvent.click(screen.getByRole('button', { name: 'Clear preview' }));
    expect(usePreviewStore.getState().slides).toHaveLength(0);
    expect(useAudienceOutputStore.getState().publishedState?.slide?.feature).toBe('testimony');

    act(() => {
      usePreviewStore.getState().setPreview({
        slides: testimonyToFeatureSlides({ ...created, title: 'Preview only' }),
        title: 'Testimony',
        feature: 'testimony',
      });
    });
    // No application-level Live controls exist: Preview actions never clear the audience output.
    expect(screen.queryByRole('button', { name: 'Clear live' })).toBeNull();
    expect(useAudienceOutputStore.getState().publishedState?.slide?.feature).toBe('testimony');

    // Search, duplicate and delete work in the production panel.
    fireEvent.change(screen.getByLabelText('Search testimonies'), {
      target: { value: 'grace' },
    });
    expect(screen.getAllByText('Healed by His grace').length).toBeGreaterThan(0);

    const duplicateButton = screen.getByRole('button', { name: 'Duplicate Healed by His grace' });
    fireEvent.click(duplicateButton);
    expect(useAppStore.getState().data.testimonies).toHaveLength(2);

    const deleteButton = screen.getAllByRole('button', {
      name: 'Delete Healed by His grace',
    })[0];
    fireEvent.click(deleteButton);
    const confirm = screen.getByRole('button', { name: 'Delete testimony' });
    fireEvent.click(confirm);
    expect(useAppStore.getState().data.testimonies.some((t) => t.id === created.id)).toBe(false);
  });

  it('supports optional fields and reordering through the store', async () => {
    await resetAppStore();
    const store = useAppStore.getState();
    const first = store.addTestimony({ testifierName: '', title: 'First', content: '' });
    const second = store.addTestimony({ testifierName: 'Second', title: '', content: '' });
    expect(useAppStore.getState().data.testimonies.map((t) => t.id)).toEqual([second.id, first.id]);
    act(() => {
      useAppStore.getState().moveTestimony(second.id, 1);
    });
    expect(useAppStore.getState().data.testimonies.map((t) => t.id)).toEqual([first.id, second.id]);
    // Optional title falls back to the testifier's name on the title slide.
    const slides = testimonyToFeatureSlides(second);
    expect(slides[0].title).toBe('Second');
    expect(slides).toHaveLength(1);
  });
});
