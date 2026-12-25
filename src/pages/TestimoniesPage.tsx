import { useEffect, useMemo, useRef, useState } from 'react';
import type { Testimony } from '../types';
import { newId } from '../lib/id';
import { testimonyToFeatureSlides } from '../lib/slides/features';
import { acceptForCategory, importMediaFile } from '../lib/mediaLibrary';
import { useMediaUrl } from '../lib/media';
import { useAppStore } from '../store/appStore';
import { usePreviewStore } from '../store/previewStore';
import { preparePreview, syncPreviewToChannel } from '../lib/live/previewBridge';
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
  PageHeader,
  SearchInput,
  Select,
  Textarea,
} from '../components/ui';
import { PreviewPanel } from '../components/presentation/PreviewPanel';
import { SlidePreview } from '../components/presentation/SlidePreview';

function TestimonyThumb({ mediaId }: { mediaId: string }) {
  const url = useMediaUrl(mediaId);
  if (!url) return <span className="dim small">Loading…</span>;
  return <img src={url} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />;
}

export function TestimoniesPage() {
  const testimonies = useAppStore((s) => s.data.testimonies);
  const media = useAppStore((s) => s.data.media);
  const activeProgrammeId = useAppStore((s) => s.data.activeProgrammeId);
  const programmes = useAppStore((s) => s.data.programmes);

  const addDocumentedItem = (item: { kind: 'title' | 'text' | 'image'; text: string }) => {
    if (!selected) return;
    updateSelected({ slides: [...selected.slides, { ...item, id: newId('ts') }] });
  };

  const [search, setSearch] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(testimonies[0]?.id ?? null);
  const [selectedSlideIndexes, setSelectedSlideIndexes] = useState<number[]>([]);
  const [deleteTarget, setDeleteTarget] = useState<Testimony | null>(null);
  const [uploading, setUploading] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return testimonies;
    return testimonies.filter((t) =>
      [t.title ?? '', t.testifierName, t.content ?? '', t.scriptureReference ?? '', t.details]
        .join('\n')
        .toLowerCase()
        .includes(q),
    );
  }, [testimonies, search]);

  const selected = testimonies.find((t) => t.id === selectedId) ?? null;
  const selectedIndex = filtered.findIndex((t) => t.id === selectedId);

  const slides = useMemo(() => (selected ? testimonyToFeatureSlides(selected) : []), [selected]);

  useEffect(() => {
    if (selected) return;
    if (filtered.length > 0) setSelectedId(filtered[0].id);
    else setSelectedId(null);
  }, [selected, filtered]);

  useEffect(() => {
    setSelectedSlideIndexes((indexes) => indexes.filter((i) => i < slides.length));
  }, [slides.length]);

  // Keep Preview in sync while the selected testimony is edited inline.
  // Only the testimonies already in the Preview deck are rebuilt; the deck is
  // never expanded to unrelated testimonies, and the active slide is kept.
  useEffect(() => {
    const preview = usePreviewStore.getState();
    if (preview.feature !== 'testimony' || preview.slides.length === 0) return;

    const deckIds: string[] = [];
    for (const slide of preview.slides) {
      const refId = slide.source?.refId;
      if (refId && !deckIds.includes(refId)) deckIds.push(refId);
    }
    if (deckIds.length === 0) return;

    let activeOffsetWithinRef = 0;
    const activeSlide = preview.slides[preview.index];
    const activeRefId = activeSlide?.source?.refId;
    if (activeRefId) {
      for (let i = 0; i < preview.index; i += 1) {
        if (preview.slides[i]?.source?.refId === activeRefId) activeOffsetWithinRef += 1;
      }
    }

    const lists = deckIds.map((id) => {
      const testimony = testimonies.find((t) => t.id === id);
      return testimony ? testimonyToFeatureSlides(testimony) : [];
    });
    const nextSlides = lists.flat();
    if (nextSlides.length === 0) {
      // Every testimony in the deck was removed; clear only the Preview deck.
      usePreviewStore.getState().clearPreview();
      syncPreviewToChannel();
      return;
    }

    if (activeRefId && deckIds.includes(activeRefId)) {
      const refIndex = deckIds.indexOf(activeRefId);
      let base = 0;
      for (let i = 0; i < refIndex; i += 1) base += lists[i].length;
      const maxLocal = Math.max(0, lists[refIndex].length - 1);
      const clampedLocal = Math.min(activeOffsetWithinRef, maxLocal);
      const nextIndex = base + clampedLocal;
      usePreviewStore.getState().updateSlides(nextSlides);
      usePreviewStore.getState().goTo(Math.min(nextIndex, nextSlides.length - 1));
      syncPreviewToChannel();
      return;
    }

    usePreviewStore.getState().updateSlides(nextSlides);
    usePreviewStore.getState().goTo(Math.min(preview.index, nextSlides.length - 1));
    syncPreviewToChannel();
  }, [testimonies]);

  const previewTestimony = (testimony: Testimony, startIndex = 0) => {
    // Selecting an individual testimony previews only that testimony.
    const slides = testimonyToFeatureSlides(testimony);
    if (slides.length === 0) return;
    preparePreview({
      slides,
      title: testimony.title?.trim() || testimony.testifierName || 'Testimony',
      feature: 'testimony',
      index: Math.max(0, Math.min(startIndex, slides.length - 1)),
      sourceId: testimony.id,
    });
  };

  const selectTestimony = (testimony: Testimony) => {
    setSelectedId(testimony.id);
    setSelectedSlideIndexes(testimonyToFeatureSlides(testimony).map((_, i) => i));
    previewTestimony(testimony);
  };

  const sendSelectedToPreview = () => {
    if (!selected) return;
    const all = testimonyToFeatureSlides(selected);
    const indexes = [...selectedSlideIndexes].sort((a, b) => a - b);
    const chosen = indexes.map((i) => all[i]).filter(Boolean);
    const slidesToPreview = chosen.length > 0 ? chosen : all;
    if (slidesToPreview.length === 0) {
      toast('Add testimony content to preview a slide.', 'error');
      return;
    }
    preparePreview({
      slides: slidesToPreview,
      title: selected.title?.trim() || selected.testifierName || 'Testimony',
      feature: 'testimony',
      index: 0,
      sourceId: selected.id,
    });
    toast(
      `Loaded ${slidesToPreview.length} testimony slide${slidesToPreview.length === 1 ? '' : 's'} in Preview.`,
    );
  };

  const previewSlideAt = (index: number) => {
    if (!selected) return;
    previewTestimony(selected, index);
  };

  const updateSelected = (patch: Partial<Testimony>) => {
    if (!selected) return;
    useAppStore.getState().updateTestimony(selected.id, patch);
  };

  const handleNew = () => {
    const created = useAppStore.getState().addTestimony({
      kind: 'ordinary',
      title: 'New Testimony',
      content: '',
      scriptureReference: '',
      testifierName: '',
      details: '',
      slides: [],
      documentMediaIds: [],
      imageMediaIds: [],
    });
    setSelectedId(created.id);
    setSearch('');
    setSelectedSlideIndexes([0]);
    const initialSlides = testimonyToFeatureSlides(created);
    if (initialSlides.length > 0) {
      preparePreview({
        slides: initialSlides,
        title: 'Testimony',
        feature: 'testimony',
        index: 0,
        sourceId: created.id,
      });
    }
    toast('Testimony created. Edit the title, content and optional fields.');
  };

  const handleDuplicate = (testimony: Testimony) => {
    const copy = useAppStore.getState().duplicateTestimony(testimony.id);
    if (copy) {
      setSelectedId(copy.id);
      toast('Testimony duplicated.');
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

  const addToProgramme = (testimony: Testimony | null = selected) => {
    if (!testimony) return;
    if (!activeProgrammeId || !programmes.some((p) => p.id === activeProgrammeId)) {
      toast('Select an active programme first (Programme page or Dashboard).', 'error');
      return;
    }
    const label = testimony.title?.trim() || testimony.testifierName || 'Testimony';
    useAppStore.getState().addProgrammeItem(activeProgrammeId, {
      kind: 'testimony',
      title: `${label} — Testimony`,
      refId: testimony.id,
    });
    toast('Added to the active service programme.');
  };

  const imageAssets = media.filter((m) => m.mime.startsWith('image/'));

  return (
    <div className="page">
      <PageHeader
        title="Testimony"
        subtitle="Prepare testimonies as readable fullscreen slides. Select slides to prepare them in Preview and publish them to OBS Studio Preview."
        actions={
          <>
            <Button icon="play" disabled={!selected} onClick={sendSelectedToPreview}>
              Send to Preview
            </Button>
            <Button variant="primary" icon="plus" onClick={handleNew}>
              New testimony
            </Button>
          </>
        }
      />

      <div className="production-grid">
        <Card title={`Testimonies (${filtered.length})`} className="production-list-card">
          <div className="col">
            <SearchInput
              value={search}
              onChange={setSearch}
              placeholder="Search testimonies…"
              ariaLabel="Search testimonies"
            />
            {filtered.length === 0 ? (
              <EmptyState
                compact
                icon="heart"
                title={testimonies.length === 0 ? 'No testimonies yet' : 'No matching testimonies'}
                message={
                  testimonies.length === 0
                    ? 'Create a testimony with a title, content and optional testifier name, scripture and image.'
                    : 'Change the search above.'
                }
                action={
                  testimonies.length === 0 ? (
                    <Button variant="primary" icon="plus" onClick={handleNew}>
                      New testimony
                    </Button>
                  ) : undefined
                }
              />
            ) : (
              <div className="list list-scroll">
                {filtered.map((t, index) => (
                  <div
                    key={t.id}
                    className={`list-item production-list-item${t.id === selectedId ? ' active' : ''}`}
                  >
                    <button
                      type="button"
                      className="production-item-main"
                      onClick={() => selectTestimony(t)}
                    >
                      <span className="production-item-index mono">
                        {String(index + 1).padStart(2, '0')}
                      </span>
                      <span className="grow">
                        <span className="list-item-title truncate">
                          {t.title?.trim() || t.testifierName || '(untitled testimony)'}
                        </span>
                        <span className="list-item-sub clamp-2">
                          {t.content?.trim() || 'No testimony content yet'}
                        </span>
                        <span className="row-wrap" style={{ marginTop: 4 }}>
                          {t.testifierName && <Badge tone="gold">{t.testifierName}</Badge>}
                          {t.scriptureReference && (
                            <Badge tone="blue">{t.scriptureReference}</Badge>
                          )}
                          {t.imageMediaId && <Badge icon="image">Image</Badge>}
                        </span>
                      </span>
                    </button>
                    <div className="production-item-actions">
                      <IconButton
                        icon="copy"
                        label={`Duplicate ${t.title?.trim() || t.testifierName || 'testimony'}`}
                        variant="secondary"
                        onClick={() => handleDuplicate(t)}
                      />
                      <IconButton
                        icon="chevronUp"
                        label={`Move ${t.title?.trim() || t.testifierName || 'testimony'} up`}
                        variant="secondary"
                        disabled={index === 0}
                        onClick={() => useAppStore.getState().moveTestimony(t.id, -1)}
                      />
                      <IconButton
                        icon="chevronDown"
                        label={`Move ${t.title?.trim() || t.testifierName || 'testimony'} down`}
                        variant="secondary"
                        disabled={index === filtered.length - 1}
                        onClick={() => useAppStore.getState().moveTestimony(t.id, 1)}
                      />
                      <IconButton
                        icon="calendar"
                        label={`Add ${t.title?.trim() || t.testifierName || 'testimony'} to programme`}
                        variant="secondary"
                        onClick={() => addToProgramme(t)}
                      />
                      <IconButton
                        icon="trash"
                        label={`Delete ${t.title?.trim() || t.testifierName || 'testimony'}`}
                        variant="danger"
                        onClick={() => setDeleteTarget(t)}
                      />
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </Card>

        <div className="col col-gap-lg">
          <PreviewPanel feature="testimony" title="Testimony Preview" />

          {selected ? (
            <>
              <Card
                title="Testimony details"
                description="Changes save automatically and update Preview instantly. Optional fields can be left empty."
                actions={
                  <>
                    <Button size="sm" icon="calendar" onClick={() => addToProgramme(selected)}>
                      Add to programme
                    </Button>
                    <Button size="sm" icon="copy" onClick={() => handleDuplicate(selected)}>
                      Duplicate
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
                  <Field label="Testimony title" className="span-2">
                    <Input
                      value={selected.title ?? ''}
                      onChange={(e) => updateSelected({ title: e.target.value })}
                      placeholder="e.g. Healed by His grace"
                    />
                  </Field>
                  <Field label="Testifier’s name (optional)">
                    <Input
                      value={selected.testifierName}
                      onChange={(e) => updateSelected({ testifierName: e.target.value })}
                      placeholder="e.g. Sister Grace"
                    />
                  </Field>
                  <Field label="Scripture reference (optional)">
                    <Input
                      value={selected.scriptureReference ?? ''}
                      onChange={(e) => updateSelected({ scriptureReference: e.target.value })}
                      placeholder="e.g. Psalm 103:2-3"
                    />
                  </Field>
                  <Field label="Testimony content" className="span-2">
                    <Textarea
                      rows={5}
                      value={selected.content ?? ''}
                      onChange={(e) => updateSelected({ content: e.target.value })}
                      placeholder="Write the testimony to display on screen…"
                    />
                  </Field>
                  <Field label="Image (optional)">
                    <Select
                      value={selected.imageMediaId ?? ''}
                      onChange={(e) =>
                        updateSelected({ imageMediaId: e.target.value || undefined })
                      }
                    >
                      <option value="">— No image —</option>
                      {imageAssets.map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.name}
                        </option>
                      ))}
                    </Select>
                  </Field>
                  <div className="row-wrap" style={{ alignItems: 'flex-end' }}>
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
                      accept={acceptForCategory('image')}
                      style={{ display: 'none' }}
                      aria-label="Upload testimony image"
                      onChange={(e) => void handleImageUpload(e.target.files?.[0])}
                    />
                    {selected.imageMediaId && (
                      <>
                        <div className="ann-linked-image">
                          <TestimonyThumb mediaId={selected.imageMediaId} />
                        </div>
                        <Button
                          icon="x"
                          onClick={() => updateSelected({ imageMediaId: undefined })}
                        >
                          Remove image
                        </Button>
                      </>
                    )}
                  </div>
                  <Field
                    label="Private operator notes (never shown on screen)"
                    className="span-2"
                    hint="For your reference only — this text is never included in any slide."
                  >
                    <Textarea
                      rows={2}
                      value={selected.details}
                      onChange={(e) => updateSelected({ details: e.target.value })}
                      placeholder="Private notes for the operator…"
                    />
                  </Field>
                </div>
              </Card>

              <Card
                title="Testimony slide previews"
                description="Select individual slides to preview, or press Preview on a slide. The outlined slide number updates automatically."
                actions={
                  <>
                    <Button
                      size="sm"
                      icon="play"
                      onClick={() => previewTestimony(selected, 0)}
                      disabled={slides.length === 0}
                    >
                      Preview all
                    </Button>
                    <Button
                      size="sm"
                      variant="primary"
                      icon="play"
                      onClick={sendSelectedToPreview}
                      disabled={selectedSlideIndexes.length === 0}
                    >
                      Send{' '}
                      {selectedSlideIndexes.length === slides.length
                        ? 'all'
                        : `${selectedSlideIndexes.length} selected`}{' '}
                      to Preview
                    </Button>
                    <Button
                      size="sm"
                      icon="check"
                      onClick={() => setSelectedSlideIndexes(slides.map((_, i) => i))}
                    >
                      Select all
                    </Button>
                  </>
                }
              >
                {slides.length === 0 ? (
                  <EmptyState compact icon="heart" title="No testimony slides yet" />
                ) : (
                  <div className="slide-preview-grid">
                    {slides.map((slide, index) => {
                      const checked = selectedSlideIndexes.includes(index);
                      return (
                        <div
                          key={`${selected.id}-${index}`}
                          className={`slide-preview-card-wrap${checked ? ' active' : ''}`}
                        >
                          <label className="slide-preview-check">
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={(e) =>
                                setSelectedSlideIndexes((indexes) =>
                                  e.target.checked
                                    ? [...indexes, index]
                                    : indexes.filter((i) => i !== index),
                                )
                              }
                            />
                            <span className="mono">{String(index + 1).padStart(2, '0')}</span>
                            <span className="truncate">
                              {slide.title || slide.kicker || `Slide ${index + 1}`}
                            </span>
                          </label>
                          <button
                            type="button"
                            className="slide-preview-card"
                            onClick={() => previewSlideAt(index)}
                            aria-label={`Preview testimony slide ${index + 1}`}
                          >
                            <span className="stage-frame slide-preview-thumb">
                              <SlidePreview slide={slide} />
                            </span>
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}
                {selectedIndex >= 0 && (
                  <p className="tiny dim" style={{ marginTop: 8 }}>
                    Testimony {selectedIndex + 1} of {filtered.length} in the current list. Older
                    documented testimonies keep their explicitly chosen projected content.
                  </p>
                )}
              </Card>

              {selected.kind === 'documented' && (
                <Card
                  title="Legacy documented projected content"
                  description="For older documented testimonies: uploads stay private. Only the slides listed below are projected."
                >
                  <div className="col">
                    {selected.slides.length === 0 ? (
                      <p className="small muted">Nothing is set to be projected.</p>
                    ) : (
                      <div className="col col-gap-sm">
                        {selected.slides.map((slide) => (
                          <div className="projected-list-item" key={slide.id}>
                            <Badge
                              tone={
                                slide.kind === 'title'
                                  ? 'gold'
                                  : slide.kind === 'image'
                                    ? 'blue'
                                    : 'neutral'
                              }
                            >
                              {slide.kind}
                            </Badge>
                            <span className="grow truncate">
                              {slide.kind === 'title'
                                ? `TESTIMONY — ${selected.title || selected.testifierName}`
                                : slide.kind === 'text'
                                  ? slide.text
                                  : (media.find((m) => m.id === slide.mediaId)?.name ?? 'Image')}
                            </span>
                            <IconButton
                              icon="trash"
                              label="Remove projected item"
                              variant="danger"
                              onClick={() =>
                                updateSelected({
                                  slides: selected.slides.filter((s) => s.id !== slide.id),
                                })
                              }
                            />
                          </div>
                        ))}
                      </div>
                    )}
                    <div>
                      <Button
                        size="sm"
                        icon="plus"
                        onClick={() => addDocumentedItem({ kind: 'title', text: '' })}
                      >
                        Add title card
                      </Button>
                    </div>
                  </div>
                </Card>
              )}
            </>
          ) : (
            <Card>
              <EmptyState
                icon="heart"
                title="Select or add a testimony"
                message="Create a testimony with a title, content and optional details, then preview its slides."
                action={
                  <Button variant="primary" icon="plus" onClick={handleNew}>
                    New testimony
                  </Button>
                }
              />
            </Card>
          )}
        </div>
      </div>

      <ConfirmDialog
        open={deleteTarget !== null}
        title="Delete testimony?"
        message={`"${deleteTarget?.title || deleteTarget?.testifierName || ''}" will be removed. Uploaded files remain in the media library.`}
        confirmLabel="Delete testimony"
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => {
          if (deleteTarget) {
            useAppStore.getState().deleteTestimony(deleteTarget.id);
            if (selectedId === deleteTarget.id) setSelectedId(null);
            toast('Testimony deleted.');
          }
          setDeleteTarget(null);
        }}
      />
    </div>
  );
}
