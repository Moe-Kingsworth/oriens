import type {
  AppSettings,
  Hymn,
  LowerThirdAppearance,
  PrayerCategory,
  PresentationTheme,
  TickerAppearance,
  ThemePreset,
} from '../types';
import { SCHEMA_VERSION, type AppData } from '../types';
import { bundledTranslationMetas } from './bible/bundled';
import { defaultBiblePresentationSettings } from './bible/settings';
import { nowIso } from './id';
import { defaultFeatureStyles, defaultPresets } from './features';

export const FONT_FAMILIES: { id: string; label: string; stack: string }[] = [
  {
    id: 'oriens',
    label: 'Oriens (Plus Jakarta Sans)',
    stack: "'Plus Jakarta Sans', system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif",
  },
  {
    id: 'anton',
    label: 'Anton Display',
    stack: "'Anton', 'Arial Narrow', Impact, sans-serif",
  },
  {
    id: 'space-mono',
    label: 'Space Mono',
    stack: "'Space Mono', ui-monospace, SFMono-Regular, Menlo, Consolas, monospace",
  },
  {
    id: 'sans',
    label: 'Modern Sans',
    stack: "system-ui, -apple-system, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif",
  },
  {
    id: 'humanist',
    label: 'Humanist Sans',
    stack: "'Trebuchet MS', 'Segoe UI', Tahoma, sans-serif",
  },
  {
    id: 'georgia',
    label: 'Georgia Serif',
    stack: "Georgia, 'Times New Roman', Times, serif",
  },
  {
    id: 'palatino',
    label: 'Palatino Serif',
    stack: "'Palatino Linotype', Palatino, 'Book Antiqua', 'Times New Roman', serif",
  },
  {
    id: 'garamond',
    label: 'Garamond Serif',
    stack: "Garamond, 'EB Garamond', 'Times New Roman', serif",
  },
  {
    id: 'verdana',
    label: 'Wide Sans (Verdana)',
    stack: 'Verdana, Geneva, Tahoma, sans-serif',
  },
];

/** Default branded background — the dark brown/charcoal from the supplied reference. */
export const BRAND_BACKGROUND = '#15100f';
/** Previous default background retained so existing local data can be migrated. */
export const LEGACY_BRAND_BACKGROUND = '#0b1220';

export const DEFAULT_LOWER_THIRD: LowerThirdAppearance = {
  backgroundColor: '#2a0608',
  textColor: '#ffffff',
  titleColor: '#ffb347',
  accentColor: '#ff7a2f',
  fontSize: 46,
  position: 'left',
  radius: 12,
  /* Complete composition defaults — larger than the original compact card. */
  cardScale: 1.4,
  cardWidth: 0,
  cardHeight: 0,
  cardMaxWidth: 72,
  cardMaxHeight: 36,
  cardAspectRatio: 3.2,
  lockAspectRatio: false,
  verticalPosition: 'bottom',
  offsetX: 0,
  offsetY: 0,
  paddingX: 44,
  paddingY: 22,
  contentGap: 26,
  imageWidth: 110,
  imageHeight: 110,
  imageAspectLock: true,
  imageFit: 'cover',
  imagePositionX: 50,
  imagePositionY: 50,
  imageRadius: 12,
  imageShape: 'circle',
  nameFontWeight: 400,
  titleFontSize: 16,
  titleFontWeight: 700,
  textAlign: 'left',
  lineHeight: 1.1,
};

export const DEFAULT_TICKER_APPEARANCE: TickerAppearance = {
  speed: 90,
  fontSize: 34,
  textColor: '#ffd24a',
  backgroundColor: '#15100f',
  opacity: 0.92,
  position: 'bottom',
};

export function makeTheme(overrides: Partial<PresentationTheme> = {}): PresentationTheme {
  return {
    backgroundColor: BRAND_BACKGROUND,
    backgroundStyle: 'broadcast',
    backgroundImageId: null,
    fontFamily: FONT_FAMILIES[0].stack,
    fontSize: 62,
    fontColor: '#ffffff',
    scriptureRefColor: '#ffd24a',
    accentColor: '#ffb02e',
    textAlign: 'center',
    lineSpacing: 1.35,
    verticalPosition: 'center',
    padding: 96,
    lowerThird: { ...DEFAULT_LOWER_THIRD },
    ticker: { ...DEFAULT_TICKER_APPEARANCE },
    ...overrides,
  };
}

