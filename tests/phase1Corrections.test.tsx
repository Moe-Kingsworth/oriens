import { beforeEach, describe, expect, it } from 'vitest';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { App } from '../src/App';
import { defaultSettings } from '../src/lib/defaults';
import { buildLiveState } from '../src/lib/live/buildLiveState';
import {
  initPreviewChannelBridge,
  previewStateFingerprint,
  syncPreviewToChannel,
} from '../src/lib/live/previewBridge';
import { createSlide } from '../src/lib/slides/generate';
import { flushPersist, useAppStore } from '../src/store/appStore';
import { useBibleStore } from '../src/store/bibleStore';
import { useLiveStore } from '../src/store/liveStore';
import { useObsStore } from '../src/store/obsStore';
import { usePreviewChannelStore } from '../src/store/previewChannelStore';
import { usePreviewStore } from '../src/store/previewStore';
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
  useObsStore.setState({
    status: 'disconnected',
    error: null,
    sceneName: null,
    obsVersion: null,
    studioModeEnabled: null,
    previewSceneName: null,
    previewSourceReady: false,
    lastMessage: null,
  });
  document.documentElement.dataset.uiTheme = 'dark';
});

describe('Preview bridge content-change detection (regression)', () => {
  it('fingerprints render content and ignores volatile transport fields', () => {
    const settings = defaultSettings();
    const slide = createSlide('content', { title: 'Same ID', body: 'Original' });
    const base = buildLiveState({
      revision: 1,
      mode: 'live',
      slide,
      index: 0,
      total: 1,
      sourceTitle: 'Deck',
      contentKey: 'preview-a',
      lowerThird: { visible: false, name: '', title: '', description: '' },
      settings,
      announcements: [],
      now: 100,
    });
    const reprepared = {
      ...base,
      revision: 42,
      updatedAt: 999,
      contentKey: 'preview-b',
    };
    expect(previewStateFingerprint(reprepared)).toBe(previewStateFingerprint(base));

    // Same slide ID, edited text: the fingerprint must change.
    const edited = {
      ...base,
      slide: { ...slide, title: 'Same ID', body: 'Edited' },
    };
    expect(previewStateFingerprint(edited)).not.toBe(previewStateFingerprint(base));
  });

  it('republishes OBS Preview when a slide is edited while retaining its ID', () => {
    const cleanup = initPreviewChannelBridge();
    try {
      const slide = createSlide('content', { title: 'Original title', body: 'Original body' });
      act(() => {
        usePreviewStore.getState().setPreview({
          slides: [slide],
          title: 'Presentation',
          feature: null,
          format: 'fullscreen',
        });
      });
      const first = usePreviewChannelStore.getState().state;
      expect(first.slide?.id).toBe(slide.id);
      expect(first.slide?.title).toBe('Original title');
      expect(first.slide?.body).toBe('Original body');
      const firstRevision = first.revision;

      // An identical re-sync is deduplicated.
      expect(syncPreviewToChannel()).toBe(false);

      // Edit the slide in place while preserving its ID.
      act(() => {
        usePreviewStore
          .getState()
          .updateSlides([{ ...slide, title: 'Edited title', body: 'Edited body' }]);
      });
      const second = usePreviewChannelStore.getState().state;
      expect(usePreviewStore.getState().slides[0]?.id).toBe(slide.id);
      expect(second.slide?.id).toBe(slide.id);
      expect(second.slide?.title).toBe('Edited title');
      expect(second.slide?.body).toBe('Edited body');
      expect(second.revision).toBeGreaterThan(firstRevision);
      expect(useLiveStore.getState().queue).toHaveLength(0);
    } finally {
      cleanup();
    }
  });

  it('keeps another workspace preview intact instead of clearing the channel', () => {
    const cleanup = initPreviewChannelBridge();
    try {
      act(() => {
        usePreviewStore.getState().setPreview({
          slides: [createSlide('content', { title: 'Prepared', body: 'Content' })],
          title: 'Notes',
          feature: 'notes',
        });
      });
      expect(usePreviewChannelStore.getState().active).toBe(true);
      const prepared = usePreviewChannelStore.getState().state;

      window.location.hash = '#/bible';
      expect(syncPreviewToChannel()).toBe(false);
      expect(usePreviewChannelStore.getState().active).toBe(true);
      expect(usePreviewChannelStore.getState().state.slide?.title).toBe(prepared.slide?.title);
    } finally {
      cleanup();
    }
  });
});

