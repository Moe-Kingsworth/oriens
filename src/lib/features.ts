import type {
  AnimationSettings,
  AnimationType,
  FeatureKey,
  FeatureStyleSettings,
  NoteSectionName,
  NoteSectionStyle,
  NoteSectionStyles,
  ReferenceHighlightStyle,
  StylePreset,
} from '../types';
import { nowIso } from './id';

export const FEATURE_KEYS: FeatureKey[] = [
  'bible',
  'prayers',
  'announcements',
  'hymns',
  'notes',
  'testimony',
  'choir',
];

export const FEATURE_LABELS: Record<FeatureKey, string> = {
  bible: 'Bible',
  prayers: 'Prayers',
  announcements: 'Announcements',
  hymns: 'Hymns',
  notes: 'Notes',
  testimony: 'Testimony',
  choir: 'Choir Lyrics',
};

export const NOTE_SECTION_NAMES: NoteSectionName[] = ['heading', 'notes', 'references'];

export const NOTE_SECTION_LABELS: Record<NoteSectionName, string> = {
  heading: 'Heading',
  notes: 'Notes',
  references: 'Scriptural References',
};

/** Independent default styling for the Notes output sections. */
export function defaultNoteSectionStyles(): NoteSectionStyles {
  return {
    heading: {
      fontFamily: HEADING_FONT,
      fontSize: 84,
      fontWeight: 400,
      lineHeight: 1.08,
      letterSpacing: 0.02,
      textAlign: 'left',
      textColor: '#ffffff',
      textTransform: 'none',
    },
    notes: {
      fontFamily: BODY_FONT,
      fontSize: 44,
      fontWeight: 600,
      lineHeight: 1.4,
      letterSpacing: 0,
      textAlign: 'left',
      textColor: '#ffffff',
      textTransform: 'none',
    },
    references: {
      fontFamily: "'Space Mono', ui-monospace, monospace",
      fontSize: 30,
      fontWeight: 700,
      lineHeight: 1.35,
      letterSpacing: 0.04,
      textAlign: 'left',
      textColor: '#ffd24a',
      textTransform: 'uppercase',
    },
  };
}

function normalizeNoteSectionStyle(raw: unknown, fallback: NoteSectionStyle): NoteSectionStyle {
  const input = (raw && typeof raw === 'object' ? raw : {}) as Partial<NoteSectionStyle>;
  return {
    ...fallback,
    ...input,
    fontSize: clampNumber(input.fontSize, 12, 140, fallback.fontSize),
    fontWeight: clampNumber(input.fontWeight, 100, 900, fallback.fontWeight),
    lineHeight: clampNumber(input.lineHeight, 0.9, 2.6, fallback.lineHeight),
    letterSpacing: clampNumber(input.letterSpacing, -0.1, 0.4, fallback.letterSpacing),
  };
}

export function normalizeNoteSectionStyles(raw: unknown): NoteSectionStyles {
  const fallback = defaultNoteSectionStyles();
  const input = (raw && typeof raw === 'object' ? raw : {}) as Partial<
    Record<NoteSectionName, unknown>
  >;
  return {
    heading: normalizeNoteSectionStyle(input.heading, fallback.heading),
    notes: normalizeNoteSectionStyle(input.notes, fallback.notes),
    references: normalizeNoteSectionStyle(input.references, fallback.references),
  };
}

export const ANIMATION_OPTIONS: { value: AnimationType; label: string }[] = [
  { value: 'none', label: 'No animation' },
  { value: 'fade', label: 'Fade' },
  { value: 'slide-left', label: 'Slide left' },
  { value: 'slide-right', label: 'Slide right' },
  { value: 'slide-up', label: 'Slide up' },
  { value: 'slide-down', label: 'Slide down' },
  { value: 'zoom-in', label: 'Zoom in' },
  { value: 'zoom-out', label: 'Zoom out' },
  { value: 'dissolve', label: 'Dissolve' },
];

