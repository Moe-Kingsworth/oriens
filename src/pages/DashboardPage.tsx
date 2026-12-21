import { useState } from 'react';
import type { ProgrammeItem } from '../types';
import { Link, navigate } from '../lib/router';
import { slidesForProgrammeItem } from '../lib/slides/fromProgramme';
import { formatDate, formatTime } from '../lib/id';
import { openOutputWindow } from '../lib/output';
import { useAppStore } from '../store/appStore';
import { useBibleStore } from '../store/bibleStore';
import { useLiveStore } from '../store/liveStore';
import { useObsStore } from '../store/obsStore';
import { toast } from '../store/uiStore';
import { Badge, Button, Card, EmptyState, Notice, PageHeader, Select } from '../components/ui';
import { Icon, type IconName } from '../components/ui/Icon';
import { LiveControls } from '../components/presentation/LiveControls';
import { modeLabel } from '../lib/live/labels';
import { PresentationStage } from '../components/presentation/PresentationStage';
import { SlidePreview } from '../components/presentation/SlidePreview';

const KIND_ICONS: Record<ProgrammeItem['kind'], IconName> = {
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
};

const QUICK_LINKS: { to: string; label: string; icon: IconName }[] = [
  { to: '/bible', label: 'Bible', icon: 'book' },
  { to: '/hymns', label: 'Hymns', icon: 'music' },
  { to: '/prayer', label: 'Prayer', icon: 'pray' },
  { to: '/announcements', label: 'Announcements', icon: 'megaphone' },
  { to: '/speakers', label: 'Speakers', icon: 'user' },
  { to: '/sermon-notes', label: 'Sermon Notes', icon: 'notes' },
  { to: '/testimonies', label: 'Testimonies', icon: 'heart' },
  { to: '/media', label: 'Media', icon: 'folder' },
  { to: '/presentations', label: 'Presentations', icon: 'slides' },
  { to: '/programme', label: 'Programme', icon: 'calendar' },
];

