import { beforeEach, describe, expect, it } from 'vitest';
import {
  buildLiveState,
  collectLiveMediaIds,
  computeTickerText,
} from '../src/lib/live/buildLiveState';
import { createSlide } from '../src/lib/slides/generate';
import { defaultSettings } from '../src/lib/defaults';
import { useAppStore } from '../src/store/appStore';
import { useLiveStore } from '../src/store/liveStore';
import type { Announcement } from '../src/types';
import { resetAppStore, resetLiveStore } from './helpers';

const announcement = (overrides: Partial<Announcement>): Announcement => ({
  id: Math.random().toString(36),
  title: 'Notice',
  description: '',
  date: '',
  expiryDate: '',
  urgent: false,
  createdAt: '',
  updatedAt: '',
  ...overrides,
});

describe('computeTickerText', () => {
  it('combines active urgent announcements with custom text', () => {
    const text = computeTickerText(
      { enabled: true, text: 'Youth vigil Friday', includeUrgent: true },
      [
        announcement({ title: 'Urgent prayer', description: 'Starts at 6 PM', urgent: true }),
        announcement({ title: 'Expired urgent', urgent: true, expiryDate: '2020-01-01' }),
        announcement({ title: 'Normal notice', urgent: false }),
      ],
      '2026-06-15',
    );
    expect(text).toContain('Urgent prayer — Starts at 6 PM');
    expect(text).not.toContain('Expired urgent');
    expect(text).not.toContain('Normal notice');
    expect(text).toContain('Youth vigil Friday');
  });

  it('omits urgent announcements when includeUrgent is false', () => {
    const text = computeTickerText(
      { enabled: true, text: 'Custom', includeUrgent: false },
      [announcement({ title: 'Urgent', urgent: true })],
      '2026-06-15',
    );
    expect(text).toBe('Custom');
  });
});

describe('buildLiveState', () => {
  it('produces a complete snapshot including theme, display and media types', () => {
    const settings = defaultSettings();
    settings.theme.backgroundImageId = 'bg1';
    const slide = createSlide('media', { mediaId: 'm1' });
    const state = buildLiveState({
      revision: 4,
      mode: 'live',
      slide,
      index: 0,
      total: 1,
      sourceTitle: 'Test',
      lowerThird: {
        visible: true,
        name: 'Pastor',
        title: 'Senior Pastor',
        description: '',
        photoMediaId: 'p1',
      },
      settings,
      announcements: [],
      media: [
        {
          id: 'm1',
          name: 'a',
          category: 'image',
          mime: 'image/png',
          size: 1,
          hash: 'h',
          tags: [],
          createdAt: '',
        },
        {
          id: 'p1',
          name: 'b',
          category: 'speaker-photo',
          mime: 'image/jpeg',
          size: 1,
          hash: 'h',
          tags: [],
          createdAt: '',
        },
        {
          id: 'bg1',
          name: 'c',
          category: 'background',
          mime: 'image/webp',
          size: 1,
          hash: 'h',
          tags: [],
          createdAt: '',
        },
      ],
      now: 123,
    });
    expect(state.revision).toBe(4);
    expect(state.updatedAt).toBe(123);
    expect(state.mode).toBe('live');
    expect(state.display).toEqual(settings.display);
    expect(state.mediaTypes).toEqual({ m1: 'image/png', p1: 'image/jpeg', bg1: 'image/webp' });
    expect(state.lowerThird.options).toEqual(settings.lowerThird);
    expect(state.lowerThird.appearance).toEqual(settings.theme.lowerThird);
    expect(collectLiveMediaIds(state).sort()).toEqual(['bg1', 'm1', 'p1']);
  });
});

