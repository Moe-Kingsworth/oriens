import { useEffect, useMemo, useRef, useState } from 'react';
import type { MediaAsset, Testimony, TestimonyKind, TestimonySlide } from '../types';
import { newId } from '../lib/id';
import {
  documentedTestimonyToSlides,
  ordinaryTestimonyToSlides,
  testimonyToSlides,
} from '../lib/slides/generate';
import { acceptForCategory, importMediaFile } from '../lib/mediaLibrary';
import { getMediaUrl, useMediaUrl } from '../lib/media';
import { useAppStore } from '../store/appStore';
import { useLiveStore } from '../store/liveStore';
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
  Segmented,
  Select,
  Textarea,
} from '../components/ui';
import { SlidePreview } from '../components/presentation/SlidePreview';

function DocumentPreview({ mediaId, asset }: { mediaId: string; asset?: MediaAsset }) {
  const url = useMediaUrl(mediaId);
  const [text, setText] = useState<string | null>(null);
  const [loadError, setLoadError] = useState(false);
  const mime = asset?.mime ?? '';
  const isPdf = mime === 'application/pdf' || asset?.name.toLowerCase().endsWith('.pdf');
  const isImage = mime.startsWith('image/');
  const isText = mime.startsWith('text/') || /\.(txt|md|csv)$/i.test(asset?.name ?? '');

  useEffect(() => {
    let cancelled = false;
    setText(null);
    setLoadError(false);
    if (!url || !isText) return;
    fetch(url)
      .then((res) => res.text())
      .then((value) => {
        if (!cancelled) setText(value);
      })
      .catch(() => {
        if (!cancelled) setLoadError(true);
      });
    return () => {
      cancelled = true;
    };
  }, [url, isText]);

  if (!url) return <EmptyState compact icon="file" title="Loading preview…" />;
  if (isPdf) {
    return (
      <iframe
        className="doc-preview-frame"
        src={url}
        title={`Preview of ${asset?.name ?? 'document'}`}
      />
    );
  }
  if (isImage) {
    return (
      <div className="stage-frame" style={{ aspectRatio: '16 / 10' }}>
        <img
          src={url}
          alt={asset?.name ?? 'Document preview'}
          style={{ width: '100%', height: '100%', objectFit: 'contain', background: '#05070c' }}
        />
      </div>
    );
  }
  if (isText) {
    if (loadError) return <Notice tone="error">Could not read the document text.</Notice>;
    if (text === null) return <EmptyState compact icon="file" title="Loading text…" />;
    return <div className="doc-text-preview">{text}</div>;
  }
  return (
    <Notice tone="info">
      In-browser preview isn’t available for this file type. Use the download link to open it in its
      native application.
    </Notice>
  );
}

