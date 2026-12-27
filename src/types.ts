/**
 * ORIENS domain model.
 * Business data lives in plain, serialisable structures so it can be
 * persisted locally and imported/exported as JSON.
 */

export type ID = string;

/* ---------------------------- Feature customization ----------------------- */

export type FeatureKey =
  'bible' | 'prayers' | 'announcements' | 'hymns' | 'notes' | 'testimony' | 'choir';

export type AnimationType =
  | 'none'
  | 'fade'
  | 'slide-left'
  | 'slide-right'
  | 'slide-up'
  | 'slide-down'
  | 'zoom-in'
  | 'zoom-out'
  | 'dissolve';

export type AnimationApplyMode = 'every-slide' | 'content-change';

export interface AnimationSettings {
  type: AnimationType;
  durationMs: number;
  easing: string;
  applyMode: AnimationApplyMode;
}

export type BackgroundType = 'broadcast' | 'solid' | 'gradient' | 'image' | 'video';
export type BackgroundFit = 'cover' | 'contain' | 'fill';
export type FeatureTextTransform = 'none' | 'uppercase' | 'lowercase' | 'capitalize';
export type HorizontalAlign = 'left' | 'center' | 'right';
export type ReferenceHighlightStyle = 'pill' | 'box' | 'underline' | 'bar' | 'tag' | 'none';

/** Exactly two audience-facing OBS presentation modes are supported. */
export type PresentationMode = 'fullscreen' | 'lower-third';

/** Independently styled Notes content sections. */
export type NoteSectionName = 'heading' | 'notes' | 'references';

export interface NoteSectionStyle {
  fontFamily: string;
  fontSize: number;
  fontWeight: number;
  lineHeight: number;
  letterSpacing: number;
  textAlign: HorizontalAlign;
  textColor: string;
  textTransform: FeatureTextTransform;
}

export type NoteSectionStyles = Record<NoteSectionName, NoteSectionStyle>;

/**
 * Independent presentation customization for each production feature.
 * Defaults reproduce the church website / OBS reference visual language;
 * every aspect can be customised from Settings without cluttering the
 * production panels.
 */
export interface FeatureStyleSettings {
  /* Typography */
  fontFamily: string;
  headingFontFamily: string;
  fontSize: number;
  fontWeight: number;
  lineHeight: number;
  letterSpacing: number;
  textAlign: HorizontalAlign;
  textColor: string;
  textTransform: FeatureTextTransform;

  /* Background */
  backgroundType: BackgroundType;
  backgroundColor: string;
  gradientFrom: string;
  gradientTo: string;
  gradientAngle: number;
  backgroundMediaId: ID | null;
  backgroundOpacity: number;
  backgroundBlur: number;
  backgroundFit: BackgroundFit;
  backgroundScale: number;
  backgroundPositionX: number;
  backgroundPositionY: number;
  overlayColor: string;
  overlayOpacity: number;
  videoPlaybackRate: number;
  videoLoop: boolean;

  /* Layout */
  contentHorizontal: HorizontalAlign;
  contentVertical: 'top' | 'center' | 'bottom';
  contentWidth: number;
  contentPadding: number;
  contentOffsetX: number;
  contentOffsetY: number;

  /* Bible / prayer reference appearance */
  referenceHighlightEnabled: boolean;
  referencePosition: 'top' | 'bottom';
  referenceFontSize: number;
  /** Always bold; kept as a fixed value so the reference is never de-emphasised. */
  referenceFontWeight: 700;
  referenceTextColor: string;
  referenceHighlightStyle: ReferenceHighlightStyle;
  /** Bible workspace display toggles (frozen into the live snapshot). */
  bibleShowBookName: boolean;
  bibleShowReference: boolean;
  bibleShowTranslation: boolean;

  /* Outlined slide number (Announcements, Hymns, Notes) */
  slideNumberEnabled: boolean;
  slideNumberTextColor: string;
  slideNumberOutlineColor: string;
  slideNumberOutlineOpacity: number;
  slideNumberLightOutlineColor: string;
  slideNumberLightOutlineOpacity: number;
  slideNumberOutlineWidth: number;
  slideNumberSize: number;
  slideNumberRight: number;
  slideNumberBottom: number;

