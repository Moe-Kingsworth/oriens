import { useEffect, useMemo, useRef, useState } from 'react';
import type { Announcement } from '../types';
import { announcementToSlides } from '../lib/slides/generate';
import { computeTickerText } from '../lib/live/buildLiveState';
import { formatDate, todayIso } from '../lib/id';
import { importMediaFile } from '../lib/mediaLibrary';
import { downloadTextFile } from '../lib/importExport';
import { useAppStore } from '../store/appStore';
import { useLiveStore } from '../store/liveStore';
import { toast } from '../store/uiStore';
import {
  Badge,
  Button,
  Card,
  ColorField,
  ConfirmDialog,
  EmptyState,
  Field,
  Input,
  Notice,
  PageHeader,
  RangeField,
  SearchInput,
  Segmented,
  Select,
  Textarea,
  Toggle,
} from '../components/ui';
import { MediaVisual } from '../components/presentation/MediaVisual';
import { SlidePreview } from '../components/presentation/SlidePreview';

type Filter = 'all' | 'active' | 'urgent' | 'expired';

function announcementStatus(ann: Announcement, today: string): 'active' | 'expired' | 'upcoming' {
  if (ann.expiryDate && ann.expiryDate < today) return 'expired';
  if (ann.date && ann.date > today) return 'upcoming';
  return 'active';
}

