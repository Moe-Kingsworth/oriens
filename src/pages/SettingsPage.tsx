import { useMemo, useRef, useState } from 'react';
import type { DisplaySettings, FeatureKey, Hymn, Slide, SlideLayout } from '../types';
import { DISPLAY_PRESETS, FONT_FAMILIES, THEME_PRESETS, defaultSettings } from '../lib/defaults';
import { FEATURE_LABELS } from '../lib/features';
import {
  announcementToFeatureSlide,
  biblePassageToFeatureSlides,
  hymnToFeatureSlides,
  noteToFullscreenSlide,
  prayerToSlide,
  testimonyToFeatureSlides,
} from '../lib/slides/features';
import { buildPreviewPresentation, usePreviewStore } from '../store/previewStore';
import { FeatureStyleEditor } from '../components/settings/FeatureStyleEditor';
import { AnimationEditor } from '../components/settings/AnimationEditor';
import { PresetsPanel } from '../components/settings/PresetsPanel';
import { PastorCardSettings } from '../components/settings/PastorCardSettings';
import { downloadTextFile, exportBackup, importBackup, readFileAsText } from '../lib/importExport';
import { clearMediaUrlCache } from '../lib/media';
import { isValidRelayUrl, normalizeRelayUrl } from '../lib/live/relayUrl';
import { isLoopbackObsAddress } from '../lib/obs/controller';
import { formatBytes } from '../lib/mediaLibrary';
import { getRepository } from '../lib/storage/repository';
import { flushPersist, useAppStore } from '../store/appStore';
import { clearTranslationCache, useBibleStore } from '../store/bibleStore';
import { useLiveStore } from '../store/liveStore';
import { useObsStore, getOutputUrl } from '../store/obsStore';
import { useAudienceOutputStore } from '../store/audienceOutputStore';
import { getControlPanelUrl } from '../lib/output';
import { toast } from '../store/uiStore';
import {
  Badge,
  Button,
  Card,
  ColorField,
  ConfirmDialog,
  Field,
  Input,
  Notice,
  PageHeader,
  RangeField,
  Segmented,
  Select,
  Toggle,
} from '../components/ui';
import { createSlide } from '../lib/slides/generate';
import { SLIDE_LAYOUTS } from '../lib/slides/layouts';
import { PresentationStage } from '../components/presentation/PresentationStage';

type SettingsTab = 'interface' | 'presentation' | 'appearance' | 'overlays' | 'obs' | 'data';

type AppearanceFeature =
  'bible' | 'prayers' | 'announcements' | 'hymns' | 'notes' | 'testimony' | 'choir';

const SAMPLE_SLIDE: Slide = createSlide('scripture', {
  kicker: 'SUNDAY SERVICE',
  reference: 'John 3:16',
  body: 'For God so loved the world, that he gave his only begotten Son, that whosoever believeth in him should not perish, but have everlasting life.',
  footer: 'Sample scripture slide',
});

const RESOLUTION_OPTIONS: Record<
  DisplaySettings['aspectRatio'],
  { label: string; width: number; height: number }[]
> = {
  '16:9': [
    { label: '1280 × 720 (HD)', width: 1280, height: 720 },
    { label: '1920 × 1080 (Full HD)', width: 1920, height: 1080 },
    { label: '2560 × 1440 (QHD)', width: 2560, height: 1440 },
  ],
  '16:10': [
    { label: '1440 × 900', width: 1440, height: 900 },
    { label: '1920 × 1200', width: 1920, height: 1200 },
  ],
  '4:3': [
    { label: '1024 × 768', width: 1024, height: 768 },
    { label: '1440 × 1080', width: 1440, height: 1080 },
  ],
};