  /* Urgent announcement broadcast lower third */
  urgentBarPosition?: 'top' | 'bottom';
  urgentBarWidth?: number;
  urgentBarHeight?: number;
  urgentBarBottom?: number;
  urgentIndicatorEnabled?: boolean;

  /* Notes lower-third */
  lowerThirdLayout: LowerThirdLayoutId;
  lowerThirdHorizontal: HorizontalAlign;
  lowerThirdWidth: number;
  lowerThirdBottom: number;
  lowerThirdPadding: number;
  lowerThirdRadius: number;

  /* Notes independent section styles (Heading / Notes / Scriptural References) */
  noteSections?: NoteSectionStyles;

  /* Animation */
  animation: AnimationSettings;
}

export interface StylePreset {
  id: ID;
  name: string;
  description: string;
  featureStyles: Record<FeatureKey, FeatureStyleSettings>;
  createdAt: string;
  updatedAt: string;
}

export interface Note {
  id: ID;
  heading: string;
  text: string;
  /** Scriptural references displayed in the Notes Scriptural References section. */
  references?: string[];
  createdAt: string;
  updatedAt: string;
}

export interface Prayer {
  id: ID;
  title: string;
  /** Prayer text written by the operator. */
  text: string;
  /** Optional explicit parts; each part becomes its own presentation slide. */
  parts?: string[];
  /** Scripture reference shown alongside the prayer. */
  reference: string;
  /** Bible text for the reference. */
  scriptureText: string;
  createdAt: string;
  updatedAt: string;
}

/* ----------------------------- Library items ----------------------------- */

export interface HymnSection {
  id: ID;
  /** Section label such as "Verse 1", "Refrain", "Chorus" or "Bridge". */
  label: string;
  text: string;
}

export interface Hymn {
  id: ID;
  title: string;
  author: string;
  composer: string;
  verses: string[];
  refrain: string;
  /** Structured lyric sections (verses, choruses, refrains, bridges) when available. */
  sections?: HymnSection[];
  tags: string[];
  collection: string;
  createdAt: string;
  updatedAt: string;
}

/** Dedicated manual line-by-line choir lyrics presentation set. */
export interface ChoirLyrics {
  id: ID;
  title: string;
  /** Each line is a separate presentation unit shown one at a time. */
  lines: string[];
  createdAt: string;
  updatedAt: string;
}

export interface PrayerPoint {
  id: ID;
  title: string;
  description: string;
  reference: string;
  scriptureText: string;
}

export interface PrayerCategory {
  id: ID;
  name: string;
  points: PrayerPoint[];
}

export interface AnnouncementItem {
  label: string;
  description: string;
}

export interface Announcement {
  id: ID;
  title: string;
  description: string;
  date: string;
  expiryDate: string;
  imageMediaId?: ID;
  urgent: boolean;
  /** Small uppercase eyebrow label (reference: `.lb`). */
  label?: string;
  /** Optional supporting line below the slide body (reference: `.sb2`). */
  subtitle?: string;
  /** Reference slide alignment: title / content / closing. */
  slideType?: 'title' | 'content' | 'close';
  /** Background variant 1–5 from the reference announcement presentation. */
  bgVariant?: 1 | 2 | 3 | 4 | 5;
  /** Optional schedule/detail rows (reference: `.its2` / `.it2`). */
  items?: AnnouncementItem[];
  /** Optional explicit announcement parts; each part becomes its own slide. */
  parts?: string[];
  /** Scrolling text used for urgent announcements in the ticker. */
  scrollText?: string;
  createdAt: string;
  updatedAt: string;
}

export interface Speaker {
  id: ID;
  name: string;
  title: string;
  description: string;
  photoMediaId?: ID;
  createdAt: string;
  updatedAt: string;
}

export interface SermonSection {
  id: ID;
  heading: string;
  body: string;
  references: string[];
}

export interface Sermon {
  id: ID;
  title: string;
  date: string;
  speaker: string;
  sections: SermonSection[];
  createdAt: string;
  updatedAt: string;
}

export type TestimonyKind = 'ordinary' | 'documented';

export interface TestimonySlide {
  id: ID;
  kind: 'title' | 'text' | 'image';
  text: string;
  mediaId?: ID;
}

