import { useEffect, useMemo, useState, type DragEvent } from 'react';
import type { Presentation, Slide, SlideLayout, SlideStyle, Testimony } from '../types';
import { newId } from '../lib/id';
import { navigate, useRoute } from '../lib/router';
import { useAppStore } from '../store/appStore';
import { useBibleStore } from '../store/bibleStore';
import { navigatePrepared, preparePreview } from '../lib/live/previewBridge';
import { usePreviewStore } from '../store/previewStore';
import { toast } from '../store/uiStore';
import {
  BIBLE_BOOKS,
  BOOKS_BY_ID,
  formatReference,
  getChapterCount,
  getVerseCount,
  parseReference,
} from '../lib/bible/books';
import {
  formatTranslationLabel,
  getAvailableVerseNumbers,
  getPassage,
} from '../lib/bible/translations';
import { FONT_FAMILIES } from '../lib/defaults';
import {
  announcementToFeatureSlide,
  hymnToFeatureSlides,
  prayerToSlide,
  testimonyToFeatureSlides,
} from '../lib/slides/features';
import {
  biblePassageToSlides,
  createSlide,
  prayerPointToSlides,
  sermonSectionToSlides,
} from '../lib/slides/generate';
import { SLIDE_LAYOUTS, layoutLabel, slideSummary } from '../lib/slides/layouts';
import {
  Badge,
  Button,
  Card,
  Checkbox,
  ConfirmDialog,
  EmptyState,
  Field,
  IconButton,
  Input,
  Modal,
  Notice,
  PageHeader,
  Select,
  Textarea,
} from '../components/ui';
import { Icon } from '../components/ui/Icon';
import { SlidePreview } from '../components/presentation/SlidePreview';
import { useWorkspaceQuickActions } from '../components/layout/QuickActionsContext';
import { PreviewQuickActions } from '../components/presentation/PreviewQuickActions';

export function PresentationsPage() {
  const route = useRoute();
  if (route.startsWith('/presentations/')) {
    const id = decodeURIComponent(route.slice('/presentations/'.length).split('?')[0]);
    return <PresentationEditor id={id} />;
  }
  return <PresentationList />;
}

function PresentationList() {
  const presentations = useAppStore((s) => s.data.presentations);
  const [createOpen, setCreateOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<Presentation | null>(null);

  const handleCreate = () => {
    const created = useAppStore.getState().addPresentation({
      title: title.trim() || 'New Presentation',
      description: description.trim(),
      slides: [],
    });
    setCreateOpen(false);
    setTitle('');
    setDescription('');
    navigate(`/presentations/${created.id}`);
  };

  return (
    <div className="page">
      <PageHeader
        title="Presentations"
        subtitle="Build slide decks by hand or generate slides automatically from Bible passages, hymns, prayers, announcements and sermon notes."
        actions={
          <Button variant="primary" icon="plus" onClick={() => setCreateOpen(true)}>
            New presentation
          </Button>
        }
      />

      {presentations.length === 0 ? (
        <Card>
          <EmptyState
            icon="slides"
            title="No presentations yet"
            message="Create a presentation to prepare slides for a service, or generate slides directly from any library and publish them to internal preview."
            action={
              <Button variant="primary" icon="plus" onClick={() => setCreateOpen(true)}>
                New presentation
              </Button>
            }
          />
        </Card>
      ) : (
        <div className="grid-auto">
          {presentations.map((pres) => (
            <div
              key={pres.id}
              className="presentation-card"
              role="button"
              tabIndex={0}
              onClick={() => navigate(`/presentations/${pres.id}`)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  navigate(`/presentations/${pres.id}`);
                }
              }}
            >
              <div className="row-between">
                <Badge tone="gold" icon="slides">
                  {pres.slides.length} slide{pres.slides.length === 1 ? '' : 's'}
                </Badge>
                <IconButton
                  icon="trash"
                  label={`Delete ${pres.title}`}
                  variant="danger"
                  onClick={(e) => {
                    e.stopPropagation();
                    setDeleteTarget(pres);
                  }}
                />
              </div>
              <div>
                <div className="strong" style={{ fontSize: 15 }}>
                  {pres.title}
                </div>
                {pres.description && (
                  <p className="small muted clamp-2" style={{ marginTop: 4 }}>
                    {pres.description}
                  </p>
                )}
              </div>
              <span className="tiny dim">
                Updated{' '}
                {new Date(pres.updatedAt).toLocaleDateString(undefined, {
                  month: 'short',
                  day: 'numeric',
                  year: 'numeric',
                })}
              </span>
            </div>
          ))}
        </div>
      )}

      <Modal
        open={createOpen}
        title="New presentation"
        onClose={() => setCreateOpen(false)}
        footer={
          <>
            <Button onClick={() => setCreateOpen(false)}>Cancel</Button>
            <Button variant="primary" icon="plus" onClick={handleCreate}>
              Create & open
            </Button>
          </>
        }
      >
        <Field label="Title">
          <Input
            autoFocus
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="e.g. Sunday Service Slides"
            onKeyDown={(e) => {
              if (e.key === 'Enter') handleCreate();
            }}
          />
        </Field>
        <Field label="Description (optional)">
          <Textarea value={description} onChange={(e) => setDescription(e.target.value)} rows={2} />
        </Field>
      </Modal>

      <ConfirmDialog
        open={deleteTarget !== null}
        title="Delete presentation?"
        message={`"${deleteTarget?.title ?? ''}" and its slides will be removed. Content in the libraries is not affected.`}
        confirmLabel="Delete presentation"
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => {
          if (deleteTarget) {
            useAppStore.getState().deletePresentation(deleteTarget.id);
            toast('Presentation deleted.');
          }
          setDeleteTarget(null);
        }}
      />
    </div>
  );
}

