import { beforeEach, describe, expect, it } from 'vitest';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { App } from '../src/App';
import { useAppStore, flushPersist } from '../src/store/appStore';
import { useLiveStore } from '../src/store/liveStore';
import { useObsStore } from '../src/store/obsStore';
import { usePreviewStore } from '../src/store/previewStore';
import { usePreviewChannelStore } from '../src/store/previewChannelStore';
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
    sourceReady: false,
    sourceVisible: null,
    lastMessage: null,
  });
});

describe('ORIENS OBS dock', () => {
  it('shows ORIENS branding, pill navigation, status chips and every existing module', () => {
    setRoute('#/');
    const { container } = render(<App />);
    expect(screen.getByText('ORIENS')).toBeInTheDocument();
    const nav = container.querySelector('nav.dock-pills');
    expect(nav).toBeTruthy();
    for (const label of [
      'Dock',
      'Programme',
      'Slides',
      'Bible',
      'Hymns',
      'Prayer',
      'Announce',
      'Lower 3rd',
      'Sermon',
      'Testimony',
      'Media',
      'Setup',
    ]) {
      expect(within(nav as HTMLElement).getByText(label)).toBeInTheDocument();
    }
    // Status chips: output and OBS connection plus broadcast state.
    const chips = Array.from(document.querySelectorAll('.dock-chip')).map((el) => el.textContent);
    expect(chips.some((text) => /Output/i.test(text || ''))).toBe(true);
    expect(chips.some((text) => /OBS/i.test(text || ''))).toBe(true);
    expect(screen.getByTitle(/OBS WebSocket connection status/i)).toBeInTheDocument();
  });

  it('renders the 16:9 preview, active output rows and clear-all controls', () => {
    setRoute('#/');
    const { container } = render(<App />);
    expect(container.querySelector('.live-frame .stage-viewport-preview')).toBeInTheDocument();
    expect(screen.getByText('On screen')).toBeInTheDocument();
    expect(screen.getByText('Lower third')).toBeInTheDocument();
    const clearAll = screen.getByRole('button', { name: 'Clear all' });
    expect(clearAll).toBeDisabled();

    // Present a slide and lower third: rows update and clear-all becomes available.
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

    const liveStore = useLiveStore.getState();
    expect(liveStore.liveState.slide?.title).toBe('Welcome Home');
    expect(liveStore.mode).toBe('live');

    // Clear all hides the presentation, clears the lower third and disables itself.
    fireEvent.click(clearAll);
    const cleared = useLiveStore.getState();
    expect(cleared.queue).toHaveLength(0);
    expect(cleared.mode).toBe('hidden');
    expect(cleared.lowerThird.visible).toBe(false);
  });

  it('supports next/previous, blank/restore and hide/show controls', () => {
    setRoute('#/');
    render(<App />);
    act(() => {
      useLiveStore
        .getState()
        .presentSlides(
          [createSlide('title', { title: 'One' }), createSlide('title', { title: 'Two' })],
          'Deck',
        );
    });
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    expect(useLiveStore.getState().index).toBe(1);
    fireEvent.click(screen.getByRole('button', { name: /Previous slide/i }));
    expect(useLiveStore.getState().index).toBe(0);

    // Blank toggles from the control bar (the On screen row also has a Blank button).
    const controlBar = document.querySelector('.control-bar') as HTMLElement;
    fireEvent.click(within(controlBar).getByRole('button', { name: 'Blank' }));
    expect(useLiveStore.getState().mode).toBe('blank');
    fireEvent.click(within(controlBar).getByRole('button', { name: 'Restore' }));
    expect(useLiveStore.getState().mode).toBe('live');

    // "Hide" appears in the operator controls and in the On screen row.
    const hideButtons = screen.getAllByRole('button', { name: 'Hide' });
    fireEvent.click(hideButtons[0]);
    expect(useLiveStore.getState().mode).toBe('hidden');
    fireEvent.click(screen.getByRole('button', { name: 'Show' }));
    expect(useLiveStore.getState().mode).toBe('live');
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
    expect(container.querySelector('.live-frame')).toBeInTheDocument();
  });
});
