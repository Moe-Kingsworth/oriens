import { useMemo, useState } from 'react';
import type { LiveState, ProgrammeItem, Slide } from '../types';
import { Link, navigate } from '../lib/router';
import { slidesForProgrammeItem } from '../lib/slides/fromProgramme';
import { formatDate, formatTime } from '../lib/id';
import { openOutputWindow } from '../lib/output';
import { useAppStore } from '../store/appStore';
import { useBibleStore } from '../store/bibleStore';
import { useLiveStore } from '../store/liveStore';
import {
  buildPreviewPresentation,
  hasPreviewContent,
  usePreviewStore,
} from '../store/previewStore';
import {
  preparePreview,
  prepareSpeakerPreview,
  publishPreviewToObs,
  syncPreviewToChannel,
} from '../lib/live/previewBridge';
import { useObsStore } from '../store/obsStore';
import { toast } from '../store/uiStore';
import { Badge, Button, Notice, Select } from '../components/ui';
import { Icon } from '../components/ui/Icon';
import { PresentationStage } from '../components/presentation/PresentationStage';
import { SlidePreview } from '../components/presentation/SlidePreview';
import { modeLabel } from '../lib/live/labels';

export function DashboardPage() {
  // Output status is read-only here: the Dock never navigates, blanks, hides,
  // clears or replaces OBS Program content.
  const queue = useLiveStore((s) => s.queue);
  const index = useLiveStore((s) => s.index);
  const sourceTitle = useLiveStore((s) => s.sourceTitle);
  const mode = useLiveStore((s) => s.mode);
  const presentationMode = useLiveStore((s) => s.presentationMode);
  const lowerThird = useLiveStore((s) => s.lowerThird);
  const programmes = useAppStore((s) => s.data.programmes);
  const activeProgrammeId = useAppStore((s) => s.data.activeProgrammeId);
  const speakers = useAppStore((s) => s.data.speakers);
  const settings = useAppStore((s) => s.data.settings);
  const media = useAppStore((s) => s.data.media);
  const tickerEnabled = useAppStore((s) => s.data.settings.ticker.enabled);
  const obs = useObsStore();
  const preview = usePreviewStore();

  const [presentingItemId, setPresentingItemId] = useState<string | null>(null);
  const [speakerId, setSpeakerId] = useState<string>('');

  const activeProgramme = programmes.find((p) => p.id === activeProgrammeId) ?? null;
  const previewing = hasPreviewContent(preview);
  const nextPreviewSlide = preview.slides[preview.index + 1] ?? null;

  const previewState = useMemo<LiveState>(
    () => buildPreviewPresentation(preview, settings, media, null),
    [preview, settings, media],
  );
  const slidesTitle = preview.title || 'Preview';

  const loadItemSlides = async (item: ProgrammeItem): Promise<Slide[]> => {
    const data = useAppStore.getState().data;
    return slidesForProgrammeItem(item, data, useBibleStore.getState().translationId);
  };

  const openItemInPreview = async (item: ProgrammeItem, announce = false) => {
    if (item.kind === 'ticker') {
      const enabled = useAppStore.getState().data.settings.ticker.enabled;
      useAppStore.getState().updateTickerSettings({ enabled: !enabled });
      toast(enabled ? 'Ticker disabled.' : 'Ticker enabled.');
      return;
    }
    // Programme content is always routed through the shared Preview channel;
    // it updates OBS Preview only and never Program or any OBS transition.
    setPresentingItemId(item.id);
    try {
      const loaded = await loadItemSlides(item);
      if (loaded.length === 0) {
        toast(
          `No presentable content found for "${item.title}". Add it in the library first.`,
          'error',
        );
        return;
      }
      preparePreview({
        slides: loaded,
        title: item.title || activeProgramme?.title || 'Programme',
        feature: loaded[0]?.feature ?? null,
        format: 'fullscreen',
        index: 0,
        sourceId: item.id,
      });
      if (announce) {
        toast(`Loaded in Preview: ${item.title}. OBS Studio controls when it goes live.`);
      }
    } finally {
      setPresentingItemId(null);
    }
  };

  const changePreviewSlide = (delta: number) => {
    if (delta < 0) usePreviewStore.getState().prev();
    else usePreviewStore.getState().next();
  };

  const previewSpeakerCard = (id: string) => {
    const speaker = speakers.find((s) => s.id === id);
    if (!speaker) return;
    prepareSpeakerPreview(speaker, speaker.id);
    toast(`Speaker card prepared in Preview: ${speaker.name}`);
    setSpeakerId(speaker.id);
  };

  const previewSpeakerLowerThird = (id: string) => {
    if (!id) {
      setSpeakerId('');
      if (usePreviewStore.getState().speakerCard) {
        usePreviewStore.getState().clearPreview();
        syncPreviewToChannel();
      }
      return;
    }
    previewSpeakerCard(id);
  };

  const clearPreparedPreview = () => {
    usePreviewStore.getState().clearPreview();
    syncPreviewToChannel();
    toast('Preview cleared.');
  };

  return (
    <div className="page">
      <div className="dock-grid">
        <div className="dock-col">
          <section className="dock-panel" aria-label="Preview">
            <div className="dock-preview-head">
              <span className="dock-panel-title" style={{ margin: 0 }}>
                16:9 Preview · {previewing ? 'Preview (not live)' : 'Nothing prepared'}
              </span>
              <div className="row" style={{ gap: 4 }}>
                {previewing && (
                  <Button size="sm" variant="ghost" icon="x" onClick={clearPreparedPreview}>
                    Discard
                  </Button>
                )}
                <Badge tone={previewing ? 'gold' : 'neutral'}>
                  {previewing ? 'OBS Preview' : 'Idle'}
                </Badge>
              </div>
            </div>
            <div className="live-frame">
              <PresentationStage state={previewState} variant="preview" />
              {previewing ? (
                <div className="live-frame-overlay">
                  <Badge tone="gold" icon="eye">
                    Preview · not live
                  </Badge>
                </div>
              ) : (
                <div className="live-frame-overlay">
                  <Badge tone="neutral" icon="eyeOff">
                    Nothing prepared
                  </Badge>
                </div>
              )}
            </div>
            {previewing ? (
              <div className="control-bar" role="group" aria-label="Preview controls">
                <Button
                  icon="chevronLeft"
                  disabled={preview.slides.length === 0 || preview.index <= 0}
                  onClick={() => changePreviewSlide(-1)}
                >
                  Prev
                </Button>
                <span className="small muted" style={{ minWidth: 48, textAlign: 'center' }}>
                  {preview.speakerCard
                    ? 'Lower third'
                    : `${preview.index + 1} / ${preview.slides.length}`}
                </span>
                <Button
                  icon="chevronRight"
                  disabled={
                    preview.slides.length === 0 || preview.index >= preview.slides.length - 1
                  }
                  onClick={() => changePreviewSlide(1)}
                >
                  Next
                </Button>
                <Button
                  variant="primary"
                  icon="monitor"
                  title="Publish the prepared Preview to OBS Studio Preview (never Program)"
                  onClick={() => {
                    publishPreviewToObs();
                    toast('Preview published to OBS Preview.');
                  }}
                >
                  OBS Preview
                </Button>
                <span className="tiny dim truncate grow">{slidesTitle}</span>
              </div>
            ) : (
              <div className="control-bar" role="group" aria-label="Preview controls">
                <span className="small muted">
                  Select content from a workspace or the programme to prepare it in OBS Preview.
                </span>
              </div>
            )}
          </section>

          <div>
            <div className={`dock-output-row${mode === 'live' && queue.length > 0 ? ' live' : ''}`}>
              <div className="grow" style={{ minWidth: 0 }}>
                <small>On screen · OBS Program</small>
                <b title={sourceTitle || 'Nothing'}>
                  {mode === 'live' && queue.length > 0
                    ? `${sourceTitle || 'Presentation'}${queue.length > 1 ? ` · ${index + 1}/${queue.length}` : ''}`
                    : 'Nothing'}
                </b>
              </div>
              <Badge
                tone={
                  mode === 'live' && queue.length > 0
                    ? 'green'
                    : mode === 'blank'
                      ? 'gold'
                      : 'neutral'
                }
              >
                {modeLabel(mode)}
              </Badge>
            </div>

            <div
              className={`dock-output-row${lowerThird.visible || presentationMode === 'lower-third' ? ' live' : ''}`}
            >
              <div className="grow" style={{ minWidth: 0 }}>
                <small>
                  Lower third · OBS Program
                  {presentationMode === 'lower-third' ? ' · Lower Third mode' : ''}
                </small>
                <b
                  title={
                    lowerThird.visible
                      ? lowerThird.kind === 'bible'
                        ? (lowerThird.bible?.slide.reference ?? 'Scripture')
                        : lowerThird.kind === 'note'
                          ? lowerThird.noteHeading || 'Notes'
                          : lowerThird.name
                      : lowerThird.kind === 'bible' && lowerThird.bible
                        ? (lowerThird.bible.slide.reference ?? 'Scripture')
                        : lowerThird.kind === 'note'
                          ? lowerThird.noteHeading || 'Notes'
                          : 'Nothing'
                  }
                >
                  {lowerThird.visible
                    ? lowerThird.kind === 'bible'
                      ? `Scripture · ${lowerThird.bible?.slide.reference ?? ''}`
                      : lowerThird.kind === 'note'
                        ? `Notes · ${lowerThird.noteHeading || ''}`
                        : lowerThird.name || 'Speaker'
                    : 'Nothing'}
                </b>
              </div>
              <Badge tone={lowerThird.visible ? 'green' : 'neutral'}>
                {lowerThird.visible ? 'On air' : 'Off'}
              </Badge>
            </div>

            <button
              type="button"
              className="btn-clear-all"
              disabled={!previewing}
              onClick={clearPreparedPreview}
            >
              Clear preview
            </button>
          </div>

          <section className="dock-panel" aria-label="Service programme">
            <div className="dock-preview-head">
              <span className="dock-panel-title" style={{ margin: 0 }}>
                Service programme
              </span>
              <div className="row" style={{ gap: 4 }}>
                <Button size="sm" icon="edit" onClick={() => navigate('/programme')}>
                  Manage
                </Button>
              </div>
            </div>
            {programmes.length === 0 ? (
              <p className="small muted">
                No programme yet.{' '}
                <Link to="/programme" style={{ color: 'var(--orange)' }}>
                  Create a service programme
                </Link>{' '}
                to prepare items for OBS Preview from here.
              </p>
            ) : (
              <>
                <Select
                  id="dashboard-programme"
                  aria-label="Active programme"
                  value={activeProgrammeId ?? ''}
                  style={{ marginBottom: 7 }}
                  onChange={(e) =>
                    useAppStore.getState().setActiveProgramme(e.target.value || null)
                  }
                >
                  <option value="">— Select an active programme —</option>
                  {programmes.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.title} {p.date ? `· ${formatDate(p.date)}` : ''}
                    </option>
                  ))}
                </Select>
                {activeProgramme ? (
                  <>
                    <div className="tiny dim" style={{ marginBottom: 6 }}>
                      {activeProgramme.title}
                      {activeProgramme.date ? ` · ${formatDate(activeProgramme.date)}` : ''}
                      {activeProgramme.startTime
                        ? ` · ${formatTime(activeProgramme.startTime)}`
                        : ''}
                      {' · '}
                      {activeProgramme.items.length} item
                      {activeProgramme.items.length === 1 ? '' : 's'}
                    </div>
                    {activeProgramme.items.length === 0 ? (
                      <p className="small muted">
                        This programme is empty. Add sections, hymns, Bible readings, prayers and
                        more in the programme editor.
                      </p>
                    ) : (
                      <div>
                        {activeProgramme.items.map((item, itemIndex) => (
                          <div className="dock-programme-row" key={item.id}>
                            <span className="programme-mini-index">{itemIndex + 1}</span>
                            <button
                              type="button"
                              className={`list-item grow${preview.sourceId === item.id ? ' dock-picked' : ''}`}
                              title="Select to prepare this item in OBS Preview"
                              onClick={() => void openItemInPreview(item)}
                            >
                              <span className="item-kind-icon" style={{ width: 24, height: 24 }}>
                                <Icon name={programmeIcon(item)} size={13} />
                              </span>
                              <span className="grow" style={{ minWidth: 0 }}>
                                <span
                                  className="list-item-title truncate"
                                  style={{ display: 'block' }}
                                >
                                  {item.title}
                                </span>
                                {item.note && (
                                  <span
                                    className="list-item-sub truncate"
                                    style={{ display: 'block' }}
                                  >
                                    {item.note}
                                  </span>
                                )}
                              </span>
                            </button>
                            <span className="mini">
                              {item.kind === 'speaker' && item.refId && (
                                <Button
                                  size="sm"
                                  icon="user"
                                  title="Preview this speaker's lower third in OBS Preview"
                                  onClick={() => previewSpeakerCard(item.refId as string)}
                                >
                                  Card
                                </Button>
                              )}
                              <Button
                                size="sm"
                                variant="primary"
                                icon={item.kind === 'ticker' ? 'radio' : 'play'}
                                disabled={presentingItemId === item.id}
                                title={
                                  item.kind === 'ticker'
                                    ? tickerEnabled
                                      ? 'Stop the ticker'
                                      : 'Start the ticker'
                                    : 'Prepare this item in OBS Preview'
                                }
                                onClick={() => void openItemInPreview(item, true)}
                              >
                                {item.kind === 'ticker'
                                  ? tickerEnabled
                                    ? 'Stop'
                                    : 'Ticker'
                                  : presentingItemId === item.id
                                    ? '…'
                                    : 'Preview'}
                              </Button>
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </>
                ) : (
                  <p className="small muted">Choose a programme above to list its items.</p>
                )}
              </>
            )}
          </section>
        </div>

        <div className="dock-col">
          <section className="dock-panel" aria-label="Up next">
            <div className="dock-preview-head">
              <span className="dock-panel-title" style={{ margin: 0 }}>
                Up next
              </span>
              <span className="tiny dim">
                {previewing
                  ? `Preview ${preview.index + 1}/${preview.slides.length}`
                  : 'Nothing prepared'}
              </span>
            </div>
            {nextPreviewSlide ? (
              <>
                <div className="stage-frame">
                  <SlidePreview slide={nextPreviewSlide} />
                </div>
                <p className="small muted" style={{ marginTop: 6 }}>
                  {nextPreviewSlide.title ||
                    nextPreviewSlide.reference ||
                    nextPreviewSlide.body?.slice(0, 80) ||
                    'Next slide'}
                </p>
              </>
            ) : (
              <p className="small muted" style={{ margin: 0 }}>
                {previewing
                  ? 'Last slide in the prepared Preview.'
                  : 'Select content from a library or the programme to prepare it in OBS Preview.'}
              </p>
            )}
          </section>

          <section className="dock-panel" aria-label="OBS Studio">
            <div className="dock-preview-head">
              <span className="dock-panel-title" style={{ margin: 0 }}>
                OBS Studio
              </span>
              <Button size="sm" icon="settings" onClick={() => navigate('/settings')}>
                Setup
              </Button>
            </div>
            <div className="obs-status-row" style={{ marginBottom: 7 }}>
              <span
                className={`status-dot${
                  obs.status === 'connected'
                    ? ' ready'
                    : obs.status === 'connecting' || obs.status === 'reconnecting'
                      ? ' warn'
                      : ''
                }`}
              />
              <span className="grow tiny">
                {obs.status === 'connected'
                  ? obs.studioModeEnabled === false
                    ? 'Connected · enable Studio Mode in OBS for Preview'
                    : obs.previewSourceReady
                      ? `Connected · OBS Preview ready${obs.previewSceneName ? ` · ${obs.previewSceneName}` : ''}`
                      : 'Connected · OBS Preview not set up'
                  : obs.status === 'connecting'
                    ? 'Connecting to OBS…'
                    : obs.status === 'reconnecting'
                      ? 'Reconnecting to OBS…'
                      : 'Not connected — optional'}
              </span>
            </div>
            {obs.status === 'connected' && obs.studioModeEnabled === false && (
              <Notice tone="warning">
                <strong>Enable Studio Mode in OBS Studio.</strong> ORIENS prepares content only in
                OBS Preview and will not modify OBS until Studio Mode is enabled.
              </Notice>
            )}
            {obs.status === 'connected' &&
              obs.studioModeEnabled === true &&
              !obs.previewSourceReady && (
                <p className="tiny dim" style={{ marginBottom: 7 }}>
                  OBS Studio Mode is enabled. ORIENS prepares content in OBS Preview only; use OBS
                  Studio&apos;s own Studio Mode transition to take it Live.
                </p>
              )}
            {obs.error && <Notice tone="error">{obs.error}</Notice>}
            <div className="toolbar">
              {obs.status === 'connected' ? (
                <>
                  <Button
                    size="sm"
                    variant="primary"
                    icon="monitor"
                    title="Create or update the Preview source in a verified Preview-only scene"
                    onClick={() =>
                      void obs.ensurePreviewSource().then((ok) => {
                        if (!ok) {
                          const error = useObsStore.getState().error;
                          toast(
                            error && /Studio Mode/i.test(error)
                              ? error
                              : (error ?? 'OBS Preview could not be updated safely. Check Setup.'),
                            'error',
                          );
                        } else {
                          toast('OBS Preview source ready.');
                        }
                      })
                    }
                  >
                    {obs.previewSourceReady ? 'Update OBS Preview' : 'Set up OBS Preview'}
                  </Button>
                  <Button
                    size="sm"
                    icon="refresh"
                    disabled={!obs.previewSourceReady}
                    title="Reload the Preview browser source (never touches Program)"
                    onClick={() =>
                      void obs.refreshPreviewSource().then((ok) => {
                        if (!ok) {
                          const error = useObsStore.getState().error;
                          toast(
                            error && /Studio Mode/i.test(error)
                              ? error
                              : (error ?? 'OBS Preview refresh failed. Check Setup.'),
                            'error',
                          );
                        }
                      })
                    }
                  >
                    Refresh Preview
                  </Button>
                  <Button size="sm" variant="ghost" onClick={() => void obs.disconnect()}>
                    Disconnect
                  </Button>
                </>
              ) : (
                <Button
                  size="sm"
                  variant="primary"
                  icon="radio"
                  disabled={obs.status === 'connecting' || obs.status === 'reconnecting'}
                  onClick={() =>
                    void obs.connect().then(() => {
                      const state = useObsStore.getState();
                      if (state.status === 'disconnected' && state.error) {
                        toast(state.error, 'error');
                      }
                    })
                  }
                >
                  Connect to OBS
                </Button>
              )}
              <Button
                size="sm"
                icon="external"
                onClick={() =>
                  openOutputWindow(false, useAppStore.getState().data.settings.relayUrl)
                }
              >
                Output
              </Button>
              <Button
                size="sm"
                icon="maximize"
                onClick={() =>
                  openOutputWindow(true, useAppStore.getState().data.settings.relayUrl)
                }
              >
                Full screen
              </Button>
            </div>
            {obs.lastMessage && (
              <p className="tiny muted" style={{ marginTop: 6 }}>
                {obs.lastMessage}
              </p>
            )}
          </section>

          <section className="dock-panel" aria-label="Lower third">
            <div className="dock-preview-head">
              <span className="dock-panel-title" style={{ margin: 0 }}>
                Lower third · speaker card
              </span>
              <Button size="sm" icon="user" onClick={() => navigate('/speakers')}>
                Speakers
              </Button>
            </div>
            {speakers.length === 0 ? (
              <p className="small muted" style={{ margin: 0 }}>
                No speakers saved.{' '}
                <Link to="/speakers" style={{ color: 'var(--orange)' }}>
                  Add a speaker
                </Link>{' '}
                with name, title and photo.
              </p>
            ) : (
              <div className="col" style={{ gap: 6 }}>
                <Select
                  aria-label="Choose speaker"
                  value={speakerId}
                  onChange={(e) => previewSpeakerLowerThird(e.target.value)}
                >
                  <option value="">— Choose speaker —</option>
                  {speakers.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                      {s.title ? ` — ${s.title}` : ''}
                    </option>
                  ))}
                </Select>
                <div className="toolbar">
                  <Button
                    size="sm"
                    icon="eye"
                    disabled={!speakerId}
                    title="Prepare this speaker card in the 16:9 preview and OBS Preview"
                    onClick={() => previewSpeakerLowerThird(speakerId)}
                  >
                    Preview
                  </Button>
                  <Button
                    size="sm"
                    variant="primary"
                    icon="monitor"
                    disabled={!speakerId}
                    title="Publish this speaker card to OBS Preview (never Program)"
                    onClick={() => previewSpeakerCard(speakerId)}
                  >
                    OBS Preview
                  </Button>
                </div>
                <p className="tiny dim">
                  {preview.speakerCard
                    ? `Prepared in OBS Preview: ${preview.speakerCard.name}`
                    : 'Choose a speaker to prepare their card in OBS Preview. Style and elements are configured in Speakers.'}
                </p>
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}

function programmeIcon(item: ProgrammeItem) {
  const icons = {
    section: 'list',
    hymn: 'music',
    bible: 'book',
    prayer: 'pray',
    sermon: 'mic',
    announcement: 'megaphone',
    testimony: 'heart',
    speaker: 'user',
    ticker: 'radio',
    custom: 'notes',
  } as const;
  return icons[item.kind];
}
