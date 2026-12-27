import { beforeEach, describe, expect, it } from 'vitest';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { App } from '../src/App';
import { FeatureSlide } from '../src/components/presentation/FeatureSlide';
import { SlideRenderer } from '../src/components/presentation/SlideRenderer';
import { makeTheme } from '../src/lib/defaults';
import { makeFeatureStyle } from '../src/lib/features';
import { announcementToFeatureSlides, choirLyricsToSlides } from '../src/lib/slides/features';
import { createSlide } from '../src/lib/slides/generate';
import { buildPreviewPresentation, usePreviewStore } from '../src/store/previewStore';
import { usePreviewChannelStore } from '../src/store/previewChannelStore';
import { useLiveStore } from '../src/store/liveStore';
import { useObsStore } from '../src/store/obsStore';
import { useAppStore } from '../src/store/appStore';
import { useBibleStore } from '../src/store/bibleStore';
import {
  ensureSafePreviewSlot,
  isPresentationOnAir,
  prepareContent,
  reconcileProgramPresentation,
} from '../src/lib/live/presentationRouting';
import { buildUrgentAnnouncementSlide } from '../src/lib/live/urgentAnnouncement';
import { resetAppStore, resetLiveStore } from './helpers';
import type { Announcement, ChoirLyrics } from '../src/types';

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
    programOutputChannel: null,
    previewChannels: [],
    previewTargetSlot: 0,
    previewUnavailableSlots: [],
    lastMessage: null,
  });
  useAppStore.getState().updateSettings({ quickActionsOpen: true });
  document.documentElement.dataset.uiTheme = 'dark';
});

describe('Phase 3 navigation', () => {
  it('shows primary production and supporting workspaces without Dock or standalone Sermon Notes', () => {
    window.location.hash = '#/';
    const { container } = render(<App />);
    const nav = container.querySelector('nav.dock-pills') as HTMLElement;
    expect(nav).toBeTruthy();
    const production = within(nav).getByRole('group', { name: 'Production' });
    const supporting = within(nav).getByRole('group', { name: 'Supporting' });
    for (const label of [
      'Bible',
      'Hymns & Songs',
      'Choir Lyrics',
      'Prayers',
      'Announcements',
      'Notes',
      'Testimonies',
    ]) {
      expect(within(production).getByText(label)).toBeInTheDocument();
    }
    for (const label of ['Programme', 'Presentations', 'Speakers', 'Media Library', 'Settings']) {
      expect(within(supporting).getByText(label)).toBeInTheDocument();
    }
    expect(within(nav).queryByText('Dock')).toBeNull();
    expect(within(nav).queryByText('Sermon Notes')).toBeNull();
  });

  it('redirects the old /sermon-notes route into the Notes workspace with the Sermon notes tab selected', () => {
    window.location.hash = '#/sermon-notes';
    render(<App />);
    expect(screen.getByText('Sermon notes')).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: /Sermon notes/ })).toHaveAttribute(
      'aria-selected',
      'true',
    );
  });

  it('keeps Home useful without reproducing navigation or a duplicate internal Preview', () => {
    window.location.hash = '#/';
    const { container } = render(<App />);
    expect(container.querySelector('.live-frame')).toBeNull();
    expect(screen.getByText(/On screen · OBS Program/i)).toBeInTheDocument();
    expect(screen.getByText(/Prepared · OBS Preview/i)).toBeInTheDocument();
  });
});

describe('Phase 3 Quick Actions layout', () => {
  it('renders workspace-specific Quick Actions in a reserved column', () => {
    window.location.hash = '#/bible';
    const { container } = render(<App />);
    const aside = container.querySelector('#workspace-quick-actions') as HTMLElement;
    expect(aside.className).toContain('open');
    expect(screen.getByRole('region', { name: 'Bible quick actions' })).toBeInTheDocument();
    expect(container.querySelector('.workspace-body')).toBeTruthy();
    expect(container.querySelector('.preview-stage-frame')).toBeNull();
    // The main workspace and the Quick Actions column are siblings in the grid.
    expect(aside.parentElement?.className).toContain('workspace-body');
  });

  it('does not show irrelevant actions for Settings', () => {
    window.location.hash = '#/settings';
    const { container } = render(<App />);
    expect(screen.queryByRole('button', { name: /Quick Actions/i })).toBeNull();
    const aside = container.querySelector('#workspace-quick-actions') as HTMLElement;
    expect(aside.className).not.toContain('open');
  });

  it('toggles Quick Actions without losing editing state', () => {
    window.location.hash = '#/notes';
    render(<App />);
    fireEvent.click(screen.getAllByRole('button', { name: 'New note' })[0]);
    const heading = screen.getByPlaceholderText('e.g. Faith pleases God') as HTMLInputElement;
    fireEvent.change(heading, { target: { value: 'Editing survives' } });
    const toggle = screen.getByRole('button', { name: /Quick Actions/i, expanded: true });
    fireEvent.click(toggle);
    expect(heading.value).toBe('Editing survives');
    fireEvent.click(toggle);
    expect(heading.value).toBe('Editing survives');
  });
});

