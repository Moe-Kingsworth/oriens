import { useEffect, useMemo, useState } from 'react';
import type { Sermon, SermonSection } from '../../types';
import { newId, todayIso } from '../../lib/id';
import { sermonToSlides } from '../../lib/slides/generate';
import { useAppStore } from '../../store/appStore';
import { usePreviewStore } from '../../store/previewStore';
import { preparePreview } from '../../lib/live/previewBridge';
import { toast } from '../../store/uiStore';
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
  Textarea,
} from '../ui';
import { SlidePreview } from '../presentation/SlidePreview';
import { useWorkspaceQuickActions } from '../layout/QuickActionsContext';
import { PreviewQuickActions } from '../presentation/PreviewQuickActions';

/**
 * Sermon Notes panel, embedded in the Notes workspace as the "Sermon notes"
 * tab. Existing Sermon records are preserved and edited through the same store.
 */
export function SermonNotesPanel() {
  const sermons = useAppStore((s) => s.data.sermons);
  const activeProgrammeId = useAppStore((s) => s.data.activeProgrammeId);
  const programmes = useAppStore((s) => s.data.programmes);

  const [selectedId, setSelectedId] = useState<string | null>(sermons[0]?.id ?? null);
  const [deleteTarget, setDeleteTarget] = useState<Sermon | null>(null);
  const [selectedSectionIds, setSelectedSectionIds] = useState<string[]>([]);
  const [includeTitle, setIncludeTitle] = useState(true);
  const [search, setSearch] = useState('');

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return sermons;
    return sermons.filter((s) =>
      [s.title, s.speaker, s.date, ...s.sections.map((section) => section.body)]
        .join('\n')
        .toLowerCase()
        .includes(q),
    );
  }, [sermons, search]);

  const selected = sermons.find((s) => s.id === selectedId) ?? null;

  const selectSermon = (sermon: Sermon | null) => {
    setSelectedId(sermon?.id ?? null);
    setSelectedSectionIds(sermon ? sermon.sections.map((section) => section.id) : []);
  };

  // Initialise the selected sections when sermons change or the panel mounts.
  useEffect(() => {
    const current =
      useAppStore.getState().data.sermons.find((sermon) => sermon.id === selectedId) ??
      useAppStore.getState().data.sermons[0] ??
      null;
    if (!current) {
      setSelectedId(null);
      setSelectedSectionIds([]);
      return;
    }
    if (current.id !== selectedId) setSelectedId(current.id);
    setSelectedSectionIds(current.sections.map((section) => section.id));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sermons.length]);

  const updateSelected = (patch: Partial<Sermon>) => {
    if (!selected) return;
    useAppStore.getState().updateSermon(selected.id, patch);
  };

  const updateSection = (sectionId: string, patch: Partial<SermonSection>) => {
    if (!selected) return;
    updateSelected({
      sections: selected.sections.map((s) => (s.id === sectionId ? { ...s, ...patch } : s)),
    });
  };

  const addSection = () => {
    if (!selected) return;
    const section: SermonSection = {
      id: newId('sec'),
      heading: 'New Section',
      body: '',
      references: [],
    };
    updateSelected({ sections: [...selected.sections, section] });
    setSelectedSectionIds((ids) => [...ids, section.id]);
  };

  const removeSection = (sectionId: string) => {
    if (!selected) return;
    updateSelected({ sections: selected.sections.filter((s) => s.id !== sectionId) });
    setSelectedSectionIds((ids) => ids.filter((id) => id !== sectionId));
  };

  const moveSection = (index: number, direction: -1 | 1) => {
    if (!selected) return;
    const target = index + direction;
    if (target < 0 || target >= selected.sections.length) return;
    const next = [...selected.sections];
    [next[index], next[target]] = [next[target], next[index]];
    updateSelected({ sections: next });
  };

  const handleNew = () => {
    const created = useAppStore.getState().addSermon({
      title: 'New Sermon',
      date: todayIso(),
      sections: [{ id: newId('sec'), heading: 'Introduction', body: '', references: [] }],
    });
    selectSermon(created);
    setSearch('');
    toast('Sermon created.');
  };

  const selectedSlides = useMemo(() => {
    if (!selected) return [];
    const slides = sermonToSlides(
      selected,
      selectedSectionIds.length === selected.sections.length ? undefined : selectedSectionIds,
    );
    return includeTitle
      ? slides
      : slides.filter((s) => s.source?.label !== selected.title || s.layout !== 'title');
  }, [selected, selectedSectionIds, includeTitle]);

  const presentSermon = (
    sermon: Sermon | null = selected,
    slides: ReturnType<typeof sermonToSlides> = selectedSlides,
  ) => {
    if (!sermon) return;
    if (slides.length === 0) {
      toast('Add at least one section with content to preview.', 'error');
      return;
    }
    preparePreview({
      slides,
      title: sermon.title,
      feature: slides[0]?.feature ?? null,
      format: 'fullscreen',
      index: 0,
      sourceId: sermon.id,
    });
    toast(
      `Prepared in internal preview: ${sermon.title} (${slides.length} slides). Press Project to publish to the audience output.`,
    );
  };

  const selectAndPreview = (sermon: Sermon) => {
    selectSermon(sermon);
    // Selecting a sermon prepares its full slide set in Preview (same pattern
    // as the other workspaces). Editing refreshes that prepared Preview deck
    // while the same sermon stays selected.
    const slides = sermonToSlides(sermon);
    if (slides.length > 0) {
      const key = `sermon:${sermon.id}`;
      preparePreview({
        slides,
        title: sermon.title,
        feature: slides[0]?.feature ?? null,
        format: 'fullscreen',
        index: 0,
        sourceId: key,
        presentationKey: key,
        deck: slides,
      });
    }
  };

  // Refresh the prepared Preview when the selected sermon's content changes.
  useEffect(() => {
    if (!selected) return;
    const preview = usePreviewStore.getState();
    if (preview.presentationKey !== `sermon:${selected.id}`) return;
    const slides = sermonToSlides(selected);
    if (slides.length > 0) {
      const key = `sermon:${selected.id}`;
      preparePreview({
        slides,
        title: selected.title,
        feature: slides[0]?.feature ?? null,
        format: 'fullscreen',
        index: 0,
        sourceId: key,
        presentationKey: key,
        deck: slides,
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selected?.title, selected?.speaker, selected?.date, selected?.sections]);

  useWorkspaceQuickActions(
    <PreviewQuickActions feature="notes" showFormat showNavigation={selectedSlides.length > 1} />,
  );

  const addToProgramme = () => {
    if (!selected) return;
    if (!activeProgrammeId || !programmes.some((p) => p.id === activeProgrammeId)) {
      toast('Select an active programme first (Programme page or Dashboard).', 'error');
      return;
    }
    useAppStore.getState().addProgrammeItem(activeProgrammeId, {
      kind: 'sermon',
      title: selected.title,
      refId: selected.id,
      note: selected.speaker || undefined,
    });
    toast('Added to the active service programme.');
  };

  const listCard = (
    <Card title={`Sermon notes (${filtered.length})`} className="production-list-card">
      <div className="col">
        <Input
          type="search"
          value={search}
          placeholder="Search sermon notes…"
          aria-label="Search sermon notes"
          onChange={(e) => setSearch(e.target.value)}
        />
        {filtered.length === 0 ? (
          <EmptyState
            compact
            icon="notes"
            title={sermons.length === 0 ? 'No sermon notes yet' : 'No matching sermon notes'}
            message="Create sermon notes with headings, formatted text and Bible references."
            action={
              sermons.length === 0 ? (
                <Button size="sm" variant="primary" icon="plus" onClick={handleNew}>
                  New sermon
                </Button>
              ) : undefined
            }
          />
        ) : (
          <div className="list list-scroll">
            {filtered.map((sermon) => (
              <button
                key={sermon.id}
                type="button"
                className={`list-item${sermon.id === selectedId ? ' active' : ''}`}
                onClick={() => selectAndPreview(sermon)}
              >
                <div className="grow">
                  <div className="list-item-title truncate">{sermon.title}</div>
                  <div className="list-item-sub truncate">
                    {[sermon.speaker, sermon.date].filter(Boolean).join(' · ') || 'No speaker'}
                    {' · '}
                    {sermon.sections.length} section{sermon.sections.length === 1 ? '' : 's'}
                  </div>
                </div>
              </button>
            ))}
          </div>
        )}
      </div>
    </Card>
  );

  const editorCard = selected ? (
    <Card
      title="Sermon editor"
      actions={
        <>
          <Button size="sm" icon="calendar" onClick={addToProgramme}>
            Add to programme
          </Button>
          <Button size="sm" variant="danger" icon="trash" onClick={() => setDeleteTarget(selected)}>
            Delete
          </Button>
        </>
      }
    >
      <div className="col col-gap-lg">
        <div className="form-grid">
          <Field label="Sermon title" className="span-2">
            <Input
              value={selected.title}
              onChange={(e) => updateSelected({ title: e.target.value })}
            />
          </Field>
          <Field label="Speaker / minister">
            <Input
              value={selected.speaker}
              onChange={(e) => updateSelected({ speaker: e.target.value })}
              placeholder="e.g. Pastor John"
            />
          </Field>
          <Field label="Date">
            <Input
              type="date"
              value={selected.date}
              onChange={(e) => updateSelected({ date: e.target.value })}
            />
          </Field>
        </div>

        <div>
          <div className="row-between" style={{ marginBottom: 8 }}>
            <span className="section-label" style={{ marginBottom: 0 }}>
              Sections ({selected.sections.length})
            </span>
            <Button size="sm" icon="plus" onClick={addSection}>
              Add section
            </Button>
          </div>
          {selected.sections.length === 0 ? (
            <EmptyState
              compact
              icon="notes"
              title="No sections yet"
              message="Add a section with a heading and notes."
              action={
                <Button size="sm" variant="primary" icon="plus" onClick={addSection}>
                  Add section
                </Button>
              }
            />
          ) : (
            <div className="col col-gap-lg">
              {selected.sections.map((section, index) => {
                const previewSlides = sermonToSlides(selected, [section.id]);
                return (
                  <div className="verse-block" key={section.id}>
                    <div className="row-between">
                      <span className="field-label">Section {index + 1}</span>
                      <div className="row">
                        <IconButton
                          icon="chevronUp"
                          label={`Move section ${index + 1} up`}
                          disabled={index === 0}
                          onClick={() => moveSection(index, -1)}
                        />
                        <IconButton
                          icon="chevronDown"
                          label={`Move section ${index + 1} down`}
                          disabled={index === selected.sections.length - 1}
                          onClick={() => moveSection(index, 1)}
                        />
                        <IconButton
                          icon="trash"
                          label={`Delete section ${index + 1}`}
                          variant="danger"
                          onClick={() => removeSection(section.id)}
                        />
                      </div>
                    </div>
                    <Field label="Heading">
                      <Input
                        value={section.heading}
                        onChange={(e) => updateSection(section.id, { heading: e.target.value })}
                        placeholder="e.g. Point 1 — The Promise of God"
                      />
                    </Field>
                    <Field
                      label="Notes"
                      hint="Supports **bold**, *italic*, # headings, - bullets and Bible references."
                    >
                      <Textarea
                        rows={6}
                        value={section.body}
                        onChange={(e) => updateSection(section.id, { body: e.target.value })}
                        placeholder={
                          '# Main point\nWrite your notes here...\n- First truth (**bold** words)\n- Read John 3:16'
                        }
                      />
                    </Field>
                    <Field
                      label="Bible references for this section (optional)"
                      hint="Comma separated; shown in the scripture reference colour beneath the notes."
                    >
                      <Input
                        value={section.references.join(', ')}
                        onChange={(e) =>
                          updateSection(section.id, {
                            references: e.target.value
                              .split(',')
                              .map((r) => r.trim())
                              .filter(Boolean),
                          })
                        }
                        placeholder="e.g. John 3:16, Romans 5:8"
                      />
                    </Field>
                    {previewSlides.length > 0 && (
                      <details>
                        <summary className="small strong" style={{ cursor: 'pointer' }}>
                          Slide preview ({previewSlides.length})
                        </summary>
                        <div className="stage-frame" style={{ marginTop: 8 }}>
                          <SlidePreview slide={previewSlides[0]} />
                        </div>
                      </details>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </Card>
  ) : (
    <Card>
      <EmptyState
        icon="notes"
        title="No sermon selected"
        message="Create a sermon to write notes, add Bible references, and prepare them section by section."
        action={
          <Button variant="primary" icon="plus" onClick={handleNew}>
            New sermon
          </Button>
        }
      />
    </Card>
  );

  return (
    <div className="production-grid">
      <div className="col col-gap-lg side-sticky">
        <div className="row-between">
          <span className="section-label" style={{ marginBottom: 0 }}>
            Sermon notes
          </span>
          <Button
            size="sm"
            variant="primary"
            icon="plus"
            onClick={() => {
              handleNew();
            }}
          >
            New sermon
          </Button>
        </div>
        {listCard}
        {selected && (
          <Card title="Present">
            <div className="col col-gap-sm">
              <Checkbox
                checked={includeTitle}
                onChange={setIncludeTitle}
                label="Include title slide"
              />
              <div className="col col-gap-sm">
                <div className="row-between">
                  <span className="field-label">Sections</span>
                  <div className="row">
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => setSelectedSectionIds(selected.sections.map((s) => s.id))}
                    >
                      All
                    </Button>
                    <Button size="sm" variant="ghost" onClick={() => setSelectedSectionIds([])}>
                      None
                    </Button>
                  </div>
                </div>
                {selected.sections.map((section) => (
                  <Checkbox
                    key={section.id}
                    checked={selectedSectionIds.includes(section.id)}
                    onChange={(checked) =>
                      setSelectedSectionIds((ids) =>
                        checked ? [...ids, section.id] : ids.filter((x) => x !== section.id),
                      )
                    }
                    label={section.heading || '(untitled section)'}
                  />
                ))}
              </div>
              <div className="toolbar">
                <Badge tone="gold" icon="slides">
                  {selectedSlides.length} slide{selectedSlides.length === 1 ? '' : 's'}
                </Badge>
                <Button size="sm" variant="primary" icon="play" onClick={() => presentSermon()}>
                  Preview selected
                </Button>
              </div>
            </div>
          </Card>
        )}
      </div>
      <div className="col col-gap-lg">{editorCard}</div>

      <ConfirmDialog
        open={deleteTarget !== null}
        title="Delete sermon?"
        message={`"${deleteTarget?.title ?? ''}" and all its notes will be removed.`}
        confirmLabel="Delete sermon"
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => {
          if (deleteTarget) {
            useAppStore.getState().deleteSermon(deleteTarget.id);
            if (selectedId === deleteTarget.id) selectSermon(null);
            toast('Sermon deleted.');
          }
          setDeleteTarget(null);
        }}
      />
    </div>
  );
}