export interface Testimony {
  id: ID;
  kind: TestimonyKind;
  /** Public testimony title (optional; falls back to the testifier's name). */
  title?: string;
  /** Public testimony content shown on the fullscreen slides. */
  content?: string;
  /** Optional scripture reference shown with the testimony. */
  scriptureReference?: string;
  /** Optional image projected on the title slide. */
  imageMediaId?: ID;
  testifierName: string;
  /** Private details for the operator. Never projected. */
  details: string;
  /** Private uploaded documents (documented testimony). Never projected automatically. */
  documentMediaIds: ID[];
  /** Supporting images (documented testimony). */
  imageMediaIds: ID[];
  /** Explicitly chosen public slides. Only these are ever projected. */
  slides: TestimonySlide[];
  createdAt: string;
  updatedAt: string;
}

export type MediaCategory =
  'image' | 'logo' | 'background' | 'video' | 'document' | 'speaker-photo' | 'asset';

export interface MediaAsset {
  id: ID;
  name: string;
  category: MediaCategory;
  mime: string;
  size: number;
  hash: string;
  tags: string[];
  createdAt: string;
}

/* ------------------------------- Programme ------------------------------- */

export type ServiceType =
  'sunday' | 'midweek' | 'prayer' | 'special' | 'conference' | 'convention' | 'custom';

export type ProgrammeItemKind =
  | 'section'
  | 'hymn'
  | 'bible'
  | 'prayer'
  | 'sermon'
  | 'announcement'
  | 'testimony'
  | 'speaker'
  | 'ticker'
  | 'custom';

export interface ProgrammeItem {
  id: ID;
  kind: ProgrammeItemKind;
  title: string;
  refId?: ID;
  note?: string;
  customText?: string;
  /** Bible reference for kind === 'bible' (e.g. "John 3:16-18"). */
  reference?: string;
}

export interface Programme {
  id: ID;
  title: string;
  type: ServiceType;
  date: string;
  startTime: string;
  items: ProgrammeItem[];
  createdAt: string;
  updatedAt: string;
}

/* ---------------------------- Slides & output ---------------------------- */

export type SlideLayout =
  'title' | 'content' | 'scripture' | 'hymn' | 'announcement' | 'prayer' | 'media' | 'blank';

export type SlideTextAlign = 'left' | 'center' | 'right';
export type SlideVerticalPosition = 'top' | 'center' | 'bottom';

export interface SlideStyle {
  fontSize?: number;
  fontColor?: string;
  referenceColor?: string;
  fontFamily?: string;
  backgroundColor?: string;
  lineSpacing?: number;
  padding?: number;
}

export interface BibleSlideVerse {
  chapter: number;
  verse: number;
  text: string;
}

export interface BibleMissingVerse {
  chapter: number;
  verse: number;
}

/** Secondary translation comparison on a Bible slide (matched by reference). */
export interface BibleSlideDual {
  translationId: string;
  translationAbbreviation: string;
  translationName: string;
  translationLabel: string;
  verses: BibleSlideVerse[];
  missing: BibleMissingVerse[];
  notice: string | null;
}

/** Presentation metadata preserved for every generated Bible slide. */
export interface BibleSlideMeta {
  bookId: string;
  bookName: string;
  chapter: number;
  chapterEnd: number;
  verses: BibleSlideVerse[];
  startVerse: number;
  verseCount: number;
  rawText: string;
  renderedText: string;
  reference: string;
  translationId: string;
  translationAbbreviation: string;
  translationName: string;
  translationLabel: string;
  dual?: BibleSlideDual;
}

export interface BibleLowerThirdSettings {
  /** Width as a percentage of the canvas width (30–100). */
  width: number;
  /** Vertical anchoring (top or bottom of the canvas). */
  anchor: 'top' | 'bottom';
  /** Distance from the anchored edge, percentage of canvas height. */
  edgeOffset: number;
  align: HorizontalAlign;
  /** Corner radius in design pixels at a 1080-high canvas. */
  radius: number;
  padding: number;
  /** Independent scripture typography in design pixels at 1080-height. */
  scriptureFontSize: number;
  /** Independent reference typography in design pixels at 1080-height. */
  referenceFontSize: number;
  lineHeight: number;
  fontFamily: string;
  referenceFontFamily: string;
  textColor: string;
  referenceTextColor: string;
  referencePosition: 'top' | 'bottom';
  backgroundType: BackgroundType;
  backgroundColor: string;
  gradientFrom: string;
  gradientTo: string;
  gradientAngle: number;
  backgroundMediaId: ID | null;
  backgroundOpacity: number;
  backgroundBlur: number;
  backgroundFit: BackgroundFit;
  backgroundScale: number;
  backgroundPositionX: number;
  backgroundPositionY: number;
  overlayColor: string;
  overlayOpacity: number;
  videoPlaybackRate: number;
  videoLoop: boolean;
  animation: AnimationSettings;
}