describe('Enter key (regression)', () => {
  it('sends the selected presentation content to OBS Preview only, never Live', () => {
    window.location.hash = '#/';
    render(<App />);
    const slide = createSlide('title', { title: 'Selected Presentation' });
    act(() => {
      usePreviewStore.getState().setPreview({
        slides: [slide],
        title: 'Selected',
        feature: null,
      });
      syncPreviewToChannel({ force: true });
    });
    const before = usePreviewChannelStore.getState().state.revision;

    fireEvent.keyDown(document.body, { key: 'Enter' });

    const channel = usePreviewChannelStore.getState();
    expect(channel.active).toBe(true);
    expect(channel.state.slide?.title).toBe('Selected Presentation');
    expect(channel.state.revision).toBeGreaterThan(before);
    // Enter never sends to Program (Live) and never triggers an OBS transition.
    expect(useLiveStore.getState().queue).toHaveLength(0);
    expect(useLiveStore.getState().mode).toBe('hidden');
    expect('triggerStudioTransition' in useObsStore.getState()).toBe(false);
    expect(screen.queryByRole('button', { name: /Send to Live/i })).toBeNull();
  });

  it('preserves normal Enter behaviour in inputs and editable fields', async () => {
    window.location.hash = '#/notes';
    render(<App />);
    fireEvent.click(screen.getAllByRole('button', { name: 'New note' })[0]);
    const input = screen.getByPlaceholderText('e.g. Faith pleases God');
    await waitFor(() => {
      expect(usePreviewStore.getState().slides.length).toBeGreaterThan(0);
    });
    const revisionBefore = usePreviewChannelStore.getState().state.revision;

    const enter = new KeyboardEvent('keydown', {
      key: 'Enter',
      bubbles: true,
      cancelable: true,
    });
    act(() => {
      input.dispatchEvent(enter);
    });

    expect(enter.defaultPrevented).toBe(false);
    expect(usePreviewChannelStore.getState().state.revision).toBe(revisionBefore);
    expect(useLiveStore.getState().queue).toHaveLength(0);
  });

  it('accepts the highlighted Bible suggestion first, then prepares and publishes the resolved passage', async () => {
    const originalFetch = mockTranslationFetch();
    try {
      await useBibleStore.getState().init();
      window.location.hash = '#/bible';
      render(<App />);
      const input = screen.getByLabelText('Bible reference') as HTMLInputElement;
      await waitFor(() => {
        expect(usePreviewStore.getState().slides[0]?.reference).toBe('John 3:16');
      });

      // Autocomplete: Enter accepts the highlighted suggestion rather than
      // publishing a stale passage.
      fireEvent.focus(input);
      fireEvent.change(input, { target: { value: 'Joh' } });
      const suggestions = screen.getByRole('listbox', { name: 'Matching Bible books' });
      fireEvent.keyDown(input, { key: 'ArrowDown' });
      expect(within(suggestions).getByText('John').closest('.ref-suggestion')?.className).toContain(
        'active',
      );
      fireEvent.keyDown(input, { key: 'Enter' });
      expect(input.value).toBe('John ');
      expect(document.querySelector('.ref-stage-chip.active')?.textContent).toContain('Chapter');
      expect(useLiveStore.getState().queue).toHaveLength(0);

      // Complete the reference and press Enter: the resolved passage is
      // prepared and published to OBS Preview only.
      fireEvent.change(input, { target: { value: '3' } });
      fireEvent.keyDown(input, { key: ' ' });
      expect(input.value).toBe('John 3:');
      fireEvent.change(input, { target: { value: '16' } });
      expect(input.value).toBe('John 3:16');
      fireEvent.keyDown(input, { key: 'Enter' });

      await waitFor(() => {
        expect(usePreviewChannelStore.getState().state.slide?.reference).toBe('John 3:16');
      });
      expect(usePreviewStore.getState().slides[0]?.reference).toBe('John 3:16');
      expect(usePreviewChannelStore.getState().active).toBe(true);
      expect(useLiveStore.getState().queue).toHaveLength(0);
      expect(useLiveStore.getState().mode).toBe('hidden');
    } finally {
      globalThis.fetch = originalFetch;
    }
  });
});

describe('Programme preview infrastructure (regression)', () => {
  it('routes programme items through the shared Preview channel and never directly to Live', async () => {
    window.location.hash = '#/';
    const store = useAppStore.getState();
    const prayer = store.addPrayer({ title: 'Opening Prayer', text: 'Lord, we come before you.' });
    const programme = store.addProgramme({
      title: 'Sunday Service',
      type: 'sunday',
      date: '2026-12-27',
    });
    const item = store.addProgrammeItem(programme.id, {
      kind: 'prayer',
      title: 'Opening Prayer',
      refId: prayer.id,
    });
    expect(item).not.toBeNull();
    await flushPersist();

    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: /Opening Prayer/ }));

    await waitFor(() => {
      expect(usePreviewStore.getState().slides.length).toBeGreaterThan(0);
    });
    const preview = usePreviewStore.getState();
    expect(preview.feature).toBe('prayers');
    expect(preview.title).toBe('Opening Prayer');
    expect(preview.sourceId).toBe(item!.id);
    expect(preview.slides[0]?.feature).toBe('prayers');

    const channel = usePreviewChannelStore.getState();
    expect(channel.active).toBe(true);
    expect(channel.state.sourceTitle).toBe('Opening Prayer');
    expect(channel.state.slide?.feature).toBe('prayers');
    expect(await screen.findByText(/Preview · not live/)).toBeInTheDocument();

    // The programme never bypasses Preview through direct Live presentation.
    expect(useLiveStore.getState().queue).toHaveLength(0);
    expect(useLiveStore.getState().mode).toBe('hidden');
    expect(screen.queryByRole('button', { name: /Send to (Live|output)/i })).toBeNull();
  });
});