export const EASING_OPTIONS: { value: string; label: string }[] = [
  { value: 'ease', label: 'Ease' },
  { value: 'ease-out', label: 'Ease out' },
  { value: 'ease-in-out', label: 'Ease in out' },
  { value: 'linear', label: 'Linear' },
  { value: 'cubic-bezier(0.2, 0.8, 0.2, 1)', label: 'Smooth (reference)' },
  { value: 'cubic-bezier(0.34, 1.56, 0.64, 1)', label: 'Soft bounce' },
];

export const REFERENCE_HIGHLIGHT_OPTIONS: {
  value: ReferenceHighlightStyle;
  label: string;
  description: string;
}[] = [
  { value: 'pill', label: 'Pill', description: 'Reference rounded highlight pill' },
  { value: 'box', label: 'Outlined box', description: 'Rounded outline around the reference' },
  { value: 'underline', label: 'Underline', description: 'Bold underlined scripture reference' },
  { value: 'bar', label: 'Accent bar', description: 'Left orange accent bar with reference' },
  { value: 'tag', label: 'Gold tag', description: 'Clipped gold tag from the hymn graphics' },
  { value: 'none', label: 'Plain', description: 'Coloured text with no highlight box' },
];

export const BODY_FONT =
  "'Plus Jakarta Sans', system-ui, -apple-system, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif";
export const HEADING_FONT = "'Anton', 'Arial Narrow', Impact, sans-serif";

export function defaultAnimation(): AnimationSettings {
  return {
    type: 'fade',
    durationMs: 550,
    easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)',
    applyMode: 'every-slide',
  };
}

const FEATURE_BASE: FeatureStyleSettings = {
  fontFamily: BODY_FONT,
  headingFontFamily: HEADING_FONT,
  fontSize: 62,
  fontWeight: 700,
  lineHeight: 1.45,
  letterSpacing: 0,
  textAlign: 'left',
  textColor: '#ffffff',
  textTransform: 'none',

  backgroundType: 'broadcast',
  backgroundColor: '#1a0505',
  gradientFrom: '#ff7a2f',
  gradientTo: '#d41f2b',
  gradientAngle: 135,
  backgroundMediaId: null,
  backgroundOpacity: 1,
  backgroundBlur: 0,
  backgroundFit: 'cover',
  backgroundScale: 1,
  backgroundPositionX: 50,
  backgroundPositionY: 50,
  overlayColor: '#15100f',
  overlayOpacity: 0,
  videoPlaybackRate: 1,
  videoLoop: true,

  contentHorizontal: 'left',
  contentVertical: 'center',
  contentWidth: 100,
  contentPadding: 0,
  contentOffsetX: 0,
  contentOffsetY: 0,

  referenceHighlightEnabled: true,
  referencePosition: 'bottom',
  referenceFontSize: 34,
  referenceFontWeight: 700,
  referenceTextColor: '#ffd24a',
  referenceHighlightStyle: 'pill',
  bibleShowBookName: true,
  bibleShowReference: true,
  bibleShowTranslation: true,

  slideNumberEnabled: false,
  slideNumberTextColor: 'transparent',
  slideNumberOutlineColor: '#ffffff',
  slideNumberOutlineOpacity: 0.13,
  slideNumberLightOutlineColor: '#78140a',
  slideNumberLightOutlineOpacity: 0.14,
  slideNumberOutlineWidth: 2,
  slideNumberSize: 22,
  slideNumberRight: 4,
  slideNumberBottom: -6,

  urgentBarPosition: 'bottom',
  urgentBarWidth: 86,
  urgentBarHeight: 0,
  urgentBarBottom: 5,
  urgentIndicatorEnabled: true,

  lowerThirdLayout: 'bar',
  lowerThirdHorizontal: 'left',
  lowerThirdWidth: 72,
  lowerThirdBottom: 6,
  lowerThirdPadding: 28,
  lowerThirdRadius: 14,

  animation: defaultAnimation(),
};