export function TestimoniesPage() {
  const testimonies = useAppStore((s) => s.data.testimonies);
  const media = useAppStore((s) => s.data.media);
  const activeProgrammeId = useAppStore((s) => s.data.activeProgrammeId);
  const programmes = useAppStore((s) => s.data.programmes);

  const [kindTab, setKindTab] = useState<TestimonyKind>('ordinary');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Testimony | null>(null);
  const [uploading, setUploading] = useState<string | null>(null);
  const [previewDocId, setPreviewDocId] = useState<string | null>(null);
  const [excerptDraft, setExcerptDraft] = useState('');
  const docInputRef = useRef<HTMLInputElement>(null);
  const imgInputRef = useRef<HTMLInputElement>(null);

  const testimoniesOfKind = useMemo(
    () => testimonies.filter((t) => t.kind === kindTab),
    [testimonies, kindTab],
  );

  const selected = testimonies.find((t) => t.id === selectedId) ?? null;

  useEffect(() => {
    if (selected && selected.kind === kindTab) return;
    setSelectedId(testimoniesOfKind[0]?.id ?? null);
    setPreviewDocId(null);
    setExcerptDraft('');
  }, [kindTab, selected, testimoniesOfKind]);

  useEffect(() => {
    if (selected?.kind !== 'documented') return;
    if (previewDocId && selected.documentMediaIds.includes(previewDocId)) return;
    setPreviewDocId(selected.documentMediaIds[0] ?? null);
  }, [selected, previewDocId]);

  const updateSelected = (patch: Partial<Testimony>) => {
    if (!selected) return;
    useAppStore.getState().updateTestimony(selected.id, patch);
  };

  const handleNew = () => {
    const created = useAppStore.getState().addTestimony({
      kind: kindTab,
      testifierName: kindTab === 'ordinary' ? 'Testifier' : 'Testifier',
      details: '',
      slides: kindTab === 'documented' ? [{ id: newId('ts'), kind: 'title', text: '' }] : [],
    });
    setSelectedId(created.id);
    toast(kindTab === 'ordinary' ? 'Ordinary testimony created.' : 'Documented testimony created.');
  };

  const handleUpload = async (
    files: FileList | null,
    category: 'document' | 'image',
    target: 'document' | 'image',
  ) => {
    if (!files || !selected) return;
    const list = Array.from(files);
    if (list.length === 0) return;
    setUploading(target);
    try {
      const addedIds: string[] = [];
      for (const file of list) {
        const result = await importMediaFile(file, category);
        if (result.error) {
          toast(`${file.name}: ${result.error}`, 'error');
          continue;
        }
        if (result.asset) addedIds.push(result.asset.id);
      }
      if (addedIds.length > 0) {
        const current = selected[target === 'document' ? 'documentMediaIds' : 'imageMediaIds'];
        const merged = [...current, ...addedIds.filter((id) => !current.includes(id))];
        updateSelected(
          target === 'document' ? { documentMediaIds: merged } : { imageMediaIds: merged },
        );
        if (target === 'document') setPreviewDocId((id) => id ?? addedIds[0]);
        toast(
          `${addedIds.length} file${addedIds.length === 1 ? '' : 's'} added (private until you choose to project).`,
        );
      }
    } finally {
      setUploading(null);
      if (docInputRef.current) docInputRef.current.value = '';
      if (imgInputRef.current) imgInputRef.current.value = '';
    }
  };

  const addSlide = (slide: Omit<TestimonySlide, 'id'>) => {
    if (!selected) return;
    updateSelected({ slides: [...selected.slides, { ...slide, id: newId('ts') }] });
  };

  const removeSlide = (id: string) => {
    if (!selected) return;
    updateSelected({ slides: selected.slides.filter((s) => s.id !== id) });
  };

  const moveSlide = (index: number, direction: -1 | 1) => {
    if (!selected) return;
    const target = index + direction;
    if (target < 0 || target >= selected.slides.length) return;
    const next = [...selected.slides];
    [next[index], next[target]] = [next[target], next[index]];
    updateSelected({ slides: next });
  };

  const addTextExcerpt = () => {
    if (!excerptDraft.trim()) {
      toast('Type the text you want to project first.', 'error');
      return;
    }
    addSlide({ kind: 'text', text: excerptDraft.trim() });
    setExcerptDraft('');
    toast('Text slide added to projected content.');
  };

  const presentSlides = () => {
    if (!selected) return;
    const slides = testimonyToSlides(selected);
    if (slides.length === 0) {
      toast('Choose what should be projected first.', 'error');
      return;
    }
    useLiveStore.getState().presentSlides(slides, `Testimony — ${selected.testifierName}`);
    toast(`Presenting testimony: ${selected.testifierName}`);
  };

  const addToProgramme = () => {
    if (!selected) return;
    if (!activeProgrammeId || !programmes.some((p) => p.id === activeProgrammeId)) {
      toast('Select an active programme first (Programme page or Dashboard).', 'error');
      return;
    }
    useAppStore.getState().addProgrammeItem(activeProgrammeId, {
      kind: 'testimony',
      title: `${selected.testifierName} — Testimony`,
      refId: selected.id,
    });
    toast('Added to the active service programme.');
  };

  const previewSlides = selected
    ? selected.kind === 'ordinary'
      ? ordinaryTestimonyToSlides(selected)
      : documentedTestimonyToSlides(selected)
    : [];

  const documentedMedia = media.filter((m) => m.mime.startsWith('image/'));

  return (
    <div className="page">
      <PageHeader
        title="Testimonies"
        subtitle="Two separate workflows: ordinary testimonies show only TESTIMONY and the testifier’s name, while documented testimonies project only what you explicitly choose."
        actions={
          <Button variant="primary" icon="plus" onClick={handleNew}>
            New {kindTab} testimony
          </Button>
        }
      />

      <Segmented
        value={kindTab}
        onChange={setKindTab}
        ariaLabel="Testimony workflow"
        options={[
          { value: 'ordinary', label: 'Ordinary testimony' },
          { value: 'documented', label: 'Documented testimony' },
        ]}
      />

      <Notice
        tone={kindTab === 'ordinary' ? 'info' : 'warning'}
        icon={kindTab === 'ordinary' ? 'heart' : 'alert'}
      >
        {kindTab === 'ordinary' ? (
          <>
            <strong>Ordinary testimony:</strong> the public screen shows only the word{' '}
            <strong>TESTIMONY</strong> and the testifier’s name. The testimony details are stored
            for the operator and are never projected.
          </>
        ) : (
          <>
            <strong>Documented testimony:</strong> uploaded documents and images are private
            operator material. Nothing is shown on screen unless you explicitly add it to{' '}
            <strong>Projected content</strong> below.
          </>
        )}
      </Notice>

      <div className="two-pane">
        <div className="col col-gap-lg side-sticky">
          <Card
            title={`${kindTab === 'ordinary' ? 'Ordinary' : 'Documented'} testimonies (${testimoniesOfKind.length})`}
          >
            {testimoniesOfKind.length === 0 ? (
              <EmptyState
                compact
                icon="heart"
                title="None yet"
                message={
                  kindTab === 'ordinary'
                    ? 'Add a testifier’s name and private details for the operator.'
                    : 'Upload testimony documents and images, then choose what to project.'
                }
                action={
                  <Button size="sm" variant="primary" icon="plus" onClick={handleNew}>
                    New testimony
                  </Button>
                }
              />
            ) : (
              <div className="list list-scroll">
                {testimoniesOfKind.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    className={`list-item${t.id === selectedId ? ' active' : ''}`}
                    onClick={() => setSelectedId(t.id)}
                  >
                    <div className="grow">
                      <div className="list-item-title truncate">
                        {t.testifierName || 'Unnamed testifier'}
                      </div>
                      <div className="list-item-sub truncate">
                        {t.kind === 'ordinary'
                          ? 'Shows TESTIMONY + name only'
                          : `${t.documentMediaIds.length} document${t.documentMediaIds.length === 1 ? '' : 's'} · ${t.slides.length} projected slide${t.slides.length === 1 ? '' : 's'}`}
                      </div>
                    </div>
                    <Badge tone={t.kind === 'ordinary' ? 'blue' : 'purple'}>{t.kind}</Badge>
                  </button>
                ))}
              </div>
            )}
          </Card>
        </div>

        {!selected ? (
          <Card>
            <EmptyState
              icon="heart"
              title="Select or add a testimony"
              message={
                kindTab === 'ordinary'
                  ? 'Ordinary testimonies are quick to prepare: enter a name, keep private details for yourself, and project the name card.'
                  : 'Documented testimonies let you attach documents and images, preview them privately, and build a public slide list deliberately.'
              }
              action={
                <Button variant="primary" icon="plus" onClick={handleNew}>
                  New testimony
                </Button>
              }
            />
          </Card>
        ) : (
          <div className="col col-gap-lg">
            <Card
              title={selected.kind === 'ordinary' ? 'Ordinary testimony' : 'Documented testimony'}
              description="Changes save automatically."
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
                <Field label="Testifier’s name" className="span-2">
                  <Input
                    value={selected.testifierName}
                    onChange={(e) => updateSelected({ testifierName: e.target.value })}
                    placeholder="e.g. Sister Grace"
                  />
                </Field>
                <div className="span-2 testimony-private">
                  <Field
                    label="Private details — for operator reference only (never shown on screen)"
                    hint="Keep the full testimony or notes here. This field is never included in any slide."
                  >
                    <Textarea
                      rows={4}
                      value={selected.details}
                      onChange={(e) => updateSelected({ details: e.target.value })}
                      placeholder="Private notes for the operator…"
                    />
                  </Field>
                </div>
              </div>

              <div className="row-wrap" style={{ marginTop: 14 }}>
                <Button
                  variant="primary"
                  icon="play"
                  onClick={presentSlides}
                  disabled={selected.kind === 'documented' && previewSlides.length === 0}
                >
                  Present {selected.kind === 'ordinary' ? 'name card' : 'projected content'}
                </Button>
                <Button icon="calendar" onClick={addToProgramme}>
                  Add to programme
                </Button>
              </div>
            </Card>

            <Card
              title="Public screen preview"
              description={
                selected.kind === 'ordinary'
                  ? 'This is exactly what the audience sees — nothing else from this record is projected.'
                  : `Only the ${previewSlides.length} explicitly chosen slide${previewSlides.length === 1 ? '' : 's'} can be projected.`
              }
            >
              <div className="stage-frame">
                <SlidePreview slide={previewSlides[0] ?? null} />
              </div>
              {selected.kind === 'ordinary' && (
                <div className="row-wrap" style={{ marginTop: 10 }}>
                  <Badge tone="gold">Kicker: TESTIMONY</Badge>
                  <span className="small muted">Name: {selected.testifierName || '—'}</span>
                </div>
              )}
            </Card>

            {selected.kind === 'documented' && (
              <>
                <Card
                  title="Documents (private)"
                  description="Upload testimony documents. They are stored privately and never projected automatically."
                  actions={
                    <>
                      <input
                        ref={docInputRef}
                        type="file"
                        multiple
                        accept={acceptForCategory('document')}
                        style={{ display: 'none' }}
                        aria-label="Upload testimony documents"
                        onChange={(e) => void handleUpload(e.target.files, 'document', 'document')}
                      />
                      <Button
                        size="sm"
                        icon="upload"
                        disabled={uploading !== null}
                        onClick={() => docInputRef.current?.click()}
                      >
                        {uploading === 'document' ? 'Uploading…' : 'Upload documents'}
                      </Button>
                    </>
                  }
                >
                  <div className="col">
                    {selected.documentMediaIds.length === 0 ? (
                      <p className="small muted">No documents uploaded yet.</p>
                    ) : (
                      <div className="row-wrap">
                        {selected.documentMediaIds.map((id) => {
                          const asset = media.find((m) => m.id === id);
                          return (
                            <div
                              key={id}
                              className="row"
                              style={{
                                border: `1px solid ${previewDocId === id ? 'var(--gold)' : 'var(--border)'}`,
                                borderRadius: 9,
                                padding: '4px 6px 4px 10px',
                              }}
                            >
                              <button
                                type="button"
                                className="small"
                                style={{
                                  background: 'none',
                                  border: 'none',
                                  cursor: 'pointer',
                                  color: 'inherit',
                                }}
                                onClick={() => setPreviewDocId(id)}
                              >
                                {asset?.name ?? 'Document'}
                              </button>
                              <IconButton
                                icon="x"
                                label={`Remove ${asset?.name ?? 'document'}`}
                                size={14}
                                onClick={() =>
                                  updateSelected({
                                    documentMediaIds: selected.documentMediaIds.filter(
                                      (x) => x !== id,
                                    ),
                                  })
                                }
                              />
                            </div>
                          );
                        })}
                      </div>
                    )}

                    {previewDocId && selected.documentMediaIds.includes(previewDocId) && (
                      <div>
                        <div className="row-between" style={{ marginBottom: 6 }}>
                          <span className="section-label" style={{ marginBottom: 0 }}>
                            Operator document preview (private)
                          </span>
                          <a
                            className="small"
                            style={{ color: 'var(--gold)' }}
                            href="#document-preview"
                            onClick={(e) => {
                              e.preventDefault();
                              const mediaId = previewDocId;
                              const asset = media.find((m) => m.id === mediaId);
                              void getMediaUrl(mediaId).then((url) => {
                                if (!url) return;
                                const a = document.createElement('a');
                                a.href = url;
                                a.download = asset?.name ?? 'document';
                                a.click();
                              });
                            }}
                          >
                            Download to open
                          </a>
                        </div>
                        <DocumentPreview
                          key={previewDocId}
                          mediaId={previewDocId}
                          asset={media.find((m) => m.id === previewDocId)}
                        />
                        <p className="tiny dim" style={{ marginTop: 6 }}>
                          Private preview for the operator. This document is not shown on the
                          audience output unless you explicitly add text or an image to Projected
                          content.
                        </p>
                      </div>
                    )}
                  </div>
                </Card>

                <Card
                  title="Supporting images (private until chosen)"
                  description="Upload images related to the testimony, then add any you want to project."
                  actions={
                    <>
                      <input
                        ref={imgInputRef}
                        type="file"
                        multiple
                        accept="image/*"
                        style={{ display: 'none' }}
                        aria-label="Upload supporting images"
                        onChange={(e) => void handleUpload(e.target.files, 'image', 'image')}
                      />
                      <Button
                        size="sm"
                        icon="upload"
                        disabled={uploading !== null}
                        onClick={() => imgInputRef.current?.click()}
                      >
                        {uploading === 'image' ? 'Uploading…' : 'Upload images'}
                      </Button>
                    </>
                  }
                >
                  <div className="col">
                    <div className="row-wrap">
                      <Select
                        aria-label="Add supporting image from media library"
                        value=""
                        style={{ maxWidth: 280 }}
                        onChange={(e) => {
                          const id = e.target.value;
                          if (!id) return;
                          if (!selected.imageMediaIds.includes(id)) {
                            updateSelected({ imageMediaIds: [...selected.imageMediaIds, id] });
                          }
                        }}
                      >
                        <option value="">Add from media library…</option>
                        {documentedMedia
                          .filter((m) => !selected.imageMediaIds.includes(m.id))
                          .map((m) => (
                            <option key={m.id} value={m.id}>
                              {m.name}
                            </option>
                          ))}
                      </Select>
                    </div>
                    {selected.imageMediaIds.length === 0 ? (
                      <p className="small muted">No supporting images yet.</p>
                    ) : (
                      <div className="grid-auto">
                        {selected.imageMediaIds.map((id) => {
                          const asset = media.find((m) => m.id === id);
                          return (
                            <div className="media-card" key={id}>
                              <div className="media-thumb">
                                <SlideImageThumb mediaId={id} />
                              </div>
                              <div className="media-info">
                                <span className="media-name">{asset?.name ?? 'Image'}</span>
                                <div className="row">
                                  <Button
                                    size="sm"
                                    icon="plus"
                                    onClick={() => {
                                      addSlide({ kind: 'image', mediaId: id, text: '' });
                                      toast('Image added to projected content.');
                                    }}
                                  >
                                    Project
                                  </Button>
                                  <IconButton
                                    icon="x"
                                    label="Remove supporting image"
                                    onClick={() =>
                                      updateSelected({
                                        imageMediaIds: selected.imageMediaIds.filter(
                                          (x) => x !== id,
                                        ),
                                      })
                                    }
                                  />
                                </div>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </Card>

                <Card
                  title={`Projected content (${selected.slides.length})`}
                  description="Only these items can be shown on the audience screen. Add, reorder or remove them deliberately."
                  actions={
                    <>
                      <Button
                        size="sm"
                        icon="user"
                        onClick={() => addSlide({ kind: 'title', text: '' })}
                      >
                        Add title card
                      </Button>
                    </>
                  }
                >
                  <div className="col">
                    {selected.slides.length === 0 ? (
                      <p className="small muted">
                        Nothing is set to be projected. Add a title card, a text excerpt, or an
                        image.
                      </p>
                    ) : (
                      <div className="col col-gap-sm">
                        {selected.slides.map((slide, index) => (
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
                                ? `TESTIMONY — ${selected.testifierName}`
                                : slide.kind === 'text'
                                  ? slide.text
                                  : (media.find((m) => m.id === slide.mediaId)?.name ?? 'Image')}
                            </span>
                            <IconButton
                              icon="chevronUp"
                              label="Move projected item up"
                              disabled={index === 0}
                              onClick={() => moveSlide(index, -1)}
                            />
                            <IconButton
                              icon="chevronDown"
                              label="Move projected item down"
                              disabled={index === selected.slides.length - 1}
                              onClick={() => moveSlide(index, 1)}
                            />
                            <IconButton
                              icon="trash"
                              label="Remove projected item"
                              variant="danger"
                              onClick={() => removeSlide(slide.id)}
                            />
                          </div>
                        ))}
                      </div>
                    )}

                    <Field
                      label="Add a text excerpt slide"
                      hint="Type only the text you are comfortable showing publicly."
                    >
                      <Textarea
                        rows={2}
                        value={excerptDraft}
                        onChange={(e) => setExcerptDraft(e.target.value)}
                        placeholder="e.g. “God healed me after months of prayer.” — Sister Grace"
                      />
                    </Field>
                    <div>
                      <Button icon="plus" onClick={addTextExcerpt}>
                        Add text slide
                      </Button>
                    </div>
                  </div>
                </Card>
              </>
            )}
          </div>
        )}
      </div>

      <ConfirmDialog
        open={deleteTarget !== null}
        title="Delete testimony?"
        message={`"${deleteTarget?.testifierName ?? ''}" will be removed. Uploaded files remain in the media library.`}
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

function SlideImageThumb({ mediaId }: { mediaId: string }) {
  const url = useMediaUrl(mediaId);
  if (!url) return <span className="dim small">Loading…</span>;
  return <img src={url} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />;
}