export function DashboardPage() {
  const liveState = useLiveStore((s) => s.liveState);
  const queue = useLiveStore((s) => s.queue);
  const index = useLiveStore((s) => s.index);
  const sourceTitle = useLiveStore((s) => s.sourceTitle);
  const mode = useLiveStore((s) => s.mode);
  const programmes = useAppStore((s) => s.data.programmes);
  const activeProgrammeId = useAppStore((s) => s.data.activeProgrammeId);
  const speakers = useAppStore((s) => s.data.speakers);
  const tickerEnabled = useAppStore((s) => s.data.settings.ticker.enabled);
  const lowerThird = useLiveStore((s) => s.lowerThird);
  const obs = useObsStore();
  const [presentingItemId, setPresentingItemId] = useState<string | null>(null);
  const [speakerId, setSpeakerId] = useState<string>('');

  const activeProgramme = programmes.find((p) => p.id === activeProgrammeId) ?? null;
  const nextSlide = queue[index + 1] ?? null;

  const presentItem = async (item: ProgrammeItem) => {
    if (item.kind === 'ticker') {
      const enabled = useAppStore.getState().data.settings.ticker.enabled;
      useAppStore.getState().updateTickerSettings({ enabled: !enabled });
      toast(enabled ? 'Ticker disabled.' : 'Ticker enabled.');
      return;
    }
    setPresentingItemId(item.id);
    try {
      const data = useAppStore.getState().data;
      const slides = await slidesForProgrammeItem(
        item,
        data,
        useBibleStore.getState().translationId,
      );
      if (slides.length === 0) {
        toast(
          `No presentable content found for "${item.title}". Add it in the library first.`,
          'error',
        );
        return;
      }
      useLiveStore
        .getState()
        .presentSlides(slides, item.title || activeProgramme?.title || 'Programme');
      toast(`Now presenting: ${item.title}`);
    } finally {
      setPresentingItemId(null);
    }
  };

  const showSpeakerLowerThird = (id: string) => {
    const speaker = speakers.find((s) => s.id === id);
    if (!speaker) return;
    useLiveStore.getState().showLowerThird(speaker);
    toast(`Lower third: ${speaker.name}`);
    setSpeakerId(speaker.id);
  };

  return (
    <div className="page">
      <PageHeader
        title="Control Dashboard"
        subtitle="Run the live presentation, follow the service programme and send content to the audience output."
        actions={
          <>
            <Button
              icon="external"
              onClick={() => openOutputWindow(false, useAppStore.getState().data.settings.relayUrl)}
            >
              Open output
            </Button>
            <Button
              icon="maximize"
              onClick={() => openOutputWindow(true, useAppStore.getState().data.settings.relayUrl)}
            >
              Full-screen output
            </Button>
          </>
        }
      />

      <div className="dash-grid">
        <div className="col col-gap-lg">
          <Card className="flush" style={{ padding: 16 }}>
            <div className="row-between" style={{ marginBottom: 10 }}>
              <div className="row">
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
                <span className="small muted">
                  {sourceTitle || 'No presentation loaded'}
                  {queue.length > 0 ? ` · Slide ${index + 1} of ${queue.length}` : ''}
                </span>
              </div>
              <span className="tiny dim">Shortcuts: ← → · B blank · H hide · F full screen</span>
            </div>
            <div className="live-frame">
              <PresentationStage state={liveState} variant="preview" />
              {mode === 'hidden' && (
                <div className="live-frame-overlay">
                  <Badge tone="neutral" icon="eyeOff">
                    Output hidden
                  </Badge>
                </div>
              )}
            </div>
            <LiveControls />
            {queue.length === 0 && (
              <p className="small muted" style={{ marginTop: 10 }}>
                Nothing is queued. Open the{' '}
                <Link to="/programme" style={{ color: 'var(--gold)' }}>
                  service programme
                </Link>
                , a{' '}
                <Link to="/presentations" style={{ color: 'var(--gold)' }}>
                  presentation
                </Link>{' '}
                or a library item and choose Present.
              </p>
            )}
          </Card>

          <Card
            title="Current service programme"
            description="Send any programme item live with one click."
            actions={
              <>
                <Button size="sm" icon="edit" onClick={() => navigate('/programme')}>
                  Manage
                </Button>
              </>
            }
          >
            {programmes.length === 0 ? (
              <EmptyState
                compact
                icon="calendar"
                title="No service programme yet"
                message="Create a programme for Sunday service, midweek service, prayer meeting or a special event."
                action={
                  <Button variant="primary" icon="plus" onClick={() => navigate('/programme')}>
                    Create programme
                  </Button>
                }
              />
            ) : (
              <>
                <div className="row" style={{ marginBottom: 12 }}>
                  <label className="small muted" htmlFor="dashboard-programme">
                    Active programme
                  </label>
                  <Select
                    id="dashboard-programme"
                    value={activeProgrammeId ?? ''}
                    style={{ maxWidth: 340 }}
                    onChange={(e) =>
                      useAppStore.getState().setActiveProgramme(e.target.value || null)
                    }
                  >
                    <option value="">— Select a programme —</option>
                    {programmes.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.title} {p.date ? `· ${formatDate(p.date)}` : ''}
                      </option>
                    ))}
                  </Select>
                </div>
                {activeProgramme ? (
                  <>
                    <div className="small muted" style={{ marginBottom: 8 }}>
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
                      <EmptyState
                        compact
                        icon="list"
                        title="This programme is empty"
                        message="Add sections, hymns, Bible readings, prayers and more in the programme editor."
                      />
                    ) : (
                      <div className="list">
                        {activeProgramme.items.map((item, itemIndex) => (
                          <div className="programme-mini-item" key={item.id}>
                            <span className="programme-mini-index">{itemIndex + 1}</span>
                            <span className="item-kind-icon" style={{ width: 28, height: 28 }}>
                              <Icon name={KIND_ICONS[item.kind]} size={15} />
                            </span>
                            <div className="grow">
                              <div className="list-item-title truncate">{item.title}</div>
                              {item.note && (
                                <div className="list-item-sub truncate">{item.note}</div>
                              )}
                            </div>
                            {item.kind === 'speaker' && item.refId && (
                              <Button
                                size="sm"
                                icon="user"
                                title="Show this speaker as a lower third"
                                onClick={() => showSpeakerLowerThird(item.refId as string)}
                              >
                                Lower third
                              </Button>
                            )}
                            <Button
                              size="sm"
                              icon={item.kind === 'ticker' ? 'radio' : 'play'}
                              variant="primary"
                              disabled={presentingItemId === item.id}
                              onClick={() => void presentItem(item)}
                            >
                              {item.kind === 'ticker'
                                ? tickerEnabled
                                  ? 'Stop ticker'
                                  : 'Start ticker'
                                : presentingItemId === item.id
                                  ? 'Loading…'
                                  : 'Present'}
                            </Button>
                          </div>
                        ))}
                      </div>
                    )}
                  </>
                ) : (
                  <EmptyState
                    compact
                    icon="calendar"
                    title="Select an active programme"
                    message="Choose a programme above to see its items here."
                  />
                )}
              </>
            )}
          </Card>
        </div>

        <div className="col col-gap-lg">
          <Card
            title="Up next"
            description={
              nextSlide ? 'The slide that follows the current one.' : 'No further slides queued.'
            }
          >
            {nextSlide ? (
              <>
                <div className="stage-frame">
                  <SlidePreview slide={nextSlide} />
                </div>
                <p className="small muted" style={{ marginTop: 8 }}>
                  {nextSlide.title ||
                    nextSlide.reference ||
                    nextSlide.body?.slice(0, 80) ||
                    'Next slide'}
                </p>
              </>
            ) : (
              <EmptyState compact icon="slides" title="Nothing queued next" />
            )}
          </Card>

          <Card
            title="OBS Studio"
            description={
              obs.status === 'connected'
                ? `Connected${obs.obsVersion ? ` to OBS ${obs.obsVersion}` : ''}${obs.sceneName ? ` · scene "${obs.sceneName}"` : ''}`
                : 'Optional — SHILOH also works in a normal browser window.'
            }
            actions={
              <Button size="sm" icon="settings" onClick={() => navigate('/settings')}>
                Settings
              </Button>
            }
          >
            <div className="obs-status-row" style={{ marginBottom: 10 }}>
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
                  ? obs.sourceReady
                    ? 'Browser source ready'
                    : 'Connected · browser source not created yet'
                  : obs.status === 'connecting'
                    ? 'Connecting to OBS…'
                    : obs.status === 'reconnecting'
                      ? 'Reconnecting to OBS…'
                      : 'Not connected'}
              </span>
            </div>
            {obs.error && <Notice tone="error">{obs.error}</Notice>}
            <div className="toolbar">
              {obs.status === 'connected' ? (
                <>
                  <Button size="sm" icon="radio" onClick={() => void obs.ensureSource(true)}>
                    Send to OBS
                  </Button>
                  <Button
                    size="sm"
                    icon={obs.sourceVisible ? 'eyeOff' : 'eye'}
                    onClick={() => void obs.setSourceVisible(!obs.sourceVisible)}
                  >
                    {obs.sourceVisible ? 'Hide in OBS' : 'Show in OBS'}
                  </Button>
                  <Button size="sm" icon="refresh" onClick={() => void obs.refreshSource()}>
                    Refresh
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
                  onClick={() => void obs.connect()}
                >
                  Connect to OBS
                </Button>
              )}
            </div>
            {obs.lastMessage && (
              <p className="tiny muted" style={{ marginTop: 8 }}>
                {obs.lastMessage}
              </p>
            )}
          </Card>

          <Card
            title="Lower third"
            description="Show a speaker name, title and photo over the presentation."
          >
            {speakers.length === 0 ? (
              <EmptyState
                compact
                icon="user"
                title="No speakers saved"
                message="Add speakers and photos in the Speakers library."
                action={
                  <Button size="sm" onClick={() => navigate('/speakers')}>
                    Open speakers
                  </Button>
                }
              />
            ) : (
              <div className="col">
                <Select
                  aria-label="Choose speaker"
                  value={speakerId}
                  onChange={(e) => setSpeakerId(e.target.value)}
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
                    icon="user"
                    disabled={!speakerId}
                    onClick={() => showSpeakerLowerThird(speakerId)}
                  >
                    Show lower third
                  </Button>
                  <Button
                    size="sm"
                    icon="eyeOff"
                    disabled={!lowerThird.visible}
                    onClick={() => useLiveStore.getState().hideLowerThird()}
                  >
                    Hide
                  </Button>
                </div>
                <p className="tiny dim">
                  {lowerThird.visible
                    ? `Showing: ${lowerThird.name}`
                    : 'Lower third is hidden. Configure its elements in Speakers.'}
                </p>
              </div>
            )}
          </Card>
        </div>
      </div>

      <Card title="Presentation libraries" description="Jump straight to any library or tool.">
        <div className="quick-links">
          {QUICK_LINKS.map((link) => (
            <Link key={link.to} to={link.to} className="quick-link">
              <Icon name={link.icon} size={18} />
              <span>{link.label}</span>
            </Link>
          ))}
        </div>
      </Card>
    </div>
  );
}