describe('Phase 3 Bible vertical verse display', () => {
  it('displays actual verse text vertically, selects individual verses and ranges', async () => {
    const originalFetch = mockTranslationFetch();
    try {
      await useBibleStore.getState().init();
      window.location.hash = '#/bible';
      render(<App />);
      const verseList = await screen.findByRole('listbox', { name: /John 3 verses/i });
      const rows = within(verseList).getAllByRole('option');
      expect(rows.length).toBeGreaterThan(10);
      const verse16 = within(verseList).getByRole('option', { name: /16\s+For God so loved/i });
      expect(verse16.textContent).toContain('For God so loved the world');
      // Clicking a verse selects it and prepares that verse in Preview.
      fireEvent.click(verse16);
      await waitFor(() => {
        expect(usePreviewStore.getState().slides[0]?.reference).toBe('John 3:16');
      });
      expect(verse16).toHaveAttribute('aria-selected', 'true');
      // Shift-click creates a range.
      const verse17 = within(verseList).getByRole('option', { name: /17\s+/i });
      fireEvent.click(verse17, { shiftKey: true });
      await waitFor(() => {
        expect(usePreviewStore.getState().slides[0]?.reference).toBe('John 3:16-17');
      });
      expect(usePreviewStore.getState().feature).toBe('bible');
      expect(useLiveStore.getState().queue).toHaveLength(0);
    } finally {
      globalThis.fetch = originalFetch;
    }
  });
});

describe('Phase 3 Choir Lyrics audience output', () => {
  it('renders a bottom lyric liner, not a card', () => {
    const choir: ChoirLyrics = {
      id: 'c1',
      title: 'Choir Song',
      lines: ['Line one', 'Line two'],
      createdAt: '',
      updatedAt: '',
    };
    const slide = choirLyricsToSlides(choir)[0];
    const style = makeFeatureStyle('choir');
    const { container } = render(
      <FeatureSlide
        slide={{ ...slide, featureStyle: style }}
        feature="choir"
        style={style}
        mediaTypes={{}}
      />,
    );
    const root = container.querySelector('.slide.feature-choir.feature-choir-liner') as HTMLElement;
    expect(root).toBeTruthy();
    expect(container.querySelector('.choir-liner')).toBeTruthy();
    expect(container.querySelector('.ref-choir-line')?.textContent).toBe('Line one');
    // Not a feature-lower-third card wrapper.
    expect(container.querySelector('.feature-lt-panel')).toBeNull();
  });
});

describe('Phase 3 Urgent Announcement lower third', () => {
  const announcement = (overrides: Partial<Announcement>): Announcement => ({
    id: 'a1',
    title: 'Urgent Notice',
    description: 'Service starts at 10 AM',
    date: '',
    expiryDate: '',
    urgent: true,
    createdAt: '',
    updatedAt: '',
    ...overrides,
  });

  it('renders urgent indicator, heading, announcement text and optional image holder', () => {
    const slide = announcementToFeatureSlides(
      announcement({ scrollText: 'Youth vigil Friday', imageMediaId: 'img1' }),
    )[0];
    const style = makeFeatureStyle('announcements');
    const { container } = render(
      <SlideRenderer
        slide={{ ...slide, featureStyle: style }}
        theme={makeTheme()}
        mediaTypes={{ img1: 'image/png' }}
      />,
    );
    expect(container.querySelector('.urgent-lt-indicator')?.textContent).toContain('URGENT');
    expect(container.querySelector('.urgent-lt-headline')?.textContent).toBe('Urgent Notice');
    expect(container.querySelector('.urgent-lt-message')?.textContent).toContain(
      'Service starts at 10 AM',
    );
    expect(container.querySelector('.urgent-lt-image')).toBeTruthy();
  });

  it('remains complete without an image and does not render the ordinary bulletin body', () => {
    const slide = announcementToFeatureSlides(announcement({}))[0];
    const style = makeFeatureStyle('announcements');
    const { container } = render(
      <SlideRenderer
        slide={{ ...slide, featureStyle: style }}
        theme={makeTheme()}
        mediaTypes={{}}
      />,
    );
    expect(container.querySelector('.feature-urgent-announcement')).toBeTruthy();
    expect(container.querySelector('.urgent-lt-indicator')).toBeTruthy();
    expect(container.querySelector('.urgent-lt-image')).toBeNull();
    expect(container.querySelector('.ref-sd')).toBeNull();
  });

  it('builds urgent lower third from urgent announcements with scrolling text', () => {
    const slide = buildUrgentAnnouncementSlide([
      announcement({ id: 'a1', scrollText: 'Youth vigil Friday' }),
      announcement({ id: 'a2', urgent: false, title: 'Ordinary' }),
    ]);
    expect(slide?.title).toBe('Urgent Announcements');
    expect(slide?.urgent).toBe(true);
    expect(slide?.body).toContain('Youth vigil Friday');
    expect(slide?.body).not.toContain('Ordinary');
  });
});

