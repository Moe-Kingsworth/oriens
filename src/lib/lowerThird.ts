import type {
  AppSettings,
  DisplaySettings,
  LiveState,
  LowerThirdAppearance,
  MediaAsset,
  Slide,
  Speaker,
} from '../types';
import { DEFAULT_LOWER_THIRD } from './defaults';
import { buildLiveState } from './live/buildLiveState';

function clamp(value: unknown, min: number, max: number, fallback: number): number {
  const n = typeof value === 'number' && Number.isFinite(value) ? value : fallback;
  return Math.min(max, Math.max(min, n));
}

function enumValue<T extends string>(value: unknown, allowed: readonly T[], fallback: T): T {
  return typeof value === 'string' && (allowed as readonly string[]).includes(value)
    ? (value as T)
    : fallback;
}

/**
 * Merge saved Pastor Name, Title & Image (speaker lower-third) sizing with the
 * defaults and clamp values so old data and hand-edited backups always render
 * predictably. Never touches any other feature settings.
 */
export function normalizeLowerThirdAppearance(raw: unknown): LowerThirdAppearance {
  const input = (raw && typeof raw === 'object' ? raw : {}) as Partial<LowerThirdAppearance>;
  const base = DEFAULT_LOWER_THIRD;
  return {
    backgroundColor:
      typeof input.backgroundColor === 'string' && input.backgroundColor
        ? input.backgroundColor
        : base.backgroundColor,
    textColor:
      typeof input.textColor === 'string' && input.textColor ? input.textColor : base.textColor,
    titleColor:
      typeof input.titleColor === 'string' && input.titleColor ? input.titleColor : base.titleColor,
    accentColor:
      typeof input.accentColor === 'string' && input.accentColor
        ? input.accentColor
        : base.accentColor,
    fontSize: clamp(input.fontSize, 16, 180, base.fontSize),
    position: enumValue(input.position, ['left', 'center', 'right'] as const, base.position),
    radius: clamp(input.radius, 0, 120, base.radius),
    cardScale: clamp(input.cardScale, 0.3, 3, base.cardScale),
    cardWidth: clamp(input.cardWidth, 0, 100, base.cardWidth),
    cardHeight: clamp(input.cardHeight, 0, 100, base.cardHeight),
    cardMaxWidth: clamp(input.cardMaxWidth, 10, 100, base.cardMaxWidth),
    cardMaxHeight: clamp(input.cardMaxHeight, 5, 100, base.cardMaxHeight),
    cardAspectRatio: clamp(input.cardAspectRatio, 0.5, 10, base.cardAspectRatio),
    lockAspectRatio:
      typeof input.lockAspectRatio === 'boolean' ? input.lockAspectRatio : base.lockAspectRatio,
    verticalPosition: enumValue(
      input.verticalPosition,
      ['top', 'middle', 'bottom'] as const,
      base.verticalPosition,
    ),
    offsetX: clamp(input.offsetX, -50, 50, base.offsetX),
    offsetY: clamp(input.offsetY, -50, 50, base.offsetY),
    paddingX: clamp(input.paddingX, 0, 200, base.paddingX),
    paddingY: clamp(input.paddingY, 0, 200, base.paddingY),
    contentGap: clamp(input.contentGap, 0, 160, base.contentGap),
    imageWidth: clamp(input.imageWidth, 24, 480, base.imageWidth),
    imageHeight: clamp(input.imageHeight, 24, 480, base.imageHeight),
    imageAspectLock:
      typeof input.imageAspectLock === 'boolean' ? input.imageAspectLock : base.imageAspectLock,
    imageFit: enumValue(input.imageFit, ['cover', 'contain', 'fill'] as const, base.imageFit),
    imagePositionX: clamp(input.imagePositionX, 0, 100, base.imagePositionX),
    imagePositionY: clamp(input.imagePositionY, 0, 100, base.imagePositionY),
    imageRadius: clamp(input.imageRadius, 0, 240, base.imageRadius),
    imageShape: enumValue(
      input.imageShape,
      ['circle', 'rounded', 'square'] as const,
      base.imageShape,
    ),
    nameFontWeight: clamp(input.nameFontWeight, 100, 900, base.nameFontWeight),
    titleFontSize: clamp(input.titleFontSize, 8, 120, base.titleFontSize),
    titleFontWeight: clamp(input.titleFontWeight, 100, 900, base.titleFontWeight),
    textAlign: enumValue(input.textAlign, ['left', 'center', 'right'] as const, base.textAlign),
    lineHeight: clamp(input.lineHeight, 0.8, 2.4, base.lineHeight),
  };
}

/**
 * Maintain the locked aspect ratio when the operator changes overall card
 * width or height. Values are stored as percentages of the canvas; the ratio is
 * expressed in canvas pixels so it is stable across display resolutions.
 */
