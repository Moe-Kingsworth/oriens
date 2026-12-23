import { useEffect, useMemo, useRef, useState } from 'react';
import type { Hymn, Slide } from '../types';
import { hymnToSlides } from '../lib/slides/generate';
import {
  exportHymnCollection,
  parseHymnCollection,
  downloadTextFile,
  readFileAsText,
} from '../lib/importExport';
import { useAppStore } from '../store/appStore';
import { useLiveStore } from '../store/liveStore';
import { toast } from '../store/uiStore';
import { navigate } from '../lib/router';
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
  Notice,
  PageHeader,
  SearchInput,
  Textarea,
  Toggle,
} from '../components/ui';
import { SlidePreview } from '../components/presentation/SlidePreview';

export function HymnsPage() {
  const hymns = useAppStore((s) => s.data.hymns);
  const [search, setSearch] = useState('');
  const [collectionFilter, setCollectionFilter] = useState('all');
  const [selectedId, setSelectedId] = useState<string | null>(hymns[0]?.id ?? null);
  const [setIds, setSetIds] = useState<string[]>([]);
  const [deleteTarget, setDeleteTarget] = useState<Hymn | null>(null);
  const [importError, setImportError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Presentation options for the selected hymn
  const [verseIndices, setVerseIndices] = useState<number[]>([]);
  const [includeRefrain, setIncludeRefrain] = useState(true);
  const [includeTitle, setIncludeTitle] = useState(true);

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

  useEffect(() => {
    const hymn = useAppStore.getState().data.hymns.find((h) => h.id === selectedId);
    if (hymn) setVerseIndices(hymn.verses.map((_, i) => i));
  }, [selectedId]);

  useEffect(() => {
    if (!selected && filtered.length > 0) setSelectedId(filtered[0].id);
  }, [selected, filtered]);

  const updateSelected = (patch: Partial<Hymn>) => {
    if (!selected) return;
    useAppStore.getState().updateHymn(selected.id, patch);
  };

  const slidesForSelected = useMemo(() => {
    if (!selected) return [];
    return hymnToSlides(selected, {
      verses: verseIndices,
      includeRefrain,
      includeTitleSlide: includeTitle,
    });
  }, [selected, verseIndices, includeRefrain, includeTitle]);

  const handleNewHymn = () => {
    const created = useAppStore.getState().addHymn({
      title: 'New Hymn',
      verses: [''],
      collection: collectionFilter !== 'all' ? collectionFilter : '',
    });
    setSelectedId(created.id);
    setSearch('');
    setCollectionFilter('all');
    setVerseIndices([0]);
    toast('New hymn created. Edit the details on the right.');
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

  const presentSlides = (slides: Slide[], title: string) => {
    if (slides.length === 0) {
      toast('Select at least one verse or the title slide to present.', 'error');
      return;
    }
    useLiveStore.getState().presentSlides(slides, title);
    toast(`Presenting: ${title}`);
  };

  const toggleInSet = (id: string, checked: boolean) => {
    setSetIds((current) => (checked ? [...current, id] : current.filter((x) => x !== id)));
  };

  const setSlides = useMemo(() => {
    const ordered = hymns.filter((h) => setIds.includes(h.id));
    return ordered.flatMap((hymn) => hymnToSlides(hymn));
  }, [hymns, setIds]);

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

  return (
    <div className="page">
      <PageHeader
        title="Hymns & Choir Ministration"
        subtitle="Build your hymn library, select verses, present lyrics slide by slide, and prepare worship or choir sessions."
        actions={
          <>
            <Button icon="plus" variant="primary" onClick={handleNewHymn}>
              New hymn
            </Button>
            <Button icon="upload" onClick={() => fileInputRef.current?.click()}>
              Import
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

      {importError && <Notice tone="error">{importError}</Notice>}

      <div className="two-pane two-pane-wide">
        <div className="col col-gap-lg side-sticky">
          <Card title={`Hymn library (${hymns.length})`}>
            <div className="col">
              <SearchInput
                value={search}
                onChange={setSearch}
                placeholder="Search title, author, lyrics, tags…"
                ariaLabel="Search hymns"
              />
              <div className="row-wrap">
                <button
                  type="button"
                  className={`chip${collectionFilter === 'all' ? ' active' : ''}`}
                  onClick={() => setCollectionFilter('all')}
                >
                  All
                </button>
                {collections.map((c) => (
                  <button
                    key={c}
                    type="button"
                    className={`chip${collectionFilter === c ? ' active' : ''}`}
                    onClick={() => setCollectionFilter(c)}
                  >
                    {c}
                  </button>
                ))}
                {collections.includes('Uncategorised') === false && (
                  <button
                    type="button"
                    className={`chip${collectionFilter === 'Uncategorised' ? ' active' : ''}`}
                    onClick={() => setCollectionFilter('Uncategorised')}
                  >
                    Uncategorised
                  </button>
                )}
              </div>
              {filtered.length === 0 ? (
                <EmptyState
                  compact
                  icon="music"
                  title={
                    hymns.length === 0 ? 'No hymns in the library' : 'No hymns match your search'
                  }
                  message={
                    hymns.length === 0
                      ? 'Add a hymn manually or import a hymn collection file.'
                      : 'Try a different search or collection filter.'
                  }
                />
              ) : (
                <div className="list list-scroll">
                  {filtered.map((hymn) => (
                    <div
                      key={hymn.id}
                      className={`list-item${hymn.id === selectedId ? ' active' : ''}`}
                      style={{ cursor: 'pointer' }}
                      onClick={() => setSelectedId(hymn.id)}
                    >
                      <input
                        type="checkbox"
                        aria-label={`Include ${hymn.title} in worship set`}
                        checked={setIds.includes(hymn.id)}
                        onClick={(e) => e.stopPropagation()}
                        onChange={(e) => {
                          e.stopPropagation();
                          toggleInSet(hymn.id, e.target.checked);
                        }}
                      />
                      <div className="grow">
                        <div className="list-item-title truncate">{hymn.title}</div>
                        <div className="list-item-sub truncate">
                          {[hymn.author, hymn.collection].filter(Boolean).join(' · ') ||
                            'No author'}
                          {' · '}
                          {hymn.verses.length} verse{hymn.verses.length === 1 ? '' : 's'}
                          {hymn.refrain.trim() ? ' + refrain' : ''}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </Card>

          <Card
            title={`Worship / choir set (${setIds.length})`}
            description="Tick hymns in the library to build a sequence for a worship or choir ministration."
          >
            {setIds.length === 0 ? (
              <p className="small muted">Tick hymns in the library list to create a set.</p>
            ) : (
              <div className="col">
                <ol className="small" style={{ margin: 0, paddingLeft: 20 }}>
                  {hymns
                    .filter((h) => setIds.includes(h.id))
                    .map((h) => (
                      <li key={h.id}>{h.title}</li>
                    ))}
                </ol>
                <p className="tiny dim">{setSlides.length} slides will be generated.</p>
                <div className="toolbar">
                  <Button
                    size="sm"
                    variant="primary"
                    icon="play"
                    onClick={() => presentSlides(setSlides, 'Worship / Choir Ministration')}
                  >
                    Present set
                  </Button>
                  <Button size="sm" icon="slides" onClick={saveSetAsPresentation}>
                    Save as presentation
                  </Button>
                  <Button size="sm" variant="ghost" onClick={() => setSetIds([])}>
                    Clear
                  </Button>
                </div>
              </div>
            )}
          </Card>
        </div>

        {!selected ? (
          <Card>
            <EmptyState
              icon="music"
              title="Select a hymn"
              message="Choose a hymn from the library, or create a new one to start adding lyrics."
              action={
                <Button variant="primary" icon="plus" onClick={handleNewHymn}>
                  New hymn
                </Button>
              }
            />
          </Card>
        ) : (
          <div className="hymn-editor-grid">
            <Card
              title="Hymn details"
              description="Changes are saved automatically. Use blank lines to separate stanzas inside a verse."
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
              <div className="col col-gap-lg">
                <div className="form-grid">
                  <Field label="Title" className="span-2">
                    <Input
                      value={selected.title}
                      onChange={(e) => updateSelected({ title: e.target.value })}
                    />
                  </Field>
                  <Field label="Author / lyricist">
                    <Input
                      value={selected.author}
                      onChange={(e) => updateSelected({ author: e.target.value })}
                      placeholder="e.g. John Newton (1779)"
                    />
                  </Field>
                  <Field label="Composer / tune">
                    <Input
                      value={selected.composer}
                      onChange={(e) => updateSelected({ composer: e.target.value })}
                      placeholder="e.g. New Britain (1835)"
                    />
                  </Field>
                  <Field label="Collection / category">
                    <Input
                      list="hymn-collections"
                      value={selected.collection}
                      onChange={(e) => updateSelected({ collection: e.target.value })}
                      placeholder="e.g. Public Domain Hymns, Choir"
                    />
                    <datalist id="hymn-collections">
                      {collections.map((c) => (
                        <option key={c} value={c} />
                      ))}
                    </datalist>
                  </Field>
                  <Field label="Tags" hint="Comma separated">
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
                      placeholder="worship, communion"
                    />
                  </Field>
                </div>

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
                  <div className="col">
                    {selected.verses.map((verse, index) => (
                      <div className="verse-block" key={index}>
                        <div className="row-between">
                          <span className="field-label">Verse {index + 1}</span>
                          <div className="row">
                            <IconButton
                              icon="chevronUp"
                              label={`Move verse ${index + 1} up`}
                              disabled={index === 0}
                              onClick={() => {
                                const next = [...selected.verses];
                                [next[index - 1], next[index]] = [next[index], next[index - 1]];
                                updateSelected({ verses: next });
                              }}
                            />
                            <IconButton
                              icon="chevronDown"
                              label={`Move verse ${index + 1} down`}
                              disabled={index === selected.verses.length - 1}
                              onClick={() => {
                                const next = [...selected.verses];
                                [next[index + 1], next[index]] = [next[index], next[index + 1]];
                                updateSelected({ verses: next });
                              }}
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
                        <Textarea
                          rows={4}
                          value={verse}
                          aria-label={`Verse ${index + 1} lyrics`}
                          onChange={(e) => {
                            const next = [...selected.verses];
                            next[index] = e.target.value;
                            updateSelected({ verses: next });
                          }}
                        />
                      </div>
                    ))}
                  </div>
                </div>

                <Field label="Chorus / refrain (optional)">
                  <Textarea
                    rows={4}
                    value={selected.refrain}
                    onChange={(e) => updateSelected({ refrain: e.target.value })}
                    placeholder="Leave empty if the hymn has no refrain"
                  />
                </Field>
              </div>
            </Card>

            <div className="col col-gap-lg">
              <Card
                title="Present hymn"
                description="Select the verses to display. Long verses split across slides automatically."
              >
                <div className="col">
                  <div className="col col-gap-sm">
                    <div className="row-between">
                      <span className="field-label">Verses to include</span>
                      <div className="row">
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => setVerseIndices(selected.verses.map((_, i) => i))}
                        >
                          All
                        </Button>
                        <Button size="sm" variant="ghost" onClick={() => setVerseIndices([])}>
                          None
                        </Button>
                      </div>
                    </div>
                    {selected.verses.map((verse, i) => (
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
                        label={`Verse ${i + 1}${verse.trim() ? ` — ${verse.trim().split('\n')[0].slice(0, 48)}` : ' (empty)'}`}
                      />
                    ))}
                  </div>
                  <Toggle
                    checked={includeRefrain}
                    onChange={setIncludeRefrain}
                    label="Include refrain after each verse"
                    description={
                      selected.refrain.trim() ? undefined : 'This hymn has no refrain yet.'
                    }
                    disabled={!selected.refrain.trim()}
                  />
                  <Toggle
                    checked={includeTitle}
                    onChange={setIncludeTitle}
                    label="Include title slide"
                    description="Shows the hymn title with author and composer credits."
                  />
                  <div className="row-wrap">
                    <Badge tone="gold" icon="slides">
                      {slidesForSelected.length} slide{slidesForSelected.length === 1 ? '' : 's'}
                    </Badge>
                  </div>
                  <Button
                    variant="primary"
                    icon="play"
                    onClick={() => presentSlides(slidesForSelected, selected.title)}
                  >
                    Present selected
                  </Button>
                  <div className="stage-frame">
                    <SlidePreview slide={slidesForSelected[0] ?? null} />
                  </div>
                  {slidesForSelected.length > 1 && (
                    <p className="tiny dim">
                      First slide preview shown. Use Next / Previous in the dashboard or keyboard
                      arrows while presenting.
                    </p>
                  )}
                </div>
              </Card>
            </div>
          </div>
        )}
      </div>

      <ConfirmDialog
        open={deleteTarget !== null}
        title="Delete hymn?"
        message={`"${deleteTarget?.title ?? ''}" will be removed from the hymn library.`}
        confirmLabel="Delete hymn"
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => {
          if (deleteTarget) {
            useAppStore.getState().deleteHymn(deleteTarget.id);
            setSetIds((ids) => ids.filter((x) => x !== deleteTarget.id));
            if (selectedId === deleteTarget.id) setSelectedId(null);
            toast('Hymn deleted.');
          }
          setDeleteTarget(null);
        }}
      />
    </div>
  );
}