export function SettingsPage() {
  const settings = useAppStore((s) => s.data.settings);
  const data = useAppStore((s) => s.data);
  const liveState = useLiveStore((s) => s.liveState);
  const relayConnected = useAudienceOutputStore((s) => s.relayConnected);
  const audienceOutput = useAudienceOutputStore();
  const obs = useObsStore();
  const [tab, setTab] = useState<SettingsTab>('interface');
  const [appearanceFeature, setAppearanceFeature] = useState<AppearanceFeature>('bible');
  const [animationFeature, setAnimationFeature] = useState<FeatureKey>('announcements');
  const preview = usePreviewStore();
  const [includeMedia, setIncludeMedia] = useState(true);
  const [includeTranslations, setIncludeTranslations] = useState(true);
  const [exporting, setExporting] = useState(false);
  const [importing, setImporting] = useState(false);
  const [pendingImport, setPendingImport] = useState<{ name: string; text: string } | null>(null);
  const importInputRef = useRef<HTMLInputElement>(null);

  const theme = settings.theme;
  const images = useMemo(() => data.media.filter((m) => m.mime.startsWith('image/')), [data.media]);
  const relayEndpoint = normalizeRelayUrl(settings.relayUrl);
  const relayUrlError = isValidRelayUrl(settings.relayUrl)
    ? undefined
    : 'Enter a valid ws://, wss://, http:// or https:// relay URL.';
  const isHttpsPage = typeof window !== 'undefined' && window.location.protocol === 'https:';
  const obsUsesLoopback = isLoopbackObsAddress(settings.obs.address);

  const previewState = useMemo(
    () => ({
      ...liveState,
      mode: 'live' as const,
      slide:
        liveState.mode === 'live' && liveState.slide
          ? liveState.slide
          : settings.previewShowSample
            ? SAMPLE_SLIDE
            : null,
      ticker: liveState.ticker,
      lowerThird: liveState.lowerThird.visible
        ? liveState.lowerThird
        : {
            ...liveState.lowerThird,
            visible: false,
          },
    }),
    [liveState, settings.previewShowSample],
  );

  const activeFeature: FeatureKey | null = tab === 'appearance' ? appearanceFeature : null;

  const settingsPreviewState = useMemo(() => {
    if (!activeFeature) return previewState;
    if (preview.slides.length > 0 && preview.feature === activeFeature) {
      return buildPreviewPresentation(preview, settings, data.media, liveState);
    }
    let sample: Slide | null = null;
    if (activeFeature === 'bible') {
      sample =
        biblePassageToFeatureSlides({
          reference: 'John 3:16',
          verses: [
            {
              number: 16,
              text: 'For God so loved the world, that he gave his only begotten Son, that whosoever believeth in him should not perish, but have everlasting life.',
            },
          ],
          translationLabel: 'KJV',
        })[0] ?? null;
    } else if (activeFeature === 'prayers') {
      sample = prayerToSlide({
        id: 'settings-sample-prayer',
        title: 'Pray for the Church',
        text: 'Father, we pray for unity and love among Your people, that Your house may be a house of prayer for all nations.',
        reference: 'Ephesians 4:1-3',
        scriptureText:
          'Walk worthy of the vocation wherewith ye are called, with all lowliness and meekness.',
        createdAt: '',
        updatedAt: '',
      });
    } else if (activeFeature === 'announcements') {
      sample = {
        ...announcementToFeatureSlide(
          {
            id: 'settings-sample-announcement',
            title: 'Thanksgiving <em>Service</em>',
            description: 'Join us next Sunday at 9 AM for our thanksgiving service.',
            label: 'This Week',
            subtitle: 'All are welcome',
            slideType: 'content',
            bgVariant: 2,
            items: [
              { label: 'Date', description: 'Sunday · 9:00 AM' },
              { label: 'Venue', description: 'Main Auditorium' },
            ],
            date: '',
            expiryDate: '',
            urgent: false,
            createdAt: '',
            updatedAt: '',
          },
          0,
        ),
      };
    } else if (activeFeature === 'hymns') {
      const sampleHymn: Hymn = {
        id: 'settings-sample-hymn',
        title: 'Amazing Grace',
        author: 'John Newton',
        composer: 'New Britain',
        verses: [
          'Amazing grace! how sweet the sound\nThat saved a wretch like me!\nI once was lost, but now am found,\nWas blind, but now I see.',
        ],
        refrain: '',
        tags: [],
        collection: '',
        createdAt: '',
        updatedAt: '',
      };
      sample = hymnToFeatureSlides(sampleHymn, { hymnNumber: 1 })[1] ?? null;
    } else if (activeFeature === 'notes') {
      sample = noteToFullscreenSlide(
        {
          id: 'settings-sample-note',
          heading: 'Faith pleases God',
          text: 'But without faith it is impossible to please him: for he that cometh to God must believe that he is.',
          createdAt: '',
          updatedAt: '',
        },
        0,
        1,
      );
    } else if (activeFeature === 'testimony') {
      sample =
        testimonyToFeatureSlides({
          id: 'settings-sample-testimony',
          kind: 'ordinary',
          title: 'Healed by His grace',
          content:
            'The Lord touched my life in a way I will never forget. He gave me strength when I had none and restored my joy.',
          scriptureReference: 'Psalm 103:2-3',
          testifierName: 'Sister Grace',
          details: '',
          documentMediaIds: [],
          imageMediaIds: [],
          slides: [],
          createdAt: '',
          updatedAt: '',
        })[0] ?? null;
    }
    if (!sample) return previewState;
    return buildPreviewPresentation(
      {
        slides: [sample],
        index: 0,
        title: 'Appearance preview',
        feature: activeFeature,
        format: activeFeature === 'notes' ? 'lower-third' : 'fullscreen',
        contentKey: `settings-sample-${activeFeature}`,
      },
      settings,
      data.media,
      liveState,
    );
  }, [activeFeature, preview, previewState, settings, data.media, liveState]);

  const copyText = async (value: string, message: string) => {
    try {
      await navigator.clipboard.writeText(value);
      toast(message);
    } catch {
      toast('Could not copy automatically — select and copy the URL manually.', 'error');
    }
  };

  const handleExport = async () => {
    setExporting(true);
    try {
      const { backup, json } = await exportBackup(data, getRepository(), {
        includeMedia,
        includeTranslations,
      });
      downloadTextFile(`oriens-backup-${new Date().toISOString().slice(0, 10)}.json`, json);
      const skipped = backup.skippedMedia.length;
      toast(
        `Backup exported: ${backup.media.length} media file${backup.media.length === 1 ? '' : 's'}, ${backup.translations.length} translation${backup.translations.length === 1 ? '' : 's'}${skipped ? `, ${skipped} large/missing file${skipped === 1 ? '' : 's'} skipped` : ''}.`,
        'success',
      );
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not create the backup.', 'error');
    } finally {
      setExporting(false);
    }
  };

  const handleImportFile = async (file: File | undefined) => {
    if (!file) return;
    try {
      const text = await readFileAsText(file);
      if (text.length > 400 * 1024 * 1024) {
        toast('Backup file is too large to import in the browser.', 'error');
        return;
      }
      setPendingImport({ name: file.name, text });
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not read the backup file.', 'error');
    } finally {
      if (importInputRef.current) importInputRef.current.value = '';
    }
  };

  const confirmImport = async () => {
    if (!pendingImport) return;
    setImporting(true);
    try {
      const result = await importBackup(pendingImport.text, getRepository());
      useAppStore.getState().replaceData(result.data);
      clearMediaUrlCache();
      clearTranslationCache();
      await useBibleStore.getState().init();
      await flushPersist();
      toast(
        `Backup restored: ${result.mediaImported} media file${result.mediaImported === 1 ? '' : 's'}, ${result.translationsImported} translation${result.translationsImported === 1 ? '' : 's'} imported${result.skippedMedia ? `, ${result.skippedMedia} skipped` : ''}.`,
        'success',
      );
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Import failed.', 'error');
    } finally {
      setImporting(false);
      setPendingImport(null);
    }
  };

  const resolutionMatchesOption = (w: number, h: number) =>
    RESOLUTION_OPTIONS[settings.display.aspectRatio].some((o) => o.width === w && o.height === h);

  const counts = [
    ['Hymns', data.hymns.length],
    ['Presentations', data.presentations.length],
    ['Programmes', data.programmes.length],
    ['Announcements', data.announcements.length],
    ['Speakers', data.speakers.length],
    ['Sermons', data.sermons.length],
    ['Testimonies', data.testimonies.length],
    ['Media files', data.media.length],
    ['Translations', data.translations.length],
  ] as const;
  const mediaBytes = data.media.reduce((sum, m) => sum + m.size, 0);

  return (
    <div className="page">
      <PageHeader
        title="Settings"
        subtitle="Configure interface appearance, independent customization for Bible, Prayers, Announcements, Hymns and Notes, animations, saved presets, OBS output and data backups."
      />

      <div className="settings-layout">
        <div className="col col-gap-lg">
          <div className="settings-nav">
            <Segmented
              value={tab}
              onChange={setTab}
              ariaLabel="Settings sections"
              options={[
                { value: 'interface', label: 'Interface' },
                { value: 'presentation', label: 'Presentation & presets' },
                { value: 'appearance', label: 'Feature appearance' },
                { value: 'overlays', label: 'Speaker card & ticker' },
                { value: 'obs', label: 'OBS & output' },
                { value: 'data', label: 'Data & backup' },
              ]}
            />
          </div>

          {tab === 'interface' && (
            <>
              <Card
                title="Interface theme"
                description="Choose the operator interface theme. Light Mode uses the warm neutral church website palette — it is not a generic white inversion. The OBS presentation output keeps its own configured presentation theme independently."
              >
                <div className="interface-theme-picker">
                  <button
                    type="button"
                    className={`interface-theme-card dark${settings.uiTheme === 'dark' ? ' active' : ''}`}
                    onClick={() => useAppStore.getState().setUiTheme('dark')}
                    aria-pressed={settings.uiTheme === 'dark'}
                  >
                    <span className="interface-swatch" aria-hidden="true">
                      <i />
                      <i />
                      <i />
                    </span>
                    <span>
                      <strong>Dark Mode</strong>
                      <small>Oriens ember dark brown, charcoal and orange-red accents.</small>
                    </span>
                  </button>
                  <button
                    type="button"
                    className={`interface-theme-card light${settings.uiTheme === 'light' ? ' active' : ''}`}
                    onClick={() => useAppStore.getState().setUiTheme('light')}
                    aria-pressed={settings.uiTheme === 'light'}
                  >
                    <span className="interface-swatch" aria-hidden="true">
                      <i />
                      <i />
                      <i />
                    </span>
                    <span>
                      <strong>Light Mode</strong>
                      <small>
                        Church website warm parchment surfaces, dark ink and orange-red accents.
                      </small>
                    </span>
                  </button>
                </div>
              </Card>

              <Card title="Navigation preferences">
                <div className="col">
                  <Toggle
                    checked={settings.quickActionsOpen}
                    onChange={(quickActionsOpen) =>
                      useAppStore.getState().updateSettings({ quickActionsOpen })
                    }
                    label="Show Quick Actions panel"
                    description="Quick Actions occupy a reserved layout column beside the workspace on wide screens and an inline area above the workspace on narrower screens. They never cover the workspace."
                  />
                </div>
              </Card>
            </>
          )}

          {tab === 'presentation' && (
            <>
              <Card
                title="Presentation themes"
                description="Choose a starting point for your church presentation appearance, then fine-tune it below."
                actions={
                  <Button
                    size="sm"
                    icon="refresh"
                    onClick={() => {
                      useAppStore.getState().applyThemePreset('midnight');
                      toast('Appearance reset to Oriens Ember.');
                    }}
                  >
                    Reset theme
                  </Button>
                }
              >
                <div className="theme-grid">
                  {THEME_PRESETS.map((preset) => (
                    <button
                      key={preset.id}
                      type="button"
                      className={`theme-card${settings.themeId === preset.id ? ' active' : ''}`}
                      onClick={() => useAppStore.getState().applyThemePreset(preset.id)}
                    >
                      <div
                        className="theme-swatch"
                        style={{
                          background: preset.theme.backgroundColor,
                          color: preset.theme.fontColor,
                          fontFamily: preset.theme.fontFamily,
                        }}
                      >
                        Aa
                        <span style={{ color: preset.theme.scriptureRefColor, marginLeft: 8 }}>
                          John 3:16
                        </span>
                      </div>
                      <span className="theme-card-name">{preset.name}</span>
                      <span className="theme-card-desc">{preset.description}</span>
                    </button>
                  ))}
                </div>
                {settings.themeId === 'custom' && (
                  <p className="tiny dim" style={{ marginTop: 8 }}>
                    Custom appearance (based on a preset, edited below).
                  </p>
                )}
              </Card>

              <Card title="Background & colours">
                <div className="form-grid">
                  <div className="span-2">
                    <Field
                      label="Broadcast background"
                      hint="Oriens graphics uses the original red, orange, gold and dark broadcast panels per slide type, matching the supplied OBS dock design. Solid colour uses the background colour below."
                    >
                      <Segmented
                        value={theme.backgroundStyle ?? 'broadcast'}
                        onChange={(backgroundStyle) =>
                          useAppStore.getState().updateTheme({ backgroundStyle })
                        }
                        ariaLabel="Broadcast background style"
                        options={[
                          { value: 'broadcast', label: 'Oriens graphics' },
                          { value: 'solid', label: 'Solid colour' },
                        ]}
                      />
                    </Field>
                  </div>
                  <ColorField
                    label="Background colour"
                    value={theme.backgroundColor}
                    onChange={(backgroundColor) =>
                      useAppStore.getState().updateTheme({ backgroundColor })
                    }
                  />
                  <Field label="Background image" hint="Upload backgrounds in the Media Library.">
                    <Select
                      value={theme.backgroundImageId ?? ''}
                      onChange={(e) =>
                        useAppStore
                          .getState()
                          .updateTheme({ backgroundImageId: e.target.value || null })
                      }
                    >
                      <option value="">— None (solid colour) —</option>
                      {images.map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.name}
                        </option>
                      ))}
                    </Select>
                  </Field>
                  <ColorField
                    label="Font colour"
                    value={theme.fontColor}
                    onChange={(fontColor) => useAppStore.getState().updateTheme({ fontColor })}
                  />
                  <ColorField
                    label="Scripture reference colour"
                    value={theme.scriptureRefColor}
                    onChange={(scriptureRefColor) =>
                      useAppStore.getState().updateTheme({ scriptureRefColor })
                    }
                  />
                  <ColorField
                    label="Accent colour (kickers, labels)"
                    value={theme.accentColor}
                    onChange={(accentColor) => useAppStore.getState().updateTheme({ accentColor })}
                  />
                  {theme.backgroundImageId && (
                    <div className="row" style={{ alignItems: 'flex-end' }}>
                      <Button
                        size="sm"
                        icon="x"
                        onClick={() =>
                          useAppStore.getState().updateTheme({ backgroundImageId: null })
                        }
                      >
                        Remove background image
                      </Button>
                    </div>
                  )}
                </div>
              </Card>

              <Card title="Typography & layout">
                <div className="form-grid">
                  <Field label="Font family">
                    <Select
                      value={theme.fontFamily}
                      onChange={(e) =>
                        useAppStore.getState().updateTheme({ fontFamily: e.target.value })
                      }
                    >
                      {!FONT_FAMILIES.some((f) => f.stack === theme.fontFamily) && (
                        <option value={theme.fontFamily}>Theme default font</option>
                      )}
                      {FONT_FAMILIES.map((f) => (
                        <option key={f.id} value={f.stack}>
                          {f.label}
                        </option>
                      ))}
                    </Select>
                  </Field>
                  <Field label="Text alignment">
                    <Select
                      value={theme.textAlign}
                      onChange={(e) =>
                        useAppStore
                          .getState()
                          .updateTheme({ textAlign: e.target.value as typeof theme.textAlign })
                      }
                    >
                      <option value="left">Left</option>
                      <option value="center">Centre</option>
                      <option value="right">Right</option>
                    </Select>
                  </Field>
                  <RangeField
                    label="Font size"
                    value={theme.fontSize}
                    min={32}
                    max={110}
                    unit="px"
                    onChange={(fontSize) => useAppStore.getState().updateTheme({ fontSize })}
                  />
                  <RangeField
                    label="Line spacing"
                    value={theme.lineSpacing}
                    min={1}
                    max={2.2}
                    step={0.05}
                    onChange={(lineSpacing) => useAppStore.getState().updateTheme({ lineSpacing })}
                  />
                  <Field label="Vertical text position">
                    <Select
                      value={theme.verticalPosition}
                      onChange={(e) =>
                        useAppStore.getState().updateTheme({
                          verticalPosition: e.target.value as typeof theme.verticalPosition,
                        })
                      }
                    >
                      <option value="top">Top</option>
                      <option value="center">Middle</option>
                      <option value="bottom">Bottom</option>
                    </Select>
                  </Field>
                  <RangeField
                    label="Screen padding"
                    value={theme.padding}
                    min={32}
                    max={200}
                    unit="px"
                    onChange={(padding) => useAppStore.getState().updateTheme({ padding })}
                  />
                </div>
              </Card>
            </>
          )}

          {tab === 'presentation' && (
            <>
              <Card
                title="Display resolution & aspect ratio"
                description="The audience output canvas is rendered at this resolution and scaled to fit the screen or OBS browser source."
              >
                <div className="col col-gap-lg">
                  <Field label="Aspect ratio">
                    <Segmented
                      value={settings.display.aspectRatio}
                      onChange={(aspectRatio) => {
                        const preset = DISPLAY_PRESETS[aspectRatio];
                        useAppStore.getState().updateDisplay({
                          aspectRatio,
                          width: preset.width,
                          height: preset.height,
                        });
                      }}
                      ariaLabel="Aspect ratio"
                      options={[
                        { value: '16:9', label: '16:9 (widescreen)' },
                        { value: '16:10', label: '16:10' },
                        { value: '4:3', label: '4:3 (classic)' },
                      ]}
                    />
                  </Field>
                  <div className="form-grid">
                    <Field label="Resolution preset">
                      <Select
                        value={
                          resolutionMatchesOption(settings.display.width, settings.display.height)
                            ? `${settings.display.width}x${settings.display.height}`
                            : 'custom'
                        }
                        onChange={(e) => {
                          if (e.target.value === 'custom') return;
                          const [w, h] = e.target.value.split('x').map(Number);
                          useAppStore.getState().updateDisplay({ width: w, height: h });
                        }}
                      >
                        {RESOLUTION_OPTIONS[settings.display.aspectRatio].map((o) => (
                          <option key={o.label} value={`${o.width}x${o.height}`}>
                            {o.label}
                          </option>
                        ))}
                        <option value="custom">Custom size</option>
                      </Select>
                    </Field>
                    <div className="form-grid" style={{ gap: 10 }}>
                      <Field label="Width (px)">
                        <Input
                          type="number"
                          min={640}
                          max={4096}
                          value={settings.display.width}
                          onChange={(e) => {
                            const w = Number(e.target.value);
                            if (Number.isFinite(w) && w >= 320 && w <= 8192) {
                              useAppStore.getState().updateDisplay({ width: Math.round(w) });
                            }
                          }}
                        />
                      </Field>
                      <Field label="Height (px)">
                        <Input
                          type="number"
                          min={360}
                          max={4096}
                          value={settings.display.height}
                          onChange={(e) => {
                            const h = Number(e.target.value);
                            if (Number.isFinite(h) && h >= 240 && h <= 8192) {
                              useAppStore.getState().updateDisplay({ height: Math.round(h) });
                            }
                          }}
                        />
                      </Field>
                    </div>
                  </div>
                  <Notice tone="info">
                    Current canvas:{' '}
                    <strong>
                      {settings.display.width} × {settings.display.height}
                    </strong>
                    . When creating an OBS Browser Source, set its width and height to these values
                    for a pixel-perfect output.
                  </Notice>
                </div>
              </Card>
              <Card
                title="Default slide layout"
                description="Used as the starting layout when adding new slides."
              >
                <Field label="Default layout for new manual slides">
                  <Select
                    value={settings.defaultSlideLayout}
                    onChange={(e) =>
                      useAppStore
                        .getState()
                        .updateSettings({ defaultSlideLayout: e.target.value as SlideLayout })
                    }
                    style={{ maxWidth: 320 }}
                  >
                    {SLIDE_LAYOUTS.map((l) => (
                      <option key={l.value} value={l.value}>
                        {l.label} — {l.description}
                      </option>
                    ))}
                  </Select>
                </Field>
              </Card>
              <PresetsPanel />
            </>
          )}

          {tab === 'appearance' && (
            <>
              <div className="settings-tab-row">
                <Segmented
                  value={appearanceFeature}
                  onChange={(value) => setAppearanceFeature(value as AppearanceFeature)}
                  ariaLabel="Appearance feature"
                  options={[
                    { value: 'bible', label: 'Bible' },
                    { value: 'prayers', label: 'Prayers' },
                    { value: 'announcements', label: 'Announcements' },
                    { value: 'hymns', label: 'Hymns' },
                    { value: 'notes', label: 'Notes' },
                    { value: 'testimony', label: 'Testimony' },
                    { value: 'choir', label: 'Choir Lyrics' },
                  ]}
                />
              </div>
              <FeatureStyleEditor key={appearanceFeature} feature={appearanceFeature} />
              <Card
                title="Animation"
                description="Per-feature animation for the selected appearance feature."
              >
                <AnimationEditor
                  feature={animationFeature}
                  onFeatureChange={(value) => setAnimationFeature(value)}
                />
              </Card>
            </>
          )}

          {tab === 'overlays' && (
            <>
              <PastorCardSettings />
              <Card
                title="Announcement ticker appearance"
                description="Enable and edit ticker text on the Announcements page. These settings control how it looks and moves."
              >
                <div className="col col-gap-lg">
                  <Toggle
                    checked={settings.ticker.enabled}
                    onChange={(enabled) => useAppStore.getState().updateTickerSettings({ enabled })}
                    label="Enable scrolling ticker"
                    description="Overlays the audience output independently of the current slide."
                  />
                  <div className="form-grid">
                    <RangeField
                      label="Scroll speed"
                      value={theme.ticker.speed}
                      min={20}
                      max={240}
                      step={5}
                      unit=" px/s"
                      onChange={(speed) => useAppStore.getState().updateTickerAppearance({ speed })}
                    />
                    <RangeField
                      label="Font size"
                      value={theme.ticker.fontSize}
                      min={20}
                      max={72}
                      unit="px"
                      onChange={(fontSize) =>
                        useAppStore.getState().updateTickerAppearance({ fontSize })
                      }
                    />
                    <ColorField
                      label="Text colour"
                      value={theme.ticker.textColor}
                      onChange={(textColor) =>
                        useAppStore.getState().updateTickerAppearance({ textColor })
                      }
                    />
                    <ColorField
                      label="Background colour"
                      value={theme.ticker.backgroundColor}
                      onChange={(backgroundColor) =>
                        useAppStore.getState().updateTickerAppearance({ backgroundColor })
                      }
                    />
                    <RangeField
                      label="Background opacity"
                      value={Math.round(theme.ticker.opacity * 100)}
                      min={20}
                      max={100}
                      unit="%"
                      onChange={(v) =>
                        useAppStore.getState().updateTickerAppearance({ opacity: v / 100 })
                      }
                    />
                    <Field label="Position">
                      <Segmented
                        value={theme.ticker.position}
                        onChange={(position) =>
                          useAppStore.getState().updateTickerAppearance({ position })
                        }
                        ariaLabel="Ticker position"
                        options={[
                          { value: 'top', label: 'Top' },
                          { value: 'bottom', label: 'Bottom' },
                        ]}
                      />
                    </Field>
                  </div>
                </div>
              </Card>
            </>
          )}

          {tab === 'obs' && (
            <>
              <Card
                title="OBS Browser Source — two URLs only"
                description="ORIENS publishes ordinary content directly to one persistent audience output. Add one OBS Studio Browser Source pointing at the Audience Output URL; OBS Studio chooses scenes and transitions."
              >
                <div className="col col-gap-lg">
                  <div className="obs-status-row">
                    <span className="grow small">
                      <strong>1 · ORIENS Control Panel</strong> — open this in your browser (or as
                      an OBS Custom Browser Dock). Select content in the internal preview and press
                      Project to publish it.
                    </span>
                  </div>
                  <div className="row-wrap">
                    <code
                      className="mono"
                      style={{
                        padding: '7px 9px',
                        background: 'var(--bg-input)',
                        borderRadius: 8,
                        border: '1px solid var(--border)',
                        flex: 1,
                        minWidth: 200,
                        wordBreak: 'break-all',
                      }}
                    >
                      {getControlPanelUrl()}
                    </code>
                    <Button
                      icon="copy"
                      onClick={() =>
                        void copyText(getControlPanelUrl(), 'Control Panel URL copied.')
                      }
                    >
                      Copy Control URL
                    </Button>
                  </div>
                  <div className="row-wrap">
                    <code
                      className="mono"
                      style={{
                        padding: '7px 9px',
                        background: 'var(--bg-input)',
                        borderRadius: 8,
                        border: '1px solid var(--border)',
                        flex: 1,
                        minWidth: 200,
                        wordBreak: 'break-all',
                      }}
                    >
                      {getOutputUrl(settings.relayUrl)}
                    </code>
                    <Button
                      icon="copy"
                      onClick={() =>
                        void copyText(
                          getOutputUrl(settings.relayUrl),
                          'Audience Output URL copied.',
                        )
                      }
                    >
                      Copy Output URL
                    </Button>
                    <Button
                      icon="external"
                      onClick={() => window.open(getOutputUrl(settings.relayUrl), 'oriens-output')}
                    >
                      Open Audience Output
                    </Button>
                  </div>
                  <Notice tone="info">
                    <strong>2 · Audience Output</strong> — add exactly one Browser Source in OBS
                    Studio pointing at the Audience Output URL above, sized {settings.display.width}{' '}
                    × {settings.display.height} ({settings.display.aspectRatio}). This URL is stable
                    and never changes by category, scene, slot or content. No additional OBS URLs,
                    Preview scene allocation or OBS WebSocket connection are required. The output is
                    transparent when nothing is published, so it composites cleanly over cameras.
                  </Notice>
                  <div className="obs-status-row">
                    <span className={`status-dot${relayConnected ? ' ready' : ''}`} />
                    <span className="grow">
                      {relayConnected
                        ? 'Local relay connected — the Audience Output Browser Source and other browsers receive updates.'
                        : 'No relay connection — same-browser audience output tabs still sync via BroadcastChannel and IndexedDB persistence.'}
                    </span>
                    <Badge tone={relayConnected ? 'green' : 'neutral'}>
                      {relayConnected ? 'Relay linked' : 'Local channel'}
                    </Badge>
                  </div>
                  <div className="obs-status-row">
                    <span className={`status-dot${audienceOutput.delivered ? ' ready' : ''}`} />
                    <span className="grow small">
                      <strong>Audience display delivery:</strong>{' '}
                      {audienceOutput.projectionActive
                        ? audienceOutput.delivered
                          ? 'Audience display acknowledged the latest published output.'
                          : 'Published — waiting for the audience display acknowledgement (not yet confirmed received).'
                        : audienceOutput.publishedState
                          ? 'Projection is inactive; the last published audience output is preserved.'
                          : 'Nothing has been published yet.'}
                    </span>
                    <Badge
                      tone={
                        audienceOutput.delivered
                          ? 'green'
                          : audienceOutput.projectionActive
                            ? 'gold'
                            : 'neutral'
                      }
                    >
                      {audienceOutput.projectionActive
                        ? 'Projection active'
                        : 'Projection inactive'}
                    </Badge>
                  </div>
                  <Toggle
                    checked={settings.previewShowSample}
                    onChange={(previewShowSample) =>
                      useAppStore.getState().updateSettings({ previewShowSample })
                    }
                    label="Show sample slide in appearance previews when nothing is selected"
                    description="Only affects ORIENS appearance previews in Settings; the audience output is unaffected."
                  />
                </div>
              </Card>

              <Card
                title="OBS WebSocket — optional diagnostics only"
                description="OBS WebSocket (OBS Studio 28+ / WebSocket Server 5.x) is optional. ORIENS does not use it to publish content, assign scenes, inspect Program identity or trigger transitions. Configure the single Browser Source manually using the Audience Output URL; connect here only to view read-only OBS status."
              >
                <div className="col col-gap-lg">
                  <div className="form-grid">
                    <Field
                      label="Address"
                      hint="Usually 127.0.0.1 (localhost). On an HTTPS deployment, Chromium-based browsers only allow loopback addresses."
                    >
                      <Input
                        value={settings.obs.address}
                        onChange={(e) =>
                          useAppStore.getState().updateObsSettings({ address: e.target.value })
                        }
                        placeholder="127.0.0.1"
                      />
                    </Field>
                    <Field label="Port" hint="Default OBS WebSocket port is 4455">
                      <Input
                        type="number"
                        min={1}
                        max={65535}
                        value={settings.obs.port}
                        onChange={(e) =>
                          useAppStore
                            .getState()
                            .updateObsSettings({ port: Number(e.target.value) || 4455 })
                        }
                      />
                    </Field>
                    <Field label="Password" hint="From OBS → Tools → WebSocket Server Settings">
                      <Input
                        type="password"
                        value={settings.obs.password}
                        onChange={(e) =>
                          useAppStore.getState().updateObsSettings({ password: e.target.value })
                        }
                        placeholder="Leave blank if authentication is disabled"
                        autoComplete="off"
                      />
                    </Field>
                    <Field label="Expected Browser Source name (reference only)">
                      <Input
                        value={settings.obs.sourceName}
                        onChange={(e) =>
                          useAppStore.getState().updateObsSettings({ sourceName: e.target.value })
                        }
                      />
                    </Field>
                    <div className="span-2">
                      <Toggle
                        checked={settings.obs.autoReconnect}
                        onChange={(autoReconnect) =>
                          useAppStore.getState().updateObsSettings({ autoReconnect })
                        }
                        label="Reconnect diagnostics automatically"
                        description="If OBS closes, restarts or drops the diagnostics connection, ORIENS retries with increasing back-off."
                      />
                    </div>
                  </div>

                  {isHttpsPage && !obsUsesLoopback && (
                    <Notice tone="warning">
                      <strong>HTTPS browser restriction:</strong> this deployment is served over
                      HTTPS, and browsers block insecure <code className="mono">ws://</code>{' '}
                      connections to non-loopback hosts. Diagnostics connect to OBS on this computer
                      using <code className="mono">127.0.0.1</code> or{' '}
                      <code className="mono">localhost</code>.
                    </Notice>
                  )}

                  <div className="obs-status-row">
                    <span
                      className={`status-dot${
                        obs.status === 'connected'
                          ? ' ready'
                          : obs.status === 'connecting' || obs.status === 'reconnecting'
                            ? ' warn'
                            : ''
                      }`}
                    />
                    <span className="grow">
                      {obs.status === 'connected'
                        ? `Connected${obs.obsVersion ? ` · OBS ${obs.obsVersion}` : ''}${obs.sceneName ? ` · Program scene “${obs.sceneName}” (read-only)` : ''}`
                        : obs.status === 'connecting'
                          ? 'Connecting…'
                          : obs.status === 'reconnecting'
                            ? 'Reconnecting…'
                            : 'Not connected (optional; publishing works without OBS WebSocket)'}
                    </span>
                    {obs.status === 'connected' && (
                      <Badge tone={obs.outputSourceFound ? 'green' : 'neutral'}>
                        {obs.outputSourceFound
                          ? `Audience output source found${obs.outputSourceNames.length ? ` · ${obs.outputSourceNames.join(', ')}` : ''}`
                          : 'No Browser Source matched the Audience Output URL'}
                      </Badge>
                    )}
                  </div>
                  {obs.error && <Notice tone="info">{obs.error}</Notice>}
                  {obs.lastMessage && <Notice tone="success">{obs.lastMessage}</Notice>}

                  <div className="toolbar">
                    {obs.status === 'connected' ||
                    obs.status === 'connecting' ||
                    obs.status === 'reconnecting' ? (
                      <Button icon="x" variant="danger" onClick={() => void obs.disconnect()}>
                        Disconnect diagnostics
                      </Button>
                    ) : (
                      <Button icon="radio" variant="primary" onClick={() => void obs.connect()}>
                        Connect diagnostics
                      </Button>
                    )}
                    <Button
                      icon="refresh"
                      disabled={obs.status !== 'connected'}
                      onClick={() => void obs.refreshProgramState()}
                      title="Refresh read-only OBS diagnostics"
                    >
                      Refresh diagnostics
                    </Button>
                  </div>
                  <Notice tone="info">
                    ORIENS never calls SetCurrentProgramScene, TriggerStudioModeTransition,
                    TriggerStudioModeTransitionWithDuration or any scene/source mutation over OBS
                    WebSocket. OBS Studio remains solely responsible for scene selection and
                    transitions. Publishing works even when OBS WebSocket is disconnected.
                  </Notice>
                  {obs.status === 'connected' && obs.studioModeEnabled === false && (
                    <Notice tone="info">
                      OBS Studio Mode is off. That is fine: ORIENS does not require Studio Mode or
                      any internal preview scene. Add the single Audience Output Browser Source to
                      your chosen OBS scene and use OBS Studio&apos;s own scene controls.
                    </Notice>
                  )}
                </div>
              </Card>

              <Card
                title="How to set up OBS Studio"
                description="Manual two-URL setup; no OBS WebSocket required."
              >
                <ol
                  className="small muted"
                  style={{ margin: 0, paddingLeft: 20, lineHeight: 1.75 }}
                >
                  <li>
                    Open <strong>{getControlPanelUrl()}</strong> in your browser to use the ORIENS
                    control panel (this page is also usable as an OBS Custom Browser Dock).
                  </li>
                  <li>
                    In OBS Studio add one <strong>Browser</strong> source to the scene you want to
                    display it. Set its URL to <strong>{getOutputUrl(settings.relayUrl)}</strong>,
                    width {settings.display.width}, height {settings.display.height}. This is the
                    only OBS Browser Source ORIENS needs.
                  </li>
                  <li>
                    Select Bible verses, hymns, choir lyrics, prayers, announcements, notes or
                    testimonies in ORIENS. They appear only in the control panel&apos;s internal
                    preview.
                  </li>
                  <li>
                    Press <strong>Project</strong>. The selected content is published to the
                    persistent audience output and appears in the OBS Browser Source. While
                    projection is active, selecting another item automatically updates that same
                    output.
                  </li>
                  <li>
                    Use OBS Studio&apos;s own scene controls and transitions whenever you want to
                    show or hide the output scene. <strong>Stop projection</strong> stops automatic
                    ORIENS updates but leaves the last published content on screen;{' '}
                    <strong>Clear output</strong> explicitly blanks it.
                  </li>
                </ol>
              </Card>

              <Card
                title="Local relay for static hosting (Vercel) and OBS Browser Source"
                description="BroadcastChannel syncs the control panel and audience output tabs in the same browser. To reach an OBS Browser Source (separate browser storage) or another browser on static hosting, run the existing local relay and point both ORIENS and the Audience Output URL at it. The relay works entirely on your computer without internet."
              >
                <div className="col col-gap-lg">
                  <Field
                    label="Local relay URL (optional)"
                    error={relayUrlError}
                    hint="Leave blank to use the relay included with npm run dev (port 5173) and npm run preview / npm start (port 4173) on the same origin. For Vercel, run the local relay with npm start on the OBS computer and enter ws://127.0.0.1:4173 here (use ws://127.0.0.1:5173 for npm run dev). The Audience Output URL above then includes ?relay=… automatically."
                  >
                    <Input
                      value={settings.relayUrl}
                      onChange={(e) =>
                        useAppStore.getState().updateSettings({ relayUrl: e.target.value })
                      }
                      placeholder="ws://127.0.0.1:4173"
                      spellCheck={false}
                    />
                  </Field>
                  {relayEndpoint ? (
                    <Notice tone="info" icon="radio">
                      Local relay: WebSocket <code className="mono">{relayEndpoint.wsUrl}</code>,
                      media cache{' '}
                      <code className="mono">{relayEndpoint.httpBase}/live/media/…</code>. The
                      control panel and audience output both connect to this relay; the Audience
                      Output URL above includes it automatically.
                    </Notice>
                  ) : !relayUrlError ? (
                    <Notice tone="info" icon="radio">
                      Using the same-origin relay when available. On static hosting without a relay
                      (such as Vercel), operator and audience output tabs in the same browser still
                      sync through BroadcastChannel and IndexedDB persistence; an OBS Browser Source
                      requires the local relay URL above.
                    </Notice>
                  ) : null}
                </div>
              </Card>
            </>
          )}

          {tab === 'data' && (
            <>
              <Card title="Library overview">
                <div className="grid-3" style={{ gap: 10 }}>
                  {counts.map(([label, value]) => (
                    <div key={label} className="obs-status-row">
                      <span className="grow small muted">{label}</span>
                      <strong>{value}</strong>
                    </div>
                  ))}
                </div>
                <p className="tiny dim" style={{ marginTop: 10 }}>
                  Media storage used on this device: {formatBytes(mediaBytes)}. All data is stored
                  locally in this browser (IndexedDB) — nothing is sent to a third-party service.
                </p>
              </Card>

              <Card
                title="Export backup"
                description="Download a complete JSON backup of libraries, settings, presentations, programmes and (optionally) media files and Bible translations."
              >
                <div className="col">
                  <Toggle
                    checked={includeMedia}
                    onChange={setIncludeMedia}
                    label="Include media files"
                    description="Files larger than 20 MB are skipped in inline backups and reported in the summary."
                  />
                  <Toggle
                    checked={includeTranslations}
                    onChange={setIncludeTranslations}
                    label="Include imported Bible translations"
                    description="Only translations you have imported yourself are included; the 13 bundled public-domain translations are built into the app."
                  />
                  <div className="toolbar">
                    <Button
                      variant="primary"
                      icon="download"
                      disabled={exporting}
                      onClick={() => void handleExport()}
                    >
                      {exporting ? 'Preparing backup…' : 'Export backup'}
                    </Button>
                  </div>
                  <p className="tiny dim">
                    Hymn collections can also be exported/imported separately on the Hymns page.
                    Individual Bible translations can be exported on the Bible page.
                  </p>
                </div>
              </Card>

              <Card
                title="Import backup"
                description="Restore an ORIENS backup file (including backups exported by the earlier SHILOH name). This replaces the current data on this device."
              >
                <div className="col">
                  <Notice tone="warning">
                    Importing a backup overwrites all current libraries, presentations, programmes,
                    settings, media and translations on this device. Export a backup first if you
                    want to keep them.
                  </Notice>
                  <input
                    ref={importInputRef}
                    type="file"
                    accept=".json,application/json"
                    style={{ display: 'none' }}
                    aria-label="Choose ORIENS backup file"
                    onChange={(e) => void handleImportFile(e.target.files?.[0])}
                  />
                  <div className="toolbar">
                    <Button
                      icon="upload"
                      disabled={importing}
                      onClick={() => importInputRef.current?.click()}
                    >
                      {importing ? 'Importing…' : 'Choose backup file'}
                    </Button>
                  </div>
                </div>
              </Card>

              <Card title="Restore default settings">
                <p className="small muted">
                  Reset appearance, display, ticker and lower-third settings to ORIENS’s defaults
                  (Oriens Ember, 1920×1080, 16:9). Your libraries and presentations are not
                  affected.
                </p>
                <div className="toolbar" style={{ marginTop: 10 }}>
                  <Button
                    icon="refresh"
                    onClick={() => {
                      const defaults = defaultSettings();
                      useAppStore.getState().replaceData({
                        ...useAppStore.getState().data,
                        settings: defaults,
                      });
                      toast('Settings restored to defaults.');
                    }}
                  >
                    Restore default settings
                  </Button>
                </div>
              </Card>
            </>
          )}
        </div>

        <div className="sticky-preview">
          <Card
            title={activeFeature ? `${FEATURE_LABELS[activeFeature]} preview` : 'Output preview'}
            description={
              activeFeature
                ? 'Reflects the current feature settings instantly in the internal preview; use Project to publish to the persistent audience output.'
                : 'Reflects the current appearance. When a service is live, this shows the actual output.'
            }
          >
            <div className="live-frame">
              <PresentationStage state={settingsPreviewState} variant="preview" />
            </div>
            <div className="row-wrap" style={{ marginTop: 10 }}>
              {activeFeature ? (
                <>
                  <Badge tone="gold">{FEATURE_LABELS[activeFeature]}</Badge>
                  <Badge>{settings.featureStyles[activeFeature].backgroundType} background</Badge>
                  <Badge>{settings.featureStyles[activeFeature].fontSize}px</Badge>
                  <Badge>{settings.featureStyles[activeFeature].animation.type}</Badge>
                </>
              ) : (
                <>
                  <Badge tone="gold">
                    {THEME_PRESETS.find((p) => p.id === settings.themeId)?.name ?? 'Custom theme'}
                  </Badge>
                  <Badge>
                    {settings.display.width} × {settings.display.height}
                  </Badge>
                  <Badge>{theme.fontSize}px</Badge>
                </>
              )}
              <Badge>{settings.uiTheme === 'light' ? 'Light interface' : 'Dark interface'}</Badge>
            </div>
            <p className="tiny dim" style={{ marginTop: 8 }}>
              {activeFeature
                ? 'Shows your current Preview content for this feature when available, otherwise a sample slide. Output theme stays independent of the operator interface theme.'
                : `Font: ${FONT_FAMILIES.find((f) => f.stack === theme.fontFamily)?.label ?? 'Custom'} · sample slide shown when nothing is live.`}
            </p>
          </Card>
        </div>
      </div>

      <ConfirmDialog
        open={pendingImport !== null}
        title="Restore this backup?"
        message={`Importing “${pendingImport?.name ?? 'backup'}” will replace all current ORIENS data on this device.`}
        confirmLabel="Replace data & import"
        onCancel={() => setPendingImport(null)}
        onConfirm={() => void confirmImport()}
      />
    </div>
  );
}