export interface BiblePresentationSettings {
  /** Scripture lines (verses) per page. Maximum two. */
  linesPerPage: 1 | 2;
  /** Audience-facing presentation mode for Bible content. */
  mode: PresentationMode;
  /** Optional secondary translation for side-by-side comparison. */
  secondaryEnabled: boolean;
  secondaryTranslationId: ID | null;
  lowerThird: BibleLowerThirdSettings;
}

export interface Slide {
  id: ID;
  layout: SlideLayout;
  /** Small label above the main text (e.g. hymn title, "TESTIMONY"). */
  kicker?: string;
  /** Main heading. */
  title?: string;
  /** Main body text. Supports ORIENS's lightweight markdown. */
  body?: string;
  /** Scripture reference, formatted separately from scripture text. */
  reference?: string;
  /** Footer text (e.g. verse number). */
  footer?: string;
  /** Optional media (image/video) shown with or instead of text. */
  mediaId?: ID;
  /** Optional per-slide background image override. */
  backgroundMediaId?: ID;
  /** Optional per-slide overrides. */
  textAlign?: SlideTextAlign;
  verticalPosition?: SlideVerticalPosition;
  /** Optional per-slide appearance overrides (e.g. scripture font size/colours). */
  style?: SlideStyle;
  /** Operator notes — never shown on the audience output. */
  notes?: string;
  /** Where this slide was generated from. */
  source?: { kind: string; refId?: ID; label?: string };
  /** Production feature that owns this slide (enables independent customization). */
  feature?: FeatureKey;
  /** Reference background variant 1–5 (announcements). */
  bgVariant?: 1 | 2 | 3 | 4 | 5;
  /** Reference announcement slide type. */
  slideType?: 'title' | 'content' | 'close';
  /** Zero-padded slide number for the outlined bottom-right design ("01", "02"…). */
  slideNumber?: string;
  /** Frozen feature style snapshot used for live output (preview resolves current settings). */
  featureStyle?: FeatureStyleSettings;
  /** Frozen animation snapshot used for live output. */
  animation?: AnimationSettings;
  /** Scripture / Bible text displayed with a prayer point. */
  scripture?: string;
  /** Optional detail rows (reference announcement `.its2`). */
  items?: AnnouncementItem[];
  /** Optional supporting line (reference `.sb2`). */
  subtitle?: string;
  /** Bible passage metadata (verses, translation identities, dual comparison). */
  bible?: BibleSlideMeta;
  /** Scriptural references list (Notes Scriptural References section). */
  references?: string[];
  /** Part position for multi-part content (Prayers, Announcements, Hymns/Songs). */
  part?: { index: number; total: number };
  /** Hymn presentation metadata. */
  hymn?: {
    frame: 'title' | 'verse' | 'refrain';
    verseNumber?: number;
    hymnNumber?: number;
    hasRefrain?: boolean;
  };
  /** Urgent announcements use the broadcast-style urgent lower third. */
  urgent?: boolean;
}

export interface Presentation {
  id: ID;
  title: string;
  description: string;
  slides: Slide[];
  createdAt: string;
  updatedAt: string;
}

/* ------------------------------ Appearance ------------------------------- */

export type LowerThirdImageFit = 'cover' | 'contain' | 'fill';
export type LowerThirdImageShape = 'circle' | 'rounded' | 'square';
export type LowerThirdVerticalPosition = 'top' | 'middle' | 'bottom';

export interface LowerThirdAppearance {
  backgroundColor: string;
  textColor: string;
  titleColor: string;
  accentColor: string;
  /** Pastor name font size in design pixels at a 1080-high canvas. */
  fontSize: number;
  position: 'left' | 'center' | 'right';
  radius: number;

