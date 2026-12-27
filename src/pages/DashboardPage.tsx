import { useMemo, useState } from 'react';
import type { ProgrammeItem, Slide } from '../types';
import { Link, navigate } from '../lib/router';
import { slidesForProgrammeItem } from '../lib/slides/fromProgramme';
import { formatDate, formatTime } from '../lib/id';
import { openOutputWindow } from '../lib/output';
import { useAppStore } from '../store/appStore';
import { useBibleStore } from '../store/bibleStore';
import { useLiveStore } from '../store/liveStore';
import { hasPreviewContent, usePreviewStore } from '../store/previewStore';
import {
  navigatePrepared,
  preparePreview,
  prepareSpeakerPreview,
  publishPreviewToObs,
  syncPreviewToChannel,
} from '../lib/live/previewBridge';
import { useObsStore } from '../store/obsStore';
import { toast } from '../store/uiStore';
import { Badge, Button, Notice, Select } from '../components/ui';
import { Icon } from '../components/ui/Icon';
import { modeLabel } from '../lib/live/labels';

/**
 * Operator Home. A compact status overview: what is on OBS Program, what is
 * prepared for OBS Preview, OBS / relay connection state and the active
 * service programme. There is no internal Preview duplicate of OBS Preview and
 * no reproduced navigation menu.
 */
