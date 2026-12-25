import { useEffect, useMemo, useRef, useState } from 'react';
import type { ChoirLyrics } from '../types';
import { choirLyricsToSlides } from '../lib/slides/features';
import { useAppStore } from '../store/appStore';
import { usePreviewStore } from '../store/previewStore';
import { preparePreview, syncPreviewToChannel } from '../lib/live/previewBridge';
import { buildImportedRecord, type ChoirImportDraft } from '../lib/import/contentImport';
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
  Textarea,
} from '../components/ui';
import { PreviewPanel } from '../components/presentation/PreviewPanel';
import { SlidePreview } from '../components/presentation/SlidePreview';
import { ImportDialog } from '../components/import/ImportDialog';

/**
 * Dedicated Choir Lyrics workspace. Lyrics are displayed manually, one line at
 * a time, with explicit Previous Line / Next Line controls. There is no
 * automatic progression, no scrolling ticker, no auto-cycling animation and no
 * part-number indicator (that belongs to Hymns/Songs).
 */
export function ChoirLyricsPage() {
  const sets = useAppStore((s) => s.data.choirLyrics);
  const [search, setSearch] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(sets[0]?.id ?? null);
  const [deleteTarget, setDeleteTarget] = useState<ChoirLyrics | null>(null);
  const [importOpen, setImportOpen] = useState(false);
  const lineRef = useRef<HTMLDivElement>(null);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return sets;
    return sets.filter((item) =>
      `${item.title}\n${item.lines.join('\n')}`.toLowerCase().includes(q),
    );
  }, [sets, search]);

  const selected = sets.find((item) => item.id === selectedId) ?? null;

  useEffect(() => {
    if (selected) return;
    if (filtered.length > 0) setSelectedId(filtered[0].id);
    else setSelectedId(null);
  }, [selected, filtered]);

  // Keep the prepared Preview in sync when the selected lyrics are edited.
  useEffect(() => {
    const preview = usePreviewStore.getState();
    if (preview.feature !== 'choir' || preview.slides.length === 0) return;
    const refId = preview.slides[0]?.source?.refId;
    const item = sets.find((entry) => entry.id === refId);
    if (!item) return;
    const slides = choirLyricsToSlides(item);
    if (slides.length === 0) {
      usePreviewStore.getState().clearPreview();
      syncPreviewToChannel();
      return;
    }
    usePreviewStore.getState().updateSlides(slides);
    usePreviewStore.getState().goTo(Math.min(preview.index, slides.length - 1));
    syncPreviewToChannel();
  }, [sets]);

  const previewSet = (item: ChoirLyrics, startLine = 0) => {
    const slides = choirLyricsToSlides(item);
    if (slides.length === 0) {
      toast('Add at least one lyric line before previewing.', 'error');
      return;
    }
    preparePreview({
      slides,
      title: item.title || 'Choir Lyrics',
      feature: 'choir',
      index: Math.max(0, Math.min(startLine, slides.length - 1)),
      sourceId: item.id,
    });
  };

  const selectSet = (item: ChoirLyrics) => {
    setSelectedId(item.id);
    previewSet(item, 0);
  };

  const preview = usePreviewStore();
  const previewForSelected =
    preview.feature === 'choir' && preview.slides[0]?.source?.refId === selected?.id;
  const currentLineIndex = previewForSelected ? preview.index : 0;
  const lineCount = selected ? choirLyricsToSlides(selected).length : 0;

  const goToLine = (index: number) => {
    if (!selected) return;
    const slides = choirLyricsToSlides(selected);
    if (slides.length === 0) return;
    const target = Math.max(0, Math.min(index, slides.length - 1));
    if (
      usePreviewStore.getState().feature !== 'choir' ||
      usePreviewStore.getState().slides[0]?.source?.refId !== selected.id
    ) {
      previewSet(selected, target);
      return;
    }
    usePreviewStore.getState().goTo(target);
    syncPreviewToChannel();
  };

  const handleNew = () => {
    const created = useAppStore.getState().addChoirLyrics({
      title: 'New Choir Lyrics',
      lines: [''],
    });
    setSelectedId(created.id);
    setSearch('');
    toast('Choir lyrics created. Enter one line per row, then use Next line / Previous line.');
  };

  const updateSelected = (patch: Partial<ChoirLyrics>) => {
    if (!selected) return;
    useAppStore.getState().updateChoirLyrics(selected.id, patch);
  };

  const updateLine = (index: number, value: string) => {
    if (!selected) return;
    const lines = [...selected.lines];
    lines[index] = value;
    updateSelected({ lines });
  };

  const addLine = () => updateSelected({ lines: [...(selected?.lines ?? []), ''] });

  const removeLine = (index: number) => {
    if (!selected) return;
    updateSelected({ lines: selected.lines.filter((_, i) => i !== index) });
  };

  const moveLine = (index: number, direction: -1 | 1) => {
    if (!selected) return;
    const target = index + direction;
    if (target < 0 || target >= selected.lines.length) return;
    const lines = [...selected.lines];
    [lines[index], lines[target]] = [lines[target], lines[index]];
    updateSelected({ lines });
  };

  const handleDuplicate = (item: ChoirLyrics) => {
    const copy = useAppStore.getState().duplicateChoirLyrics(item.id);
    if (copy) {
      setSelectedId(copy.id);
      toast('Choir lyrics duplicated.');
    }
  };

  const addToProgramme = (item: ChoirLyrics) => {
    const data = useAppStore.getState().data;
    if (!data.activeProgrammeId || !data.programmes.some((p) => p.id === data.activeProgrammeId)) {
      toast('Select an active programme first (Programme page or Dashboard).', 'error');
      return;
    }
    useAppStore.getState().addProgrammeItem(data.activeProgrammeId, {
      kind: 'custom',
      title: item.title || 'Choir Lyrics',
      customText: item.lines.filter(Boolean).join('\n'),
    });
    toast('Added to the active service programme.');
  };

  return (
    <div className="page">
      <PageHeader
        title="Choir Lyrics"
        subtitle="Manual line-by-line lyric display for choir ministration. One line is shown at a time; the operator decides when to advance. Selecting and navigating lines updates OBS Studio Preview only."
        actions={
          <>
            <Button icon="upload" onClick={() => setImportOpen(true)}>
              Import (.docx / .txt)
            </Button>
            <Button variant="primary" icon="plus" onClick={handleNew}>
              New choir lyrics
            </Button>
          </>
        }
      />

      <div className="production-grid">
        <Card title={`Choir lyric sets (${filtered.length})`} className="production-list-card">
          <div className="col">
            <SearchInput
              value={search}
              onChange={setSearch}
              placeholder="Search choir lyrics…"
              ariaLabel="Search choir lyrics"
            />
            {filtered.length === 0 ? (
              <EmptyState
                compact
                icon="mic"
                title={sets.length === 0 ? 'No choir lyrics yet' : 'No matching lyric sets'}
                message={
                  sets.length === 0
                    ? 'Create a lyric set, or import a Word or text file. Each line is a separate presentation step.'
                    : 'Change the search above.'
                }
                action={
                  sets.length === 0 ? (
                    <Button variant="primary" icon="plus" onClick={handleNew}>
                      New choir lyrics
                    </Button>
                  ) : undefined
                }
              />
            ) : (
              <div className="list list-scroll">
                {filtered.map((item, index) => (
                  <div
                    key={item.id}
                    className={`list-item production-list-item${item.id === selectedId ? ' active' : ''}`}
                  >
                    <button
                      type="button"
                      className="production-item-main"
                      onClick={() => selectSet(item)}
                    >
                      <span className="production-item-index mono">
                        {String(index + 1).padStart(2, '0')}
                      </span>
                      <span className="grow">
                        <span className="list-item-title truncate">
                          {item.title || '(untitled lyrics)'}
                        </span>
                        <span className="list-item-sub truncate">
                          {item.lines.filter((line) => line.trim()).length} lines
                        </span>
                      </span>
                    </button>
                    <div className="production-item-actions">
                      <IconButton
                        icon="copy"
                        label={`Duplicate ${item.title || 'choir lyrics'}`}
                        variant="secondary"
                        onClick={() => handleDuplicate(item)}
                      />
                      <IconButton
                        icon="chevronUp"
                        label={`Move ${item.title || 'choir lyrics'} up`}
                        variant="secondary"
                        disabled={index === 0}
                        onClick={() => useAppStore.getState().moveChoirLyrics(item.id, -1)}
                      />
                      <IconButton
                        icon="chevronDown"
                        label={`Move ${item.title || 'choir lyrics'} down`}
                        variant="secondary"
                        disabled={index === filtered.length - 1}
                        onClick={() => useAppStore.getState().moveChoirLyrics(item.id, 1)}
                      />
                      <IconButton
                        icon="calendar"
                        label={`Add ${item.title || 'choir lyrics'} to programme`}
                        variant="secondary"
                        onClick={() => addToProgramme(item)}
                      />
                      <IconButton
                        icon="trash"
                        label={`Delete ${item.title || 'choir lyrics'}`}
                        variant="danger"
                        onClick={() => setDeleteTarget(item)}
                      />
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </Card>

        <div className="col col-gap-lg">
          <PreviewPanel feature="choir" title="Choir Lyrics Preview" />

          {selected ? (
            <>
              <Card
                title="Manual line control"
                description="Line by line only — no automatic progression, no scrolling and no auto-cycling. Each click prepares the next line in OBS Preview."
                actions={
                  <Button
                    size="sm"
                    variant="primary"
                    icon="play"
                    onClick={() => previewSet(selected, currentLineIndex)}
                  >
                    Prepare line
                  </Button>
                }
              >
                <div className="col col-gap-sm">
                  <div className="row-wrap" style={{ alignItems: 'center' }}>
                    <Button
                      icon="chevronLeft"
                      disabled={!previewForSelected || currentLineIndex <= 0}
                      onClick={() => goToLine(currentLineIndex - 1)}
                    >
                      Previous line
                    </Button>
                    <Button
                      icon="chevronRight"
                      disabled={!previewForSelected || currentLineIndex >= lineCount - 1}
                      onClick={() => goToLine(currentLineIndex + 1)}
                    >
                      Next line
                    </Button>
                    <Badge tone={previewForSelected ? 'gold' : 'neutral'}>
                      {lineCount > 0 && previewForSelected
                        ? `Line ${currentLineIndex + 1} of ${lineCount}`
                        : lineCount > 0
                          ? `${lineCount} lines — not prepared`
                          : 'No lines yet'}
                    </Badge>
                    <span className="tiny dim">
                      Choir Lyrics shows one line at a time and has no part-number indicator.
                    </span>
                  </div>
                  {previewForSelected && preview.slides[preview.index] && (
                    <div className="stage-frame">
                      <SlidePreview slide={preview.slides[preview.index]} />
                    </div>
                  )}
                  {previewForSelected && preview.slides[preview.index]?.body && (
                    <p className="selected-text" aria-live="polite">
                      {preview.slides[preview.index]?.body}
                    </p>
                  )}
                </div>
              </Card>

              <Card
                title="Choir lyrics editor"
                description="One lyric line per row. Blank rows are skipped when preparing. Changes save automatically and refresh OBS Preview when this set is prepared."
                actions={
                  <>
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
                <div className="col col-gap-lg">
                  <Field label="Title">
                    <Input
                      value={selected.title}
                      onChange={(e) => updateSelected({ title: e.target.value })}
                      placeholder="e.g. Great Is Thy Faithfulness — Choir"
                    />
                  </Field>
                  <div>
                    <div className="row-between" style={{ marginBottom: 8 }}>
                      <span className="section-label" style={{ marginBottom: 0 }}>
                        Lyric lines ({selected.lines.length})
                      </span>
                      <Button size="sm" icon="plus" onClick={addLine}>
                        Add line
                      </Button>
                    </div>
                    <div className="col col-gap-sm" ref={lineRef}>
                      {selected.lines.length === 0 && (
                        <p className="small muted">
                          No lines yet. Add a line or import a .docx/.txt file.
                        </p>
                      )}
                      {selected.lines.map((line, index) => (
                        <div key={index} className="row-start">
                          <span className="mono dim" style={{ paddingTop: 8, minWidth: 22 }}>
                            {String(index + 1).padStart(2, '0')}
                          </span>
                          <Input
                            value={line}
                            aria-label={`Lyric line ${index + 1}`}
                            placeholder="Enter one lyric line…"
                            onChange={(e) => updateLine(index, e.target.value)}
                          />
                          <div className="col" style={{ gap: 4 }}>
                            <IconButton
                              icon="chevronUp"
                              label={`Move line ${index + 1} up`}
                              variant="secondary"
                              disabled={index === 0}
                              onClick={() => moveLine(index, -1)}
                            />
                            <IconButton
                              icon="chevronDown"
                              label={`Move line ${index + 1} down`}
                              variant="secondary"
                              disabled={index === selected.lines.length - 1}
                              onClick={() => moveLine(index, 1)}
                            />
                            <IconButton
                              icon="trash"
                              label={`Delete line ${index + 1}`}
                              variant="danger"
                              onClick={() => removeLine(index)}
                            />
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                  <Field label="Or paste lyrics (one line per row)" hint="Blank lines are ignored.">
                    <Textarea
                      rows={4}
                      value={selected.lines.join('\n')}
                      aria-label="Paste choir lyric lines"
                      onChange={(e) =>
                        updateSelected({
                          lines: e.target.value.split(/\r?\n/),
                        })
                      }
                    />
                  </Field>
                </div>
              </Card>
            </>
          ) : (
            <Card>
              <EmptyState
                icon="mic"
                title="No choir lyrics selected"
                message="Select or create a lyric set to display lyrics manually, one line at a time."
                action={
                  <Button variant="primary" icon="plus" onClick={handleNew}>
                    New choir lyrics
                  </Button>
                }
              />
            </Card>
          )}
        </div>
      </div>

      <ImportDialog
        open={importOpen}
        kind="choir"
        title="Import choir lyrics (.docx or .txt)"
        onClose={() => setImportOpen(false)}
        existing={{ choirLyrics: sets }}
        onImport={(drafts: ChoirImportDraft[]) => {
          const store = useAppStore.getState();
          let saved = 0;
          for (const draft of drafts) {
            const payload = buildImportedRecord('choir', draft);
            store.addChoirLyrics({
              title: payload.title ?? 'Untitled Lyrics',
              lines: payload.lines ?? [],
            });
            saved += 1;
          }
          toast(`Imported ${saved} choir lyric set${saved === 1 ? '' : 's'}.`, 'success');
          return saved;
        }}
      />

      <ConfirmDialog
        open={deleteTarget !== null}
        title="Delete choir lyrics?"
        message={`"${deleteTarget?.title ?? 'This lyric set'}" will be removed.`}
        confirmLabel="Delete choir lyrics"
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => {
          if (deleteTarget) {
            useAppStore.getState().deleteChoirLyrics(deleteTarget.id);
            if (selectedId === deleteTarget.id) setSelectedId(null);
            const preview = usePreviewStore.getState();
            if (preview.feature === 'choir') {
              preview.clearPreview();
              syncPreviewToChannel();
            }
            toast('Choir lyrics deleted.');
          }
          setDeleteTarget(null);
        }}
      />
    </div>
  );
}
