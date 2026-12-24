import { useEffect, useMemo, useState } from 'react';
import type { Sermon, SermonSection } from '../types';
import { newId, todayIso } from '../lib/id';
import { sermonSectionToSlides, sermonToSlides } from '../lib/slides/generate';
import { useAppStore } from '../store/appStore';
import { preparePreview } from '../lib/live/previewBridge';
import { toast } from '../store/uiStore';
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
  Textarea,
} from '../components/ui';
import { SlidePreview } from '../components/presentation/SlidePreview';
import { PreviewPanel } from '../components/presentation/PreviewPanel';

export function SermonsPage() {
  const sermons = useAppStore((s) => s.data.sermons);
  const refColor = useAppStore((s) => s.data.settings.theme.scriptureRefColor);
  const activeProgrammeId = useAppStore((s) => s.data.activeProgrammeId);
  const programmes = useAppStore((s) => s.data.programmes);

  const [selectedId, setSelectedId] = useState<string | null>(sermons[0]?.id ?? null);
  const [deleteTarget, setDeleteTarget] = useState<Sermon | null>(null);
  const [selectedSectionIds, setSelectedSectionIds] = useState<string[]>([]);
  const [includeTitle, setIncludeTitle] = useState(true);

  const selected = sermons.find((s) => s.id === selectedId) ?? null;

  useEffect(() => {
    if (!selected && sermons.length > 0) setSelectedId(sermons[0].id);
  }, [selected, sermons]);

  useEffect(() => {
    const sermon = useAppStore.getState().data.sermons.find((s) => s.id === selectedId);
    setSelectedSectionIds(sermon ? sermon.sections.map((s) => s.id) : []);
  }, [selectedId]);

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
    setSelectedId(created.id);
    setSelectedSectionIds(created.sections.map((s) => s.id));
    toast('Sermon created. Add your notes on the right.');
  };

  const generatedSlides = useMemo(() => {
    if (!selected) return [];
    const slides = sermonToSlides(
      selected,
      selectedSectionIds.length === selected.sections.length ? undefined : selectedSectionIds,
    );
    return includeTitle
      ? slides
      : slides.filter((s) => s.source?.label !== selected.title || s.layout !== 'title');
  }, [selected, selectedSectionIds, includeTitle]);

  const presentSermon = () => {
    if (!selected) return;
    if (generatedSlides.length === 0) {
      toast('Add at least one section with content to present.', 'error');
      return;
    }
    preparePreview({
      slides: generatedSlides,
      title: selected.title,
      feature: generatedSlides[0]?.feature ?? null,
      format: 'fullscreen',
      index: 0,
      sourceId: selected.id,
    });
    toast(
      `Prepared in Preview: ${selected.title} (${generatedSlides.length} slides). Published to OBS Preview.`,
    );
  };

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

  return (
    <div className="page">
      <PageHeader
        title="Sermon Notes"
        subtitle="Write formatted sermon notes with Bible references, split long notes across slides, and present individual sections."
        actions={
          <Button variant="primary" icon="plus" onClick={handleNew}>
            New sermon
          </Button>
        }
      />

      <PreviewPanel title="Sermon Preview" />

      <div className="two-pane">
        <div className="col col-gap-lg side-sticky">
          <Card title={`Sermons (${sermons.length})`}>
            {sermons.length === 0 ? (
              <EmptyState
                compact
                icon="notes"
                title="No sermons yet"
                message="Create sermon notes with headings, formatted text and Bible references."
                action={
                  <Button size="sm" variant="primary" icon="plus" onClick={handleNew}>
                    New sermon
                  </Button>
                }
              />
            ) : (
              <div className="list list-scroll">
                {sermons.map((sermon) => (
                  <button
                    key={sermon.id}
                    type="button"
                    className={`list-item${sermon.id === selectedId ? ' active' : ''}`}
                    onClick={() => setSelectedId(sermon.id)}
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
          </Card>

          {selected && (
            <Card title="Present sermon" description="Choose which sections to project.">
              <div className="col">
                <Checkbox
                  checked={includeTitle}
                  onChange={setIncludeTitle}
                  label="Include sermon title slide"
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
                  {selected.sections.length === 0 && (
                    <span className="small muted">No sections yet — add one in the editor.</span>
                  )}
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
                <Badge tone="gold" icon="slides">
                  {generatedSlides.length} slide{generatedSlides.length === 1 ? '' : 's'}
                </Badge>
                <div className="toolbar">
                  <Button variant="primary" icon="play" onClick={presentSermon}>
                    Preview selected
                  </Button>
                  <Button icon="calendar" onClick={addToProgramme}>
                    Add to programme
                  </Button>
                </div>
                <div className="stage-frame">
                  <SlidePreview slide={generatedSlides[0] ?? null} />
                </div>
                <p className="tiny dim">
                  Scripture references use the configured reference colour ({refColor}). Change it
                  in Settings or with the presentation theme.
                </p>
              </div>
            </Card>
          )}
        </div>

        {selected ? (
          <Card
            title="Sermon details"
            description="Formatting is preserved on slides. Changes save automatically."
            actions={
              <Button
                size="sm"
                variant="danger"
                icon="trash"
                onClick={() => setDeleteTarget(selected)}
              >
                Delete sermon
              </Button>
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

              <Notice tone="info" icon="notes">
                Formatting: <strong>**bold**</strong>, <em>*italic*</em>,{' '}
                <code className="mono"># Heading</code>, <code className="mono">- bullet</code>.
                Bible references typed in the text (e.g. John 3:16, Romans 8:28) are detected
                automatically and coloured separately. Long notes split into multiple slides.
              </Notice>

              <div>
                <div className="row-between" style={{ marginBottom: 8 }}>
                  <span className="section-label" style={{ marginBottom: 0 }}>
                    Notes & sections ({selected.sections.length})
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
                    message="Add a section with a heading and formatted notes."
                    action={
                      <Button size="sm" variant="primary" icon="plus" onClick={addSection}>
                        Add section
                      </Button>
                    }
                  />
                ) : (
                  <div className="col col-gap-lg">
                    {selected.sections.map((section, index) => {
                      const previewSlides = sermonSectionToSlides(selected, section);
                      return (
                        <div className="verse-block" key={section.id}>
                          <div className="row-between">
                            <span className="field-label">Section {index + 1}</span>
                            <div className="row">
                              <Badge icon="slides">
                                {previewSlides.length} slide{previewSlides.length === 1 ? '' : 's'}
                              </Badge>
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
                              onChange={(e) =>
                                updateSection(section.id, { heading: e.target.value })
                              }
                              placeholder="e.g. Point 1 — The Promise of God"
                            />
                          </Field>
                          <Field label="Notes (supports formatting and Bible references)">
                            <Textarea
                              rows={7}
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
              message="Create a sermon to write notes, add Bible references, and project them section by section."
              action={
                <Button variant="primary" icon="plus" onClick={handleNew}>
                  New sermon
                </Button>
              }
            />
          </Card>
        )}
      </div>

      <ConfirmDialog
        open={deleteTarget !== null}
        title="Delete sermon?"
        message={`"${deleteTarget?.title ?? ''}" and all its notes will be removed.`}
        confirmLabel="Delete sermon"
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => {
          if (deleteTarget) {
            useAppStore.getState().deleteSermon(deleteTarget.id);
            if (selectedId === deleteTarget.id) setSelectedId(null);
            toast('Sermon deleted.');
          }
          setDeleteTarget(null);
        }}
      />
    </div>
  );
}
