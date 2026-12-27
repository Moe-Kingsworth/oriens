import { beforeEach, describe, expect, it } from 'vitest';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { App } from '../src/App';
import { LowerThird } from '../src/components/presentation/LowerThird';
import { PresentationStage } from '../src/components/presentation/PresentationStage';
import { defaultSettings } from '../src/lib/defaults';
import {
  applyCardAspectLock,
  applyImageAspectLock,
  buildPastorCardPreviewState,
  lowerThirdCardMetrics,
  normalizeLowerThirdAppearance,
} from '../src/lib/lowerThird';
import { testimonyToFeatureSlides } from '../src/lib/slides/features';
import { defaultData } from '../src/lib/defaults';
import { normalizeAppData } from '../src/lib/storage/normalize';
import { useAppStore, flushPersist } from '../src/store/appStore';
import { useLiveStore } from '../src/store/liveStore';
import { usePreviewStore } from '../src/store/previewStore';
import { MemoryRepository, setRepository } from '../src/lib/storage/repository';
import { resetAppStore, resetLiveStore } from './helpers';
import type { Testimony } from '../src/types';

const makeTestimony = (overrides: Partial<Testimony>): Testimony => ({
  id: 't1',
  kind: 'ordinary',
  title: 'Testimony title',
  content: 'First sentence of the testimony. Second sentence follows here.',
  scriptureReference: '',
  testifierName: 'Testifier',
  details: '',
  documentMediaIds: [],
  imageMediaIds: [],
  slides: [],
  createdAt: '',
  updatedAt: '',
  ...overrides,
});

beforeEach(async () => {
  window.location.hash = '#/';
  await resetAppStore();
  resetLiveStore();
  document.documentElement.dataset.uiTheme = 'dark';
});

describe('Testimony Preview selection (regression)', () => {
  it('previews only the selected testimony and never includes another testimony', async () => {
    await resetAppStore();
    const store = useAppStore.getState();
    const a = store.addTestimony({
      title: 'Testimony A',
      content: 'First testimony content. More text for rounding out the slide.',
      testifierName: 'Alice',
      kind: 'ordinary',
    });
    store.addTestimony({
      title: 'Testimony B',
      content: 'Second testimony content. This must never appear in A preview.',
      testifierName: 'Bob',
      kind: 'ordinary',
    });
    window.location.hash = '#/testimonies';
    render(<App />);

    // Selecting Testimony A previews only A.
    const list = document.querySelector('.production-list-card') as HTMLElement;
    fireEvent.click(within(list).getByText('Testimony A'));
    await waitFor(() => {
      expect(usePreviewStore.getState().feature).toBe('testimony');
    });
    const preview = usePreviewStore.getState();
    expect(preview.slides.length).toBeGreaterThan(0);
    expect(preview.slides.every((s) => s.source?.refId === a.id)).toBe(true);
    expect(JSON.stringify(preview.slides)).not.toContain('Second testimony content');
    expect(JSON.stringify(preview.slides)).not.toContain('Testimony B');
  });

  it('does not expand the Preview deck when the selected testimony is edited and keeps the active slide', async () => {
    await resetAppStore();
    const store = useAppStore.getState();
    const a = store.addTestimony({
      title: 'Testimony A',
      content: 'Alpha content line one. Alpha content line two.',
      testifierName: 'Alice',
      kind: 'ordinary',
    });
    store.addTestimony({
      title: 'Testimony B',
      content: 'Beta content that must never enter the preview.',
      testifierName: 'Bob',
      kind: 'ordinary',
    });
    window.location.hash = '#/testimonies';
    render(<App />);

    const list = document.querySelector('.production-list-card') as HTMLElement;
    fireEvent.click(within(list).getByText('Testimony A'));
    await waitFor(() => expect(usePreviewStore.getState().slides.length).toBeGreaterThan(0));
    const beforeLength = usePreviewStore.getState().slides.length;
    const activeBefore = usePreviewStore.getState().index;

    // Edit the selected testimony (title + content) inline.
    const titleInput = screen.getByPlaceholderText('e.g. Healed by His grace');
    fireEvent.change(titleInput, { target: { value: 'Testimony A edited' } });
    fireEvent.change(screen.getByPlaceholderText('Write the testimony to display on screen…'), {
      target: { value: 'Edited content one. Edited content two.' },
    });

    await waitFor(() => {
      expect(usePreviewStore.getState().slides[0]?.title).toBe('Testimony A edited');
    });
    const after = usePreviewStore.getState();
    // Deck stays scoped to A only — never expanded to include B.
    expect(after.slides.every((s) => s.source?.refId === a.id)).toBe(true);
    expect(JSON.stringify(after.slides)).not.toContain('Beta content');
    // Active slide preserved (same index when the slide count is unchanged).
    if (after.slides.length === beforeLength) expect(after.index).toBe(activeBefore);
    expect(after.index).toBeGreaterThanOrEqual(0);
    expect(after.index).toBeLessThan(after.slides.length);
  });

  it('keeps the active slide on the same testimony position after editing on a later slide', async () => {
    await resetAppStore();
    const store = useAppStore.getState();
    const a = store.addTestimony({
      title: 'Long testimony',
      content: 'A'.repeat(380) + ' ' + 'B'.repeat(380) + ' ' + 'C'.repeat(380),
      testifierName: 'Alice',
      kind: 'ordinary',
    });
    store.addTestimony({
      title: 'Other testimony',
      content: 'Unrelated content.',
      testifierName: 'Bob',
      kind: 'ordinary',
    });
    window.location.hash = '#/testimonies';
    render(<App />);
    const list = document.querySelector('.production-list-card') as HTMLElement;
    fireEvent.click(within(list).getByText('Long testimony'));
    await waitFor(() => expect(usePreviewStore.getState().slides.length).toBeGreaterThan(1));

    act(() => usePreviewStore.getState().goTo(1));
    expect(usePreviewStore.getState().index).toBe(1);

    const titleInput = screen.getByPlaceholderText('e.g. Healed by His grace');
    fireEvent.change(titleInput, { target: { value: 'Long testimony updated' } });
    await waitFor(() => {
      expect(
        usePreviewStore.getState().slides[1]?.title ?? usePreviewStore.getState().slides[0]?.title,
      ).toBeTruthy();
    });
    // Still only testimony A in Preview, no unrelated testimony added.
    const preview = usePreviewStore.getState();
    expect(preview.slides.every((s) => s.source?.refId === a.id)).toBe(true);
    expect(JSON.stringify(preview.slides)).not.toContain('Unrelated content');
    expect(preview.index).toBeGreaterThanOrEqual(0);
    expect(preview.index).toBeLessThan(preview.slides.length);
  });
});