export function applyCardAspectLock(
  appearance: LowerThirdAppearance,
  patch: Partial<LowerThirdAppearance>,
  display: Pick<DisplaySettings, 'width' | 'height'>,
): Partial<LowerThirdAppearance> {
  const next = { ...appearance, ...patch };
  const ratio = next.cardAspectRatio;
  if (!ratio || ratio <= 0) return patch;
  const lockActive = patch.lockAspectRatio ?? next.lockAspectRatio;
  if (!lockActive) return patch;

  const patchWidth = patch.cardWidth !== undefined;
  const patchHeight = patch.cardHeight !== undefined;
  const out = { ...patch };

  const heightPctForWidth = (widthPct: number) => {
    const widthPx = (display.width * widthPct) / 100;
    const heightPx = widthPx / ratio;
    return Math.max(0, Math.min(100, (heightPx / display.height) * 100));
  };
  const widthPctForHeight = (heightPct: number) => {
    const heightPx = (display.height * heightPct) / 100;
    const widthPx = heightPx * ratio;
    return Math.max(0, Math.min(100, (widthPx / display.width) * 100));
  };

  if (patchWidth && !patchHeight) {
    const w = next.cardWidth;
    out.cardHeight = w > 0 ? Number(heightPctForWidth(w).toFixed(2)) : 0;
  } else if (patchHeight && !patchWidth) {
    const h = next.cardHeight;
    out.cardWidth = h > 0 ? Number(widthPctForHeight(h).toFixed(2)) : 0;
  } else if (patch.lockAspectRatio === true && next.cardWidth > 0 && !patchWidth && !patchHeight) {
    out.cardHeight = Number(heightPctForWidth(next.cardWidth).toFixed(2));
  }
  return out;
}

/** Keep image width/height proportional when the image aspect lock is on. */
export function applyImageAspectLock(
  appearance: LowerThirdAppearance,
  patch: Partial<LowerThirdAppearance>,
): Partial<LowerThirdAppearance> {
  const lockActive = patch.imageAspectLock ?? appearance.imageAspectLock;
  if (!lockActive) return patch;
  const out = { ...patch };
  const ratio =
    appearance.imageWidth > 0 && appearance.imageHeight > 0
      ? appearance.imageHeight / appearance.imageWidth
      : 1;
  if (patch.imageWidth !== undefined && patch.imageHeight === undefined) {
    out.imageHeight = Math.max(24, Math.min(480, Math.round(patch.imageWidth * ratio)));
  } else if (patch.imageHeight !== undefined && patch.imageWidth === undefined) {
    out.imageWidth = Math.max(24, Math.min(480, Math.round(patch.imageHeight / ratio)));
  }
  return out;
}

/** Convert a design-pixel value (at 1080 height) to a canvas-relative CSS length. */
export function canvasHeightPx(designPx: number): string {
  return `calc(var(--stage-h, 1080px) * ${(designPx / 1080).toFixed(5)})`;
}

/** Convert a percentage of canvas width to a CSS length. */
export function canvasWidthPct(percent: number): string {
  return `calc(var(--stage-w, 1920px) * ${(percent / 100).toFixed(5)})`;
}

/** Convert a percentage of canvas height to a CSS length. */
export function canvasHeightPct(percent: number): string {
  return `calc(var(--stage-h, 1080px) * ${(percent / 100).toFixed(5)})`;
}

/** Effective card box (pixels and scale) for a given display resolution. */
export function lowerThirdCardMetrics(
  appearance: LowerThirdAppearance,
  display: Pick<DisplaySettings, 'width' | 'height'>,
): {
  widthPx: number | null;
  heightPx: number | null;
  maxWidthPx: number;
  maxHeightPx: number;
  scale: number;
} {
  const rawWidth = appearance.cardWidth > 0 ? (display.width * appearance.cardWidth) / 100 : null;
  const rawHeight =
    appearance.cardHeight > 0 ? (display.height * appearance.cardHeight) / 100 : null;
  const maxWidthPx = (display.width * appearance.cardMaxWidth) / 100;
  const maxHeightPx = (display.height * appearance.cardMaxHeight) / 100;
  return {
    widthPx: rawWidth === null ? null : Math.min(rawWidth, maxWidthPx),
    heightPx: rawHeight === null ? null : Math.min(rawHeight, maxHeightPx),
    maxWidthPx,
    maxHeightPx,
    scale: appearance.cardScale,
  };
}

const PREVIEW_SLIDE: Slide = {
  id: 'pastor-card-settings-preview-slide',
  layout: 'title',
  kicker: 'SUNDAY SERVICE',
  title: 'Welcome Home',
  body: 'Lower-third preview over the current theme',
};

export interface PastorCardPreviewOptions {
  slide?: Slide | null;
  speaker?: Pick<Speaker, 'name' | 'title' | 'description' | 'photoMediaId'> | null;
  media?: MediaAsset[];
}

/**
 * Build the exact LiveState-style composition used by Preview, Live and OBS
 * output so the Settings visual preview always matches the real card size.
 */
export function buildPastorCardPreviewState(
  settings: AppSettings,
  options: PastorCardPreviewOptions = {},
): LiveState {
  const speaker = options.speaker ?? {
    name: 'Pastor John Doe',
    title: 'Senior Pastor',
    description: 'Message title',
    photoMediaId: undefined,
  };
  const previewSettings: AppSettings = {
    ...settings,
    lowerThird: {
      ...settings.lowerThird,
      // Always show every part of the composition in the Settings preview.
      showPhoto: true,
      showName: true,
      showTitle: true,
      showDescription: true,
    },
  };
  return buildLiveState({
    revision: 0,
    mode: 'live',
    slide: options.slide === undefined ? PREVIEW_SLIDE : options.slide,
    index: 0,
    total: 1,
    sourceTitle: 'Pastor card preview',
    lowerThird: {
      visible: true,
      kind: 'speaker',
      name: speaker.name || 'Pastor Name',
      title: speaker.title || 'Senior Pastor',
      description: speaker.description || '',
      photoMediaId: speaker.photoMediaId,
    },
    settings: previewSettings,
    announcements: [],
    media: options.media ?? [],
    now: 0,
  });
}
