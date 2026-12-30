import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { App } from '../src/App';
import { preparePreview, syncPreviewOutput } from '../src/lib/live/previewBridge';
import { createSlide } from '../src/lib/slides/generate';
import { useAppStore } from '../src/store/appStore';
import { useBibleStore } from '../src/store/bibleStore';
import { useLiveStore } from '../src/store/liveStore';
import { useObsStore } from '../src/store/obsStore';
import { useAudienceOutputStore } from '../src/store/audienceOutputStore';
import { usePreviewStore } from '../src/store/previewStore';
import { resetAppStore, resetLiveStore } from './helpers';

const originalObsState = useObsStore.getState();

function resetObsState() {
  useObsStore.setState({
    ...originalObsState,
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
}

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

function seedLiveProgram() {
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
  const state = useLiveStore.getState();
  return {
    mode: state.mode,
    index: state.index,
    queue: state.queue.length,
    sourceTitle: state.sourceTitle,
    lowerThirdVisible: state.lowerThird.visible,
    lowerThirdName: state.lowerThird.name,
  };
}

function expectLiveUnchanged(before: ReturnType<typeof seedLiveProgram>) {
  const state = useLiveStore.getState();
  expect(state.mode).toBe(before.mode);
  expect(state.index).toBe(before.index);
  expect(state.queue).toHaveLength(before.queue);
  expect(state.sourceTitle).toBe(before.sourceTitle);
  expect(state.lowerThird.visible).toBe(before.lowerThirdVisible);
  expect(state.lowerThird.name).toBe(before.lowerThirdName);
}

beforeEach(async () => {
  window.location.hash = '#/';
  await resetAppStore();
  resetLiveStore();
  resetObsState();
  document.documentElement.dataset.uiTheme = 'dark';
});

describe('Dock remediation (direct audience output)', () => {
  it('removes the legacy LiveControls workflow and never mutates Live from Dock actions', async () => {
    useObsStore.setState({
      status: 'connected',
      error: null,
      sceneName: 'Program Scene',
      obsVersion: '30.2.0',
      studioModeEnabled: true,
      previewSceneName: 'Program Scene',
      outputSourceFound: true,
      outputSourceNames: ['ORIENS Audience Output'],
      lastMessage: null,
    });

    const liveBefore = seedLiveProgram();
    window.location.hash = '#/';
    render(<App />);

    expect(document.querySelector('[aria-label="Live presentation controls"]')).toBeNull();
    for (const name of [
      /^Send to OBS$/i,
      /^Show in OBS$/i,
      /^Hide in OBS$/i,
      /^Refresh source$/i,
      /^Blank$/i,
      /^Restore$/i,
      /^Hide$/i,
      /^Clear all$/i,
      /^Send to Live$/i,
    ]) {
      expect(screen.queryByRole('button', { name })).toBeNull();
    }
    expect(screen.queryByText('Live presentation controls')).toBeNull();

    // Projection controls exist and use the single persistent audience output.
    expect(screen.getAllByRole('button', { name: 'Project' }).length).toBeGreaterThan(0);
    expect(screen.getAllByRole('button', { name: 'Stop projection' }).length).toBeGreaterThan(0);

    // No legacy OBS store methods remain exposed.
    const obsState = useObsStore.getState();
    expect('ensureSource' in obsState).toBe(false);
    expect('setSourceVisible' in obsState).toBe(false);
    expect('refreshSource' in obsState).toBe(false);
    expect('ensurePreviewSource' in obsState).toBe(false);
    expect('refreshPreviewSource' in obsState).toBe(false);

    expectLiveUnchanged(liveBefore);
  });

  it('clears only the internal preview from the Dock, never the audience output or Live', async () => {
    const liveBefore = seedLiveProgram();
    window.location.hash = '#/';
    render(<App />);
    act(() => {
      usePreviewStore.getState().setPreview({
        slides: [createSlide('title', { title: 'Prepared' })],
        title: 'Prepared',
        feature: 'prayers',
      });
      syncPreviewOutput();
    });
    expect(await screen.findByText(/Preview only · not published/)).toBeInTheDocument();
    expect(useAudienceOutputStore.getState().publishedState).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Clear preview' }));
    expect(usePreviewStore.getState().slides).toHaveLength(0);
    expect(useAudienceOutputStore.getState().publishedState).toBeNull();
    expectLiveUnchanged(liveBefore);
  });
});

describe('Settings OBS remediation', () => {
  it('shows the two OBS URLs and optional read-only diagnostics instead of scene/Preview controls', () => {
    useObsStore.setState({
      status: 'connected',
      error: null,
      sceneName: 'Program Scene',
      obsVersion: '30.2.0',
      studioModeEnabled: true,
      previewSceneName: 'Program Scene',
      outputSourceFound: true,
      outputSourceNames: ['ORIENS Audience Output'],
      lastMessage: null,
    });

    window.location.hash = '#/settings';
    render(<App />);
    const nav = document.querySelector('.settings-nav') as HTMLElement;
    fireEvent.click(within(nav).getByRole('tab', { name: 'OBS & output' }));

    for (const name of [
      /Add \/ update browser source/i,
      /^Show in OBS$/i,
      /^Hide in OBS$/i,
      /^Refresh source$/i,
      /^Send to OBS$/i,
      /Set up OBS Preview source/i,
      /Update OBS Preview source/i,
      /Refresh OBS Preview source/i,
    ]) {
      expect(screen.queryByRole('button', { name })).toBeNull();
    }

    expect(screen.getAllByText(/ORIENS Control Panel/i).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/Audience Output/i).length).toBeGreaterThan(0);
    expect(screen.getByRole('button', { name: /Copy Output URL/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Connect diagnostics/i })).toBeInTheDocument();
    expect(screen.getByText(/never calls SetCurrentProgramScene/i)).toBeInTheDocument();
    expect(screen.getAllByText(/#\/output/).length).toBeGreaterThan(0);

    const obsState = useObsStore.getState();
    expect('ensureSource' in obsState).toBe(false);
    expect('setSourceVisible' in obsState).toBe(false);
    expect('refreshSource' in obsState).toBe(false);
    expect('ensurePreviewSource' in obsState).toBe(false);
  });
});

describe('Keyboard shortcuts remediation', () => {
  it('navigates Preview and publishes the resulting selection, while B/H never modify Live', () => {
    const liveBefore = seedLiveProgram();
    window.location.hash = '#/';
    render(<App />);
    act(() => {
      usePreviewStore.getState().setPreview({
        slides: [
          createSlide('title', { title: 'Preview One' }),
          createSlide('title', { title: 'Preview Two' }),
          createSlide('title', { title: 'Preview Three' }),
        ],
        title: 'Preview Deck',
        feature: 'prayers',
      });
      syncPreviewOutput();
    });

    fireEvent.keyDown(document.body, { key: 'ArrowRight' });
    expect(usePreviewStore.getState().index).toBe(1);

    fireEvent.keyDown(document.body, { key: 'PageDown' });
    expect(usePreviewStore.getState().index).toBe(2);

    fireEvent.keyDown(document.body, { key: 'ArrowLeft' });
    expect(usePreviewStore.getState().index).toBe(1);

    fireEvent.keyDown(document.body, { key: 'PageUp' });
    expect(usePreviewStore.getState().index).toBe(0);

    // Enter projects the selected content to the audience output (not an OBS transition).
    fireEvent.keyDown(document.body, { key: 'Enter' });
    expect(useAudienceOutputStore.getState().projectionActive).toBe(true);
    expect(useAudienceOutputStore.getState().publishedState?.slide?.title).toBe('Preview One');

    // B and H must not blank, hide, or otherwise modify Program/Live.
    for (const key of ['b', 'B', 'h', 'H']) {
      fireEvent.keyDown(document.body, { key });
    }
    expect(usePreviewStore.getState().index).toBe(0);
    expectLiveUnchanged(liveBefore);
  });

  it('preserves normal keyboard behaviour in inputs and editable fields', async () => {
    const liveBefore = seedLiveProgram();
    window.location.hash = '#/notes';
    render(<App />);
    fireEvent.click(screen.getAllByRole('button', { name: 'New note' })[0]);
    const input = screen.getByPlaceholderText('e.g. Faith pleases God');
    await waitFor(() => expect(usePreviewStore.getState().slides.length).toBeGreaterThan(0));
    const previewIndexBefore = usePreviewStore.getState().index;
    const publicationBefore = useAudienceOutputStore.getState().lastMessage;

    for (const key of ['ArrowRight', 'ArrowLeft', 'PageDown', 'PageUp', 'b', 'h']) {
      const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true });
      act(() => {
        input.dispatchEvent(event);
      });
      expect(event.defaultPrevented).toBe(false);
    }
    const enter = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true });
    act(() => {
      input.dispatchEvent(enter);
    });
    expect(enter.defaultPrevented).toBe(false);

    expect(usePreviewStore.getState().index).toBe(previewIndexBefore);
    expect(useAudienceOutputStore.getState().lastMessage).toEqual(publicationBefore);
    expectLiveUnchanged(liveBefore);
  });

  it('accepts the highlighted Bible suggestion on Enter without a second action, then publishes the resolved passage', async () => {
    const originalFetch = mockTranslationFetch();
    try {
      await useBibleStore.getState().init();
      window.location.hash = '#/bible';
      render(<App />);
      const input = screen.getByLabelText('Bible reference') as HTMLInputElement;
      await waitFor(() => {
        expect(usePreviewStore.getState().slides[0]?.reference).toBe('John 3:16');
      });

      fireEvent.focus(input);
      fireEvent.change(input, { target: { value: 'Joh' } });
      const suggestions = screen.getByRole('listbox', { name: 'Matching Bible books' });
      fireEvent.keyDown(input, { key: 'ArrowDown' });
      expect(within(suggestions).getByText('John').closest('.ref-suggestion')?.className).toContain(
        'active',
      );

      // Track publications to confirm Enter only accepted the suggestion; the
      // global Enter shortcut must not execute a second publish action.
      const originalProject = useAudienceOutputStore.getState().project;
      const projectSpy = vi.fn((state: Parameters<typeof originalProject>[0]) =>
        originalProject(state),
      );
      useAudienceOutputStore.setState({ project: projectSpy });
      try {
        fireEvent.keyDown(input, { key: 'Enter' });
        expect(input.value).toBe('John ');
        expect(document.querySelector('.ref-stage-chip.active')?.textContent).toContain('Chapter');
        expect(projectSpy.mock.calls.length).toBeLessThanOrEqual(1);
        expect(screen.queryByText(/^Selected /)).toBeNull();
        expect(useLiveStore.getState().queue).toHaveLength(0);
      } finally {
        useAudienceOutputStore.setState({ project: originalProject });
      }

      // Resolve the reference and press Enter: prepares the internal preview only.
      fireEvent.change(input, { target: { value: '3' } });
      fireEvent.keyDown(input, { key: ' ' });
      fireEvent.change(input, { target: { value: '16' } });
      fireEvent.keyDown(input, { key: 'Enter' });
      await waitFor(() => {
        expect(usePreviewStore.getState().slides[0]?.reference).toBe('John 3:16');
      });
      expect(useAudienceOutputStore.getState().publishedState).toBeNull();
      expect(useLiveStore.getState().queue).toHaveLength(0);
    } finally {
      globalThis.fetch = originalFetch;
    }
  });
});