  /* Complete composition sizing (canvas-relative so every OBS resolution matches) */
  cardScale: number;
  /** Card width as a percentage of the canvas width. 0 = automatic. */
  cardWidth: number;
  /** Card height as a percentage of the canvas height. 0 = automatic. */
  cardHeight: number;
  /** Maximum card width as a percentage of the canvas width. */
  cardMaxWidth: number;
  /** Maximum card height as a percentage of the canvas height. */
  cardMaxHeight: number;
  /** Card width:height ratio in canvas pixels, used when aspect ratio is locked. */
  cardAspectRatio: number;
  lockAspectRatio: boolean;
  verticalPosition: LowerThirdVerticalPosition;
  /** Horizontal offset from the anchor, percentage of the canvas width. */
  offsetX: number;
  /** Vertical offset from the anchor, percentage of the canvas height. */
  offsetY: number;
  /** Internal horizontal padding, design pixels at a 1080-high canvas. */
  paddingX: number;
  /** Internal vertical padding, design pixels at a 1080-high canvas. */
  paddingY: number;
  /** Space between image and text, design pixels at a 1080-high canvas. */
  contentGap: number;

  /* Image customization */
  imageWidth: number;
  imageHeight: number;
  imageAspectLock: boolean;
  imageFit: LowerThirdImageFit;
  imagePositionX: number;
  imagePositionY: number;
  imageRadius: number;
  imageShape: LowerThirdImageShape;

  /* Text customization */
  nameFontWeight: number;
  titleFontSize: number;
  titleFontWeight: number;
  textAlign: 'left' | 'center' | 'right';
  lineHeight: number;
}

export interface TickerAppearance {
  speed: number;
  fontSize: number;
  textColor: string;
  backgroundColor: string;
  opacity: number;
  position: 'bottom' | 'top';
}

export type LowerThirdLayoutId = 'bar' | 'card' | 'minimal';

export type BroadcastBackgroundStyle = 'broadcast' | 'solid';

export interface LowerThirdOptions {
  showPhoto: boolean;
  showName: boolean;
  showTitle: boolean;
  showDescription: boolean;
  layout: LowerThirdLayoutId;
}

export interface PresentationTheme {
  backgroundColor: string;
  /** Use the original Oriens broadcast gradient backgrounds per slide layout, or the solid colour. */
  backgroundStyle: BroadcastBackgroundStyle;
  backgroundImageId: ID | null;
  fontFamily: string;
  fontSize: number;
  fontColor: string;
  scriptureRefColor: string;
  accentColor: string;
  textAlign: SlideTextAlign;
  lineSpacing: number;
  verticalPosition: SlideVerticalPosition;
  padding: number;
  lowerThird: LowerThirdAppearance;
  ticker: TickerAppearance;
}

export interface ThemePreset {
  id: string;
  name: string;
  description: string;
  theme: PresentationTheme;
}

export interface ObsSettings {
  address: string;
  port: number;
  password: string;
  autoReconnect: boolean;
  sourceName: string;
}

export interface TickerSettings {
  enabled: boolean;
  text: string;
  includeUrgent: boolean;
}

export interface DisplaySettings {
  aspectRatio: '16:9' | '16:10' | '4:3';
  width: number;
  height: number;
}

export interface AppSettings {
  themeId: string;
  theme: PresentationTheme;
  display: DisplaySettings;
  defaultSlideLayout: SlideLayout;
  obs: ObsSettings;
  ticker: TickerSettings;
  lowerThird: LowerThirdOptions;
  /** Optional explicit live relay URL for static hosting (e.g. Vercel + local relay). */
  relayUrl: string;
  /** Show the appearance sample slide in previews when nothing is live. */
  previewShowSample: boolean;
  /** Operator interface theme. Independent from the OBS presentation theme. */
  uiTheme: 'dark' | 'light';
  /** Whether the contextual Quick Actions layout column is open. */
  quickActionsOpen: boolean;
  /** Independent customization for Bible, Prayers, Announcements, Hymns, Notes and Testimony. */
  featureStyles: Record<FeatureKey, FeatureStyleSettings>;
  /** Saved reusable configurations. */
  presets: StylePreset[];
  activePresetId: string | null;
  /** Bible production workspace presentation settings (mode, pagination, dual translation, lower third). */
  bible: BiblePresentationSettings;
}

/* ------------------------------- Live state ------------------------------ */

export type OutputMode = 'live' | 'blank' | 'hidden';

