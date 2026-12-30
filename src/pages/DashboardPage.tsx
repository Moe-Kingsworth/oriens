import { useMemo, useState } from 'react';
import type { ProgrammeItem, Slide } from '../types';
import { Link, navigate } from '../lib/router';
import { slidesForProgrammeItem } from '../lib/slides/fromProgramme';
import { formatDate, formatTime } from '../lib/id';
import { openOutputWindow } from '../lib/output';
import { useAppStore } from '../store/appStore';
import { useBibleStore } from '../store/bibleStore';
import { useAudienceOutputStore } from '../store/audienceOutputStore';
import { hasPreviewContent, usePreviewStore } from '../store/previewStore';
import {
  clearAudienceOutput,
  navigatePrepared,
  preparePreview,
  prepareSpeakerPreview,
  projectSelected,
  stopProjection,
  syncPreviewOutput,
} from '../lib/live/previewBridge';
import { useObsStore } from '../store/obsStore';
import { toast } from '../store/uiStore';
import { Badge, Button, Notice, Select } from '../components/ui';
import { Icon } from '../components/ui/Icon';
import { InternalPreview } from '../components/presentation/InternalPreview';

/**
 * Operator Home. Status overview: the internal Preview, projection mode,
 * audience-output delivery status and the active service programme. Ordinary
 * publishing uses the single persistent audience output — OBS WebSocket is
 * optional diagnostics only.
 */