describe('Speakers remediation', () => {
  it('prepares lower thirds in Preview only and has no Live hide actions', async () => {
    const speaker = useAppStore.getState().addSpeaker({
      name: 'Pastor Ada',
      title: 'Lead Pastor',
      description: 'Guest minister',
    });
    const liveBefore = seedLiveProgram();
    window.location.hash = '#/speakers';
    render(<App />);

    expect(screen.queryByRole('button', { name: /Hide lower third/i })).toBeNull();
    expect(screen.queryByRole('button', { name: /Hide on output/i })).toBeNull();
    expect(screen.queryByText(/Showing:/i)).toBeNull();

    // Selecting the speaker prepares the internal preview only until Project.
    const listItem = document.querySelector('.list-item') as HTMLElement;
    fireEvent.click(listItem);
    await waitFor(() => {
      expect(usePreviewStore.getState().speakerCard?.name).toBe('Pastor Ada');
    });
    expect(usePreviewStore.getState().sourceId).toBe(speaker.id);
    expect(useAudienceOutputStore.getState().publishedState).toBeNull();
    expectLiveUnchanged(liveBefore);

    // The Preview lower-third button prepares the same Preview-only card.
    fireEvent.click(screen.getByRole('button', { name: 'Preview lower third' }));
    expect(usePreviewStore.getState().speakerCard?.name).toBe('Pastor Ada');
    expectLiveUnchanged(liveBefore);

    // Editing the prepared speaker refreshes the internal preview only.
    fireEvent.change(screen.getByPlaceholderText('e.g. Pastor John Adewale'), {
      target: { value: 'Pastor Grace' },
    });
    await waitFor(() => {
      expect(usePreviewStore.getState().speakerCard?.name).toBe('Pastor Grace');
    });

    expectLiveUnchanged(liveBefore);
  });
});

