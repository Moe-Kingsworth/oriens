/**
 * ORIENS domain model.
 * Business data lives in plain, serialisable structures so it can be
 * persisted locally and imported/exported as JSON.
 */

export type ID = string;

/* ----------------------------- Library items ----------------------------- */

export interface Hymn {
  id: ID;
  title: string;
  author: string;
  composer: string;
  verses: string[];
  refrain: string;
  tags: string[];
  collection: string;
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

export interface Announcement {
  id: ID;
  title: string;
  description: string;
  date: string;
  expiryDate: string;
  imageMediaId?: ID;
  urgent: boolean;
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

export interface LowerThirdAppearance {
  backgroundColor: string;
  textColor: string;
  titleColor: string;
  accentColor: string;
  fontSize: number;
  position: 'left' | 'center' | 'right';
  radius: number;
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
}

/* ------------------------------- Live state ------------------------------ */

export type OutputMode = 'live' | 'blank' | 'hidden';

export interface LiveLowerThird {
  visible: boolean;
  name: string;
  title: string;
  description: string;
  photoMediaId?: ID;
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
  slide: Slide | null;
  /** Non-null only when a presenter needs output to know queue info. */
  index: number;
  total: number;
  sourceTitle: string;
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
  prayerCategories: PrayerCategory[];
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