describe('Phase 3 Preview and Program routing', () => {
  it('updates Live when selecting another item in the presentation already on air, otherwise Preview only', () => {
    const bibleKey = 'bible:john:3-3';
    const first = [createSlide('scripture', { reference: 'John 3:16', body: 'Verse 16' })];
    const second = [createSlide('scripture', { reference: 'John 3:17', body: 'Verse 17' })];
    act(() => {
      useLiveStore.getState().presentSlides(first, 'John 3:16', 0, null, 'fullscreen', bibleKey);
    });
    expect(isPresentationOnAir(bibleKey)).toBe(true);

    // Same presentation: update Live immediately (no transition).
    act(() => {
      prepareContent({
        slides: second,
        title: 'John 3:17',
        feature: 'bible',
        format: 'fullscreen',
        index: 0,
        sourceId: bibleKey,
        presentationKey: bibleKey,
        deck: second,
      });
    });
    expect(useLiveStore.getState().sourceTitle).toBe('John 3:17');
    expect(useLiveStore.getState().liveState.slide?.reference).toBe('John 3:17');

    // Different presentation: update Preview only; Program untouched.
    const hymnKey = 'hymn:h1';
    const hymnSlides = [createSlide('hymn', { title: 'Amazing Grace', body: 'Line' })];
    act(() => {
      prepareContent({
        slides: hymnSlides,
        title: 'Amazing Grace',
        feature: 'hymns',
        format: 'fullscreen',
        index: 0,
        sourceId: hymnKey,
        presentationKey: hymnKey,
        deck: hymnSlides,
      });
    });
    expect(useLiveStore.getState().sourceTitle).toBe('John 3:17');
    expect(useLiveStore.getState().liveState.slide?.reference).toBe('John 3:17');
    expect(usePreviewChannelStore.getState().state.sourceTitle).toBe('Amazing Grace');
  });

  it('fail-safe: unknown presentation identity only updates Preview', () => {
    act(() => {
      useLiveStore
        .getState()
        .presentSlides(
          [createSlide('title', { title: 'Live' })],
          'Live',
          0,
          null,
          'fullscreen',
          'bible:john:3-3',
        );
    });
    act(() => {
      prepareContent({
        slides: [createSlide('title', { title: 'Unknown' })],
        title: 'Unknown',
        feature: null,
        format: 'fullscreen',
        presentationKey: null,
      });
    });
    expect(useLiveStore.getState().sourceTitle).toBe('Live');
    expect(usePreviewStore.getState().title).toBe('Unknown');
  });

  it('moves Preview writes to a new slot when the active Preview source is promoted to OBS Program', () => {
    // OBS Program scene currently displays the first Preview source (`preview`).
    act(() => {
      useObsStore.setState({ programOutputChannel: 'preview', previewChannels: ['preview'] });
    });
    const moved = ensureSafePreviewSlot();
    expect(moved).toBe(true);
    expect(usePreviewChannelStore.getState().previewSlot).toBe(2);
    // Preparing new content publishes on preview:2, not the Program source channel.
    act(() => {
      prepareContent({
        slides: [createSlide('title', { title: 'New Preview' })],
        title: 'New Preview',
        feature: 'prayers',
        format: 'fullscreen',
        presentationKey: 'prayer:p1',
      });
    });
    expect(usePreviewChannelStore.getState().channels['preview:2']?.sourceTitle).toBe(
      'New Preview',
    );
  });

  it('adopts the on-air Preview source identity after an external OBS Studio Mode transition', () => {
    const key = 'choir:c1';
    const slides = [createSlide('content', { title: 'Choir line', feature: 'choir' })];
    act(() => {
      usePreviewStore.getState().setPreview({
        slides,
        title: 'Choir',
        feature: 'choir',
        presentationKey: key,
        sourceId: key,
        deck: slides,
      });
      const state = buildPreviewPresentation(
        usePreviewStore.getState(),
        useAppStore.getState().data.settings,
        [],
        null,
      );
      usePreviewChannelStore.getState().publish(state);
      // OBS Studio transitioned the preview source into Program (OBS connected
      // and the read-only Program channel inspection is verified).
      useObsStore.setState({
        status: 'connected',
        studioModeEnabled: true,
        programOutputChannel: 'preview',
        programChannelVerified: true,
      });
      reconcileProgramPresentation();
    });
    expect(useLiveStore.getState().presentationKey).toBe(key);
    expect(isPresentationOnAir(key)).toBe(true);
  });
});
