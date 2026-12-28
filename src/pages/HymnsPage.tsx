import { useEffect, useMemo, useRef, useState } from 'react';
import type { Hymn } from '../types';
import { hymnToFeatureSlides } from '../lib/slides/features';
import { buildImportedRecord, type HymnImportDraft } from '../lib/import/contentImport';
import { ImportDialog } from '../components/import/ImportDialog';
import {
  exportHymnCollection,
  parseHymnCollection,
  downloadTextFile,
  readFileAsText,
} from '../lib/importExport';
import { useAppStore } from '../store/appStore';
import { usePreviewStore } from '../store/previewStore';
import { preparePreview, syncPreviewOutput } from '../lib/live/previewBridge';
import { toast } from '../store/uiStore';
import { navigate } from '../lib/router';
import {
  Button,
  Card,
  ConfirmDialog,
  EmptyState,
  Field,
  IconButton,
  Input,
  Modal,
  PageHeader,
  SearchInput,
  Select,
  Textarea,
} from '../components/ui';
import { useWorkspaceQuickActions } from '../components/layout/QuickActionsContext';
import { PreviewQuickActions } from '../components/presentation/PreviewQuickActions';

function slideLabel(hymn: Hymn, index: number): string {
  const slide = hymnToFeatureSlides(hymn)[index];
  if (!slide) return `Slide ${index + 1}`;
  if (slide.hymn?.frame === 'title') return 'Title';
  if (slide.hymn?.frame === 'refrain') return 'Refrain';
  return slide.footer || `Verse ${slide.hymn?.verseNumber ?? index}`;
}