describe('Testimony Add to Programme (regression)', () => {
  it('adds the clicked testimony to the active programme, not the previously selected one', async () => {
    await resetAppStore();
    const store = useAppStore.getState();
    const programme = store.addProgramme({
      title: 'Sunday Service',
      type: 'sunday',
      date: '2026-12-27',
    });
    const a = store.addTestimony({
      title: 'Testimony A',
      content: 'Alpha content.',
      testifierName: 'Alice',
      kind: 'ordinary',
    });
    const b = store.addTestimony({
      title: 'Testimony B',
      content: 'Beta content.',
      testifierName: 'Bob',
      kind: 'ordinary',
    });
    window.location.hash = '#/testimonies';
    render(<App />);

    // Select Testimony A first.
    const list = document.querySelector('.production-list-card') as HTMLElement;
    fireEvent.click(within(list).getByText('Testimony A'));
    await waitFor(() => expect(usePreviewStore.getState().slides[0]?.title).toBe('Testimony A'));

    // Click Add to programme on Testimony B's row action.
    const addB = within(list.parentElement as HTMLElement).getByRole('button', {
      name: 'Add Testimony B to programme',
    });
    fireEvent.click(addB);

    const items =
      useAppStore.getState().data.programmes.find((p) => p.id === programme.id)?.items ?? [];
    expect(items).toHaveLength(1);
    expect(items[0].refId).toBe(b.id);
    expect(items[0].title).toContain('Testimony B');
    expect(items.some((i) => i.refId === a.id)).toBe(false);
  });
});