export interface LiveBibleLowerThird {
  /** Frozen slide snapshot for the lower third (includes dual translation identities). */
  slide: Slide;
  /** Frozen lower-third settings snapshot. */
  settings: BibleLowerThirdSettings;
  pageIndex: number;
  pageTotal: number;
}

export interface LiveLowerThird {
  visible: boolean;
  /** Speaker card (default), pastor's note, Bible scripture or generic feature lower third. */
  kind?: 'speaker' | 'note' | 'bible' | 'feature';
  name: string;
  title: string;
  description: string;
  photoMediaId?: ID;
  /* Note lower-third fields */
  noteHeading?: string;
  noteText?: string;
  noteIndex?: number;
  noteTotal?: number;
  noteSlideNumber?: string;
  noteStyle?: FeatureStyleSettings;
  noteAnimation?: AnimationSettings;
  noteFormat?: 'lower-third' | 'fullscreen';
  noteReferences?: string[];
  /** Generic feature lower third (Prayers, Announcements, Hymns, Choir Lyrics). */
  featureSlide?: { slide: Slide; feature: FeatureKey };
  /* Bible lower-third fields */
  bible?: LiveBibleLowerThird;
  options: LowerThirdOptions;
  appearance: LowerThirdAppearance;
}

export interface LiveTicker {
  enabled: boolean;
  text: string;
  appearance: TickerAppearance;
}

export interface LiveState {
  revision: number;
  updatedAt: number;
  mode: OutputMode;
  /** Audience-facing presentation mode: exactly Fullscreen or Lower Third. */
  presentationMode: PresentationMode;
  slide: Slide | null;
  /** Non-null only when a presenter needs output to know queue info. */
  index: number;
  total: number;
  sourceTitle: string;
  /** Identity of the presentation currently rendered (used for Preview/Program updates). */
  presentationKey?: string | null;
  /** Changes only when a new presentation/content set is sent (used by content-change animations). */
  contentKey?: string;
  theme: PresentationTheme;
  display: DisplaySettings;
  /** MIME types for media referenced by this state (for image vs video rendering). */
  mediaTypes: Record<string, string>;
  ticker: LiveTicker;
  lowerThird: LiveLowerThird;
}

/* ---------------------------- Bible & storage ----------------------------- */

export type TranslationAvailability = 'bundled' | 'imported';

export interface TranslationMeta {
  id: ID;
  name: string;
  abbreviation: string;
  language: string;
  licence: string;
  sourceUrl: string;
  verseCount: number;
  importedAt: string;
  /** Built-in, offline-bundled translation vs user-imported translation. */
  availability: TranslationAvailability;
  /** Attribution / public-domain dedication details. */
  copyrightNotice?: string;
  /** Any territorial (e.g. UK Crown letters patent for the KJV) restrictions. */
  territorialRestrictions?: string;
  /** Trademark notice where the translation name is a trademark. */
  trademarkNotice?: string;
  /** Link to the authoritative licence statement, when available. */
  licenceUrl?: string;
  notes?: string;
  sourceName?: string;
  sourceArchiveUrl?: string;
  sourceRetrieved?: string;
  /** True for the app's default translation (KJV). */
  isDefault?: boolean;
}

export interface BibleTranslation {
  meta: TranslationMeta;
  /** bookId -> chapter ("1") -> array of verse strings (index 0 is verse 1) */
  books: Record<string, Record<string, string[]>>;
}

export interface ManualPassage {
  id: ID;
  reference: string;
  text: string;
  translationLabel: string;
  createdAt: string;
}

export interface AppData {
  schemaVersion: 1;
  hymns: Hymn[];
  /** Legacy category storage kept for backward compatibility/migration only. */
  prayerCategories: PrayerCategory[];
  /** Flat prayer list used by the prayer production panel. */
  prayers: Prayer[];
  /** Notes shown as lower thirds. */
  notes: Note[];
  /** Dedicated manual line-by-line choir lyrics sets. */
  choirLyrics: ChoirLyrics[];
  announcements: Announcement[];
  speakers: Speaker[];
  sermons: Sermon[];
  testimonies: Testimony[];
  media: MediaAsset[];
  programmes: Programme[];
  presentations: Presentation[];
  manualPassages: ManualPassage[];
  translations: TranslationMeta[];
  settings: AppSettings;
  activeProgrammeId: string | null;
}

export const SCHEMA_VERSION = 1 as const;