/** Reference-matching defaults per feature. */
const FEATURE_DEFAULTS: Record<FeatureKey, Partial<FeatureStyleSettings>> = {
  bible: {
    textAlign: 'center',
    contentHorizontal: 'center',
    referencePosition: 'bottom',
    referenceHighlightStyle: 'pill',
    referenceTextColor: '#ffd24a',
    referenceFontSize: 34,
    fontSize: 62,
  },
  prayers: {
    textAlign: 'left',
    contentHorizontal: 'left',
    referencePosition: 'top',
    referenceHighlightStyle: 'bar',
    referenceTextColor: '#ffb347',
    referenceFontSize: 30,
    fontSize: 58,
    lineHeight: 1.35,
  },
  announcements: {
    textAlign: 'left',
    contentHorizontal: 'left',
    fontSize: 62,
    slideNumberEnabled: true,
    slideNumberSize: 22,
    slideNumberTextColor: 'transparent',
    slideNumberOutlineColor: '#ffffff',
    slideNumberOutlineOpacity: 0.13,
    slideNumberLightOutlineColor: '#78140a',
    slideNumberLightOutlineOpacity: 0.14,
    slideNumberOutlineWidth: 2,
    slideNumberRight: 4,
    slideNumberBottom: -6,
  },
  hymns: {
    textAlign: 'center',
    contentHorizontal: 'center',
    fontSize: 62,
    slideNumberEnabled: true,
    slideNumberSize: 22,
    slideNumberTextColor: 'transparent',
    slideNumberOutlineColor: '#ffffff',
    slideNumberOutlineOpacity: 0.13,
    slideNumberLightOutlineColor: '#78140a',
    slideNumberLightOutlineOpacity: 0.14,
    slideNumberOutlineWidth: 2,
    slideNumberRight: 4,
    slideNumberBottom: -6,
  },
  notes: {
    fontSize: 46,
    lineHeight: 1.4,
    textAlign: 'left',
    contentHorizontal: 'left',
    backgroundType: 'solid',
    backgroundColor: '#1a0505',
    backgroundOpacity: 0.92,
    slideNumberEnabled: true,
    slideNumberSize: 22,
    slideNumberTextColor: 'transparent',
    slideNumberOutlineColor: '#ffffff',
    slideNumberOutlineOpacity: 0.13,
    slideNumberLightOutlineColor: '#78140a',
    slideNumberLightOutlineOpacity: 0.14,
    slideNumberOutlineWidth: 2,
    slideNumberRight: 4,
    slideNumberBottom: -6,
    lowerThirdLayout: 'bar',
    lowerThirdHorizontal: 'left',
    lowerThirdWidth: 72,
    lowerThirdBottom: 6,
    lowerThirdPadding: 28,
    lowerThirdRadius: 14,
  },
  testimony: {
    textAlign: 'left',
    contentHorizontal: 'left',
    fontSize: 60,
    lineHeight: 1.4,
    slideNumberEnabled: true,
    slideNumberSize: 22,
    slideNumberTextColor: 'transparent',
    slideNumberOutlineColor: '#ffffff',
    slideNumberOutlineOpacity: 0.13,
    slideNumberLightOutlineColor: '#78140a',
    slideNumberLightOutlineOpacity: 0.14,
    slideNumberOutlineWidth: 2,
    slideNumberRight: 4,
    slideNumberBottom: -6,
  },
  choir: {
    textAlign: 'center',
    contentHorizontal: 'center',
    contentVertical: 'bottom',
    fontSize: 64,
    lineHeight: 1.3,
    backgroundType: 'solid',
    backgroundColor: '#15100f',
    backgroundOpacity: 0.74,
  },
};

export function makeFeatureStyle(
  feature: FeatureKey,
  overrides: Partial<FeatureStyleSettings> = {},
): FeatureStyleSettings {
  const defaults = FEATURE_DEFAULTS[feature];
  const animation = {
    ...defaultAnimation(),
    ...(overrides.animation ?? {}),
  };
  const style: FeatureStyleSettings = {
    ...FEATURE_BASE,
    ...defaults,
    ...overrides,
    referenceFontWeight: 700,
    animation,
    noteSections: normalizeNoteSectionStyles(
      overrides.noteSections ?? (feature === 'notes' ? defaultNoteSectionStyles() : undefined),
    ),
  };
  // Choir Lyrics are always a bottom-screen lyric liner.
  if (feature === 'choir') style.contentVertical = 'bottom';
  return style;
}