export function HymnsPage() {
  const hymns = useAppStore((s) => s.data.hymns);
  const [search, setSearch] = useState('');
  const [collectionFilter, setCollectionFilter] = useState('all');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [selectedSlideIndexes, setSelectedSlideIndexes] = useState<number[]>([]);
  const [setIds, setSetIds] = useState<string[]>([]);
  const [deleteTarget, setDeleteTarget] = useState<Hymn | null>(null);
  const [editorOpen, setEditorOpen] = useState(false);
  const [importError, setImportError] = useState<string | null>(null);
  const [docImportOpen, setDocImportOpen] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const searchWrapRef = useRef<HTMLDivElement>(null);

  const collections = useMemo(
    () => Array.from(new Set(hymns.map((h) => h.collection.trim()).filter(Boolean))).sort(),
    [hymns],
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return hymns.filter((h) => {
      if (collectionFilter !== 'all' && (h.collection || 'Uncategorised') !== collectionFilter)
        return false;
      if (!q) return true;
      const haystack = [
        h.title,
        h.author,
        h.composer,
        h.refrain,
        ...h.verses,
        ...h.tags,
        h.collection,
      ]
        .join('\n')
        .toLowerCase();
      return q.split(/\s+/).every((word) => haystack.includes(word));
    });
  }, [hymns, search, collectionFilter]);

  const selected = hymns.find((h) => h.id === selectedId) ?? null;
  const hymnNumber = selected ? hymns.findIndex((h) => h.id === selected.id) : -1;

  const slidesForSelected = useMemo(
    () =>
      selected
        ? hymnToFeatureSlides(selected, {
            hymnNumber: hymnNumber >= 0 ? hymnNumber + 1 : undefined,
          })
        : [],
    [selected, hymnNumber],
  );

  useEffect(() => {
    setSelectedSlideIndexes((indexes) => indexes.filter((i) => i < slidesForSelected.length));
  }, [slidesForSelected.length]);

  // The hymn search field is the first interaction when the feature opens.
  useEffect(() => {
    const input = searchWrapRef.current?.querySelector('input');
    if (input) input.focus();
  }, []);

  // Editing hymn content refreshes the prepared deck while keeping the active
  // slide. While projection mode is active, updates the audience output automatically.
  useEffect(() => {
    const preview = usePreviewStore.getState();
    if (preview.feature !== 'hymns' || preview.slides.length === 0) return;
    const refId = preview.slides[0]?.source?.refId;
    if (!refId || preview.presentationKey !== `hymn:${refId}`) return;
    const hymn = hymns.find((h) => h.id === refId);
    if (!hymn) return;
    const slides = buildSlides(hymn);
    if (slides.length === 0) return;
    preparePreview({
      slides,
      title: hymn.title,
      feature: 'hymns',
      format: preview.format,
      index: Math.min(preview.index, slides.length - 1),
      sourceId: `hymn:${refId}`,
      presentationKey: `hymn:${refId}`,
      deck: slides,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hymns]);

  const buildSlides = (hymn: Hymn) => {
    const number = hymns.findIndex((h) => h.id === hymn.id);
    return hymnToFeatureSlides(hymn, { hymnNumber: number >= 0 ? number + 1 : undefined });
  };

  const selectHymn = (hymn: Hymn) => {
    setSelectedId(hymn.id);
    const slides = buildSlides(hymn);
    setSelectedSlideIndexes(slides.map((_, i) => i));
    if (slides.length > 0) {
      const key = `hymn:${hymn.id}`;
      preparePreview({
        slides,
        title: hymn.title,
        feature: 'hymns',
        index: 0,
        sourceId: key,
        presentationKey: key,
        deck: slides,
      });
    }
  };

  const sendSelectedToPreview = () => {
    if (!selected) return;
    const indexes = [...selectedSlideIndexes].sort((a, b) => a - b);
    if (indexes.length === 0) {
      toast('Select at least one hymn slide to preview.', 'error');
      return;
    }
    const slides = indexes.map((i) => slidesForSelected[i]).filter(Boolean);
    const key = `hymn:${selected.id}`;
    preparePreview({
      slides,
      title: selected.title,
      feature: 'hymns',
      index: 0,
      sourceId: key,
      presentationKey: key,
      deck: slides,
    });
    toast(
      `Prepared ${slides.length} selected slide${slides.length === 1 ? '' : 's'} in internal preview.`,
    );
  };

  const previewAll = (startIndex = 0) => {
    if (!selected || slidesForSelected.length === 0) return;
    const key = `hymn:${selected.id}`;
    preparePreview({
      slides: slidesForSelected,
      title: selected.title,
      feature: 'hymns',
      index: startIndex,
      sourceId: key,
      presentationKey: key,
      deck: slidesForSelected,
    });
  };

  const previewSlideAt = (index: number) => {
    if (!selected || !slidesForSelected[index]) return;
    const key = `hymn:${selected.id}`;
    preparePreview({
      slides: slidesForSelected,
      title: selected.title,
      feature: 'hymns',
      index,
      sourceId: key,
      presentationKey: key,
      deck: slidesForSelected,
    });
  };

  const openNewHymn = () => {
    const created = useAppStore.getState().addHymn({
      title: 'New Hymn',
      verses: [''],
      collection: collectionFilter !== 'all' ? collectionFilter : '',
    });
    setSelectedId(created.id);
    setSearch('');
    setCollectionFilter('all');
    setSelectedSlideIndexes([0]);
    setEditorOpen(true);
    toast('New hymn created. Edit the details.');
  };

  const handleImport = async (file: File | undefined) => {
    if (!file) return;
    setImportError(null);
    try {
      const text = await readFileAsText(file);
      const { hymns: imported, skipped } = parseHymnCollection(text);
      for (const hymn of imported) {
        useAppStore.getState().addHymn({
          title: hymn.title,
          author: hymn.author,
          composer: hymn.composer,
          verses: hymn.verses,
          refrain: hymn.refrain,
          tags: hymn.tags,
          collection: hymn.collection || 'Imported',
        });
      }
      toast(
        `Imported ${imported.length} hymn${imported.length === 1 ? '' : 's'}${skipped ? ` · ${skipped} skipped` : ''}.`,
        'success',
      );
      if (imported[0]) setSelectedId(imported[0].id);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Could not import the hymn collection.';
      setImportError(message);
      toast(message, 'error');
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleExport = () => {
    if (filtered.length === 0) {
      toast('There are no hymns to export.', 'error');
      return;
    }
    const json = exportHymnCollection(filtered);
    downloadTextFile('oriens-hymns.json', json);
    toast(`Exported ${filtered.length} hymn${filtered.length === 1 ? '' : 's'}.`);
  };

  const setHymns = useMemo(() => hymns.filter((h) => setIds.includes(h.id)), [hymns, setIds]);

  const setSlides = useMemo(
    () =>
      setHymns.flatMap((hymn) => {
        const number = hymns.findIndex((h) => h.id === hymn.id);
        return hymnToFeatureSlides(hymn, { hymnNumber: number >= 0 ? number + 1 : undefined });
      }),
    [setHymns, hymns],
  );

  const previewSet = () => {
    if (setSlides.length === 0) {
      toast('Add hymns to the worship set first.', 'error');
      return;
    }
    preparePreview({
      slides: setSlides,
      title: 'Worship / Choir Set',
      feature: 'hymns',
      index: 0,
    });
  };

  const saveSetAsPresentation = () => {
    if (setSlides.length === 0) {
      toast('Select hymns for the worship set first.', 'error');
      return;
    }
    const created = useAppStore.getState().addPresentation({
      title: `Worship / Choir Ministration — ${new Date().toLocaleDateString()}`,
      description: 'Generated from a hymn selection (worship / choir set).',
      slides: setSlides,
    });
    toast('Presentation created.', 'success');
    navigate(`/presentations/${created.id}`);
  };

  const toggleSet = (id: string) => {
    setSetIds((ids) => (ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id]));
  };

  const updateSelected = (patch: Partial<Hymn>) => {
    if (!selected) return;
    useAppStore.getState().updateHymn(selected.id, patch);
  };

  const updateVerse = (index: number, value: string) => {
    if (!selected) return;
    const verses = [...selected.verses];
    verses[index] = value;
    updateSelected({ verses });
  };

  const moveVerse = (index: number, direction: -1 | 1) => {
    if (!selected) return;
    const target = index + direction;
    if (target < 0 || target >= selected.verses.length) return;
    const verses = [...selected.verses];
    const [moved] = verses.splice(index, 1);
    verses.splice(target, 0, moved);
    updateSelected({ verses });
  };

  const previewState = usePreviewStore();
  useWorkspaceQuickActions(
    <div className="col" style={{ gap: 10 }}>
      {selected && slidesForSelected.length > 0 && (
        <div className="qa-section">
          <div className="qa-section-title">Sections</div>
          <div className="qa-info">
            {selected.title} · {slidesForSelected.length} sections
          </div>
          <div className="qa-actions">
            {slidesForSelected.map((slide, index) => (
              <Button
                key={`${selected.id}-qa-${index}-${slide.hymn?.frame ?? 's'}`}
                size="sm"
                variant={
                  previewState.presentationKey === `hymn:${selected.id}` &&
                  previewState.index === index
                    ? 'primary'
                    : 'secondary'
                }
                onClick={() => previewSlideAt(index)}
              >
                {slideLabel(selected, index)}
              </Button>
            ))}
          </div>
        </div>
      )}
      <PreviewQuickActions feature="hymns" showFormat showNavigation />
    </div>,
  );

  return (
    <div className="page">
      <PageHeader
        title="Hymns"
        subtitle="Search for a hymn, then present it verse by verse in the reference order: title, verse 1, refrain, remaining verses."
        actions={
          <>
            <Button variant="primary" icon="plus" onClick={openNewHymn}>
              New hymn
            </Button>
            <Button icon="upload" onClick={() => fileInputRef.current?.click()}>
              Import JSON
            </Button>
            <Button icon="upload" onClick={() => setDocImportOpen(true)}>
              Import (.docx / .txt)
            </Button>
            <Button icon="download" onClick={handleExport}>
              Export ({filtered.length})
            </Button>
            <input
              ref={fileInputRef}
              type="file"
              accept=".json,application/json"
              style={{ display: 'none' }}
              aria-label="Import hymn collection"
              onChange={(e) => void handleImport(e.target.files?.[0])}
            />
          </>
        }
      />

      {importError && <p className="notice notice-error">{importError}</p>}

      <div className="production-grid">
        <div className="col col-gap-lg">
          <Card title="Find a hymn" className="hymn-search-card">
            <div ref={searchWrapRef} className="col">
              <SearchInput
                value={search}
                onChange={setSearch}
                placeholder="Search hymns by title, words or author…"
                ariaLabel="Search hymns"
              />
              {collections.length > 1 && (
                <Select
                  aria-label="Filter hymns by collection"
                  value={collectionFilter}
                  onChange={(e) => setCollectionFilter(e.target.value)}
                >
                  <option value="all">All collections</option>
                  {collections.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </Select>
              )}
              {filtered.length === 0 ? (
                <EmptyState
                  compact
                  icon="music"
                  title="No matching hymns"
                  message="Try another title, lyric or author."
                />
              ) : (
                <div className="list list-scroll hymn-results">
                  {filtered.map((hymn) => {
                    const number = hymns.findIndex((h) => h.id === hymn.id) + 1;
                    return (
                      <div
                        key={hymn.id}
                        className={`list-item production-list-item${hymn.id === selectedId ? ' active' : ''}`}
                      >
                        <button
                          type="button"
                          className="production-item-main hymn-result-main"
                          onClick={() => selectHymn(hymn)}
                        >
                          <span className="hymn-result-number">
                            {String(number).padStart(2, '0')}
                          </span>
                          <span className="grow">
                            <span className="list-item-title truncate">{hymn.title}</span>
                            <span className="list-item-sub truncate">
                              {hymn.author || 'Author unknown'}
                              {hymn.collection ? ` · ${hymn.collection}` : ''}
                            </span>
                          </span>
                        </button>
                        <div className="production-item-actions">
                          <IconButton
                            icon={setIds.includes(hymn.id) ? 'check' : 'plus'}
                            label={
                              setIds.includes(hymn.id)
                                ? `Remove ${hymn.title} from choir set`
                                : `Add ${hymn.title} to choir set`
                            }
                            variant="secondary"
                            onClick={() => toggleSet(hymn.id)}
                          />
                          <IconButton
                            icon="edit"
                            label={`Edit ${hymn.title}`}
                            variant="secondary"
                            onClick={() => {
                              setSelectedId(hymn.id);
                              setEditorOpen(true);
                            }}
                          />
                          <IconButton
                            icon="trash"
                            label={`Delete ${hymn.title}`}
                            variant="danger"
                            onClick={() => setDeleteTarget(hymn)}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </Card>

          <details className="production-more card-like">
            <summary>Worship / Choir set ({setHymns.length})</summary>
            <div className="col" style={{ marginTop: 10 }}>
              {setHymns.length === 0 ? (
                <p className="small muted">Use the + button on a hymn to add it to the set.</p>
              ) : (
                <div className="col col-gap-sm">
                  {setHymns.map((hymn) => (
                    <div key={hymn.id} className="row-between">
                      <span className="truncate small">{hymn.title}</span>
                      <IconButton
                        icon="x"
                        label={`Remove ${hymn.title} from choir set`}
                        variant="secondary"
                        onClick={() => toggleSet(hymn.id)}
                      />
                    </div>
                  ))}
                </div>
              )}
              <div className="toolbar">
                <Button
                  size="sm"
                  icon="play"
                  disabled={setSlides.length === 0}
                  onClick={previewSet}
                >
                  Preview set
                </Button>
                <Button
                  size="sm"
                  icon="download"
                  disabled={setSlides.length === 0}
                  onClick={saveSetAsPresentation}
                >
                  Save as presentation
                </Button>
              </div>
            </div>
          </details>
        </div>

        <div className="col col-gap-lg">
          {selected ? (
            <>
              <Card
                title={selected.title}
                description={
                  [
                    selected.author && `Words: ${selected.author}`,
                    selected.composer && `Music: ${selected.composer}`,
                  ]
                    .filter(Boolean)
                    .join(' · ') || 'Select slides below and send them to Preview.'
                }
                actions={
                  <>
                    <Button size="sm" icon="edit" onClick={() => setEditorOpen(true)}>
                      Edit hymn
                    </Button>
                    <Button
                      size="sm"
                      icon={setIds.includes(selected.id) ? 'check' : 'plus'}
                      variant={setIds.includes(selected.id) ? 'primary' : 'secondary'}
                      onClick={() => toggleSet(selected.id)}
                    >
                      {setIds.includes(selected.id) ? 'In choir set' : 'Add to choir set'}
                    </Button>
                  </>
                }
              >
                <div className="row-between" style={{ marginBottom: 8 }}>
                  <span className="field-label">
                    Slides ({selectedSlideIndexes.length}/{slidesForSelected.length})
                  </span>
                  <div className="row">
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => setSelectedSlideIndexes(slidesForSelected.map((_, i) => i))}
                    >
                      All
                    </Button>
                    <Button size="sm" variant="ghost" onClick={() => setSelectedSlideIndexes([])}>
                      None
                    </Button>
                    <Button
                      size="sm"
                      variant="primary"
                      icon="play"
                      onClick={sendSelectedToPreview}
                      disabled={selectedSlideIndexes.length === 0}
                    >
                      Send{' '}
                      {selectedSlideIndexes.length === slidesForSelected.length
                        ? 'all'
                        : `${selectedSlideIndexes.length} selected`}{' '}
                      to Preview
                    </Button>
                  </div>
                </div>
                <div className="slide-checklist">
                  {slidesForSelected.map((slide, index) => {
                    const checked = selectedSlideIndexes.includes(index);
                    return (
                      <div
                        key={`${selected.id}-${index}-${slide.hymn?.frame ?? 's'}`}
                        className={`slide-preview-check slide-checklist-row${checked ? ' checked' : ''}`}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          aria-label={`Include ${slideLabel(selected, index)}`}
                          onChange={(e) =>
                            setSelectedSlideIndexes((indexes) =>
                              e.target.checked
                                ? [...indexes, index].sort((a, b) => a - b)
                                : indexes.filter((i) => i !== index),
                            )
                          }
                        />
                        <button
                          type="button"
                          className="slide-checklist-select"
                          onClick={() => previewSlideAt(index)}
                        >
                          <span className="mono">{String(index + 1).padStart(2, '0')}</span>
                          <span className="truncate">{slideLabel(selected, index)}</span>
                        </button>
                      </div>
                    );
                  })}
                </div>
                <p className="tiny dim" style={{ marginTop: 8 }}>
                  Order: Title → Verse 1 → Refrain → remaining verses. Selecting a slide prepares it
                  in Preview; use ← → in Preview to move verse by verse.
                </p>
              </Card>
            </>
          ) : (
            <Card>
              <EmptyState
                icon="music"
                title="Select a hymn"
                message="Search or choose a hymn on the left to see its slides as individual previews."
              />
            </Card>
          )}
        </div>
      </div>

      <Modal
        open={editorOpen && Boolean(selected)}
        title={selected ? `Edit hymn — ${selected.title}` : 'Edit hymn'}
        onClose={() => {
          setEditorOpen(false);
          if (selected) previewAll(0);
        }}
        size="lg"
        footer={
          <Button
            variant="primary"
            icon="check"
            onClick={() => {
              setEditorOpen(false);
              if (selected) previewAll(0);
            }}
          >
            Done
          </Button>
        }
      >
        {selected && (
          <div className="col col-gap-lg">
            <div className="form-grid">
              <Field label="Title" className="span-2">
                <Input
                  value={selected.title}
                  onChange={(e) => updateSelected({ title: e.target.value })}
                />
              </Field>
              <Field label="Author / words">
                <Input
                  value={selected.author}
                  onChange={(e) => updateSelected({ author: e.target.value })}
                />
              </Field>
              <Field label="Composer / tune">
                <Input
                  value={selected.composer}
                  onChange={(e) => updateSelected({ composer: e.target.value })}
                />
              </Field>
              <Field label="Collection">
                <Input
                  value={selected.collection}
                  onChange={(e) => updateSelected({ collection: e.target.value })}
                />
              </Field>
              <Field label="Tags (comma separated)">
                <Input
                  value={selected.tags.join(', ')}
                  onChange={(e) =>
                    updateSelected({
                      tags: e.target.value
                        .split(',')
                        .map((t) => t.trim())
                        .filter(Boolean),
                    })
                  }
                />
              </Field>
            </div>

            {Array.isArray(selected.sections) && selected.sections.length > 0 && (
              <div>
                <div className="row-between" style={{ marginBottom: 8 }}>
                  <span className="section-label" style={{ marginBottom: 0 }}>
                    Lyric sections ({selected.sections.length})
                  </span>
                  <Button
                    size="sm"
                    icon="plus"
                    onClick={() =>
                      updateSelected({
                        sections: [
                          ...(selected.sections ?? []),
                          {
                            id: `sec_${Date.now()}`,
                            label: `Verse ${(selected.sections ?? []).length + 1}`,
                            text: '',
                          },
                        ],
                      })
                    }
                  >
                    Add section
                  </Button>
                </div>
                <div className="col col-gap-sm">
                  {(selected.sections ?? []).map((section, index) => (
                    <div key={section.id} className="row-start">
                      <Input
                        value={section.label}
                        aria-label={`Section ${index + 1} label`}
                        style={{ maxWidth: 130 }}
                        onChange={(e) =>
                          updateSelected({
                            sections: (selected.sections ?? []).map((item) =>
                              item.id === section.id ? { ...item, label: e.target.value } : item,
                            ),
                          })
                        }
                      />
                      <Textarea
                        rows={3}
                        value={section.text}
                        aria-label={`Section ${index + 1} lyrics`}
                        onChange={(e) =>
                          updateSelected({
                            sections: (selected.sections ?? []).map((item) =>
                              item.id === section.id ? { ...item, text: e.target.value } : item,
                            ),
                          })
                        }
                      />
                      <IconButton
                        icon="trash"
                        label={`Delete section ${index + 1}`}
                        variant="danger"
                        onClick={() =>
                          updateSelected({
                            sections: (selected.sections ?? []).filter(
                              (item) => item.id !== section.id,
                            ),
                          })
                        }
                      />
                    </div>
                  ))}
                </div>
                <p className="tiny dim" style={{ marginTop: 6 }}>
                  Structured sections keep the exact order written (Verse 1, Refrain, Chorus, Bridge
                  …). Each section becomes its own presentation slide with a part indicator (3/6).
                </p>
              </div>
            )}

            <div>
              <div className="row-between" style={{ marginBottom: 8 }}>
                <span className="section-label" style={{ marginBottom: 0 }}>
                  Verses ({selected.verses.length})
                </span>
                <Button
                  size="sm"
                  icon="plus"
                  onClick={() => updateSelected({ verses: [...selected.verses, ''] })}
                >
                  Add verse
                </Button>
              </div>
              <div className="col col-gap-sm">
                {selected.verses.map((verse, index) => (
                  <div key={index} className="row-start">
                    <span className="mono dim" style={{ paddingTop: 8 }}>
                      V{index + 1}
                    </span>
                    <Textarea
                      rows={3}
                      value={verse}
                      aria-label={`Verse ${index + 1}`}
                      onChange={(e) => updateVerse(index, e.target.value)}
                    />
                    <div className="col" style={{ gap: 4 }}>
                      <IconButton
                        icon="chevronUp"
                        label={`Move verse ${index + 1} up`}
                        variant="secondary"
                        disabled={index === 0}
                        onClick={() => moveVerse(index, -1)}
                      />
                      <IconButton
                        icon="chevronDown"
                        label={`Move verse ${index + 1} down`}
                        variant="secondary"
                        disabled={index === selected.verses.length - 1}
                        onClick={() => moveVerse(index, 1)}
                      />
                      <IconButton
                        icon="trash"
                        label={`Delete verse ${index + 1}`}
                        variant="danger"
                        onClick={() =>
                          updateSelected({
                            verses: selected.verses.filter((_, i) => i !== index),
                          })
                        }
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <Field label="Refrain / chorus (optional)">
              <Textarea
                rows={4}
                value={selected.refrain}
                onChange={(e) => updateSelected({ refrain: e.target.value })}
              />
            </Field>
          </div>
        )}
      </Modal>

      <ImportDialog
        open={docImportOpen}
        kind="hymns"
        title="Import hymns (.docx or .txt)"
        onClose={() => setDocImportOpen(false)}
        existing={{ hymns }}
        onImport={(drafts: HymnImportDraft[]) => {
          const store = useAppStore.getState();
          let saved = 0;
          for (const draft of drafts) {
            const payload = buildImportedRecord('hymns', draft);
            store.addHymn({
              title: payload.title ?? 'Untitled Hymn',
              author: payload.author ?? '',
              composer: payload.composer ?? '',
              verses: payload.verses ?? [],
              refrain: payload.refrain ?? '',
              sections: payload.sections,
              tags: [],
              collection: payload.collection ?? 'Imported',
            });
            saved += 1;
          }
          toast(`Imported ${saved} hymn${saved === 1 ? '' : 's'}.`, 'success');
          return saved;
        }}
      />

      <ConfirmDialog
        open={deleteTarget !== null}
        title="Delete hymn?"
        message={`"${deleteTarget?.title ?? ''}" will be removed from the library.`}
        confirmLabel="Delete hymn"
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => {
          if (deleteTarget) {
            useAppStore.getState().deleteHymn(deleteTarget.id);
            setSetIds((ids) => ids.filter((id) => id !== deleteTarget.id));
            if (selectedId === deleteTarget.id) {
              setSelectedId(null);
              const preview = usePreviewStore.getState();
              if (preview.feature === 'hymns') {
                preview.clearPreview();
                syncPreviewOutput();
              }
            }
            toast('Hymn deleted.');
          }
          setDeleteTarget(null);
        }}
      />
    </div>
  );
}
