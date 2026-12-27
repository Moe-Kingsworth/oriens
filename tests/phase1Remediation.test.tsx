import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { App } from '../src/App';
import { preparePreview, syncPreviewToChannel } from '../src/lib/live/previewBridge';
import { createSlide } from '../src/lib/slides/generate';
import { useAppStore } from '../src/store/appStore';
import { useBibleStore } from '../src/store/bibleStore';
import { useLiveStore } from '../src/store/liveStore';
import { useObsStore } from '../src/store/obsStore';
import { usePreviewChannelStore } from '../src/store/previewChannelStore';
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
    previewSourceReady: false,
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

describe('Dock remediation (Preview-only)', () => {
  it('removes the legacy LiveControls workflow and never mutates Live from Dock actions', async () => {
    const ensurePreviewSource = vi.fn(async () => true);
    const refreshPreviewSource = vi.fn(async () => true);
    const disconnect = vi.fn(async () => undefined);
    useObsStore.setState({
      status: 'connected',
      error: null,
      sceneName: 'Program Scene',
      obsVersion: '30.2.0',
      studioModeEnabled: true,
      previewSceneName: 'ORIENS Preview',
      previewSourceReady: true,
      lastMessage: null,
      ensurePreviewSource,
      refreshPreviewSource,
      disconnect,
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

    // Preview-only OBS controls exist and call the safe Preview operations.
    fireEvent.click(screen.getByRole('button', { name: 'Update OBS Preview' }));
    expect(ensurePreviewSource).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole('button', { name: 'Refresh Preview' }));
    expect(refreshPreviewSource).toHaveBeenCalledTimes(1);

    // No legacy OBS store methods remain exposed.
    const obsState = useObsStore.getState();
    expect('ensureSource' in obsState).toBe(false);
    expect('setSourceVisible' in obsState).toBe(false);
    expect('refreshSource' in obsState).toBe(false);

    expectLiveUnchanged(liveBefore);
  });

  it('clears only Preview from the Dock, never Live/Program status', async () => {
    const liveBefore = seedLiveProgram();
    window.location.hash = '#/';
    render(<App />);
    act(() => {
      usePreviewStore.getState().setPreview({
        slides: [createSlide('title', { title: 'Prepared' })],
        title: 'Prepared',
        feature: 'prayers',
      });
      syncPreviewToChannel();
    });
    expect(await screen.findByText(/Preview · not live/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Clear preview' }));
    expect(usePreviewStore.getState().slides).toHaveLength(0);
    expect(usePreviewChannelStore.getState().active).toBe(false);
    expectLiveUnchanged(liveBefore);
  });
});

describe('Settings OBS remediation', () => {
  it('removes legacy ensureSource/setSourceVisible/refreshSource controls and uses Preview-only operations', () => {
    const ensurePreviewSource = vi.fn(async () => true);
    const refreshPreviewSource = vi.fn(async () => true);
    useObsStore.setState({
      status: 'connected',
      error: null,
      sceneName: 'Program Scene',
      obsVersion: '30.2.0',
      studioModeEnabled: true,
      previewSceneName: 'ORIENS Preview',
      previewSourceReady: true,
      lastMessage: null,
      ensurePreviewSource,
      refreshPreviewSource,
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
    ]) {
      expect(screen.queryByRole('button', { name })).toBeNull();
    }

    fireEvent.click(screen.getByRole('button', { name: 'Update OBS Preview source' }));
    expect(ensurePreviewSource).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole('button', { name: 'Refresh OBS Preview source' }));
    expect(refreshPreviewSource).toHaveBeenCalledTimes(1);

    const obsState = useObsStore.getState();
    expect('ensureSource' in obsState).toBe(false);
    expect('setSourceVisible' in obsState).toBe(false);
    expect('refreshSource' in obsState).toBe(false);
    expect(screen.getByText(/ORIENS never changes the\s+Program scene/i)).toBeInTheDocument();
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
      syncPreviewToChannel();
    });

    fireEvent.keyDown(document.body, { key: 'ArrowRight' });
    expect(usePreviewStore.getState().index).toBe(1);
    expect(usePreviewChannelStore.getState().state.index).toBe(1);
    fireEvent.keyDown(document.body, { key: 'PageDown' });
    expect(usePreviewStore.getState().index).toBe(2);
    expect(usePreviewChannelStore.getState().state.index).toBe(2);
    fireEvent.keyDown(document.body, { key: 'ArrowLeft' });
    expect(usePreviewStore.getState().index).toBe(1);
    expect(usePreviewChannelStore.getState().state.index).toBe(1);
    fireEvent.keyDown(document.body, { key: 'PageUp' });
    expect(usePreviewStore.getState().index).toBe(0);
    expect(usePreviewChannelStore.getState().state.index).toBe(0);

    // Enter publishes the selected content to OBS Preview only.
    const revisionBeforeEnter = usePreviewChannelStore.getState().state.revision;
    fireEvent.keyDown(document.body, { key: 'Enter' });
    expect(usePreviewChannelStore.getState().state.revision).toBeGreaterThan(revisionBeforeEnter);
    expect(usePreviewChannelStore.getState().state.slide?.title).toBe('Preview One');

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
    const channelRevisionBefore = usePreviewChannelStore.getState().state.revision;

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
    expect(usePreviewChannelStore.getState().state.revision).toBe(channelRevisionBefore);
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

      // Track publishes to confirm Enter only accepted the suggestion; the
      // global Enter shortcut must not execute a second publish action.
      const originalPublish = usePreviewChannelStore.getState().publish;
      const publishSpy = vi.fn((state: Parameters<typeof originalPublish>[0]) => {
        originalPublish(state);
      });
      usePreviewChannelStore.setState({ publish: publishSpy });
      try {
        fireEvent.keyDown(input, { key: 'Enter' });
        expect(input.value).toBe('John ');
        expect(document.querySelector('.ref-stage-chip.active')?.textContent).toContain('Chapter');
        expect(publishSpy.mock.calls.length).toBeLessThanOrEqual(1);
        expect(screen.queryByText(/^Selected /)).toBeNull();
        expect(useLiveStore.getState().queue).toHaveLength(0);
      } finally {
        usePreviewChannelStore.setState({ publish: originalPublish });
      }

      // Resolve the reference and press Enter: prepares and publishes to OBS Preview.
      fireEvent.change(input, { target: { value: '3' } });
      fireEvent.keyDown(input, { key: ' ' });
      fireEvent.change(input, { target: { value: '16' } });
      const revisionBefore = usePreviewChannelStore.getState().state.revision;
      fireEvent.keyDown(input, { key: 'Enter' });
      await waitFor(() => {
        expect(usePreviewChannelStore.getState().state.slide?.reference).toBe('John 3:16');
      });
      expect(usePreviewChannelStore.getState().state.revision).toBeGreaterThan(revisionBefore);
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

    // Selecting the speaker prepares the shared Preview and OBS Preview channel.
    const listItem = document.querySelector('.list-item') as HTMLElement;
    fireEvent.click(listItem);
    await waitFor(() => {
      expect(usePreviewStore.getState().speakerCard?.name).toBe('Pastor Ada');
    });
    expect(usePreviewStore.getState().sourceId).toBe(speaker.id);
    expect(usePreviewChannelStore.getState().active).toBe(true);
    expect(usePreviewChannelStore.getState().state.lowerThird.kind).toBe('speaker');
    expect(usePreviewChannelStore.getState().state.lowerThird.name).toBe('Pastor Ada');
    expectLiveUnchanged(liveBefore);

    // The Preview lower-third button prepares the same Preview-only card.
    fireEvent.click(screen.getByRole('button', { name: 'Preview lower third' }));
    expect(usePreviewStore.getState().speakerCard?.name).toBe('Pastor Ada');
    expectLiveUnchanged(liveBefore);

    // Editing the prepared speaker refreshes Preview/OBS Preview only.
    fireEvent.change(screen.getByPlaceholderText('e.g. Pastor John Adewale'), {
      target: { value: 'Pastor Grace' },
    });
    await waitFor(() => {
      expect(usePreviewStore.getState().speakerCard?.name).toBe('Pastor Grace');
    });
    expect(usePreviewChannelStore.getState().state.lowerThird.name).toBe('Pastor Grace');
    expectLiveUnchanged(liveBefore);
  });
});