export function normalizeFeatureStyle(feature: FeatureKey, raw: unknown): FeatureStyleSettings {
  if (!raw || typeof raw !== 'object') return makeFeatureStyle(feature);
  const input = raw as Partial<FeatureStyleSettings>;
  const animation =
    input.animation && typeof input.animation === 'object'
      ? { ...defaultAnimation(), ...input.animation }
      : defaultAnimation();
  const base = makeFeatureStyle(feature);
  const merged: FeatureStyleSettings = {
    ...base,
    ...input,
    animation,
    referenceFontWeight: 700,
    noteSections: normalizeNoteSectionStyles(input.noteSections),
  };
  merged.bibleShowBookName =
    typeof input.bibleShowBookName === 'boolean' ? input.bibleShowBookName : base.bibleShowBookName;
  merged.bibleShowReference =
    typeof input.bibleShowReference === 'boolean'
      ? input.bibleShowReference
      : base.bibleShowReference;
  merged.bibleShowTranslation =
    typeof input.bibleShowTranslation === 'boolean'
      ? input.bibleShowTranslation
      : base.bibleShowTranslation;
  // Guard values that would break layout or produce invalid CSS.
  merged.fontSize = clampNumber(merged.fontSize, 18, 160, base.fontSize);
  merged.lineHeight = clampNumber(merged.lineHeight, 0.9, 2.6, base.lineHeight);
  merged.letterSpacing = clampNumber(merged.letterSpacing, -0.1, 0.4, 0);
  merged.backgroundOpacity = clampNumber(merged.backgroundOpacity, 0, 1, 1);
  merged.backgroundBlur = clampNumber(merged.backgroundBlur, 0, 60, 0);
  merged.backgroundScale = clampNumber(merged.backgroundScale, 0.2, 4, 1);
  merged.backgroundPositionX = clampNumber(merged.backgroundPositionX, 0, 100, 50);
  merged.backgroundPositionY = clampNumber(merged.backgroundPositionY, 0, 100, 50);
  merged.overlayOpacity = clampNumber(merged.overlayOpacity, 0, 1, 0);
  merged.videoPlaybackRate = clampNumber(merged.videoPlaybackRate, 0.25, 2, 1);
  merged.contentWidth = clampNumber(merged.contentWidth, 30, 100, 100);
  merged.contentPadding = clampNumber(merged.contentPadding, 0, 240, 0);
  merged.contentOffsetX = clampNumber(merged.contentOffsetX, -40, 40, 0);
  merged.contentOffsetY = clampNumber(merged.contentOffsetY, -40, 40, 0);
  merged.referenceFontSize = clampNumber(merged.referenceFontSize, 16, 120, base.referenceFontSize);
  merged.slideNumberOutlineOpacity = clampNumber(merged.slideNumberOutlineOpacity, 0, 1, 0.13);
  merged.slideNumberLightOutlineOpacity = clampNumber(
    merged.slideNumberLightOutlineOpacity,
    0,
    1,
    0.14,
  );
  merged.slideNumberOutlineWidth = clampNumber(merged.slideNumberOutlineWidth, 0, 12, 2);
  merged.slideNumberSize = clampNumber(merged.slideNumberSize, 6, 40, 22);
  merged.slideNumberRight = clampNumber(merged.slideNumberRight, -20, 30, 4);
  merged.slideNumberBottom = clampNumber(merged.slideNumberBottom, -30, 30, -6);
  merged.urgentBarWidth = clampNumber(merged.urgentBarWidth, 30, 100, 86);
  merged.urgentBarHeight = clampNumber(merged.urgentBarHeight, 0, 80, 0);
  merged.urgentBarBottom = clampNumber(merged.urgentBarBottom, 0, 40, 5);
  merged.urgentIndicatorEnabled =
    typeof input.urgentIndicatorEnabled === 'boolean'
      ? input.urgentIndicatorEnabled
      : base.urgentIndicatorEnabled;
  merged.urgentBarPosition = input.urgentBarPosition === 'top' ? 'top' : 'bottom';
  merged.lowerThirdWidth = clampNumber(merged.lowerThirdWidth, 30, 100, 72);
  merged.lowerThirdBottom = clampNumber(merged.lowerThirdBottom, 0, 30, 6);
  merged.lowerThirdPadding = clampNumber(merged.lowerThirdPadding, 8, 80, 28);
  merged.lowerThirdRadius = clampNumber(merged.lowerThirdRadius, 0, 48, 14);
  merged.animation.durationMs = clampNumber(merged.animation.durationMs, 0, 3000, 550);
  // Choir Lyrics are a bottom-screen lyric liner. Existing installations may
  // have saved the old centre vertical alignment; migrate only that field so
  // unrelated user customizations are preserved.
  if (feature === 'choir') {
    merged.contentVertical = 'bottom';
  }
  return merged;
}