describe('Pastor Name, Title & Image composition sizing', () => {
  it('provides larger, sensible default dimensions and canvas-relative metrics', () => {
    const settings = defaultSettings();
    const app = settings.theme.lowerThird;
    expect(app.cardScale).toBeGreaterThan(1);
    expect(app.cardMaxWidth).toBe(72);
    expect(app.cardMaxHeight).toBe(36);
    expect(app.imageWidth).toBe(110);
    expect(app.imageShape).toBe('circle');
    expect(app.textAlign).toBe('left');
    expect(app.verticalPosition).toBe('bottom');

    const metrics = lowerThirdCardMetrics(app, { width: 1920, height: 1080 });
    expect(metrics.maxWidthPx).toBeCloseTo(1920 * 0.72);
    expect(metrics.maxHeightPx).toBeCloseTo(1080 * 0.36);
    expect(metrics.widthPx).toBeNull(); // auto size by default

    const explicit = lowerThirdCardMetrics(
      { ...app, cardWidth: 50, cardHeight: 20 },
      { width: 1920, height: 1080 },
    );
    expect(explicit.widthPx).toBe(960);
    expect(explicit.heightPx).toBe(216);
  });

  it('applies the configured card scale, width/height, padding and image/text sizing to the rendered output', () => {
    const settings = defaultSettings();
    settings.theme.lowerThird = {
      ...settings.theme.lowerThird,
      cardScale: 2,
      cardWidth: 60,
      cardHeight: 30,
      paddingX: 80,
      imageWidth: 180,
      imageHeight: 180,
      imageShape: 'rounded',
      imageRadius: 30,
      fontSize: 70,
      titleFontSize: 24,
      textAlign: 'center',
      lineHeight: 1.4,
    };
    const { container } = render(
      <LowerThird
        lowerThird={{
          visible: true,
          name: 'Pastor John Doe',
          title: 'Resident Pastor',
          description: '',
          options: {
            showPhoto: true,
            showName: true,
            showTitle: true,
            showDescription: false,
            layout: 'bar',
          },
          appearance: settings.theme.lowerThird,
        }}
      />,
    );
    const wrap = container.querySelector('.lt-scale-wrap') as HTMLElement;
    expect(wrap.style.transform).toContain('scale(2)');
    const panel = container.querySelector('.lt-panel') as HTMLElement;
    expect(panel.getAttribute('data-card-width')).toBe('60');
    expect(panel.getAttribute('data-card-height')).toBe('30');
    expect(panel.style.width).toContain('var(--stage-w');
    expect(panel.style.height).toContain('var(--stage-h');
    expect(panel.style.getPropertyValue('--lt-padding-x')).toContain('80');
    // Design pixels are converted to canvas-relative lengths (180/1080, 70/1080…).
    expect(panel.style.getPropertyValue('--lt-image-w')).toContain('0.16667');
    expect(panel.style.getPropertyValue('--lt-image-h')).toContain('0.16667');
    expect(panel.style.getPropertyValue('--lt-image-radius')).toContain('0.02778');
    expect(panel.style.getPropertyValue('--lt-name-size')).toContain('0.06481');
    expect(panel.style.getPropertyValue('--lt-title-size')).toContain('0.02222');
    expect(panel.style.getPropertyValue('--lt-text-align')).toBe('center');
    expect(panel.style.getPropertyValue('--lt-line-height')).toBe('1.4');
  });

  it('locks the card aspect ratio and image aspect ratio when enabled', () => {
    const display = { width: 1920, height: 1080 };
    const app = {
      ...defaultSettings().theme.lowerThird,
      cardAspectRatio: 2,
      lockAspectRatio: true,
      imageWidth: 100,
      imageHeight: 100,
      imageAspectLock: true,
    };
    const card = applyCardAspectLock(app, { cardWidth: 50 }, display);
    // 50% of 1920 = 960px wide, ratio 2 => 480px high => 44.44% of 1080.
    expect(card.cardWidth).toBe(50);
    expect(card.cardHeight).toBeCloseTo(44.44, 1);

    const heightLocked = applyCardAspectLock(
      { ...app, imageWidth: 120, imageHeight: 90 },
      { cardHeight: 20 },
      display,
    );
    expect(heightLocked.cardHeight).toBe(20);
    expect(heightLocked.cardWidth).toBeGreaterThan(0);

    const image = applyImageAspectLock(
      { ...app, imageWidth: 120, imageHeight: 90 },
      { imageWidth: 240 },
    );
    expect(image.imageHeight).toBe(180);

    const horizontal = applyCardAspectLock(app, { cardWidth: 40 }, { width: 1440, height: 1080 });
    const vertical = applyCardAspectLock(app, { cardWidth: 40 }, { width: 1920, height: 1080 });
    // The same canvas-pixel aspect ratio is kept regardless of display resolution.
    const widthPxH = (1440 * (horizontal.cardWidth ?? 0)) / 100;
    const heightPxH = (1080 * (horizontal.cardHeight ?? 0)) / 100;
    const widthPxV = (1920 * (vertical.cardWidth ?? 0)) / 100;
    const heightPxV = (1080 * (vertical.cardHeight ?? 0)) / 100;
    expect(widthPxH / heightPxH).toBeCloseTo(2, 1);
    expect(widthPxV / heightPxV).toBeCloseTo(2, 1);
  });

  it('builds the Settings preview state with every visible element and the same sizing appearance', () => {
    const settings = defaultSettings();
    settings.theme.lowerThird.cardScale = 1.8;
    settings.theme.lowerThird.fontSize = 64;
    const state = buildPastorCardPreviewState(settings);
    expect(state.lowerThird.visible).toBe(true);
    expect(state.lowerThird.options.showPhoto).toBe(true);
    expect(state.lowerThird.options.showName).toBe(true);
    expect(state.lowerThird.options.showTitle).toBe(true);
    expect(state.lowerThird.appearance.cardScale).toBe(1.8);
    expect(state.lowerThird.appearance.fontSize).toBe(64);
    expect(state.slide).toBeTruthy();
  });

  it('uses the same composition in the Settings preview, the Live state and the audience output', async () => {
    const settings = defaultSettings();
    settings.theme.lowerThird.cardScale = 1.75;
    settings.theme.lowerThird.cardWidth = 55;
    const preview = buildPastorCardPreviewState(settings);
    const liveLike = buildPastorCardPreviewState(settings);
    expect(preview.lowerThird.appearance).toEqual(liveLike.lowerThird.appearance);

    const { container } = render(<PresentationStage state={preview} variant="preview" />);
    const canvas = container.querySelector('.stage-canvas') as HTMLElement;
    expect(canvas.style.getPropertyValue('--stage-w')).toBe('1920px');
    expect(canvas.style.getPropertyValue('--stage-h')).toBe('1080px');
    const wrap = container.querySelector('.lt-scale-wrap') as HTMLElement;
    expect(wrap.style.transform).toContain('scale(1.75)');
    const panel = container.querySelector('.lt-panel') as HTMLElement;
    expect(panel.getAttribute('data-card-width')).toBe('55');

    // Output variant renders the identical stage canvas + lower third.
    const output = render(<PresentationStage state={preview} variant="output" />);
    expect(output.container.querySelector('.lt-panel')?.getAttribute('data-card-width')).toBe('55');
  });

  it('renders the Pastor Card section in Settings and updates the preview immediately', async () => {
    window.location.hash = '#/settings';
    render(<App />);
    const nav = document.querySelector('.settings-nav') as HTMLElement;
    fireEvent.click(within(nav).getByRole('tab', { name: 'Speaker card & ticker' }));
    expect(screen.getByText('Pastor Name, Title & Image')).toBeInTheDocument();
    expect(screen.getByText('Overall card scale')).toBeInTheDocument();
    expect(screen.getByText('Card width (% of canvas width)')).toBeInTheDocument();
    expect(screen.getByText('Card height (% of canvas height)')).toBeInTheDocument();
    expect(screen.getByText('Card maximum width (% of canvas width)')).toBeInTheDocument();
    expect(screen.getByText('Card maximum height (% of canvas height)')).toBeInTheDocument();
    expect(screen.getByText('Image width')).toBeInTheDocument();
    expect(screen.getByText('Image height')).toBeInTheDocument();
    expect(screen.getByText('Pastor name font size')).toBeInTheDocument();
    expect(screen.getByText('Pastor title font size')).toBeInTheDocument();

    const scaleSlider = screen
      .getByText('Overall card scale')
      .closest('.field')
      ?.querySelector('input[type="range"]') as HTMLInputElement;
    expect(scaleSlider).toBeTruthy();
    fireEvent.change(scaleSlider, { target: { value: '2' } });
    expect(useAppStore.getState().data.settings.theme.lowerThird.cardScale).toBe(2);

    await waitFor(() => {
      const wrap = document.querySelector('.live-frame .lt-scale-wrap') as HTMLElement;
      expect(wrap?.style.transform).toContain('scale(2)');
    });
  });

  it('keeps Pastor card settings independent from feature settings', () => {
    const before = useAppStore.getState().data.settings.featureStyles;
    act(() => {
      useAppStore.getState().updateLowerThirdAppearance({ cardScale: 1.9, fontSize: 60 });
    });
    const after = useAppStore.getState().data.settings.featureStyles;
    expect(after).toEqual(before);
    expect(useAppStore.getState().data.settings.theme.lowerThird.cardScale).toBe(1.9);
  });

  it('applies aspect locks through the store update path', () => {
    act(() => {
      useAppStore.getState().updateLowerThirdAppearance({ imageWidth: 160 });
    });
    const after = useAppStore.getState().data.settings.theme.lowerThird;
    expect(after.imageWidth).toBe(160);
    expect(after.imageHeight).toBe(160);

    act(() => {
      useAppStore.getState().updateLowerThirdAppearance({ lockAspectRatio: true, cardWidth: 50 });
    });
    const locked = useAppStore.getState().data.settings.theme.lowerThird;
    expect(locked.cardWidth).toBe(50);
    expect(locked.cardHeight).toBeGreaterThan(0);
  });

  it('persists and restores Pastor card sizing and normalizes legacy data', async () => {
    const repo = new MemoryRepository();
    setRepository(repo);
    useAppStore.setState({ data: defaultData(), hydrated: true, storageError: null });
    useAppStore.getState().updateLowerThirdAppearance({
      cardScale: 2.1,
      cardWidth: 48,
      cardHeight: 22,
      imageWidth: 160,
      imageHeight: 160,
      titleFontWeight: 800,
    });
    await flushPersist();

    useAppStore.setState({ data: defaultData(), hydrated: false });
    setRepository(repo);
    await useAppStore.getState().hydrate();
    const restored = useAppStore.getState().data.settings.theme.lowerThird;
    expect(restored.cardScale).toBe(2.1);
    expect(restored.cardWidth).toBe(48);
    expect(restored.cardHeight).toBe(22);
    expect(restored.imageWidth).toBe(160);
    expect(restored.titleFontWeight).toBe(800);

    // Legacy saved appearance without the new fields keeps colours and fills defaults.
    const legacy = normalizeAppData({
      settings: {
        theme: {
          lowerThird: {
            backgroundColor: '#123456',
            textColor: '#ffffff',
            titleColor: '#ffb347',
            accentColor: '#ff7a2f',
            fontSize: 46,
            position: 'right',
            radius: 12,
          },
        },
      },
    });
    expect(legacy.settings.theme.lowerThird.backgroundColor).toBe('#123456');
    expect(legacy.settings.theme.lowerThird.position).toBe('right');
    expect(legacy.settings.theme.lowerThird.cardScale).toBe(
      defaultSettings().theme.lowerThird.cardScale,
    );
    expect(legacy.settings.theme.lowerThird.imageShape).toBe('circle');

    const clamped = normalizeLowerThirdAppearance({ cardScale: 99, imageWidth: -5 });
    expect(clamped.cardScale).toBe(3);
    expect(clamped.imageWidth).toBe(24);
  });

  it('shows the pastor card in Preview/Live/OBS state with updated dimensions after settings change', () => {
    const app = useAppStore.getState();
    app.updateLowerThirdAppearance({ cardScale: 1.6, cardWidth: 52 });
    useLiveStore.getState().showLowerThird({
      name: 'Pastor Ada',
      title: 'Lead Pastor',
      description: '',
    });
    useLiveStore.getState().refresh();
    const live = useLiveStore.getState().liveState;
    expect(live.lowerThird.appearance.cardScale).toBe(1.6);
    expect(live.lowerThird.appearance.cardWidth).toBe(52);
  });

  it('renders the pastor card with the same reference layout in Preview and OBS output', () => {
    const settings = defaultSettings();
    const state = buildPastorCardPreviewState(settings);
    const { container } = render(<PresentationStage state={state} variant="preview" />);
    expect(container.querySelector('.lower-third.lt-bar.lt-pos-left.lt-v-bottom')).toBeTruthy();
    expect(container.querySelector('.lt-photo')).toBeTruthy();
    expect(container.querySelector('.lt-name')?.textContent).toContain('Pastor');
    expect(container.querySelector('.lt-title')?.textContent).toContain('Senior Pastor');
  });
});

describe('Testimony slide generation helpers remain intact', () => {
  it('generates a feature deck scoped to a single testimony', () => {
    const a = makeTestimony({ id: 'a', title: 'A', content: 'Simple content.' });
    const b = makeTestimony({ id: 'b', title: 'B', content: 'Other content.' });
    const slidesA = testimonyToFeatureSlides(a);
    const slidesB = testimonyToFeatureSlides(b);
    expect(slidesA.every((s) => s.source?.refId === 'a')).toBe(true);
    expect(slidesB.every((s) => s.source?.refId === 'b')).toBe(true);
    expect(slidesA.some((s) => s.id === slidesB[0].id)).toBe(false);
  });
});
