import type {
  BibleLowerThirdSettings,
  BiblePresentationSettings,
  FeatureStyleSettings,
  HorizontalAlign,
  PresentationMode,
} from '../../types';
import { BODY_FONT, defaultAnimation, makeFeatureStyle } from '../features';

export const BIBLE_MAX_LINES_PER_PAGE = 2;
export const BIBLE_LOWER_THIRD_MONO_FONT =
  "'Space Mono', ui-monospace, SFMono-Regular, Menlo, Consolas, monospace";

function clamp(value: unknown, min: number, max: number, fallback: number): number {
  const n = typeof value === 'number' && Number.isFinite(value) ? value : fallback;
  return Math.min(max, Math.max(min, n));
}

function enumValue<T extends string>(value: unknown, allowed: readonly T[], fallback: T): T {
  return typeof value === 'string' && (allowed as readonly string[]).includes(value)
    ? (value as T)
    : fallback;
}

function boolValue(value: unknown, fallback: boolean): boolean {
  return typeof value === 'boolean' ? value : fallback;
}

function stringValue(value: unknown, fallback: string): string {
  return typeof value === 'string' && value.trim() ? value : fallback;
}

/**
 * Defaults for the Bible lower third prioritise scripture readability:
 * a wide panel anchored near the bottom, generous padding, generous scripture
 * size, separate reference typography and no fixed height (the box grows with
 * wrapped text).
 */
export function defaultBibleLowerThirdSettings(): BibleLowerThirdSettings {
  return {
    width: 82,
    anchor: 'bottom',
    edgeOffset: 6,
    align: 'left',
    radius: 14,
    padding: 30,
    scriptureFontSize: 46,
    referenceFontSize: 26,
    lineHeight: 1.35,
    fontFamily: BODY_FONT,
    referenceFontFamily: BIBLE_LOWER_THIRD_MONO_FONT,
    textColor: '#ffffff',
    referenceTextColor: '#ffd24a',
    referencePosition: 'top',
    backgroundType: 'solid',
    backgroundColor: '#2a0608',
    gradientFrom: '#2a0608',
    gradientTo: '#4d0a10',
    gradientAngle: 135,
    backgroundMediaId: null,
    backgroundOpacity: 0.94,
    backgroundBlur: 0,
    backgroundFit: 'cover',
    backgroundScale: 1,
    backgroundPositionX: 50,
    backgroundPositionY: 50,
    overlayColor: '#15100f',
    overlayOpacity: 0,
    videoPlaybackRate: 1,
    videoLoop: true,
    animation: { ...defaultAnimation(), type: 'fade' },
  };
}

export function defaultBiblePresentationSettings(): BiblePresentationSettings {
  return {
    linesPerPage: 2,
    mode: 'fullscreen',
    secondaryEnabled: false,
    secondaryTranslationId: null,
    lowerThird: defaultBibleLowerThirdSettings(),
  };
}