function clampNumber(value: unknown, min: number, max: number, fallback: number): number {
  const n = typeof value === 'number' && Number.isFinite(value) ? value : fallback;
  return Math.min(max, Math.max(min, n));
}

export function defaultFeatureStyles(): Record<FeatureKey, FeatureStyleSettings> {
  return {
    bible: makeFeatureStyle('bible'),
    prayers: makeFeatureStyle('prayers'),
    announcements: makeFeatureStyle('announcements'),
    hymns: makeFeatureStyle('hymns'),
    notes: makeFeatureStyle('notes'),
    testimony: makeFeatureStyle('testimony'),
    choir: makeFeatureStyle('choir'),
  };
}

export function normalizeFeatureStyles(raw: unknown): Record<FeatureKey, FeatureStyleSettings> {
  const input = (raw && typeof raw === 'object' ? raw : {}) as Partial<Record<FeatureKey, unknown>>;
  return {
    bible: normalizeFeatureStyle('bible', input.bible),
    prayers: normalizeFeatureStyle('prayers', input.prayers),
    announcements: normalizeFeatureStyle('announcements', input.announcements),
    hymns: normalizeFeatureStyle('hymns', input.hymns),
    notes: normalizeFeatureStyle('notes', input.notes),
    testimony: normalizeFeatureStyle('testimony', input.testimony),
    choir: normalizeFeatureStyle('choir', input.choir),
  };
}

export function cloneFeatureStyles(
  styles: Record<FeatureKey, FeatureStyleSettings>,
): Record<FeatureKey, FeatureStyleSettings> {
  return JSON.parse(JSON.stringify(styles)) as Record<FeatureKey, FeatureStyleSettings>;
}

function preset(
  id: string,
  name: string,
  description: string,
  tweaks: Partial<Record<FeatureKey, Partial<FeatureStyleSettings>>>,
): StylePreset {
  const featureStyles = defaultFeatureStyles();
  for (const feature of FEATURE_KEYS) {
    featureStyles[feature] = makeFeatureStyle(feature, {
      ...featureStyles[feature],
      ...(tweaks[feature] ?? {}),
    });
  }
  const ts = nowIso();
  return { id, name, description, featureStyles, createdAt: ts, updatedAt: ts };
}

