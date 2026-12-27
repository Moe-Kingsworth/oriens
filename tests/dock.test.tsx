import { beforeEach, describe, expect, it } from 'vitest';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { App } from '../src/App';
import { useAppStore, flushPersist } from '../src/store/appStore';
import { useLiveStore } from '../src/store/liveStore';
import { useObsStore } from '../src/store/obsStore';
import { usePreviewStore } from '../src/store/previewStore';
import { usePreviewChannelStore } from '../src/store/previewChannelStore';
import { syncPreviewToChannel } from '../src/lib/live/previewBridge';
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
    previewSourceReady: false,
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
    expect(screen.getByTitle(/OBS WebSocket connection status/i)).toBeInTheDocument();
  });

  it('shows Home status overview without internal Preview or legacy Live controls', async () => {
    setRoute('#/');
    const { container } = render(<App />);
    expect(container.querySelector('.live-frame')).toBeNull();
    expect(screen.getByText(/On screen · OBS Program/i)).toBeInTheDocument();
    expect(screen.getByText(/Lower third · OBS Program/i)).toBeInTheDocument();
    expect(screen.getByText(/Prepared · OBS Preview/i)).toBeInTheDocument();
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

    // Simulate read-only Program status content via the internal Live store.
    act(() => {
      useLiveStore.getState().presentSlides(
        [
          createSlide('title', { kicker: 'SUNDAY SERVICE', title: 'Welcome Home' }),
          createSlide('scripture', {
            reference: 'John 3:16',
            body: 'For God so loved the world',
          }),
        ],
        'Sunday Service',
      );
      useLiveStore.getState().showLowerThird({
        name: 'Pastor Ada',
        title: 'Lead Pastor',
        description: '',
      });
    });
    expect(screen.getByText(/Sunday Service · 1\/2/)).toBeInTheDocument();

    // Prepare Preview content through the shared Preview store/channel.
    act(() => {
      usePreviewStore.getState().setPreview({
        slides: [createSlide('title', { title: 'Welcome Home' })],
        title: 'Dock Preview',
        feature: 'prayers',
      });
      syncPreviewToChannel();
    });
    expect(await screen.findByText(/Preview · not live/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'OBS Preview' })).toBeInTheDocument();
    const clearPreview = screen.getByRole('button', { name: 'Clear preview' });
    expect(clearPreview).toBeEnabled();

    // Dock actions only clear Preview; Live/Program status stays untouched.
    fireEvent.click(clearPreview);
    expect(usePreviewStore.getState().slides).toHaveLength(0);
    expect(usePreviewChannelStore.getState().active).toBe(false);
    const live = useLiveStore.getState();
    expect(live.queue).toHaveLength(2);
    expect(live.mode).toBe('live');
    expect(live.lowerThird.visible).toBe(true);
    expect(live.sourceTitle).toBe('Sunday Service');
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
      syncPreviewToChannel();
    });
    const liveBefore = {
      index: useLiveStore.getState().index,
      mode: useLiveStore.getState().mode,
      queue: useLiveStore.getState().queue.length,
      sourceTitle: useLiveStore.getState().sourceTitle,
    };

    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    expect(usePreviewStore.getState().index).toBe(1);
    expect(usePreviewChannelStore.getState().state.index).toBe(1);
    fireEvent.click(screen.getByRole('button', { name: 'Prev' }));
    expect(usePreviewStore.getState().index).toBe(0);
    expect(usePreviewChannelStore.getState().state.index).toBe(0);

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

  it('previews a programme item through the shared OBS Preview channel only', async () => {
    setRoute('#/');
    const store = useAppStore.getState();
    const programme = store.addProgramme({ title: 'Sunday', type: 'sunday', date: '2026-12-27' });
    store.addProgrammeItem(programme.id, { kind: 'section', title: 'Opening Prayer' });
    store.addProgrammeItem(programme.id, { kind: 'section', title: 'Worship' });
    await flushPersist();

    const { container } = render(<App />);
    const item = screen.getByRole('button', { name: /Opening Prayer/ });
    fireEvent.click(item);
    expect(await screen.findByText(/Preview · not live/)).toBeInTheDocument();
    // Programme content is on the shared Preview channel and Preview store only.
    expect(usePreviewStore.getState().title).toBe('Opening Prayer');
    expect(usePreviewChannelStore.getState().active).toBe(true);
    expect(usePreviewChannelStore.getState().state.sourceTitle).toBe('Opening Prayer');
    // Nothing has been sent live or transitioned to Program.
    expect(useLiveStore.getState().queue).toHaveLength(0);
    expect(screen.queryByRole('button', { name: /Send to (Live|output)/i })).toBeNull();
    expect(container.querySelector('.live-frame')).toBeNull();
  });
});