export function normalizeBibleLowerThirdSettings(raw: unknown): BibleLowerThirdSettings {
  const base = defaultBibleLowerThirdSettings();
  if (!raw || typeof raw !== 'object') return base;
  const input = raw as Partial<BibleLowerThirdSettings>;
  const animation =
    input.animation && typeof input.animation === 'object'
      ? { ...defaultAnimation(), ...input.animation }
      : base.animation;
  return {
    width: clamp(input.width, 30, 100, base.width),
    anchor: enumValue(input.anchor, ['top', 'bottom'] as const, base.anchor),
    edgeOffset: clamp(input.edgeOffset, 0, 30, base.edgeOffset),
    align: enumValue(input.align, ['left', 'center', 'right'] as const, base.align),
    radius: clamp(input.radius, 0, 60, base.radius),
    padding: clamp(input.padding, 8, 100, base.padding),
    scriptureFontSize: clamp(input.scriptureFontSize, 20, 120, base.scriptureFontSize),
    referenceFontSize: clamp(input.referenceFontSize, 12, 80, base.referenceFontSize),
    lineHeight: clamp(input.lineHeight, 0.9, 2.4, base.lineHeight),
    fontFamily: stringValue(input.fontFamily, base.fontFamily),
    referenceFontFamily: stringValue(input.referenceFontFamily, base.referenceFontFamily),
    textColor: stringValue(input.textColor, base.textColor),
    referenceTextColor: stringValue(input.referenceTextColor, base.referenceTextColor),
    referencePosition: enumValue(
      input.referencePosition,
      ['top', 'bottom'] as const,
      base.referencePosition,
    ),
    backgroundType: enumValue(
      input.backgroundType,
      ['broadcast', 'solid', 'gradient', 'image', 'video'] as const,
      base.backgroundType,
    ),
    backgroundColor: stringValue(input.backgroundColor, base.backgroundColor),
    gradientFrom: stringValue(input.gradientFrom, base.gradientFrom),
    gradientTo: stringValue(input.gradientTo, base.gradientTo),
    gradientAngle: clamp(input.gradientAngle, 0, 360, base.gradientAngle),
    backgroundMediaId:
      typeof input.backgroundMediaId === 'string' && input.backgroundMediaId
        ? input.backgroundMediaId
        : null,
    backgroundOpacity: clamp(input.backgroundOpacity, 0, 1, base.backgroundOpacity),
    backgroundBlur: clamp(input.backgroundBlur, 0, 60, base.backgroundBlur),
    backgroundFit: enumValue(
      input.backgroundFit,
      ['cover', 'contain', 'fill'] as const,
      base.backgroundFit,
    ),
    backgroundScale: clamp(input.backgroundScale, 0.2, 4, base.backgroundScale),
    backgroundPositionX: clamp(input.backgroundPositionX, 0, 100, base.backgroundPositionX),
    backgroundPositionY: clamp(input.backgroundPositionY, 0, 100, base.backgroundPositionY),
    overlayColor: stringValue(input.overlayColor, base.overlayColor),
    overlayOpacity: clamp(input.overlayOpacity, 0, 1, base.overlayOpacity),
    videoPlaybackRate: clamp(input.videoPlaybackRate, 0.25, 2, base.videoPlaybackRate),
    videoLoop: boolValue(input.videoLoop, base.videoLoop),
    animation: { ...animation, durationMs: clamp(animation.durationMs, 0, 3000, 550) },
  };
}

export function normalizeBiblePresentationSettings(raw: unknown): BiblePresentationSettings {
  const base = defaultBiblePresentationSettings();
  if (!raw || typeof raw !== 'object') return base;
  const input = raw as Partial<BiblePresentationSettings>;
  const lines = Number(input.linesPerPage);
  return {
    linesPerPage: lines === 1 || lines === 2 ? lines : base.linesPerPage,
    mode: enumValue(input.mode, ['fullscreen', 'lower-third'] as const, base.mode),
    secondaryEnabled: boolValue(input.secondaryEnabled, base.secondaryEnabled),
    secondaryTranslationId:
      typeof input.secondaryTranslationId === 'string' && input.secondaryTranslationId
        ? input.secondaryTranslationId
        : null,
    lowerThird: normalizeBibleLowerThirdSettings(input.lowerThird),
  };
}

/** Map Bible lower-third settings onto the shared FeatureBackground style shape. */
export function bibleLowerThirdBackgroundStyle(
  lowerThird: BibleLowerThirdSettings,
): FeatureStyleSettings {
  const base = makeFeatureStyle('bible');
  return {
    ...base,
    backgroundType: lowerThird.backgroundType,
    backgroundColor: lowerThird.backgroundColor,
    gradientFrom: lowerThird.gradientFrom,
    gradientTo: lowerThird.gradientTo,
    gradientAngle: lowerThird.gradientAngle,
    backgroundMediaId: lowerThird.backgroundMediaId,
    backgroundOpacity: lowerThird.backgroundOpacity,
    backgroundBlur: lowerThird.backgroundBlur,
    backgroundFit: lowerThird.backgroundFit,
    backgroundScale: lowerThird.backgroundScale,
    backgroundPositionX: lowerThird.backgroundPositionX,
    backgroundPositionY: lowerThird.backgroundPositionY,
    overlayColor: lowerThird.overlayColor,
    overlayOpacity: lowerThird.overlayOpacity,
    videoPlaybackRate: lowerThird.videoPlaybackRate,
    videoLoop: lowerThird.videoLoop,
    animation: lowerThird.animation,
  };
}

export const PRESENTATION_MODES: { value: PresentationMode; label: string }[] = [
  { value: 'fullscreen', label: 'Fullscreen' },
  { value: 'lower-third', label: 'Lower Third' },
];

export const ALIGN_OPTIONS: { value: HorizontalAlign; label: string }[] = [
  { value: 'left', label: 'Left' },
  { value: 'center', label: 'Centre' },
  { value: 'right', label: 'Right' },
];