export const THEME_PRESETS: ThemePreset[] = [
  {
    id: 'midnight',
    name: 'Oriens Ember',
    description: 'Dark brown and charcoal with red, orange and gold broadcast graphics.',
    theme: makeTheme({}),
  },
  {
    id: 'sanctuary',
    name: 'Sanctuary Blue',
    description: 'Calm blue background with bright gold scripture references.',
    theme: makeTheme({
      backgroundStyle: 'solid',
      backgroundColor: '#0f2a4a',
      fontColor: '#f8fafc',
      scriptureRefColor: '#fcd34d',
      accentColor: '#38bdf8',
      lowerThird: {
        ...DEFAULT_LOWER_THIRD,
        backgroundColor: '#0b2239',
        accentColor: '#38bdf8',
        titleColor: '#7dd3fc',
      },
    }),
  },
  {
    id: 'grace',
    name: 'Grace & Gold',
    description: 'Rich charcoal and amber for a warm, classic feel.',
    theme: makeTheme({
      backgroundStyle: 'solid',
      backgroundColor: '#1c1917',
      fontColor: '#fefce8',
      scriptureRefColor: '#facc15',
      accentColor: '#d97706',
      fontFamily: FONT_FAMILIES[2].stack,
      lowerThird: { ...DEFAULT_LOWER_THIRD, backgroundColor: '#292524', accentColor: '#d97706' },
    }),
  },
  {
    id: 'emerald',
    name: 'Emerald Hope',
    description: 'Fresh green tones with soft gold.',
    theme: makeTheme({
      backgroundStyle: 'solid',
      backgroundColor: '#052e2b',
      fontColor: '#ecfdf5',
      scriptureRefColor: '#fde68a',
      accentColor: '#34d399',
      lowerThird: { ...DEFAULT_LOWER_THIRD, backgroundColor: '#064e3b', accentColor: '#34d399' },
    }),
  },
  {
    id: 'royal',
    name: 'Royal Purple',
    description: 'Regal purple with light gold references.',
    theme: makeTheme({
      backgroundStyle: 'solid',
      backgroundColor: '#2e1065',
      fontColor: '#faf5ff',
      scriptureRefColor: '#fde047',
      accentColor: '#c084fc',
      lowerThird: { ...DEFAULT_LOWER_THIRD, backgroundColor: '#3b0764', accentColor: '#c084fc' },
    }),
  },
  {
    id: 'daylight',
    name: 'Daylight Serif',
    description: 'Light parchment background for bright rooms and daytime services.',
    theme: makeTheme({
      backgroundStyle: 'solid',
      backgroundColor: '#f8f5ef',
      fontFamily: FONT_FAMILIES[2].stack,
      fontSize: 56,
      fontColor: '#1f2937',
      scriptureRefColor: '#9a3412',
      accentColor: '#1d4ed8',
      lowerThird: {
        ...DEFAULT_LOWER_THIRD,
        backgroundColor: '#1f2937',
        accentColor: '#1d4ed8',
        titleColor: '#93c5fd',
      },
      ticker: { ...DEFAULT_TICKER_APPEARANCE, backgroundColor: '#1e3a8a', textColor: '#ffffff' },
    }),
  },
];

export const DISPLAY_PRESETS: Record<
  AppSettings['display']['aspectRatio'],
  { width: number; height: number }
> = {
  '16:9': { width: 1920, height: 1080 },
  '16:10': { width: 1920, height: 1200 },
  '4:3': { width: 1440, height: 1080 },
};

export function defaultSettings(): AppSettings {
  return {
    themeId: 'midnight',
    theme: makeTheme(),
    display: { aspectRatio: '16:9', width: 1920, height: 1080 },
    defaultSlideLayout: 'content',
    relayUrl: '',
    previewShowSample: true,
    obs: {
      address: '127.0.0.1',
      port: 4455,
      password: '',
      autoReconnect: true,
      sourceName: 'ORIENS Presentation',
    },
    ticker: { enabled: false, text: '', includeUrgent: true },
    lowerThird: {
      showPhoto: true,
      showName: true,
      showTitle: true,
      showDescription: false,
      layout: 'bar',
    },
    uiTheme: 'dark',
    quickActionsOpen: true,
    featureStyles: defaultFeatureStyles(),
    presets: defaultPresets(),
    activePresetId: null,
    bible: defaultBiblePresentationSettings(),
  };
}

/**
 * Legacy intercession categories are no longer seeded — prayer management is a
 * flat list with no forced categories. Kept for migration/tests only.
 */
export function defaultPrayerCategories(): PrayerCategory[] {
  return [];
}

function seedHymn(
  id: string,
  title: string,
  author: string,
  composer: string,
  verses: string[],
  refrain = '',
): Hymn {
  const ts = nowIso();
  return {
    id,
    title,
    author,
    composer,
    verses,
    refrain,
    tags: ['public-domain', 'worship'],
    collection: 'Public Domain Hymns',
    createdAt: ts,
    updatedAt: ts,
  };
}

/**
 * A small starter collection of hymns whose words and tunes are in the
 * public domain. Churches can edit, delete or replace them, or import
 * their own licensed collections.
 */