describe('Shared internal preview regression protection', () => {
  it('prepares every production workspace in the shared internal preview without publishing', () => {
    const liveBefore = seedLiveProgram();
    const features = ['bible', 'prayers', 'announcements', 'hymns', 'notes', 'testimony'] as const;
    for (const feature of features) {
      act(() => {
        preparePreview({
          slides: [createSlide('title', { title: `Preview ${feature}` })],
          title: `Preview ${feature}`,
          feature,
        });
      });
      expect(usePreviewStore.getState().title).toBe(`Preview ${feature}`);
      expect(usePreviewStore.getState().feature).toBe(feature);
      expect(useAudienceOutputStore.getState().publishedState).toBeNull();
      expectLiveUnchanged(liveBefore);
      act(() => {
        usePreviewStore.getState().clearPreview();
        syncPreviewOutput();
      });
    }
  });
});

describe('Studio Mode requirement (UI)', () => {
  it('does not require Studio Mode or any OBS Preview scene', () => {
    useObsStore.setState({
      status: 'connected',
      error: null,
      sceneName: 'Program Scene',
      obsVersion: '30.2.0',
      studioModeEnabled: false,
      previewSceneName: null,
      outputSourceFound: true,
      outputSourceNames: ['ORIENS Audience Output'],
      lastMessage: null,
    });

    window.location.hash = '#/settings';
    const { unmount } = render(<App />);
    const nav = document.querySelector('.settings-nav') as HTMLElement;
    fireEvent.click(within(nav).getByRole('tab', { name: 'OBS & output' }));
    expect(screen.getByText(/Studio Mode is off. That is fine/i)).toBeInTheDocument();
    unmount();

    window.location.hash = '#/';
    render(<App />);
    expect(screen.getByText(/ORIENS never changes OBS scenes/i)).toBeInTheDocument();
  });
});
