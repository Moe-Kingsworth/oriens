import { beforeEach, describe, expect, it } from 'vitest';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { App } from '../src/App';
import { useAppStore, flushPersist } from '../src/store/appStore';
import { useLiveStore } from '../src/store/liveStore';
import { useObsStore } from '../src/store/obsStore';
import { usePreviewStore } from '../src/store/previewStore';
import { useAudienceOutputStore } from '../src/store/audienceOutputStore';
import { syncPreviewOutput } from '../src/lib/live/previewBridge';
import { createSlide } from '../src/lib/slides/generate';
import { resetAppStore, resetLiveStore } from './helpers';

function setRoute(path: string) {
  window.location.hash = path;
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
});

describe('ORIENS OBS dock', () => {
  it('shows ORIENS branding, grouped workspace navigation, status chips and every workspace', () => {
    setRoute('#/');
    const { container } = render(<App />);
    expect(screen.getByText('ORIENS')).toBeInTheDocument();
    const nav = container.querySelector('nav.dock-pills');
    expect(nav).toBeTruthy();
    // Primary production workspaces and supporting workspaces are grouped.
    for (const group of ['Production', 'Supporting']) {
      expect(within(nav as HTMLElement).getByRole('group', { name: group })).toBeInTheDocument();
    }
    for (const label of [
      'Bible',
      'Hymns & Songs',
      'Choir Lyrics',
      'Prayers',
      'Announcements',
      'Notes',
      'Testimonies',
      'Programme',
      'Presentations',
      'Speakers',
      'Media Library',
      'Settings',
    ]) {
      expect(within(nav as HTMLElement).getByText(label)).toBeInTheDocument();
    }
    // Dock / Sermon Notes are not separate primary navigation destinations.
    expect(within(nav as HTMLElement).queryByText('Dock')).toBeNull();
    expect(within(nav as HTMLElement).queryByText('Sermon Notes')).toBeNull();
    // Status chips: output and OBS connection plus broadcast state.
    const chips = Array.from(document.querySelectorAll('.dock-chip')).map((el) => el.textContent);
    expect(chips.some((text) => /Output/i.test(text || ''))).toBe(true);
    expect(chips.some((text) => /OBS/i.test(text || ''))).toBe(true);
    expect(screen.getByTitle(/OBS WebSocket optional diagnostics status/i)).toBeInTheDocument();
  });

  it('shows Home status overview with one internal preview and projection controls, without legacy Live controls', async () => {
    setRoute('#/');
    const { container } = render(<App />);
    expect(container.querySelector('.internal-preview .live-frame')).toBeTruthy();
    expect(screen.getByText(/Audience output · single persistent output/i)).toBeInTheDocument();
    expect(screen.getByText(/Internal preview · control panel only/i)).toBeInTheDocument();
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
    ]) {
      expect(screen.queryByRole('button', { name })).toBeNull();
    }

    // Prepare Preview content through the shared internal Preview store.
    act(() => {
      usePreviewStore.getState().setPreview({
        slides: [createSlide('title', { title: 'Welcome Home' })],
        title: 'Dock Preview',
        feature: 'prayers',
      });
      syncPreviewOutput();
    });
    expect(await screen.findByText(/Preview only · not published/)).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: 'Project' }).length).toBeGreaterThan(0);
    const clearPreview = screen.getByRole('button', { name: 'Clear preview' });
    expect(clearPreview).toBeEnabled();

    // Clear preview only clears the internal preview; audience output untouched.
    fireEvent.click(clearPreview);
    expect(usePreviewStore.getState().slides).toHaveLength(0);
    expect(useAudienceOutputStore.getState().publishedState).toBeNull();
  });

  it('navigates prepared Preview content from Home and never mutates Live', async () => {
    setRoute('#/');
    render(<App />);
    act(() => {
      useLiveStore
        .getState()
        .presentSlides(
          [
            createSlide('title', { title: 'Live One' }),
            createSlide('title', { title: 'Live Two' }),
          ],
          'Program Deck',
        );
      usePreviewStore.getState().setPreview({
        slides: [
          createSlide('title', { title: 'Preview One' }),
          createSlide('title', { title: 'Preview Two' }),
        ],
        title: 'Preview Deck',
        feature: 'prayers',
      });
      syncPreviewOutput();
    });
    const liveBefore = {
      index: useLiveStore.getState().index,
      mode: useLiveStore.getState().mode,
      queue: useLiveStore.getState().queue.length,
      sourceTitle: useLiveStore.getState().sourceTitle,
    };

    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    expect(usePreviewStore.getState().index).toBe(1);
    expect(usePreviewStore.getState().index).toBe(1);
    fireEvent.click(screen.getByRole('button', { name: 'Prev' }));
    expect(usePreviewStore.getState().index).toBe(0);
    expect(usePreviewStore.getState().index).toBe(0);

    // No legacy LiveControls or Program-mutating shortcuts exist in the Dock.
    expect(document.querySelector('[aria-label="Live presentation controls"]')).toBeNull();
    expect(screen.queryByRole('button', { name: /^Blank$/i })).toBeNull();
    expect(screen.queryByRole('button', { name: /^Restore$/i })).toBeNull();
    expect(screen.queryByRole('button', { name: /^Hide$/i })).toBeNull();
    expect(screen.queryByRole('button', { name: /^Show$/i })).toBeNull();

    const liveAfter = useLiveStore.getState();
    expect(liveAfter.index).toBe(liveBefore.index);
    expect(liveAfter.mode).toBe(liveBefore.mode);
    expect(liveAfter.queue).toHaveLength(liveBefore.queue);
    expect(liveAfter.sourceTitle).toBe(liveBefore.sourceTitle);
  });

  it('previews a programme item in the internal preview only until Project', async () => {
    setRoute('#/');
    const store = useAppStore.getState();
    const programme = store.addProgramme({ title: 'Sunday', type: 'sunday', date: '2026-12-27' });
    store.addProgrammeItem(programme.id, { kind: 'section', title: 'Opening Prayer' });
    store.addProgrammeItem(programme.id, { kind: 'section', title: 'Worship' });
    await flushPersist();

    render(<App />);
    const item = screen.getByRole('button', { name: /Opening Prayer/ });
    fireEvent.click(item);
    expect(await screen.findByText(/Preview only · not published/)).toBeInTheDocument();
    expect(usePreviewStore.getState().title).toBe('Opening Prayer');
    expect(useAudienceOutputStore.getState().publishedState).toBeNull();
    expect(useLiveStore.getState().queue).toHaveLength(0);
    expect(screen.queryByRole('button', { name: /Send to (Live|output)/i })).toBeNull();
  });
});