export function seedHymns(): Hymn[] {
  return [
    seedHymn('hymn_amazing_grace', 'Amazing Grace', 'John Newton (1779)', 'New Britain (1835)', [
      'Amazing grace! how sweet the sound\nThat saved a wretch like me!\nI once was lost, but now am found,\nWas blind, but now I see.',
      "'Twas grace that taught my heart to fear,\nAnd grace my fears relieved;\nHow precious did that grace appear\nThe hour I first believed!",
      "Through many dangers, toils and snares,\nI have already come;\n'Tis grace hath brought me safe thus far,\nAnd grace will lead me home.",
      "When we've been there ten thousand years,\nBright shining as the sun,\nWe've no less days to sing God's praise\nThan when we'd first begun.",
    ]),
    seedHymn(
      'hymn_holy_holy_holy',
      'Holy, Holy, Holy',
      'Reginald Heber (1826)',
      'John B. Dykes (1861)',
      [
        'Holy, holy, holy! Lord God Almighty!\nEarly in the morning our song shall rise to Thee;\nHoly, holy, holy! Merciful and mighty!\nGod in three Persons, blessed Trinity!',
        'Holy, holy, holy! All the saints adore Thee,\nCasting down their golden crowns around the glassy sea;\nCherubim and seraphim falling down before Thee,\nWhich wert, and art, and evermore shalt be.',
        'Holy, holy, holy! Though the darkness hide Thee,\nThough the eye of sinful man Thy glory may not see,\nOnly Thou art holy; there is none beside Thee,\nPerfect in power, in love, and purity.',
        'Holy, holy, holy! Lord God Almighty!\nAll Thy works shall praise Thy name, in earth, and sky, and sea;\nHoly, holy, holy! Merciful and mighty!\nGod in three Persons, blessed Trinity!',
      ],
    ),
    seedHymn(
      'hymn_blessed_assurance',
      'Blessed Assurance',
      'Fanny J. Crosby (1873)',
      'Phoebe P. Knapp (1873)',
      [
        'Blessed assurance, Jesus is mine!\nO what a foretaste of glory divine!\nHeir of salvation, purchase of God,\nBorn of His Spirit, washed in His blood.',
        'Perfect submission, perfect delight,\nVisions of rapture now burst on my sight;\nAngels descending, bring from above\nEchoes of mercy, whispers of love.',
        'Perfect submission, all is at rest,\nI in my Savior am happy and blest,\nWatching and waiting, looking above,\nFilled with His goodness, lost in His love.',
      ],
      'This is my story, this is my song,\nPraising my Savior all the day long;\nThis is my story, this is my song,\nPraising my Savior all the day long.',
    ),
    seedHymn(
      'hymn_it_is_well',
      'It Is Well with My Soul',
      'Horatio G. Spafford (1873)',
      'Philip P. Bliss (1876)',
      [
        'When peace like a river attendeth my way,\nWhen sorrows like sea billows roll;\nWhatever my lot, Thou hast taught me to say,\nIt is well, it is well with my soul.',
        'Though Satan should buffet, though trials should come,\nLet this blest assurance control,\nThat Christ hath regarded my helpless estate,\nAnd hath shed His own blood for my soul.',
        'My sin—oh, the bliss of this glorious thought!—\nMy sin, not in part but the whole,\nIs nailed to the cross, and I bear it no more,\nPraise the Lord, praise the Lord, O my soul!',
      ],
      'It is well with my soul,\nIt is well, it is well with my soul.',
    ),
    seedHymn(
      'hymn_to_god_be_the_glory',
      'To God Be the Glory',
      'Fanny J. Crosby (1875)',
      'William H. Doane (1875)',
      [
        'To God be the glory, great things He hath done!\nSo loved He the world that He gave us His Son,\nWho yielded His life an atonement for sin,\nAnd opened the life-gate that all may go in.',
        'O perfect redemption, the purchase of blood!\nTo every believer the promise of God;\nThe vilest offender who truly believes,\nThat moment from Jesus a pardon receives.',
        'Great things He hath taught us, great things He hath done,\nAnd great our rejoicing through Jesus the Son;\nBut purer, and higher, and greater will be\nOur wonder, our transport, when Jesus we see.',
      ],
      'Praise the Lord, praise the Lord,\nLet the earth hear His voice!\nPraise the Lord, praise the Lord,\nLet the people rejoice!\nO come to the Father through Jesus the Son,\nAnd give Him the glory, great things He hath done!',
    ),
  ];
}

export function defaultData(): AppData {
  return {
    schemaVersion: SCHEMA_VERSION,
    hymns: seedHymns(),
    prayerCategories: defaultPrayerCategories(),
    prayers: [],
    notes: [],
    choirLyrics: [],
    announcements: [],
    speakers: [],
    sermons: [],
    testimonies: [],
    media: [],
    programmes: [],
    presentations: [],
    manualPassages: [],
    translations: bundledTranslationMetas(),
    settings: defaultSettings(),
    activeProgrammeId: null,
  };
}