export function AnnouncementsPage() {
  const announcements = useAppStore((s) => s.data.announcements);
  const media = useAppStore((s) => s.data.media);
  const tickerSettings = useAppStore((s) => s.data.settings.ticker);
  const tickerAppearance = useAppStore((s) => s.data.settings.theme.ticker);
  const activeProgrammeId = useAppStore((s) => s.data.activeProgrammeId);
  const programmes = useAppStore((s) => s.data.programmes);
  const theme = useAppStore((s) => s.data.settings.theme);

  const [selectedId, setSelectedId] = useState<string | null>(announcements[0]?.id ?? null);
  const [filter, setFilter] = useState<Filter>('all');
  const [search, setSearch] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<Announcement | null>(null);
  const [uploading, setUploading] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const today = todayIso();

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return announcements.filter((a) => {
      if (filter === 'urgent' && !a.urgent) return false;
      if (filter === 'expired' && announcementStatus(a, today) !== 'expired') return false;
      if (filter === 'active' && announcementStatus(a, today) === 'expired') return false;
      if (q && !`${a.title}\n${a.description}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [announcements, filter, search, today]);

  const selected = announcements.find((a) => a.id === selectedId) ?? null;

  useEffect(() => {
    if (!selected && filtered.length > 0) setSelectedId(filtered[0].id);
  }, [selected, filtered]);

  const updateSelected = (patch: Partial<Announcement>) => {
    if (!selected) return;
    useAppStore.getState().updateAnnouncement(selected.id, patch);
  };

  const handleNew = () => {
    const created = useAppStore.getState().addAnnouncement({
      title: 'New Announcement',
      description: '',
      date: today,
    });
    setSelectedId(created.id);
    setFilter('all');
    setSearch('');
    toast('Announcement created. Edit the details on the right.');
  };

  const handleImageUpload = async (file: File | undefined) => {
    if (!file || !selected) return;
    setUploading(true);
    try {
      const result = await importMediaFile(file, 'image');
      if (result.error) {
        toast(result.error, 'error');
        return;
      }
      if (result.asset) {
        updateSelected({ imageMediaId: result.asset.id });
        toast(
          result.duplicate
            ? 'Image already in the media library — linked it.'
            : 'Image uploaded and linked.',
        );
      }
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const presentAnnouncement = (ann: Announcement) => {
    const slides = announcementToSlides(ann);
    useLiveStore.getState().presentSlides(slides, ann.title);
    toast(`Presenting: ${ann.title}`);
  };

  const addToProgramme = (ann: Announcement) => {
    if (!activeProgrammeId || !programmes.some((p) => p.id === activeProgrammeId)) {
      toast('Select an active programme first (Programme page or Dashboard).', 'error');
      return;
    }
    useAppStore.getState().addProgrammeItem(activeProgrammeId, {
      kind: 'announcement',
      title: ann.title,
      refId: ann.id,
    });
    toast('Added to the active service programme.');
  };

  const tickerText = computeTickerText(tickerSettings, announcements, today);
  const imageAssets = media.filter((m) => m.mime.startsWith('image/'));
  const previewSlides = selected ? announcementToSlides(selected) : [];

  return (
    <div className="page">
      <PageHeader
        title="Announcements & Ticker"
        subtitle="Manage church announcements and run a scrolling ticker that is independent of the current slide."
        actions={
          <Button variant="primary" icon="plus" onClick={handleNew}>
            New announcement
          </Button>
        }
      />

      <div className="two-pane">
        <div className="col col-gap-lg side-sticky">
          <Card title={`Announcements (${announcements.length})`}>
            <div className="col">
              <SearchInput
                value={search}
                onChange={setSearch}
                placeholder="Search announcements…"
                ariaLabel="Search announcements"
              />
              <Segmented
                value={filter}
                onChange={setFilter}
                ariaLabel="Filter announcements"
                options={[
                  { value: 'all', label: 'All' },
                  { value: 'active', label: 'Current' },
                  { value: 'urgent', label: 'Urgent' },
                  { value: 'expired', label: 'Expired' },
                ]}
              />
              {filtered.length === 0 ? (
                <EmptyState
                  compact
                  icon="megaphone"
                  title={
                    announcements.length === 0
                      ? 'No announcements yet'
                      : 'No matching announcements'
                  }
                  message={
                    announcements.length === 0
                      ? 'Create announcements for notices, events and urgent updates.'
                      : 'Change the search or filter above.'
                  }
                />
              ) : (
                <div className="list list-scroll">
                  {filtered.map((ann) => {
                    const status = announcementStatus(ann, today);
                    return (
                      <button
                        key={ann.id}
                        type="button"
                        className={`list-item${ann.id === selectedId ? ' active' : ''}`}
                        onClick={() => setSelectedId(ann.id)}
                      >
                        <div className="grow">
                          <div className="list-item-title truncate">
                            {ann.title || '(untitled)'}
                          </div>
                          <div className="list-item-sub truncate">
                            {ann.date ? formatDate(ann.date) : 'No date'}
                            {ann.expiryDate ? ` → ${formatDate(ann.expiryDate)}` : ''}
                          </div>
                          <div className="row-wrap" style={{ marginTop: 4 }}>
                            {ann.urgent && <Badge tone="red">Urgent</Badge>}
                            {status === 'expired' && <Badge>Expired</Badge>}
                            {status === 'upcoming' && <Badge tone="blue">Upcoming</Badge>}
                            {ann.imageMediaId && <Badge icon="image">Image</Badge>}
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </Card>
        </div>

        <div className="col col-gap-lg">
          {selected ? (
            <Card
              title="Announcement details"
              description="Changes save automatically."
              actions={
                <>
                  <Button size="sm" icon="calendar" onClick={() => addToProgramme(selected)}>
                    Add to programme
                  </Button>
                  <Button
                    size="sm"
                    variant="danger"
                    icon="trash"
                    onClick={() => setDeleteTarget(selected)}
                  >
                    Delete
                  </Button>
                </>
              }
            >
              <div className="form-grid">
                <Field label="Title" className="span-2">
                  <Input
                    value={selected.title}
                    onChange={(e) => updateSelected({ title: e.target.value })}
                  />
                </Field>
                <Field label="Description" className="span-2">
                  <Textarea
                    rows={4}
                    value={selected.description}
                    onChange={(e) => updateSelected({ description: e.target.value })}
                    placeholder="Announcement text shown on screen and in the ticker when urgent."
                  />
                </Field>
                <Field label="Start / display date">
                  <Input
                    type="date"
                    value={selected.date}
                    onChange={(e) => updateSelected({ date: e.target.value })}
                  />
                </Field>
                <Field
                  label="Expiry date (optional)"
                  hint="Expired urgent announcements stop appearing in the ticker."
                >
                  <Input
                    type="date"
                    value={selected.expiryDate}
                    onChange={(e) => updateSelected({ expiryDate: e.target.value })}
                  />
                </Field>
                <Field label="Image (optional)">
                  <Select
                    value={selected.imageMediaId ?? ''}
                    onChange={(e) => updateSelected({ imageMediaId: e.target.value || undefined })}
                  >
                    <option value="">— No image —</option>
                    {imageAssets.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.name}
                      </option>
                    ))}
                  </Select>
                </Field>
                <div className="col" style={{ justifyContent: 'flex-end' }}>
                  <Button
                    icon="upload"
                    disabled={uploading || !selected}
                    onClick={() => fileInputRef.current?.click()}
                  >
                    {uploading ? 'Uploading…' : 'Upload image'}
                  </Button>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/*"
                    style={{ display: 'none' }}
                    aria-label="Upload announcement image"
                    onChange={(e) => void handleImageUpload(e.target.files?.[0])}
                  />
                </div>
                <div className="span-2">
                  <Toggle
                    checked={selected.urgent}
                    onChange={(urgent) => updateSelected({ urgent })}
                    label="Urgent announcement"
                    description="Urgent announcements are included in the scrolling ticker (when “Include urgent announcements” is enabled) and can be shown at any time without changing the current slide."
                  />
                </div>
              </div>

              <div className="row-wrap" style={{ marginTop: 14, alignItems: 'flex-start' }}>
                <div className="grow" style={{ minWidth: 220 }}>
                  <div className="row-between" style={{ marginBottom: 6 }}>
                    <span className="section-label" style={{ marginBottom: 0 }}>
                      Slide preview ({previewSlides.length})
                    </span>
                    <Button
                      size="sm"
                      variant="primary"
                      icon="play"
                      onClick={() => presentAnnouncement(selected)}
                    >
                      Present announcement
                    </Button>
                  </div>
                  <div className="stage-frame">
                    <SlidePreview slide={previewSlides[0] ?? null} />
                  </div>
                </div>
                {selected.imageMediaId && (
                  <div style={{ width: 180 }}>
                    <div className="preview-caption">Linked image</div>
                    <div className="stage-frame" style={{ aspectRatio: '4 / 3' }}>
                      <MediaVisual
                        mediaId={selected.imageMediaId}
                        mime={media.find((m) => m.id === selected.imageMediaId)?.mime}
                        className="slide-background-media"
                        allowVideo={false}
                        fallbackIcon
                      />
                    </div>
                  </div>
                )}
              </div>
            </Card>
          ) : (
            <Card>
              <EmptyState
                icon="megaphone"
                title="No announcement selected"
                message="Create an announcement to add it to services, project it, or include it in the ticker."
                action={
                  <Button variant="primary" icon="plus" onClick={handleNew}>
                    New announcement
                  </Button>
                }
              />
            </Card>
          )}

          <Card
            title="Scrolling announcement ticker"
            description="The ticker overlays the presentation independently — update it at any time without interrupting the current slide."
          >
            <div className="col col-gap-lg">
              <Toggle
                checked={tickerSettings.enabled}
                onChange={(enabled) => useAppStore.getState().updateTickerSettings({ enabled })}
                label="Enable ticker on the audience output"
                description="Shown above the current slide and lower third. Disable to hide it instantly."
              />
              <Toggle
                checked={tickerSettings.includeUrgent}
                onChange={(includeUrgent) =>
                  useAppStore.getState().updateTickerSettings({ includeUrgent })
                }
                label="Include urgent announcements"
                description="Active (non-expired) announcements marked urgent are added before the custom ticker text."
              />
              <Field
                label="Custom ticker text"
                hint="Updates appear on the live output immediately."
              >
                <Textarea
                  rows={2}
                  value={tickerSettings.text}
                  onChange={(e) =>
                    useAppStore.getState().updateTickerSettings({ text: e.target.value })
                  }
                  placeholder="e.g. Youth Vigil this Friday at 10 PM · Thanksgiving Service next Sunday"
                />
              </Field>

              <div className="ticker-preview" aria-label="Ticker preview">
                <div className="tiny dim" style={{ position: 'absolute', top: 8, left: 10 }}>
                  Ticker preview {tickerSettings.enabled ? '(live)' : '(disabled)'}
                </div>
                {tickerText ? (
                  <div
                    className="ticker-preview-bar"
                    style={{
                      top: tickerAppearance.position === 'top' ? 0 : undefined,
                      bottom: tickerAppearance.position === 'bottom' ? 0 : undefined,
                      backgroundColor: tickerAppearance.backgroundColor,
                      opacity: tickerSettings.enabled ? 1 : 0.45,
                      color: tickerAppearance.textColor,
                      fontSize: Math.max(12, tickerAppearance.fontSize * 0.55),
                    }}
                  >
                    <div
                      className="ticker-preview-track"
                      style={{
                        animationDuration: `${Math.max(
                          6,
                          (tickerText.length * tickerAppearance.fontSize * 0.52) /
                            Math.max(10, tickerAppearance.speed),
                        )}s`,
                      }}
                    >
                      <span>{tickerText}</span>
                      <span aria-hidden="true">{tickerText}</span>
                    </div>
                  </div>
                ) : (
                  <div
                    className="small muted"
                    style={{
                      position: 'absolute',
                      inset: 0,
                      display: 'grid',
                      placeItems: 'center',
                    }}
                  >
                    Add custom text or mark an announcement urgent to preview the ticker.
                  </div>
                )}
              </div>
              {!tickerText && tickerSettings.enabled && (
                <Notice tone="warning">
                  The ticker is enabled but has no text, so nothing will be shown. Add custom text
                  or mark an announcement urgent.
                </Notice>
              )}

              <div className="section-label" style={{ marginBottom: 0 }}>
                Ticker appearance
              </div>
              <div className="form-grid">
                <RangeField
                  label="Speed"
                  value={tickerAppearance.speed}
                  min={20}
                  max={240}
                  step={5}
                  unit=" px/s"
                  onChange={(speed) => useAppStore.getState().updateTickerAppearance({ speed })}
                />
                <RangeField
                  label="Font size"
                  value={tickerAppearance.fontSize}
                  min={20}
                  max={72}
                  unit="px"
                  onChange={(fontSize) =>
                    useAppStore.getState().updateTickerAppearance({ fontSize })
                  }
                />
                <ColorField
                  label="Text colour"
                  value={tickerAppearance.textColor}
                  onChange={(textColor) =>
                    useAppStore.getState().updateTickerAppearance({ textColor })
                  }
                />
                <ColorField
                  label="Background colour"
                  value={tickerAppearance.backgroundColor}
                  onChange={(backgroundColor) =>
                    useAppStore.getState().updateTickerAppearance({ backgroundColor })
                  }
                />
                <RangeField
                  label="Background opacity"
                  value={Math.round(tickerAppearance.opacity * 100)}
                  min={20}
                  max={100}
                  unit="%"
                  onChange={(v) =>
                    useAppStore.getState().updateTickerAppearance({ opacity: v / 100 })
                  }
                />
                <Field label="Position">
                  <Segmented
                    value={tickerAppearance.position}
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
              <p className="tiny dim">
                Ticker text colour should contrast with the ticker background (current theme accent:{' '}
                {theme.accentColor}). The ticker scrolls continuously across the bottom or top of
                the presentation screen.
              </p>
              <div className="toolbar">
                <Button
                  size="sm"
                  icon="download"
                  onClick={() =>
                    downloadTextFile(
                      'shiloh-announcements.json',
                      JSON.stringify(
                        { app: 'shiloh', kind: 'announcements', announcements },
                        null,
                        2,
                      ),
                    )
                  }
                >
                  Export announcements (JSON)
                </Button>
              </div>
            </div>
          </Card>
        </div>
      </div>

      <ConfirmDialog
        open={deleteTarget !== null}
        title="Delete announcement?"
        message={`"${deleteTarget?.title ?? ''}" will be removed.`}
        confirmLabel="Delete announcement"
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => {
          if (deleteTarget) {
            useAppStore.getState().deleteAnnouncement(deleteTarget.id);
            if (selectedId === deleteTarget.id) setSelectedId(null);
            toast('Announcement deleted.');
          }
          setDeleteTarget(null);
        }}
      />
    </div>
  );
}
