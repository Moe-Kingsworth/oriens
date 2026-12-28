import { useEffect, useMemo, useRef, useState } from 'react';
import type { Announcement, AnnouncementItem } from '../types';
import { announcementsToFeatureSlides } from '../lib/slides/features';
import { buildImportedRecord, type AnnouncementImportDraft } from '../lib/import/contentImport';
import { ImportDialog } from '../components/import/ImportDialog';
import { computeTickerText } from '../lib/live/buildLiveState';
import { ANIMATION_OPTIONS } from '../lib/features';
import type { AnimationType } from '../types';
import { formatDate, todayIso } from '../lib/id';
import { importMediaFile } from '../lib/mediaLibrary';
import { downloadTextFile } from '../lib/importExport';
import { useAppStore } from '../store/appStore';
import { usePreviewStore } from '../store/previewStore';
import { preparePreview } from '../lib/live/previewBridge';
import { toast } from '../store/uiStore';
import {
  Badge,
  Button,
  Card,
  ConfirmDialog,
  EmptyState,
  Field,
  IconButton,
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
import { useWorkspaceQuickActions } from '../components/layout/QuickActionsContext';
import { PreviewQuickActions } from '../components/presentation/PreviewQuickActions';
import { useAudienceOutputStore } from '../store/audienceOutputStore';
import {
  buildUrgentAnnouncementSlide,
  urgentScrollText as urgentText,
} from '../lib/live/urgentAnnouncement';

type Filter = 'all' | 'active' | 'urgent' | 'expired';

const BG_VARIANTS: { value: 1 | 2 | 3 | 4 | 5; label: string }[] = [
  { value: 1, label: '1 · Light ember' },
  { value: 2, label: '2 · Deep burgundy' },
  { value: 3, label: '3 · Red' },
  { value: 4, label: '4 · Plum' },
  { value: 5, label: '5 · Gold' },
];

function announcementStatus(ann: Announcement, today: string): 'active' | 'expired' | 'upcoming' {
  if (ann.expiryDate && ann.expiryDate < today) return 'expired';
  if (ann.date && ann.date > today) return 'upcoming';
  return 'active';
}

export function AnnouncementsPage() {
  const announcements = useAppStore((s) => s.data.announcements);
  const media = useAppStore((s) => s.data.media);
  const tickerSettings = useAppStore((s) => s.data.settings.ticker);
  const urgentStyle = useAppStore((s) => s.data.settings.featureStyles.announcements);
  const activeProgrammeId = useAppStore((s) => s.data.activeProgrammeId);
  const programmes = useAppStore((s) => s.data.programmes);

  const [selectedId, setSelectedId] = useState<string | null>(announcements[0]?.id ?? null);
  const [selectedSlideIds, setSelectedSlideIds] = useState<string[]>([]);
  const [filter, setFilter] = useState<Filter>('all');
  const [search, setSearch] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<Announcement | null>(null);
  const [uploading, setUploading] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const today = todayIso();

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return announcements.filter((a) => {
      if (filter === 'urgent' && !a.urgent) return false;
      if (filter === 'expired' && announcementStatus(a, today) !== 'expired') return false;
      if (filter === 'active' && announcementStatus(a, today) === 'expired') return false;
      if (q && !`${a.title}\n${a.description}\n${a.label ?? ''}`.toLowerCase().includes(q))
        return false;
      return true;
    });
  }, [announcements, filter, search, today]);

  const selected = announcements.find((a) => a.id === selectedId) ?? null;

  useEffect(() => {
    if (!selected && filtered.length > 0) setSelectedId(filtered[0].id);
  }, [selected, filtered]);

  // Keep the prepared announcement in sync while edited inline. Updates Live
  // immediately when this presentation is on air.
  useEffect(() => {
    const preview = usePreviewStore.getState();
    if (preview.feature !== 'announcements' || preview.slides.length === 0) return;
    const key = preview.presentationKey;
    if (!key) return;
    if (key === 'announcement:urgent') {
      const slide = buildUrgentAnnouncementSlide(announcements);
      if (slide) {
        preparePreview({
          slides: [slide],
          title: 'Urgent Announcements',
          feature: 'announcements',
          format: preview.format,
          index: 0,
          sourceId: key,
          presentationKey: key,
          deck: [slide],
        });
      }
      return;
    }
    if (key.startsWith('announcement:')) {
      const id = key.slice('announcement:'.length);
      const ann = announcements.find((a) => a.id === id);
      if (!ann) return;
      const slides = announcementsToFeatureSlides([ann]);
      if (slides.length === 0) return;
      preparePreview({
        slides,
        title: ann.title || 'Announcement',
        feature: 'announcements',
        format: preview.format,
        index: Math.min(preview.index, slides.length - 1),
        sourceId: key,
        presentationKey: key,
        deck: slides,
      });
    }
  }, [announcements]);

  // Drop selections that no longer exist.
  useEffect(() => {
    setSelectedSlideIds((ids) => ids.filter((id) => announcements.some((a) => a.id === id)));
  }, [announcements]);

  const updateSelected = (patch: Partial<Announcement>) => {
    if (!selected) return;
    useAppStore.getState().updateAnnouncement(selected.id, patch);
  };

  const previewAnnouncementParts = (ann: Announcement, partIndex = 0) => {
    const slides = announcementsToFeatureSlides([ann]);
    if (slides.length === 0) return;
    const key = `announcement:${ann.id}`;
    preparePreview({
      slides,
      title: ann.title || 'Announcement',
      feature: 'announcements',
      index: Math.max(0, Math.min(partIndex, slides.length - 1)),
      sourceId: key,
      presentationKey: key,
      deck: slides,
    });
  };

  const sendSelectedToPreview = (startId?: string) => {
    const ids =
      selectedSlideIds.length > 0
        ? filtered.filter((a) => selectedSlideIds.includes(a.id)).map((a) => a.id)
        : filtered.map((a) => a.id);
    const ordered = filtered.filter((a) => ids.includes(a.id));
    if (ordered.length === 0) {
      toast('Select at least one announcement to preview.', 'error');
      return;
    }
    if (ordered.length === 1 && !startId) {
      previewAnnouncementParts(ordered[0], 0);
      return;
    }
    // Multi-selection queue: prepare each announcement as one slide.
    const slides = announcementsToFeatureSlides(ordered);
    const key = `announcements:${ordered.map((a) => a.id).join(',')}`;
    let startIndex = 0;
    if (startId) {
      const targetIndex = ordered.findIndex((a) => a.id === startId);
      if (targetIndex > 0) {
        startIndex = ordered
          .slice(0, targetIndex)
          .reduce((sum, a) => sum + announcementsToFeatureSlides([a]).length, 0);
      }
    }
    preparePreview({
      slides,
      title: 'Announcements',
      feature: 'announcements',
      index: startIndex,
      sourceId: key,
      presentationKey: key,
      deck: slides,
    });
  };

  const selectAnnouncement = (ann: Announcement) => {
    setSelectedId(ann.id);
    previewAnnouncementParts(ann, 0);
  };

  const navigateAnnouncementPart = (direction: -1 | 1) => {
    if (!selected) return;
    const slides = announcementsToFeatureSlides([selected]);
    if (slides.length === 0) return;
    const preview = usePreviewStore.getState();
    const currentIndex =
      preview.presentationKey === `announcement:${selected.id}` ? preview.index : 0;
    const next = Math.max(0, Math.min(currentIndex + direction, slides.length - 1));
    previewAnnouncementParts(selected, next);
  };

  const handleNew = () => {
    const created = useAppStore.getState().addAnnouncement({
      title: 'New Announcement',
      description: '',
      date: today,
      label: 'Announcement',
      slideType: 'content',
      bgVariant: 2,
    });
    setSelectedId(created.id);
    setFilter('all');
    setSearch('');
    previewAnnouncementParts(created, 0);
    toast('Announcement created. Edit the slide on the right.');
  };

  const handleDuplicate = (ann: Announcement) => {
    const copy = useAppStore.getState().duplicateAnnouncement(ann.id);
    if (copy) {
      setSelectedId(copy.id);
      toast('Announcement duplicated.');
    }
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

  /** Urgent announcements contribute their scrolling text to the ticker and the
   * broadcast-style urgent lower third. */
  const sendUrgentScrollingToPreview = () => {
    const slide = buildUrgentAnnouncementSlide(announcements);
    if (!slide) {
      toast('Mark at least one announcement as urgent first.', 'error');
      return;
    }
    const key = 'announcement:urgent';
    preparePreview({
      slides: [slide],
      title: 'Urgent Announcements',
      feature: 'announcements',
      index: 0,
      sourceId: key,
      presentationKey: key,
      deck: [slide],
    });
    toast('Urgent announcement prepared in the internal preview.');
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

  const updateItems = (items: AnnouncementItem[]) => updateSelected({ items });

  const tickerText = computeTickerText(tickerSettings, announcements, today);
  const imageAssets = media.filter((m) => m.mime.startsWith('image/'));
  const linkedImage = selected?.imageMediaId
    ? media.find((m) => m.id === selected.imageMediaId)
    : undefined;

  const previewState = usePreviewStore();
  const publishedKey = useAudienceOutputStore((s) => s.publishedState?.presentationKey);
  const selectedParts = selected ? announcementsToFeatureSlides([selected]) : [];
  const urgentSlide = buildUrgentAnnouncementSlide(announcements);
  const activeUrgentOnAir = publishedKey === 'announcement:urgent';
  useWorkspaceQuickActions(
    <div className="col" style={{ gap: 10 }}>
      {selected && (
        <div className="qa-section">
          <div className="qa-section-title">Parts</div>
          <div className="qa-info">
            {previewState.presentationKey === `announcement:${selected.id}` &&
            selectedParts.length > 0
              ? `Part ${previewState.index + 1} of ${selectedParts.length}`
              : selectedParts.length > 0
                ? `${selected.title || 'Announcement'} · ${selectedParts.length} slide${selectedParts.length === 1 ? '' : 's'}`
                : 'No slides'}
          </div>
          <div className="qa-actions">
            <Button
              size="sm"
              icon="chevronLeft"
              disabled={
                previewState.presentationKey !== `announcement:${selected.id}` ||
                previewState.index <= 0
              }
              onClick={() => navigateAnnouncementPart(-1)}
            >
              Previous part
            </Button>
            <Button
              size="sm"
              icon="chevronRight"
              disabled={
                previewState.presentationKey !== `announcement:${selected.id}` ||
                previewState.index >= selectedParts.length - 1
              }
              onClick={() => navigateAnnouncementPart(1)}
            >
              Next part
            </Button>
          </div>
        </div>
      )}
      <div className="qa-section">
        <div className="qa-section-title">Urgent Announcement</div>
        <div className="qa-actions">
          <Button
            size="sm"
            icon="radio"
            disabled={!urgentSlide}
            onClick={sendUrgentScrollingToPreview}
          >
            Urgent lower third
          </Button>
          {selected && (
            <Button
              size="sm"
              variant={selected.urgent ? 'primary' : 'secondary'}
              icon={selected.urgent ? 'check' : 'plus'}
              onClick={() => {
                updateSelected({ urgent: !selected.urgent });
                if (!selected.urgent) {
                  // If the urgent presentation is on air, refresh its live content.
                  if (activeUrgentOnAir) {
                    const nextSlide = buildUrgentAnnouncementSlide(
                      announcements.map((a) => (a.id === selected.id ? { ...a, urgent: true } : a)),
                    );
                    if (nextSlide) {
                      const key = 'announcement:urgent';
                      preparePreview({
                        slides: [nextSlide],
                        title: 'Urgent Announcements',
                        feature: 'announcements',
                        index: 0,
                        sourceId: key,
                        presentationKey: key,
                        deck: [nextSlide],
                      });
                    }
                  }
                }
              }}
            >
              {selected.urgent ? 'Urgent: on' : 'Mark urgent'}
            </Button>
          )}
        </div>
        <Field label="Scrolling text" hint="Used in the urgent lower third / ticker when urgent.">
          <Input
            value={selected?.scrollText ?? ''}
            disabled={!selected}
            placeholder="e.g. Youth Vigil this Friday at 10 PM"
            onChange={(e) => updateSelected({ scrollText: e.target.value || undefined })}
          />
        </Field>
        {urgentSlide && (
          <div className="tiny dim">{urgentText(announcements.find((a) => a.urgent)!)}</div>
        )}
      </div>
      <div className="qa-section">
        <div className="qa-section-title">Urgent lower-third layout</div>
        <RangeField
          label="Background opacity"
          value={Math.round(urgentStyle.backgroundOpacity * 100)}
          min={0}
          max={100}
          unit="%"
          onChange={(value) =>
            useAppStore
              .getState()
              .updateFeatureStyle('announcements', { backgroundOpacity: value / 100 })
          }
        />
        <RangeField
          label="Font size"
          value={urgentStyle.fontSize}
          min={24}
          max={120}
          unit="px"
          onChange={(fontSize) =>
            useAppStore.getState().updateFeatureStyle('announcements', { fontSize })
          }
        />
        <Field label="Position">
          <Segmented
            value={urgentStyle.urgentBarPosition ?? 'bottom'}
            onChange={(urgentBarPosition) =>
              useAppStore.getState().updateFeatureStyle('announcements', { urgentBarPosition })
            }
            ariaLabel="Urgent lower-third position"
            options={[
              { value: 'bottom', label: 'Bottom' },
              { value: 'top', label: 'Top' },
            ]}
          />
        </Field>
        <RangeField
          label="Width"
          value={urgentStyle.urgentBarWidth ?? 86}
          min={40}
          max={100}
          unit="%"
          onChange={(urgentBarWidth) =>
            useAppStore.getState().updateFeatureStyle('announcements', { urgentBarWidth })
          }
        />
        <RangeField
          label="Height (0 = automatic)"
          value={urgentStyle.urgentBarHeight ?? 0}
          min={0}
          max={60}
          unit="%"
          onChange={(urgentBarHeight) =>
            useAppStore.getState().updateFeatureStyle('announcements', { urgentBarHeight })
          }
        />
        <Field label="Animation">
          <Select
            aria-label="Urgent lower-third animation"
            value={urgentStyle.animation.type}
            onChange={(e) =>
              useAppStore.getState().updateFeatureAnimation('announcements', {
                type: e.target.value as AnimationType,
              })
            }
          >
            {ANIMATION_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </Select>
        </Field>
      </div>
      <PreviewQuickActions feature="announcements" showFormat showNavigation={false} />
    </div>,
  );

  return (
    <div className="page">
      <PageHeader
        title="Announcements"
        subtitle="Select an announcement to prepare it in the internal preview. Tick slides in the list to send a selection."
        actions={
          <>
            <Button icon="upload" onClick={() => setImportOpen(true)}>
              Import (.docx / .txt)
            </Button>
            <Button icon="radio" onClick={sendUrgentScrollingToPreview}>
              Urgent scrolling preview
            </Button>
            <Button variant="primary" icon="plus" onClick={handleNew}>
              New announcement
            </Button>
          </>
        }
      />

      <div className="production-grid">
        <Card
          title={`Announcement slides (${filtered.length})`}
          className="production-list-card"
          actions={
            <>
              {selectedSlideIds.length > 0 && (
                <Button size="sm" icon="x" onClick={() => setSelectedSlideIds([])}>
                  Clear selection
                </Button>
              )}
              <Button
                size="sm"
                variant="primary"
                icon="play"
                disabled={filtered.length === 0}
                onClick={() => sendSelectedToPreview()}
              >
                Send {selectedSlideIds.length > 0 ? `${selectedSlideIds.length} selected` : 'all'}{' '}
                to Preview
              </Button>
            </>
          }
        >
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
                  announcements.length === 0 ? 'No announcements yet' : 'No matching announcements'
                }
                message={
                  announcements.length === 0
                    ? 'Create announcements for notices, events and urgent updates.'
                    : 'Change the search or filter above.'
                }
              />
            ) : (
              <div className="list list-scroll">
                {filtered.map((ann, index) => {
                  const status = announcementStatus(ann, today);
                  const checked = selectedSlideIds.includes(ann.id);
                  return (
                    <div
                      key={ann.id}
                      className={`list-item production-list-item${ann.id === selectedId ? ' active' : ''}`}
                    >
                      <input
                        type="checkbox"
                        className="production-check"
                        aria-label={`Select slide ${index + 1}: ${ann.title || 'Announcement'}`}
                        checked={checked}
                        onChange={(e) =>
                          setSelectedSlideIds((ids) =>
                            e.target.checked ? [...ids, ann.id] : ids.filter((id) => id !== ann.id),
                          )
                        }
                      />
                      <button
                        type="button"
                        className="production-item-main"
                        onClick={() => selectAnnouncement(ann)}
                      >
                        <span className="production-item-index mono">
                          {String(index + 1).padStart(2, '0')}
                        </span>
                        <span className="grow">
                          <span className="list-item-title truncate">
                            {ann.title || '(untitled)'}
                          </span>
                          <span className="list-item-sub truncate">
                            {ann.date ? formatDate(ann.date) : 'No date'}
                            {ann.expiryDate ? ` → ${formatDate(ann.expiryDate)}` : ''}
                          </span>
                          <span className="row-wrap" style={{ marginTop: 4 }}>
                            {ann.urgent && <Badge tone="red">Urgent</Badge>}
                            {status === 'expired' && <Badge>Expired</Badge>}
                            {status === 'upcoming' && <Badge tone="blue">Upcoming</Badge>}
                            {ann.imageMediaId && <Badge icon="image">Image</Badge>}
                          </span>
                        </span>
                      </button>
                      <div className="production-item-actions">
                        <IconButton
                          icon="chevronUp"
                          label={`Move ${ann.title || 'announcement'} up`}
                          variant="secondary"
                          disabled={index === 0}
                          onClick={() => useAppStore.getState().moveAnnouncement(ann.id, -1)}
                        />
                        <IconButton
                          icon="chevronDown"
                          label={`Move ${ann.title || 'announcement'} down`}
                          variant="secondary"
                          disabled={index === filtered.length - 1}
                          onClick={() => useAppStore.getState().moveAnnouncement(ann.id, 1)}
                        />
                        <IconButton
                          icon="copy"
                          label={`Duplicate ${ann.title || 'announcement'}`}
                          variant="secondary"
                          onClick={() => handleDuplicate(ann)}
                        />
                        <IconButton
                          icon="calendar"
                          label={`Add ${ann.title || 'announcement'} to programme`}
                          variant="secondary"
                          onClick={() => addToProgramme(ann)}
                        />
                        <IconButton
                          icon="trash"
                          label={`Delete ${ann.title || 'announcement'}`}
                          variant="danger"
                          onClick={() => setDeleteTarget(ann)}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            <details className="production-more">
              <summary>Ticker controls (optional)</summary>
              <div className="col" style={{ marginTop: 10 }}>
                <Toggle
                  checked={tickerSettings.enabled}
                  onChange={(enabled) => useAppStore.getState().updateTickerSettings({ enabled })}
                  label="Enable ticker on the audience output"
                />
                <Toggle
                  checked={tickerSettings.includeUrgent}
                  onChange={(includeUrgent) =>
                    useAppStore.getState().updateTickerSettings({ includeUrgent })
                  }
                  label="Include urgent announcements"
                />
                <Field label="Custom ticker text">
                  <Textarea
                    rows={2}
                    value={tickerSettings.text}
                    onChange={(e) =>
                      useAppStore.getState().updateTickerSettings({ text: e.target.value })
                    }
                    placeholder="e.g. Youth Vigil this Friday at 10 PM"
                  />
                </Field>
                {tickerText ? (
                  <p className="tiny muted">{tickerText}</p>
                ) : (
                  <p className="tiny dim">No ticker text yet.</p>
                )}
                <p className="tiny dim">
                  Ticker speed, colours and position are in Settings → Ticker.
                </p>
                <div className="toolbar">
                  <Button
                    size="sm"
                    icon="download"
                    onClick={() =>
                      downloadTextFile(
                        'oriens-announcements.json',
                        JSON.stringify(
                          { app: 'oriens', kind: 'announcements', announcements },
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
            </details>
          </div>
        </Card>

        <div className="col col-gap-lg">
          {selected ? (
            <Card
              title="Announcement editor"
              actions={
                <Button
                  size="sm"
                  variant="danger"
                  icon="trash"
                  onClick={() => setDeleteTarget(selected)}
                >
                  Delete
                </Button>
              }
            >
              <div className="form-grid">
                <Field
                  label="Eyebrow label"
                  hint="Small uppercase label above the title (e.g. THIS WEEK)."
                >
                  <Input
                    value={selected.label ?? ''}
                    onChange={(e) => updateSelected({ label: e.target.value })}
                    placeholder="Announcement"
                  />
                </Field>
                <Field label="Slide style">
                  <Segmented
                    value={selected.slideType ?? 'content'}
                    onChange={(slideType) => updateSelected({ slideType })}
                    ariaLabel="Announcement slide type"
                    options={[
                      { value: 'title', label: 'Title' },
                      { value: 'content', label: 'Content' },
                      { value: 'close', label: 'Close' },
                    ]}
                  />
                </Field>
                <Field
                  label="Title"
                  className="span-2"
                  hint="Wrap words in <em>…</em> or *…* for the gold highlight gradient."
                >
                  <Input
                    value={selected.title}
                    onChange={(e) => updateSelected({ title: e.target.value })}
                  />
                </Field>
                <Field label="Announcement text" className="span-2">
                  <Textarea
                    rows={4}
                    value={selected.description}
                    onChange={(e) => updateSelected({ description: e.target.value })}
                    placeholder="Announcement text shown on the slide and used in the ticker when urgent."
                  />
                </Field>
                <Field
                  label="Announcement parts (optional)"
                  className="span-2"
                  hint="Separate each part/slide with a blank line. Multi-part announcements show a 2/5 part indicator at the bottom-right; single-slide announcements do not."
                >
                  <Textarea
                    rows={4}
                    value={(selected.parts ?? []).join('\n\n')}
                    onChange={(e) => {
                      const parts = e.target.value
                        .split(/\n\s*\n/)
                        .map((part) => part.trim())
                        .filter(Boolean);
                      updateSelected({
                        parts: parts.length > 1 ? parts : undefined,
                        ...(parts.length > 0 ? { description: parts.join('\n') } : {}),
                      });
                    }}
                    placeholder="Part 1 …\n\nPart 2 …\n\nPart 3 …"
                  />
                </Field>
                <Field
                  label="Urgent scrolling text (optional)"
                  className="span-2"
                  hint="Scrolling text used when this announcement is urgent. Urgent announcements also feed the independent ticker in Settings → Ticker."
                >
                  <Input
                    value={selected.scrollText ?? ''}
                    onChange={(e) =>
                      updateSelected({
                        scrollText: e.target.value || undefined,
                      })
                    }
                    placeholder="e.g. Youth Vigil this Friday at 10 PM — all are welcome"
                  />
                </Field>
                <Field label="Supporting line (optional)" className="span-2">
                  <Input
                    value={selected.subtitle ?? ''}
                    onChange={(e) => updateSelected({ subtitle: e.target.value })}
                    placeholder="e.g. See an usher after service"
                  />
                </Field>
                <Field label="Background variant">
                  <Select
                    value={selected.bgVariant ?? 2}
                    onChange={(e) =>
                      updateSelected({ bgVariant: Number(e.target.value) as 1 | 2 | 3 | 4 | 5 })
                    }
                  >
                    {BG_VARIANTS.map((v) => (
                      <option key={v.value} value={v.value}>
                        {v.label}
                      </option>
                    ))}
                  </Select>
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
                <div className="span-2 row-wrap" style={{ alignItems: 'flex-start' }}>
                  <Button
                    icon="upload"
                    disabled={uploading}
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
                  {selected.imageMediaId && (
                    <>
                      <div className="ann-linked-image">
                        <MediaVisual
                          mediaId={selected.imageMediaId}
                          mime={linkedImage?.mime}
                          allowVideo={false}
                          fallbackIcon
                        />
                      </div>
                      <Button icon="x" onClick={() => updateSelected({ imageMediaId: undefined })}>
                        Remove image
                      </Button>
                    </>
                  )}
                </div>

                <div className="span-2">
                  <div className="row-between" style={{ marginBottom: 6 }}>
                    <span className="section-label" style={{ marginBottom: 0 }}>
                      Detail rows (optional)
                    </span>
                    <Button
                      size="sm"
                      icon="plus"
                      onClick={() =>
                        updateItems([...(selected.items ?? []), { label: '', description: '' }])
                      }
                    >
                      Add row
                    </Button>
                  </div>
                  {(selected.items ?? []).length === 0 ? (
                    <p className="tiny dim">
                      Add rows such as “Date — Sunday 9 AM” or “Venue — Main auditorium”.
                    </p>
                  ) : (
                    <div className="col col-gap-sm">
                      {(selected.items ?? []).map((item, index) => (
                        <div className="row" key={index}>
                          <Input
                            value={item.label}
                            placeholder="Label"
                            aria-label={`Row ${index + 1} label`}
                            onChange={(e) =>
                              updateItems(
                                (selected.items ?? []).map((it, i) =>
                                  i === index ? { ...it, label: e.target.value } : it,
                                ),
                              )
                            }
                            style={{ maxWidth: 180 }}
                          />
                          <Input
                            value={item.description}
                            placeholder="Description"
                            aria-label={`Row ${index + 1} description`}
                            onChange={(e) =>
                              updateItems(
                                (selected.items ?? []).map((it, i) =>
                                  i === index ? { ...it, description: e.target.value } : it,
                                ),
                              )
                            }
                          />
                          <IconButton
                            icon="trash"
                            label={`Remove row ${index + 1}`}
                            variant="danger"
                            onClick={() =>
                              updateItems((selected.items ?? []).filter((_, i) => i !== index))
                            }
                          />
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <details className="production-more span-2">
                  <summary>Ticker &amp; scheduling options</summary>
                  <div className="form-grid" style={{ marginTop: 12 }}>
                    <Field label="Start / display date">
                      <Input
                        type="date"
                        value={selected.date}
                        onChange={(e) => updateSelected({ date: e.target.value })}
                      />
                    </Field>
                    <Field label="Expiry date (optional)">
                      <Input
                        type="date"
                        value={selected.expiryDate}
                        onChange={(e) => updateSelected({ expiryDate: e.target.value })}
                      />
                    </Field>
                    <div className="span-2">
                      <Toggle
                        checked={selected.urgent}
                        onChange={(urgent) => updateSelected({ urgent })}
                        label="Urgent announcement"
                        description="Urgent announcements are included in the scrolling ticker (using their urgent scrolling text when provided)."
                      />
                    </div>
                  </div>
                </details>
              </div>
              {!selected.description && (
                <Notice tone="info">
                  Add announcement text to see the full reference slide layout. The outlined slide
                  number at the bottom-right updates automatically as you navigate preview slides.
                </Notice>
              )}
            </Card>
          ) : (
            <Card>
              <EmptyState
                icon="megaphone"
                title="No announcement selected"
                message="Select or create an announcement to edit and preview its slide."
                action={
                  <Button variant="primary" icon="plus" onClick={handleNew}>
                    New announcement
                  </Button>
                }
              />
            </Card>
          )}
        </div>
      </div>

      <ImportDialog
        open={importOpen}
        kind="announcements"
        title="Import announcements (.docx or .txt)"
        onClose={() => setImportOpen(false)}
        existing={{ announcements }}
        onImport={(drafts: AnnouncementImportDraft[]) => {
          const store = useAppStore.getState();
          let saved = 0;
          for (const draft of drafts) {
            const payload = buildImportedRecord('announcements', draft);
            store.addAnnouncement({
              title: payload.title ?? 'Untitled Announcement',
              description: payload.description ?? '',
              label: payload.label ?? 'Announcement',
              date: '',
              expiryDate: '',
              urgent: payload.urgent ?? false,
              slideType: 'content',
              bgVariant: 2,
              parts: payload.parts,
              items: payload.items,
              scrollText: payload.scrollText,
            });
            saved += 1;
          }
          toast(`Imported ${saved} announcement${saved === 1 ? '' : 's'}.`, 'success');
          return saved;
        }}
      />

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