describe('Shared Preview channel regression protection', () => {
  it('publishes every production workspace through the shared Preview channel', () => {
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
      const channel = usePreviewChannelStore.getState();
      expect(channel.active).toBe(true);
      expect(channel.state.sourceTitle).toBe(`Preview ${feature}`);
      const renderedTitle =
        channel.state.slide?.title ??
        channel.state.lowerThird.noteHeading ??
        channel.state.lowerThird.name;
      expect(renderedTitle).toBe(`Preview ${feature}`);
      expect(usePreviewStore.getState().feature).toBe(feature);
      expectLiveUnchanged(liveBefore);
      act(() => {
        usePreviewStore.getState().clearPreview();
        syncPreviewToChannel();
      });
    }
  });
});

describe('Studio Mode requirement (UI)', () => {
  it('shows an actionable enable-Studio-Mode message in Settings and Dock when Studio Mode is off', () => {
    useObsStore.setState({
      status: 'connected',
      error: null,
      sceneName: 'Program Scene',
      obsVersion: '30.2.0',
      studioModeEnabled: false,
      previewSceneName: null,
      previewSourceReady: false,
      lastMessage: null,
    });

    window.location.hash = '#/settings';
    const { unmount } = render(<App />);
    const nav = document.querySelector('.settings-nav') as HTMLElement;
    fireEvent.click(within(nav).getByRole('tab', { name: 'OBS & output' }));
    expect(screen.getByText(/Enable Studio Mode in OBS Studio/i)).toBeInTheDocument();
    expect(screen.getAllByText(/Studio Mode required/i).length).toBeGreaterThan(0);
    unmount();

    window.location.hash = '#/';
    render(<App />);
    expect(screen.getByText(/Enable Studio Mode in OBS Studio/i)).toBeInTheDocument();
    expect(screen.getByText(/enable Studio Mode in OBS for Preview/i)).toBeInTheDocument();
  });
});