function PresentationEditor({ id }: { id: string }) {
  const presentations = useAppStore((s) => s.data.presentations);
  const presentation = presentations.find((p) => p.id === id) ?? null;
  const [selectedSlideId, setSelectedSlideId] = useState<string | null>(null);
  const [addOpen, setAddOpen] = useState(false);
  const [layoutOpen, setLayoutOpen] = useState(false);
  const [deleteSlideTarget, setDeleteSlideTarget] = useState<number | null>(null);
  const [deletePresOpen, setDeletePresOpen] = useState(false);
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const [dragOverIndex, setDragOverIndex] = useState<number | null>(null);

  const slides = useMemo(() => presentation?.slides ?? [], [presentation]);
  const selectedIndex = useMemo(() => {
    if (slides.length === 0) return -1;
    const found = slides.findIndex((s) => s.id === selectedSlideId);
    return found >= 0 ? found : 0;
  }, [slides, selectedSlideId]);
  const selectedSlide = selectedIndex >= 0 ? slides[selectedIndex] : null;

  useEffect(() => {
    if (selectedSlide && selectedSlide.id !== selectedSlideId) setSelectedSlideId(selectedSlide.id);
  }, [selectedSlide, selectedSlideId]);

  const presentationId = presentation?.id ?? null;
  const presentationTitle = presentation?.title ?? '';

  // Editing slides while this presentation is prepared updates its preview
  // content (and the audience output automatically while projection mode is active).
  useEffect(() => {
    if (!presentationId || slides.length === 0) return;
    const preview = usePreviewStore.getState();
    const key = `presentation:${presentationId}`;
    if (preview.presentationKey !== key) return;
    preparePreview({
      slides,
      title: presentationTitle,
      feature: slides[0]?.feature ?? null,
      format: preview.format,
      index: Math.min(preview.index, slides.length - 1),
      sourceId: key,
      presentationKey: key,
      deck: slides,
    });
  }, [presentationId, presentationTitle, slides]);

  const previewState = usePreviewStore();
  const presentationKey = `presentation:${presentation?.id ?? ''}`;
  useWorkspaceQuickActions(
    <div className="col" style={{ gap: 10 }}>
      <div className="qa-section">
        <div className="qa-section-title">Slides</div>
        <div className="qa-info">
          {previewState.presentationKey === presentationKey && slides.length > 0
            ? `Slide ${previewState.index + 1} of ${slides.length}`
            : `${slides.length} slide${slides.length === 1 ? '' : 's'}`}
        </div>
        <div className="qa-actions">
          <Button
            size="sm"
            icon="chevronLeft"
            disabled={previewState.presentationKey !== presentationKey || previewState.index <= 0}
            onClick={() => navigatePrepared(-1)}
          >
            Previous slide
          </Button>
          <Button
            size="sm"
            icon="chevronRight"
            disabled={
              previewState.presentationKey !== presentationKey ||
              previewState.index >= slides.length - 1
            }
            onClick={() => navigatePrepared(1)}
          >
            Next slide
          </Button>
        </div>
        <Select
          aria-label="Presentation slides"
          value={selectedSlideId ?? ''}
          onChange={(e) => {
            const index = slides.findIndex((slide) => slide.id === e.target.value);
            if (index < 0) return;
            setSelectedSlideId(e.target.value);
            presentFrom(index);
          }}
        >
          <option value="">— Choose a slide —</option>
          {slides.map((slide, index) => (
            <option key={slide.id} value={slide.id}>
              {index + 1}. {slideSummary(slide)}
            </option>
          ))}
        </Select>
        {selectedIndex >= 0 && (
          <Button
            size="sm"
            variant="primary"
            icon="play"
            onClick={() => presentFrom(selectedIndex)}
          >
            Preview current slide
          </Button>
        )}
      </div>
      <PreviewQuickActions showFormat={false} showNavigation={false} />
    </div>,
  );

  if (!presentation) {
    return (
      <div className="page">
        <Card>
          <EmptyState
            icon="slides"
            title="Presentation not found"
            message="It may have been deleted."
            action={
              <Button icon="chevronLeft" onClick={() => navigate('/presentations')}>
                Back to presentations
              </Button>
            }
          />
        </Card>
      </div>
    );
  }

  const patchPresentation = (patch: Partial<Presentation>) =>
    useAppStore.getState().updatePresentation(presentation.id, patch);
  const setSlides = (next: Slide[]) => patchPresentation({ slides: next });
  const selectSlide = (slideId: string | null) => setSelectedSlideId(slideId);

  const addSlide = (layout: SlideLayout) => {
    const defaults: Partial<Slide> =
      layout === 'title'
        ? { title: 'New title' }
        : layout === 'content'
          ? { title: 'Heading', body: 'Add your text here.' }
          : layout === 'scripture'
            ? { reference: 'John 3:16', body: 'Add the scripture text here.' }
            : {};
    const slide = createSlide(layout, defaults);
    setSlides([...slides, slide]);
    selectSlide(slide.id);
    setLayoutOpen(false);
    toast('Slide added.');
  };

  const updateSlide = (index: number, patch: Partial<Slide>) => {
    setSlides(slides.map((s, i) => (i === index ? { ...s, ...patch } : s)));
  };

  const duplicateSlide = (index: number) => {
    const copy: Slide = { ...slides[index], id: newId('slide') };
    const next = [...slides];
    next.splice(index + 1, 0, copy);
    setSlides(next);
    selectSlide(copy.id);
  };

  const removeSlide = (index: number) => {
    const next = slides.filter((_, i) => i !== index);
    setSlides(next);
    if (next.length === 0) selectSlide(null);
    else if (slides[index]?.id === selectedSlideId)
      selectSlide(next[Math.min(index, next.length - 1)].id);
  };

  const moveSlide = (from: number, to: number) => {
    if (to < 0 || to >= slides.length || from === to) return;
    const next = [...slides];
    const [moved] = next.splice(from, 1);
    next.splice(to, 0, moved);
    setSlides(next);
  };

  const handleDrop = (event: DragEvent<HTMLDivElement>, targetIndex: number) => {
    event.preventDefault();
    if (dragIndex !== null) moveSlide(dragIndex, targetIndex);
    setDragIndex(null);
    setDragOverIndex(null);
  };

  const presentFrom = (startIndex: number) => {
    if (slides.length === 0) {
      toast('Add at least one slide before presenting.', 'error');
      return;
    }
    const key = `presentation:${presentation.id}`;
    preparePreview({
      slides,
      title: presentation.title,
      feature: slides[0]?.feature ?? null,
      index: Math.max(0, Math.min(startIndex, slides.length - 1)),
      sourceId: key,
      presentationKey: key,
      deck: slides,
    });
    toast(
      `Prepared in internal preview: ${presentation.title}. Press Project to publish to the audience output.`,
    );
  };

  return (
    <div className="page">
      <PageHeader
        title="Edit presentation"
        subtitle="Select a slide to edit it. Drag slides or use the arrows to reorder. Preview prepares slides in internal preview."
        actions={
          <>
            <Button icon="chevronLeft" onClick={() => navigate('/presentations')}>
              All presentations
            </Button>
            <Button icon="book" onClick={() => setAddOpen(true)}>
              Add from library
            </Button>
            <Button icon="plus" onClick={() => setLayoutOpen(true)}>
              Add slide
            </Button>
          </>
        }
      />

      <Card>
        <div className="row-wrap" style={{ alignItems: 'flex-end' }}>
          <Field label="Presentation title" className="grow" style={{ minWidth: 240 }}>
            <Input
              value={presentation.title}
              onChange={(e) => patchPresentation({ title: e.target.value })}
            />
          </Field>
          <Field label="Description (optional)" className="grow" style={{ minWidth: 240 }}>
            <Input
              value={presentation.description}
              onChange={(e) => patchPresentation({ description: e.target.value })}
              placeholder="Service or event this deck is for"
            />
          </Field>
          <Button variant="danger" icon="trash" onClick={() => setDeletePresOpen(true)}>
            Delete
          </Button>
        </div>
      </Card>

      {slides.length === 0 ? (
        <Card>
          <EmptyState
            icon="slides"
            title="This presentation has no slides"
            message="Add a blank slide in any layout, or generate slides automatically from the Bible, hymns, prayers, announcements, sermons or testimonies."
            action={
              <div className="toolbar" style={{ justifyContent: 'center' }}>
                <Button variant="primary" icon="plus" onClick={() => setLayoutOpen(true)}>
                  Add slide
                </Button>
                <Button icon="book" onClick={() => setAddOpen(true)}>
                  Add from library
                </Button>
              </div>
            }
          />
        </Card>
      ) : (
        <div className="slide-layout-grid">
          <Card title={`Slides (${slides.length})`} className="flush" style={{ padding: 12 }}>
            <div className="slide-list-panel">
              {slides.map((slide, index) => (
                <div
                  key={slide.id}
                  className={`slide-thumb${index === selectedIndex ? ' active' : ''}${
                    dragIndex === index ? ' dragging' : ''
                  }${dragOverIndex === index ? ' drag-over' : ''}`}
                  onClick={() => selectSlide(slide.id)}
                  draggable
                  onDragStart={() => setDragIndex(index)}
                  onDragEnd={() => {
                    setDragIndex(null);
                    setDragOverIndex(null);
                  }}
                  onDragOver={(e) => {
                    e.preventDefault();
                    setDragOverIndex(index);
                  }}
                  onDrop={(e) => handleDrop(e, index)}
                >
                  <button
                    type="button"
                    className="drag-handle"
                    aria-label={`Drag slide ${index + 1} to reorder`}
                    onClick={(e) => e.stopPropagation()}
                  >
                    <Icon name="grip" size={15} />
                  </button>
                  <div className="slide-thumb-preview">
                    <SlidePreview slide={slide} />
                  </div>
                  <div className="slide-thumb-meta">
                    <div className="tiny dim">
                      Slide {index + 1} · {layoutLabel(slide.layout)}
                    </div>
                    <div className="small truncate strong">{slideSummary(slide)}</div>
                    <div className="slide-thumb-actions">
                      <IconButton
                        icon="chevronUp"
                        label="Move slide up"
                        size={14}
                        disabled={index === 0}
                        onClick={(e) => {
                          e.stopPropagation();
                          moveSlide(index, index - 1);
                        }}
                      />
                      <IconButton
                        icon="chevronDown"
                        label="Move slide down"
                        size={14}
                        disabled={index === slides.length - 1}
                        onClick={(e) => {
                          e.stopPropagation();
                          moveSlide(index, index + 1);
                        }}
                      />
                      <IconButton
                        icon="copy"
                        label="Duplicate slide"
                        size={14}
                        onClick={(e) => {
                          e.stopPropagation();
                          duplicateSlide(index);
                        }}
                      />
                      <IconButton
                        icon="trash"
                        label="Delete slide"
                        variant="danger"
                        size={14}
                        onClick={(e) => {
                          e.stopPropagation();
                          setDeleteSlideTarget(index);
                        }}
                      />
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </Card>

          <Card
            title="Edit slide"
            actions={
              selectedSlide ? (
                <>
                  <Badge tone="gold">{layoutLabel(selectedSlide.layout)}</Badge>
                  <Button
                    size="sm"
                    variant="primary"
                    icon="play"
                    onClick={() => presentFrom(selectedIndex)}
                  >
                    Preview from this slide
                  </Button>
                </>
              ) : undefined
            }
          >
            {selectedSlide ? (
              <SlideEditorForm
                slide={selectedSlide}
                onChange={(patch) => updateSlide(selectedIndex, patch)}
              />
            ) : (
              <EmptyState compact icon="edit" title="Select a slide to edit" />
            )}
          </Card>
        </div>
      )}

      <Modal open={layoutOpen} title="Add slide" onClose={() => setLayoutOpen(false)} size="lg">
        <p className="small muted">Choose a slide layout.</p>
        <div className="grid-2">
          {SLIDE_LAYOUTS.map((layout) => (
            <button
              key={layout.value}
              type="button"
              className="presentation-card"
              onClick={() => addSlide(layout.value)}
            >
              <div className="row">
                <span className="item-kind-icon">
                  <Icon
                    name={
                      layout.value === 'blank'
                        ? 'stop'
                        : layout.value === 'media'
                          ? 'image'
                          : 'slides'
                    }
                    size={16}
                  />
                </span>
                <span className="strong">{layout.label}</span>
              </div>
              <span className="small muted">{layout.description}</span>
            </button>
          ))}
        </div>
      </Modal>

      <AddFromLibraryModal
        open={addOpen}
        onClose={() => setAddOpen(false)}
        onAdd={(newSlides) => {
          setSlides([...slides, ...newSlides]);
          if (newSlides[0]) selectSlide(newSlides[0].id);
          setAddOpen(false);
          toast(`${newSlides.length} slide${newSlides.length === 1 ? '' : 's'} added.`);
        }}
      />

      <ConfirmDialog
        open={deleteSlideTarget !== null}
        title="Delete slide?"
        message="This slide will be removed from the presentation."
        confirmLabel="Delete slide"
        onCancel={() => setDeleteSlideTarget(null)}
        onConfirm={() => {
          if (deleteSlideTarget !== null) removeSlide(deleteSlideTarget);
          setDeleteSlideTarget(null);
        }}
      />

      <ConfirmDialog
        open={deletePresOpen}
        title="Delete presentation?"
        message={`"${presentation.title}" and all of its slides will be removed.`}
        confirmLabel="Delete presentation"
        onCancel={() => setDeletePresOpen(false)}
        onConfirm={() => {
          const targetId = presentation.id;
          useAppStore.getState().deletePresentation(targetId);
          setDeletePresOpen(false);
          navigate('/presentations');
          toast('Presentation deleted.');
        }}
      />
    </div>
  );
}

/* ------------------------------ Slide editor ------------------------------ */

function SlideEditorForm({
  slide,
  onChange,
}: {
  slide: Slide;
  onChange: (patch: Partial<Slide>) => void;
}) {
  const media = useAppStore((s) => s.data.media);
  const style = slide.style ?? {};

  const updateStyleString = (
    key: 'fontColor' | 'referenceColor' | 'fontFamily' | 'backgroundColor',
    value: string,
  ) => {
    const next: SlideStyle = { ...style };
    if (value.trim() === '') delete next[key];
    else next[key] = value;
    onChange({ style: Object.keys(next).length ? next : undefined });
  };
  const updateStyleNumber = (key: 'fontSize', value: string) => {
    const next: SlideStyle = { ...style };
    if (value.trim() === '') delete next[key];
    else {
      const n = Number(value);
      if (!Number.isFinite(n) || n <= 0) return;
      next[key] = Math.min(200, Math.max(16, n));
    }
    onChange({ style: Object.keys(next).length ? next : undefined });
  };

  return (
    <div className="col col-gap-lg">
      <div className="form-grid">
        <Field label="Layout">
          <Select
            value={slide.layout}
            onChange={(e) => onChange({ layout: e.target.value as SlideLayout })}
          >
            {SLIDE_LAYOUTS.map((l) => (
              <option key={l.value} value={l.value}>
                {l.label}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Kicker / label">
          <Input
            value={slide.kicker ?? ''}
            onChange={(e) => onChange({ kicker: e.target.value || undefined })}
            placeholder="e.g. HYMN"
          />
        </Field>
        <Field label="Title" className="span-2">
          <Input
            value={slide.title ?? ''}
            onChange={(e) => onChange({ title: e.target.value || undefined })}
          />
        </Field>
        <Field label="Scripture reference" hint="Formatted in the scripture reference colour.">
          <Input
            value={slide.reference ?? ''}
            onChange={(e) => onChange({ reference: e.target.value || undefined })}
            placeholder="e.g. John 3:16-18"
          />
        </Field>
        <Field label="Footer">
          <Input
            value={slide.footer ?? ''}
            onChange={(e) => onChange({ footer: e.target.value || undefined })}
            placeholder="e.g. Verse 1"
          />
        </Field>
        <Field
          label="Body"
          className="span-2"
          hint="Supports **bold**, *italic*, # headings, - bullets and automatic scripture reference colouring."
        >
          <Textarea
            rows={7}
            value={slide.body ?? ''}
            onChange={(e) => onChange({ body: e.target.value || undefined })}
          />
        </Field>
        <Field label="Media (image or video)">
          <Select
            value={slide.mediaId ?? ''}
            onChange={(e) => onChange({ mediaId: e.target.value || undefined })}
          >
            <option value="">— None —</option>
            {media.map((m) => (
              <option key={m.id} value={m.id}>
                {m.name}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Background override">
          <Select
            value={slide.backgroundMediaId ?? ''}
            onChange={(e) => onChange({ backgroundMediaId: e.target.value || undefined })}
          >
            <option value="">— Use theme background —</option>
            {media
              .filter((m) => m.mime.startsWith('image/'))
              .map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name}
                </option>
              ))}
          </Select>
        </Field>
        <Field label="Text alignment">
          <Select
            value={slide.textAlign ?? ''}
            onChange={(e) =>
              onChange({ textAlign: (e.target.value || undefined) as Slide['textAlign'] })
            }
          >
            <option value="">Theme default</option>
            <option value="left">Left</option>
            <option value="center">Centre</option>
            <option value="right">Right</option>
          </Select>
        </Field>
        <Field label="Vertical position">
          <Select
            value={slide.verticalPosition ?? ''}
            onChange={(e) =>
              onChange({
                verticalPosition: (e.target.value || undefined) as Slide['verticalPosition'],
              })
            }
          >
            <option value="">Theme default</option>
            <option value="top">Top</option>
            <option value="center">Middle</option>
            <option value="bottom">Bottom</option>
          </Select>
        </Field>
        <Field label="Operator notes (never projected)" className="span-2">
          <Textarea
            rows={2}
            value={slide.notes ?? ''}
            onChange={(e) => onChange({ notes: e.target.value || undefined })}
          />
        </Field>
      </div>

      <details>
        <summary className="strong small" style={{ cursor: 'pointer' }}>
          Appearance overrides for this slide
        </summary>
        <div className="form-grid" style={{ marginTop: 10 }}>
          <Field label="Font size (px, blank = theme)">
            <Input
              type="number"
              min={16}
              max={200}
              value={style.fontSize ?? ''}
              onChange={(e) => updateStyleNumber('fontSize', e.target.value)}
            />
          </Field>
          <Field label="Font family">
            <Select
              value={style.fontFamily ?? ''}
              onChange={(e) => updateStyleString('fontFamily', e.target.value)}
            >
              <option value="">Theme default</option>
              {FONT_FAMILIES.map((f) => (
                <option key={f.id} value={f.stack}>
                  {f.label}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Font colour (blank = theme)">
            <Input
              value={style.fontColor ?? ''}
              onChange={(e) => updateStyleString('fontColor', e.target.value)}
              placeholder="#ffffff"
            />
          </Field>
          <Field label="Reference colour (blank = theme)">
            <Input
              value={style.referenceColor ?? ''}
              onChange={(e) => updateStyleString('referenceColor', e.target.value)}
              placeholder="#fbbf24"
            />
          </Field>
          <Field label="Background colour (blank = theme)">
            <Input
              value={style.backgroundColor ?? ''}
              onChange={(e) => updateStyleString('backgroundColor', e.target.value)}
              placeholder="#0b1220"
            />
          </Field>
          <div className="row" style={{ alignItems: 'flex-end' }}>
            <Button
              size="sm"
              icon="refresh"
              disabled={!slide.style}
              onClick={() => onChange({ style: undefined })}
            >
              Clear overrides
            </Button>
          </div>
        </div>
      </details>
    </div>
  );
}

/* --------------------------- Add from library ----------------------------- */

type LibrarySource =
  'hymn' | 'bible' | 'prayer' | 'announcement' | 'sermon' | 'testimony' | 'speaker';

function AddFromLibraryModal({
  open,
  onClose,
  onAdd,
}: {
  open: boolean;
  onClose: () => void;
  onAdd: (slides: Slide[]) => void;
}) {
  const hymns = useAppStore((s) => s.data.hymns);
  const prayerCategories = useAppStore((s) => s.data.prayerCategories);
  const announcements = useAppStore((s) => s.data.announcements);
  const sermons = useAppStore((s) => s.data.sermons);
  const testimonies = useAppStore((s) => s.data.testimonies);
  const speakers = useAppStore((s) => s.data.speakers);
  const translation = useBibleStore((s) => s.translation);

  const [source, setSource] = useState<LibrarySource>('hymn');
  const [error, setError] = useState<string | null>(null);

  // Hymn state
  const [hymnId, setHymnId] = useState('');
  const [verseIndices, setVerseIndices] = useState<number[]>([]);
  const [includeRefrain, setIncludeRefrain] = useState(true);
  const [includeTitle, setIncludeTitle] = useState(true);

  // Bible state
  const [bookId, setBookId] = useState('john');
  const [chapter, setChapter] = useState(3);
  const [verseStart, setVerseStart] = useState(16);
  const [verseEnd, setVerseEnd] = useState(16);
  const [jumpRef, setJumpRef] = useState('');
  const [pastedText, setPastedText] = useState('');

  // Prayer state (legacy categories kept for older saved data)
  const prayers = useAppStore((s) => s.data.prayers);
  const [prayerId, setPrayerId] = useState('');
  const [prayerCategoryId, setPrayerCategoryId] = useState(prayerCategories[0]?.id ?? '');
  const [prayerPointId, setPrayerPointId] = useState('');

  // Others
  const [announcementId, setAnnouncementId] = useState('');
  const [sermonId, setSermonId] = useState('');
  const [sectionIds, setSectionIds] = useState<string[]>([]);
  const [includeSermonTitle, setIncludeSermonTitle] = useState(true);
  const [testimonyId, setTestimonyId] = useState('');
  const [speakerId, setSpeakerId] = useState('');

  const hymn = hymns.find((h) => h.id === hymnId) ?? null;
  const category =
    prayerCategories.find((c) => c.id === prayerCategoryId) ?? prayerCategories[0] ?? null;
  const sermon = sermons.find((s) => s.id === sermonId) ?? null;

  useEffect(() => {
    if (!open) return;
    setError(null);
  }, [open, source]);

  const chapterCount = getChapterCount(bookId);
  const verseOptions = useMemo(() => {
    if (translation) {
      const available = getAvailableVerseNumbers(translation, bookId, chapter);
      if (available.length > 0) return available;
    }
    return Array.from({ length: Math.max(getVerseCount(bookId, chapter), 1) }, (_, i) => i + 1);
  }, [translation, bookId, chapter]);
  const safeVerseStart = verseOptions.includes(verseStart)
    ? verseStart
    : (verseOptions.find((v) => v >= verseStart) ?? verseOptions[0] ?? 1);
  const endOptions = verseOptions.filter((v) => v >= safeVerseStart);
  const safeVerseEnd =
    verseEnd >= safeVerseStart && verseOptions.includes(verseEnd)
      ? verseEnd
      : (endOptions.filter((v) => v <= verseEnd).pop() ?? endOptions[0] ?? safeVerseStart);

  const applyJumpReference = () => {
    const parsed = parseReference(jumpRef);
    if (!parsed) {
      setError('Could not read that reference. Try "John 3:16-18" or "Psalm 23".');
      return;
    }
    setError(null);
    setBookId(parsed.bookId);
    setChapter(parsed.chapter);
    const available = translation
      ? getAvailableVerseNumbers(translation, parsed.bookId, parsed.chapter)
      : [];
    const maxVerse =
      available.length > 0
        ? available[available.length - 1]
        : getVerseCount(parsed.bookId, parsed.chapter);
    setVerseStart(parsed.verseStart ?? 1);
    setVerseEnd(parsed.verseEnd ?? parsed.verseStart ?? maxVerse);
  };

  const generate = (): Slide[] => {
    switch (source) {
      case 'hymn': {
        if (!hymn) return [];
        return hymnToFeatureSlides(hymn, {
          verses: verseIndices,
          includeRefrain,
          includeTitleSlide: includeTitle,
        });
      }
      case 'bible': {
        const book = BOOKS_BY_ID[bookId];
        if (!book) return [];
        const reference = formatReference(bookId, chapter, safeVerseStart, safeVerseEnd);
        if (pastedText.trim()) {
          return biblePassageToSlides({
            bookId,
            chapter,
            reference,
            verses: [{ number: safeVerseStart, text: pastedText.trim() }],
            translationLabel: 'Pasted text',
          });
        }
        const passage = getPassage(translation, bookId, chapter, safeVerseStart, safeVerseEnd);
        if (passage) {
          return biblePassageToSlides({
            bookId,
            chapter,
            reference: passage.reference,
            verses: passage.verses,
            translationLabel: translation ? formatTranslationLabel(translation.meta) : undefined,
          });
        }
        return biblePassageToSlides({ reference, verses: [] });
      }
      case 'prayer': {
        const prayer = prayers.find((p) => p.id === prayerId);
        if (prayer) return [prayerToSlide(prayer)];
        if (!category) return [];
        const point = category.points.find((p) => p.id === prayerPointId);
        return point ? prayerPointToSlides(category.name, point) : [];
      }
      case 'announcement': {
        const ann = announcements.find((a) => a.id === announcementId);
        if (!ann) return [];
        const index = announcements.findIndex((a) => a.id === ann.id);
        return index >= 0 ? [announcementToFeatureSlide(ann, index)] : [];
      }
      case 'sermon': {
        if (!sermon) return [];
        const slides: Slide[] = [];
        if (includeSermonTitle) {
          slides.push(
            createSlide('title', {
              kicker: 'SERMON',
              title: sermon.title,
              body: [sermon.speaker, sermon.date].filter(Boolean).join(' • ') || undefined,
              source: { kind: 'sermon', refId: sermon.id, label: sermon.title },
            }),
          );
        }
        for (const section of sermon.sections) {
          if (!sectionIds.includes(section.id)) continue;
          slides.push(...sermonSectionToSlides(sermon, section));
        }
        return slides;
      }
      case 'testimony': {
        const t = testimonies.find((x) => x.id === testimonyId);
        if (!t) return [];
        return testimonyToFeatureSlides(t);
      }
      case 'speaker': {
        const sp = speakers.find((s) => s.id === speakerId);
        if (!sp) return [];
        return [
          createSlide('title', {
            kicker: 'SPEAKER',
            title: sp.name,
            body: [sp.title, sp.description].filter(Boolean).join('\n') || undefined,
          }),
        ];
      }
      default:
        return [];
    }
  };

  const handleAdd = () => {
    const slides = generate();
    if (slides.length === 0) {
      setError('Choose an item with presentable content first.');
      return;
    }
    onAdd(slides);
  };

  const testimonyLabel = (t: Testimony) =>
    `${t.testifierName} (${t.kind === 'ordinary' ? 'ordinary' : 'documented'})`;

  return (
    <Modal
      open={open}
      title="Add slides from library"
      onClose={onClose}
      size="lg"
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="primary" icon="plus" onClick={handleAdd}>
            Generate & add slides
          </Button>
        </>
      }
    >
      <div className="segmented" role="tablist" aria-label="Library source">
        {(
          [
            ['hymn', 'Hymn'],
            ['bible', 'Bible'],
            ['prayer', 'Prayer'],
            ['announcement', 'Announcement'],
            ['sermon', 'Sermon'],
            ['testimony', 'Testimony'],
            ['speaker', 'Speaker'],
          ] as [LibrarySource, string][]
        ).map(([value, label]) => (
          <button
            key={value}
            type="button"
            role="tab"
            aria-selected={source === value}
            className={`segmented-item${source === value ? ' active' : ''}`}
            onClick={() => setSource(value)}
          >
            {label}
          </button>
        ))}
      </div>

      {error && <Notice tone="error">{error}</Notice>}

      {source === 'hymn' && (
        <div className="col">
          <Field label="Hymn">
            <Select
              value={hymnId}
              onChange={(e) => {
                setHymnId(e.target.value);
                const found = hymns.find((h) => h.id === e.target.value);
                setVerseIndices(found ? found.verses.map((_, i) => i) : []);
              }}
            >
              <option value="">— Choose hymn —</option>
              {hymns.map((h) => (
                <option key={h.id} value={h.id}>
                  {h.title}
                </option>
              ))}
            </Select>
          </Field>
          {hymn && (
            <>
              <div className="col col-gap-sm">
                <span className="field-label">Verses to include</span>
                {hymn.verses.map((verse, i) => (
                  <Checkbox
                    key={i}
                    checked={verseIndices.includes(i)}
                    onChange={(checked) =>
                      setVerseIndices((current) =>
                        checked
                          ? [...current, i].sort((a, b) => a - b)
                          : current.filter((x) => x !== i),
                      )
                    }
                    label={`Verse ${i + 1}: ${verse.split('\n')[0].slice(0, 60)}`}
                  />
                ))}
                {hymn.refrain && (
                  <Checkbox
                    checked={includeRefrain}
                    onChange={setIncludeRefrain}
                    label="Include refrain after each verse"
                  />
                )}
                <Checkbox
                  checked={includeTitle}
                  onChange={setIncludeTitle}
                  label="Include hymn title slide"
                />
              </div>
            </>
          )}
        </div>
      )}

      {source === 'bible' && (
        <div className="col">
          <div className="row-wrap">
            <Field label="Jump to reference" className="grow" style={{ minWidth: 200 }}>
              <Input
                value={jumpRef}
                onChange={(e) => setJumpRef(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') applyJumpReference();
                }}
                placeholder="e.g. John 3:16-18"
              />
            </Field>
            <Button size="sm" onClick={applyJumpReference}>
              Go
            </Button>
          </div>
          <div className="form-grid">
            <Field label="Book">
              <Select
                value={bookId}
                onChange={(e) => {
                  const nextBook = e.target.value;
                  setBookId(nextBook);
                  setChapter(1);
                  setVerseStart(1);
                  setVerseEnd(1);
                }}
              >
                {BIBLE_BOOKS.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Chapter">
              <Select
                value={chapter}
                onChange={(e) => {
                  setChapter(Number(e.target.value));
                  setVerseStart(1);
                  setVerseEnd(1);
                }}
              >
                {Array.from({ length: chapterCount }, (_, i) => i + 1).map((n) => (
                  <option key={n} value={n}>
                    Chapter {n}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="From verse">
              <Select
                value={safeVerseStart}
                onChange={(e) => {
                  const n = Number(e.target.value);
                  setVerseStart(n);
                  if (safeVerseEnd < n) setVerseEnd(n);
                }}
              >
                {verseOptions.map((n) => (
                  <option key={n} value={n}>
                    {n}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="To verse">
              <Select value={safeVerseEnd} onChange={(e) => setVerseEnd(Number(e.target.value))}>
                {verseOptions
                  .filter((n) => n >= safeVerseStart)
                  .map((n) => (
                    <option key={n} value={n}>
                      {n}
                    </option>
                  ))}
              </Select>
            </Field>
          </div>
          {!translation && !pastedText.trim() && (
            <Notice tone="warning">
              No Bible translation is loaded yet. Paste the passage text below, or choose a
              translation in the Bible library.
            </Notice>
          )}
          {translation && (
            <p className="small muted">
              Using <strong>{translation.meta.name}</strong> ({translation.meta.abbreviation}) ·{' '}
              {translation.meta.licence}
            </p>
          )}
          <Field label="Pasted passage text (optional — overrides translation)">
            <Textarea rows={3} value={pastedText} onChange={(e) => setPastedText(e.target.value)} />
          </Field>
          <p className="tiny dim">
            Reference: {formatReference(bookId, chapter, safeVerseStart, safeVerseEnd)}
          </p>
        </div>
      )}

      {source === 'prayer' && (
        <div className="col">
          {prayers.length > 0 ? (
            <Field label="Prayer">
              <Select value={prayerId} onChange={(e) => setPrayerId(e.target.value)}>
                <option value="">— Choose prayer —</option>
                {prayers.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.title || '(untitled prayer)'}
                  </option>
                ))}
              </Select>
            </Field>
          ) : prayerCategories.length > 0 ? (
            <div className="form-grid">
              <Field label="Category">
                <Select
                  value={category?.id ?? ''}
                  onChange={(e) => {
                    setPrayerCategoryId(e.target.value);
                    setPrayerPointId('');
                  }}
                >
                  {prayerCategories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Prayer point">
                <Select value={prayerPointId} onChange={(e) => setPrayerPointId(e.target.value)}>
                  <option value="">— Choose prayer point —</option>
                  {(category?.points ?? []).map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.title || '(untitled point)'}
                    </option>
                  ))}
                </Select>
              </Field>
            </div>
          ) : (
            <p className="small muted">No prayers yet. Create prayers on the Prayers page first.</p>
          )}
        </div>
      )}

      {source === 'announcement' && (
        <Field label="Announcement">
          <Select value={announcementId} onChange={(e) => setAnnouncementId(e.target.value)}>
            <option value="">— Choose announcement —</option>
            {announcements.map((a) => (
              <option key={a.id} value={a.id}>
                {a.title}
              </option>
            ))}
          </Select>
        </Field>
      )}

      {source === 'sermon' && (
        <div className="col">
          <Field label="Sermon">
            <Select
              value={sermonId}
              onChange={(e) => {
                setSermonId(e.target.value);
                const found = sermons.find((s) => s.id === e.target.value);
                setSectionIds(found ? found.sections.map((s) => s.id) : []);
              }}
            >
              <option value="">— Choose sermon —</option>
              {sermons.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.title}
                </option>
              ))}
            </Select>
          </Field>
          {sermon && (
            <div className="col col-gap-sm">
              <span className="field-label">Sections to include</span>
              {sermon.sections.length === 0 && (
                <span className="small muted">This sermon has no sections yet.</span>
              )}
              {sermon.sections.map((section) => (
                <Checkbox
                  key={section.id}
                  checked={sectionIds.includes(section.id)}
                  onChange={(checked) =>
                    setSectionIds((current) =>
                      checked ? [...current, section.id] : current.filter((x) => x !== section.id),
                    )
                  }
                  label={section.heading || '(untitled section)'}
                />
              ))}
              <Checkbox
                checked={includeSermonTitle}
                onChange={setIncludeSermonTitle}
                label="Include sermon title slide"
              />
            </div>
          )}
        </div>
      )}

      {source === 'testimony' && (
        <div className="col">
          <Field label="Testimony">
            <Select value={testimonyId} onChange={(e) => setTestimonyId(e.target.value)}>
              <option value="">— Choose testimony —</option>
              {testimonies.map((t) => (
                <option key={t.id} value={t.id}>
                  {testimonyLabel(t)}
                </option>
              ))}
            </Select>
          </Field>
          <Notice tone="info">
            Ordinary testimonies project only “TESTIMONY” and the testifier’s name. Documented
            testimonies include only the slides you explicitly selected in the Testimonies library —
            private documents are never added automatically.
          </Notice>
        </div>
      )}

      {source === 'speaker' && (
        <Field label="Speaker">
          <Select value={speakerId} onChange={(e) => setSpeakerId(e.target.value)}>
            <option value="">— Choose speaker —</option>
            {speakers.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </Select>
        </Field>
      )}
    </Modal>
  );
}
