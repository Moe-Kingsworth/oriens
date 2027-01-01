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
import { usePreviewStore } from '../src/store/previewStore';
import { useAudienceOutputStore } from '../src/store/audienceOutputStore';
import { useLiveStore } from '../src/store/liveStore';
import { useAppStore } from '../src/store/appStore';
import { useBibleStore } from '../src/store/bibleStore';
import {
  prepareContent,
  projectSelected,
  stopProjection,
} from '../src/lib/live/presentationRouting';
import { initPreviewChannelBridge } from '../src/lib/live/previewBridge';
import { buildUrgentAnnouncementSlide } from '../src/lib/live/urgentAnnouncement';
import { lfcTemplateRoot, resetAppStore, resetLiveStore } from './helpers';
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
    render(<App />);
    expect(screen.getByText(/Audience output · single persistent output/i)).toBeInTheDocument();
    expect(screen.getByText(/Internal preview · control panel only/i)).toBeInTheDocument();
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

  it('forces bottom positioning even when saved feature settings still say centre', () => {
    const choir: ChoirLyrics = {
      id: 'c1',
      title: 'Choir Song',
      lines: ['Line one', 'Line two'],
      createdAt: '',
      updatedAt: '',
    };
    const slide = choirLyricsToSlides(choir)[0];
    const savedStyle = makeFeatureStyle('choir', { contentVertical: 'center' });
    expect(savedStyle.contentVertical).toBe('bottom');
    const { container } = render(
      <FeatureSlide
        slide={{ ...slide, featureStyle: savedStyle }}
        feature="choir"
        style={savedStyle}
        mediaTypes={{}}
      />,
    );
    const content = container.querySelector('.feature-content') as HTMLElement;
    expect(content).toBeTruthy();
    expect(content.style.justifyContent).toBe('flex-end');
    const root = container.querySelector('.slide.feature-choir-liner') as HTMLElement;
    expect(root.className).toContain('feature-transparent-host');
    expect(container.querySelector('.choir-liner')).toBeTruthy();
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
        slide={{
          ...slide,
          source: { ...(slide.source ?? { kind: 'announcement' }), refId: 'urgent-scroll' },
          featureStyle: style,
        }}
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
        slide={{
          ...slide,
          source: { ...(slide.source ?? { kind: 'announcement' }), refId: 'urgent-scroll' },
          featureStyle: style,
        }}
        theme={makeTheme()}
        mediaTypes={{}}
      />,
    );
    expect(container.querySelector('.feature-urgent-announcement')).toBeTruthy();
    expect(container.querySelector('.urgent-lt-indicator')).toBeTruthy();
    expect(container.querySelector('.urgent-lt-image')).toBeNull();
    expect(container.querySelector('.ref-sd')).toBeNull();
  });

  it('renders a regular urgent announcement with the original announcement template', () => {
    const slide = announcementToFeatureSlides(announcement({ urgent: true }))[0];
    const style = makeFeatureStyle('announcements');
    const { container } = render(
      <SlideRenderer
        slide={{ ...slide, featureStyle: style }}
        theme={makeTheme()}
        mediaTypes={{}}
      />,
    );
    expect(container.querySelector('.feature-urgent-announcement')).toBeNull();
    const template = lfcTemplateRoot(container)!;
    expect(template.querySelector('.sd.ct')).toBeTruthy();
    expect(template.querySelector('h2')?.textContent).toBe('Urgent Notice');
    expect(template.querySelector('.bd')?.textContent).toContain('Service starts at 10 AM');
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

describe('Phase 3 internal preview and audience output routing', () => {
  it('selecting content before Project updates only the internal preview', () => {
    act(() => {
      prepareContent({
        slides: [createSlide('scripture', { reference: 'John 3:16', body: 'Verse 16' })],
        title: 'John 3:16',
        feature: 'bible',
        format: 'fullscreen',
        index: 0,
        sourceId: 'bible:john:3-16',
        presentationKey: 'bible:john:3-16',
        deck: [createSlide('scripture', { reference: 'John 3:16', body: 'Verse 16' })],
      });
    });
    expect(usePreviewStore.getState().title).toBe('John 3:16');
    expect(useAudienceOutputStore.getState().projectionActive).toBe(false);
    expect(useAudienceOutputStore.getState().publishedState).toBeNull();
    expect(useLiveStore.getState().queue).toHaveLength(0);
  });

  it('Project publishes the selection and activates projection; later selections update the same output', () => {
    const cleanupBridge = initPreviewChannelBridge();
    try {
      act(() => {
        prepareContent({
          slides: [createSlide('scripture', { reference: 'John 3:16', body: 'Verse 16' })],
          title: 'John 3:16',
          feature: 'bible',
          format: 'fullscreen',
          index: 0,
          sourceId: 'bible:john:3-16',
          presentationKey: 'bible:john:3-16',
          deck: [createSlide('scripture', { reference: 'John 3:16', body: 'Verse 16' })],
        });
      });
      act(() => {
        expect(projectSelected()).toBe(true);
      });
      expect(useAudienceOutputStore.getState().projectionActive).toBe(true);
      expect(useAudienceOutputStore.getState().publishedState?.slide?.reference).toBe('John 3:16');

      act(() => {
        prepareContent({
          slides: [createSlide('hymn', { title: 'Amazing Grace', body: 'Line' })],
          title: 'Amazing Grace',
          feature: 'hymns',
          format: 'fullscreen',
          index: 0,
          sourceId: 'hymn:h1',
          presentationKey: 'hymn:h1',
          deck: [createSlide('hymn', { title: 'Amazing Grace', body: 'Line' })],
        });
      });
      expect(useAudienceOutputStore.getState().publishedState?.sourceTitle).toBe('Amazing Grace');

      // Stopping projection preserves the last published output.
      act(() => stopProjection());
      expect(useAudienceOutputStore.getState().projectionActive).toBe(false);
      expect(useAudienceOutputStore.getState().publishedState?.sourceTitle).toBe('Amazing Grace');
    } finally {
      cleanupBridge();
    }
  });
});