describe('live presentation state machine', () => {
  beforeEach(async () => {
    await resetAppStore();
    resetLiveStore();
  });

  const slides = [
    createSlide('title', { title: 'One' }),
    createSlide('content', { title: 'Two' }),
    createSlide('content', { title: 'Three' }),
  ];

  it('presents slides and navigates next/previous with bounds', () => {
    const live = useLiveStore.getState();
    live.presentSlides(slides, 'Test Deck');
    const state = useLiveStore.getState();
    expect(state.mode).toBe('live');
    expect(state.sourceTitle).toBe('Test Deck');
    expect(state.liveState.slide?.title).toBe('One');
    expect(state.liveState.total).toBe(3);

    useLiveStore.getState().next();
    expect(useLiveStore.getState().index).toBe(1);
    expect(useLiveStore.getState().liveState.slide?.title).toBe('Two');

    useLiveStore.getState().next();
    useLiveStore.getState().next();
    expect(useLiveStore.getState().index).toBe(2);

    useLiveStore.getState().prev();
    expect(useLiveStore.getState().index).toBe(1);

    useLiveStore.getState().prev();
    useLiveStore.getState().prev();
    expect(useLiveStore.getState().index).toBe(0);
  });

  it('jumps to a specific slide', () => {
    useLiveStore.getState().presentSlides(slides, 'Test Deck', 2);
    expect(useLiveStore.getState().index).toBe(2);
    useLiveStore.getState().goTo(99);
    expect(useLiveStore.getState().index).toBe(2);
    useLiveStore.getState().goTo(-5);
    expect(useLiveStore.getState().index).toBe(0);
  });

  it('blanks, hides, shows and toggles blank without losing the queue', () => {
    useLiveStore.getState().presentSlides(slides, 'Test Deck');
    useLiveStore.getState().blank();
    expect(useLiveStore.getState().mode).toBe('blank');
    expect(useLiveStore.getState().liveState.mode).toBe('blank');
    expect(useLiveStore.getState().queue).toHaveLength(3);

    useLiveStore.getState().toggleBlank();
    expect(useLiveStore.getState().mode).toBe('live');

    useLiveStore.getState().hide();
    expect(useLiveStore.getState().mode).toBe('hidden');
    useLiveStore.getState().show();
    expect(useLiveStore.getState().mode).toBe('live');
  });

  it('unblanks when the operator navigates to another slide', () => {
    useLiveStore.getState().presentSlides(slides, 'Test Deck');
    useLiveStore.getState().blank();
    useLiveStore.getState().next();
    expect(useLiveStore.getState().mode).toBe('live');
    expect(useLiveStore.getState().index).toBe(1);
  });

  it('does nothing when presenting an empty slide list', () => {
    useLiveStore.getState().presentSlides([], 'Empty');
    expect(useLiveStore.getState().queue).toHaveLength(0);
    expect(useLiveStore.getState().mode).toBe('hidden');
  });

  it('stops and clears the queue', () => {
    useLiveStore.getState().presentSlides(slides, 'Test Deck');
    useLiveStore.getState().stop();
    const state = useLiveStore.getState();
    expect(state.queue).toHaveLength(0);
    expect(state.sourceTitle).toBe('');
    expect(state.mode).toBe('hidden');
    expect(state.liveState.slide).toBeNull();
  });

  it('increments the revision each time state is published', () => {
    useLiveStore.getState().presentSlides(slides, 'Test Deck');
    const first = useLiveStore.getState().liveState.revision;
    useLiveStore.getState().next();
    const second = useLiveStore.getState().liveState.revision;
    expect(second).toBeGreaterThan(first);
  });

  it('shares the lower third snapshot with the output and hides it independently', () => {
    useLiveStore.getState().showLowerThird({
      name: 'Pastor Ada',
      title: 'Lead Pastor',
      description: 'Guest',
      photoMediaId: 'photo1',
    });
    let state = useLiveStore.getState();
    expect(state.lowerThird.visible).toBe(true);
    expect(state.liveState.lowerThird).toMatchObject({ visible: true, name: 'Pastor Ada' });
    expect(state.liveState.lowerThird.options.showName).toBe(true);

    useLiveStore.getState().hideLowerThird();
    state = useLiveStore.getState();
    expect(state.lowerThird.visible).toBe(false);
    expect(state.liveState.lowerThird.visible).toBe(false);
    expect(state.lowerThird.name).toBe('Pastor Ada');
  });

  it('publishes updated ticker text when settings change', () => {
    useLiveStore.getState().presentSlides(slides, 'Test Deck');
    useAppStore.getState().updateTickerSettings({ enabled: true, text: 'Hello church' });
    useLiveStore.getState().refresh();
    const ticker = useLiveStore.getState().liveState.ticker;
    expect(ticker.enabled).toBe(true);
    expect(ticker.text).toBe('Hello church');
  });

  it('presents a full presentation from a start index', () => {
    useLiveStore.getState().presentPresentation(
      {
        id: 'pres1',
        title: 'Sunday',
        description: '',
        slides,
        createdAt: '',
        updatedAt: '',
      },
      1,
    );
    const state = useLiveStore.getState();
    expect(state.presentationId).toBe('pres1');
    expect(state.index).toBe(1);
    expect(state.liveState.slide?.title).toBe('Two');
  });
});