/** Example presets; operators can create, rename, edit, duplicate and delete freely. */
export function defaultPresets(): StylePreset[] {
  return [
    preset('preset_sunday_service', 'Sunday Service', 'Reference church broadcast graphics.', {}),
    preset(
      'preset_midweek_service',
      'Midweek Service',
      'Calm deep-blue gradients for midweek services.',
      {
        bible: {
          backgroundType: 'gradient',
          gradientFrom: '#0f2a4a',
          gradientTo: '#1e3a5f',
          gradientAngle: 135,
        },
        prayers: {
          backgroundType: 'gradient',
          gradientFrom: '#0f2a4a',
          gradientTo: '#2a1030',
          gradientAngle: 160,
        },
        hymns: {
          backgroundType: 'gradient',
          gradientFrom: '#14213d',
          gradientTo: '#3a0b0e',
          gradientAngle: 135,
        },
        announcements: {
          backgroundType: 'gradient',
          gradientFrom: '#1e293b',
          gradientTo: '#7c2d12',
          gradientAngle: 135,
        },
        notes: { backgroundType: 'solid', backgroundColor: '#0b2239' },
      },
    ),
    preset('preset_chop', 'CHOP', 'Warm gold-orange treatment for prayer programmes.', {
      bible: {
        backgroundType: 'gradient',
        gradientFrom: '#7c2d12',
        gradientTo: '#d97706',
        gradientAngle: 150,
        textColor: '#fff7ed',
      },
      prayers: {
        backgroundType: 'gradient',
        gradientFrom: '#5a0a12',
        gradientTo: '#c2410c',
        gradientAngle: 150,
        textColor: '#fff7ed',
      },
      hymns: {
        backgroundType: 'gradient',
        gradientFrom: '#7c2d12',
        gradientTo: '#9a3412',
        gradientAngle: 150,
      },
      announcements: {
        backgroundType: 'gradient',
        gradientFrom: '#7c2d12',
        gradientTo: '#b45309',
        gradientAngle: 150,
      },
      notes: { backgroundType: 'solid', backgroundColor: '#431407', backgroundOpacity: 0.94 },
    }),
    preset(
      'preset_special_programme',
      'Special Programme',
      'Bold plum and ember gradients for special events.',
      {
        bible: {
          backgroundType: 'gradient',
          gradientFrom: '#4c1d95',
          gradientTo: '#9d174d',
          gradientAngle: 140,
          fontSize: 66,
        },
        prayers: {
          backgroundType: 'gradient',
          gradientFrom: '#4c1d95',
          gradientTo: '#7f1d1d',
          gradientAngle: 140,
          fontSize: 62,
        },
        hymns: {
          backgroundType: 'gradient',
          gradientFrom: '#3b0764',
          gradientTo: '#9d174d',
          gradientAngle: 140,
          fontSize: 66,
        },
        announcements: {
          backgroundType: 'gradient',
          gradientFrom: '#3b0764',
          gradientTo: '#b91c1c',
          gradientAngle: 140,
          fontSize: 64,
        },
        notes: {
          backgroundType: 'solid',
          backgroundColor: '#2e1065',
          backgroundOpacity: 0.94,
          fontSize: 48,
        },
        testimony: {
          backgroundType: 'gradient',
          gradientFrom: '#4c1d95',
          gradientTo: '#9d174d',
          gradientAngle: 140,
          fontSize: 62,
        },
      },
    ),
    preset(
      'preset_custom',
      'Custom',
      'Faithful starting point for Sunday or any service, ready to customize freely.',
      {},
    ),
  ];
}

export function normalizePresets(raw: unknown): StylePreset[] {
  if (raw === undefined) return defaultPresets();
  if (!Array.isArray(raw)) return defaultPresets();
  return raw
    .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
    .map((item) => {
      const id =
        typeof item.id === 'string' && item.id
          ? item.id
          : `preset_${Math.random().toString(36).slice(2)}`;
      return {
        id,
        name: typeof item.name === 'string' && item.name.trim() ? item.name : 'Preset',
        description: typeof item.description === 'string' ? item.description : '',
        featureStyles: normalizeFeatureStyles(item.featureStyles),
        createdAt: typeof item.createdAt === 'string' ? item.createdAt : nowIso(),
        updatedAt: typeof item.updatedAt === 'string' ? item.updatedAt : nowIso(),
      };
    });
}

export function createPreset(
  name: string,
  description: string,
  featureStyles: Record<FeatureKey, FeatureStyleSettings>,
): StylePreset {
  const ts = nowIso();
  return {
    id: `preset_${Math.random().toString(36).slice(2, 10)}`,
    name: name.trim() || 'Custom Preset',
    description: description.trim(),
    featureStyles: cloneFeatureStyles(featureStyles),
    createdAt: ts,
    updatedAt: ts,
  };
}