export function DashboardPage() {
  const queue = useLiveStore((s) => s.queue);
  const index = useLiveStore((s) => s.index);
  const sourceTitle = useLiveStore((s) => s.sourceTitle);
  const mode = useLiveStore((s) => s.mode);
  const presentationMode = useLiveStore((s) => s.presentationMode);
  const lowerThird = useLiveStore((s) => s.lowerThird);
  const relayConnected = useLiveStore((s) => s.relayConnected);
  const programmes = useAppStore((s) => s.data.programmes);
  const activeProgrammeId = useAppStore((s) => s.data.activeProgrammeId);
  const speakers = useAppStore((s) => s.data.speakers);
  const tickerEnabled = useAppStore((s) => s.data.settings.ticker.enabled);
  const obs = useObsStore();
  const preview = usePreviewStore();

  const [presentingItemId, setPresentingItemId] = useState<string | null>(null);
  const [speakerId, setSpeakerId] = useState<string>('');

  const activeProgramme = programmes.find((p) => p.id === activeProgrammeId) ?? null;
  const previewing = hasPreviewContent(preview);
  const previewSummary = useMemo(() => {
    if (!previewing) return 'Nothing prepared';
    if (preview.speakerCard) return `Lower third · ${preview.speakerCard.name}`;
    const total = preview.slides.length;
    return `${preview.title || 'Preview'} · ${preview.index + 1}/${total}`;
  }, [preview, previewing]);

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
        presentationKey: `programme:${item.id}`,
      });
      if (announce) {
        toast(`Loaded in Preview: ${item.title}. OBS Studio controls when it goes live.`);
      }
    } finally {
      setPresentingItemId(null);
    }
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
    const speaker = speakers.find((s) => s.id === id);
    if (!speaker) return;
    prepareSpeakerPreview(speaker, speaker.id);
    toast(`Speaker card prepared in Preview: ${speaker.name}`);
    setSpeakerId(speaker.id);
  };

  const clearPreparedPreview = () => {
    usePreviewStore.getState().clearPreview();
    syncPreviewToChannel();
    toast('Preview cleared.');
  };

  const lowerThirdName = lowerThird.visible
    ? lowerThird.kind === 'bible'
      ? `Scripture · ${lowerThird.bible?.slide.reference ?? ''}`
      : lowerThird.kind === 'note'
        ? `Notes · ${lowerThird.noteHeading || ''}`
        : lowerThird.name || 'Speaker'
    : 'Nothing';

  return (
    <div className="page home-page">
      <section className="home-status-grid" aria-label="Operator status">
        <div className={`home-status-card${mode === 'live' && queue.length > 0 ? ' live' : ''}`}>
          <small>On screen · OBS Program</small>
          <strong>
            {mode === 'live' && queue.length > 0
              ? `${sourceTitle || 'Presentation'}${queue.length > 1 ? ` · ${index + 1}/${queue.length}` : ''}`
              : 'Nothing'}
          </strong>
          <Badge
            tone={
              mode === 'live' && queue.length > 0 ? 'green' : mode === 'blank' ? 'gold' : 'neutral'
            }
          >
            {modeLabel(mode)}
          </Badge>
        </div>
        <div
          className={`home-status-card${lowerThird.visible || presentationMode === 'lower-third' ? ' live' : ''}`}
        >
          <small>Lower third · OBS Program</small>
          <strong>{lowerThirdName}</strong>
          <Badge tone={lowerThird.visible ? 'green' : 'neutral'}>
            {lowerThird.visible ? 'On air' : 'Off'}
          </Badge>
        </div>
        <div className={`home-status-card${previewing ? ' ready' : ''}`}>
          <small>Prepared · OBS Preview</small>
          <strong title={previewSummary}>{previewSummary}</strong>
          <span className="row" style={{ gap: 4 }}>
            <Badge tone={previewing ? 'gold' : 'neutral'}>
              {previewing ? 'Preview · not live' : 'Idle'}
            </Badge>
            {previewing && preview.slides.length > 1 && (
              <>
                <Button
                  size="sm"
                  icon="chevronLeft"
                  disabled={preview.index <= 0}
                  onClick={() => navigatePrepared(-1)}
                >
                  Prev
                </Button>
                <Button
                  size="sm"
                  icon="chevronRight"
                  disabled={preview.index >= preview.slides.length - 1}
                  onClick={() => navigatePrepared(1)}
                >
                  Next
                </Button>
              </>
            )}
            {previewing && (
              <>
                <Button
                  size="sm"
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
                <Button size="sm" variant="ghost" icon="x" onClick={clearPreparedPreview}>
                  Clear preview
                </Button>
              </>
            )}
          </span>
        </div>
        <div className={`home-status-card${obs.status === 'connected' ? ' ready' : ''}`}>
          <small>OBS Studio</small>
          <strong>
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
                  : 'Not connected'}
          </strong>
          <span
            className={`status-dot${relayConnected ? ' ready' : ''}`}
            title="Live relay status"
          />
        </div>
      </section>

      {obs.status === 'connected' && obs.studioModeEnabled === false && (
        <Notice tone="warning">
          <strong>Enable Studio Mode in OBS Studio.</strong> ORIENS prepares content only in OBS
          Preview and will not modify OBS until Studio Mode is enabled.
        </Notice>
      )}
      {obs.error && <Notice tone="error">{obs.error}</Notice>}

      <section className="dock-panel" aria-label="OBS Studio actions">
        <div className="dock-preview-head">
          <span className="dock-panel-title" style={{ margin: 0 }}>
            OBS Studio
          </span>
          <Button size="sm" icon="settings" onClick={() => navigate('/settings')}>
            Setup
          </Button>
        </div>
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
            onClick={() => openOutputWindow(false, useAppStore.getState().data.settings.relayUrl)}
          >
            Output
          </Button>
          <Button
            size="sm"
            icon="maximize"
            onClick={() => openOutputWindow(true, useAppStore.getState().data.settings.relayUrl)}
          >
            Full screen
          </Button>
        </div>
      </section>

      <div className="home-columns">
        <section className="dock-panel" aria-label="Service programme">
          <div className="dock-preview-head">
            <span className="dock-panel-title" style={{ margin: 0 }}>
              Service programme
            </span>
            <Button size="sm" icon="edit" onClick={() => navigate('/programme')}>
              Manage
            </Button>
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
                onChange={(e) => useAppStore.getState().setActiveProgramme(e.target.value || null)}
              >
                <option value="">— Select an active programme —</option>
                {programmes.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.title} {p.date ? `· ${formatDate(p.date)}` : ''}
                  </option>
                ))}
              </Select>
              {activeProgramme ? (
                activeProgramme.items.length === 0 ? (
                  <p className="small muted">
                    This programme is empty. Add sections, hymns, Bible readings, prayers and more
                    in the programme editor.
                  </p>
                ) : (
                  <div>
                    <div className="tiny dim" style={{ marginBottom: 6 }}>
                      {activeProgramme.date ? `${formatDate(activeProgramme.date)} · ` : ''}
                      {activeProgramme.startTime
                        ? `${formatTime(activeProgramme.startTime)} · `
                        : ''}
                      {activeProgramme.items.length} item
                      {activeProgramme.items.length === 1 ? '' : 's'}
                    </div>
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
                            <span className="list-item-title truncate" style={{ display: 'block' }}>
                              {item.title}
                            </span>
                            {item.note && (
                              <span className="list-item-sub truncate" style={{ display: 'block' }}>
                                {item.note}
                              </span>
                            )}
                          </span>
                        </button>
                        <span className="mini">
                          <Button
                            size="sm"
                            variant={item.kind === 'ticker' ? 'secondary' : 'primary'}
                            icon={item.kind === 'ticker' ? 'radio' : 'play'}
                            disabled={presentingItemId === item.id}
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
                )
              ) : (
                <p className="small muted">Choose a programme above to list its items.</p>
              )}
            </>
          )}
        </section>

        <section className="dock-panel" aria-label="Speaker lower third">
          <div className="dock-preview-head">
            <span className="dock-panel-title" style={{ margin: 0 }}>
              Speaker lower third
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
                  variant="primary"
                  icon="play"
                  disabled={!speakerId}
                  title="Prepare this speaker card in OBS Preview"
                  onClick={() => previewSpeakerLowerThird(speakerId)}
                >
                  Preview
                </Button>
              </div>
              {preview.speakerCard && (
                <p className="tiny dim" style={{ margin: 0 }}>
                  Prepared: {preview.speakerCard.name}
                </p>
              )}
            </div>
          )}
        </section>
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