export function DashboardPage() {
  const preview = usePreviewStore();
  const output = useAudienceOutputStore();
  const programmes = useAppStore((s) => s.data.programmes);
  const activeProgrammeId = useAppStore((s) => s.data.activeProgrammeId);
  const speakers = useAppStore((s) => s.data.speakers);
  const tickerEnabled = useAppStore((s) => s.data.settings.ticker.enabled);
  const obs = useObsStore();

  const [presentingItemId, setPresentingItemId] = useState<string | null>(null);
  const [speakerId, setSpeakerId] = useState<string>('');

  const activeProgramme = programmes.find((p) => p.id === activeProgrammeId) ?? null;
  const previewing = hasPreviewContent(preview);
  const previewSummary = useMemo(() => {
    if (!previewing) return 'Nothing selected';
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
        toast(
          output.projectionActive
            ? `Updated audience output: ${item.title}`
            : `Loaded in internal preview: ${item.title}. Press Project to publish it.`,
        );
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
        syncPreviewOutput();
      }
      return;
    }
    const speaker = speakers.find((s) => s.id === id);
    if (!speaker) return;
    prepareSpeakerPreview(speaker, speaker.id);
    toast(
      output.projectionActive
        ? `Speaker card updated on audience output: ${speaker.name}`
        : `Speaker card prepared in the internal preview: ${speaker.name}`,
    );
    setSpeakerId(speaker.id);
  };

  const clearPreparedPreview = () => {
    usePreviewStore.getState().clearPreview();
    syncPreviewOutput();
    toast('Internal preview cleared.');
  };

  const outputSummary = output.publishedState
    ? `${output.publishedState.sourceTitle || 'Presentation'}${output.publishedState.total > 1 ? ` · ${output.publishedState.index + 1}/${output.publishedState.total}` : ''}`
    : 'Nothing published';

  const deliveryText = !output.projectionActive
    ? output.publishedState
      ? 'Projection inactive · last audience output preserved'
      : 'Projection inactive · nothing published yet'
    : output.outputCleared
      ? 'Audience output explicitly cleared'
      : output.delivered
        ? 'Audience display acknowledged the published output'
        : output.relayConnected
          ? 'Published — waiting for audience display acknowledgement'
          : 'Published on the local channel — no relay; waiting for a same-browser display acknowledgement';

  return (
    <div className="page home-page">
      <section className="home-status-grid" aria-label="Operator status">
        <div className={`home-status-card${output.projectionActive ? ' live' : ''}`}>
          <small>Audience output · single persistent output</small>
          <strong title={outputSummary}>{outputSummary}</strong>
          <Badge
            tone={output.projectionActive ? 'green' : output.publishedState ? 'gold' : 'neutral'}
          >
            {output.projectionActive ? 'Projection active' : 'Projection inactive'}
          </Badge>
          <span className="tiny muted">{deliveryText}</span>
        </div>
        <div className={`home-status-card${previewing ? ' ready' : ''}`}>
          <small>Internal preview · control panel only</small>
          <strong title={previewSummary}>{previewSummary}</strong>
          <span className="row" style={{ gap: 4, flexWrap: 'wrap' }}>
            <Badge tone={previewing ? 'gold' : 'neutral'}>
              {previewing ? 'Preview only · not published' : 'Idle'}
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
          </span>
        </div>
        <div className={`home-status-card${output.delivered ? ' ready' : ''}`}>
          <small>Audience display delivery</small>
          <strong>
            {output.delivered
              ? 'Acknowledged'
              : output.projectionActive
                ? 'Waiting for acknowledgement'
                : output.publishedState
                  ? 'Last output preserved'
                  : 'No delivery'}
          </strong>
          <Badge tone={output.delivered ? 'green' : output.relayConnected ? 'gold' : 'neutral'}>
            {output.relayConnected ? 'Relay connected' : 'Local channel (BroadcastChannel)'}
          </Badge>
        </div>
        <div className={`home-status-card${obs.status === 'connected' ? ' ready' : ''}`}>
          <small>OBS WebSocket · optional diagnostics</small>
          <strong>
            {obs.status === 'connected'
              ? `Diagnostics only${obs.sceneName ? ` · Program scene “${obs.sceneName}”` : ''}`
              : obs.status === 'connecting'
                ? 'Connecting…'
                : obs.status === 'reconnecting'
                  ? 'Reconnecting…'
                  : 'Not connected (not required)'}
          </strong>
          <span className="tiny muted">
            Publishing uses the persistent audience output URL in OBS — never OBS WebSocket.
          </span>
        </div>
      </section>

      {output.error && <Notice tone="error">{output.error}</Notice>}
      {obs.error && <Notice tone="info">{obs.error}</Notice>}

      <InternalPreview />

      <section className="dock-panel" aria-label="Projection actions">
        <div className="dock-preview-head">
          <span className="dock-panel-title" style={{ margin: 0 }}>
            Projection
          </span>
          <Button size="sm" icon="settings" onClick={() => navigate('/settings')}>
            Output setup
          </Button>
        </div>
        <div className="toolbar">
          <Button
            size="sm"
            variant="primary"
            icon="monitor"
            disabled={!previewing}
            onClick={() => {
              if (projectSelected()) toast('Published to the audience output.');
            }}
          >
            Project
          </Button>
          <Button
            size="sm"
            icon="x"
            disabled={!output.projectionActive}
            onClick={() => {
              stopProjection();
              toast('Projection stopped. The last audience output is preserved.');
            }}
            title="Stop automatic updates without clearing the audience output"
          >
            Stop projection
          </Button>
          <Button
            size="sm"
            variant="ghost"
            icon="trash"
            disabled={!output.publishedState && !output.outputCleared}
            onClick={() => {
              clearAudienceOutput();
              toast('Audience output cleared.');
            }}
            title="Explicitly clear the audience output"
          >
            Clear output
          </Button>
          <Button size="sm" variant="ghost" icon="x" onClick={clearPreparedPreview}>
            Clear preview
          </Button>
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
        <p className="tiny dim" style={{ marginTop: 8 }}>
          Project publishes the internal preview to the single persistent audience output and turns
          on automatic updates. Stop projection leaves the last published output on screen. OBS
          Studio chooses scenes and transitions; ORIENS never changes OBS scenes.
        </p>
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
              to select items for the internal preview.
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
                          title="Select this item in the internal preview"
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
                                : output.projectionActive
                                  ? 'Update output'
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
                  title="Select this speaker card in the internal preview"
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
