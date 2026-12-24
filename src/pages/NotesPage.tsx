import { useEffect, useMemo, useState } from 'react';
import type { Note } from '../types';
import { noteToFullscreenSlide, notesToFullscreenSlides } from '../lib/slides/features';
import { useAppStore } from '../store/appStore';
import { usePreviewStore } from '../store/previewStore';
import { preparePreview, syncPreviewToChannel } from '../lib/live/previewBridge';
import { toast } from '../store/uiStore';
import {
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

export function NotesPage() {
  const notes = useAppStore((s) => s.data.notes);
  const [search, setSearch] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(notes[0]?.id ?? null);
  const [deleteTarget, setDeleteTarget] = useState<Note | null>(null);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return notes;
    return notes.filter((n) => `${n.heading}\n${n.text}`.toLowerCase().includes(q));
  }, [notes, search]);

  const selected = notes.find((n) => n.id === selectedId) ?? null;
  const selectedIndex = filtered.findIndex((n) => n.id === selectedId);

  useEffect(() => {
    if (selected) return;
    if (filtered.length > 0) setSelectedId(filtered[0].id);
    else setSelectedId(null);
  }, [selected, filtered]);

  // Keep the Preview note content in sync while the selected note is edited inline.
  useEffect(() => {
    const preview = usePreviewStore.getState();
    if (preview.feature !== 'notes' || preview.slides.length === 0) return;
    const mapped = preview.slides.map((slide, index) => {
      const note = notes.find((n) => n.id === slide.source?.refId);
      if (!note) return slide;
      const fresh = noteToFullscreenSlide(note, index, preview.slides.length);
      return { ...fresh, slideNumber: slide.slideNumber };
    });
    usePreviewStore.getState().updateSlides(mapped);
    syncPreviewToChannel();
  }, [notes]);

  const previewNotes = (queue: Note[], startIndex = 0) => {
    if (queue.length === 0) return;
    const current = usePreviewStore.getState();
    const format = current.feature === 'notes' ? current.format : ('lower-third' as const);
    preparePreview({
      slides: notesToFullscreenSlides(queue),
      title: 'Notes',
      feature: 'notes',
      format,
      index: Math.max(0, Math.min(startIndex, queue.length - 1)),
    });
  };

  const selectNote = (note: Note) => {
    setSelectedId(note.id);
    const queue = filtered.some((n) => n.id === note.id) ? filtered : notes;
    const start = Math.max(
      0,
      queue.findIndex((n) => n.id === note.id),
    );
    previewNotes(queue, start);
  };

  const sendSelectedToPreview = () => {
    if (!selected) return;
    const queue = filtered.some((n) => n.id === selected.id) ? filtered : notes;
    previewNotes(
      queue,
      Math.max(
        0,
        queue.findIndex((n) => n.id === selected.id),
      ),
    );
  };

  const handleNew = () => {
    const created = useAppStore.getState().addNote({ heading: 'New Note', text: '' });
    setSelectedId(created.id);
    setSearch('');
    previewNotes([created], 0);
    toast('Note created. Edit the heading and text on the right.');
  };

  const updateSelected = (patch: Partial<Note>) => {
    if (!selected) return;
    useAppStore.getState().updateNote(selected.id, patch);
  };

  const handleDuplicate = (note: Note) => {
    const copy = useAppStore.getState().duplicateNote(note.id);
    if (copy) {
      setSelectedId(copy.id);
      toast('Note duplicated.');
    }
  };

  return (
    <div className="page">
      <PageHeader
        title="Notes"
        subtitle="Display the pastor's notes as clean lower thirds. Everything is prepared in Preview and published to OBS Studio Preview."
        actions={
          <>
            <Button icon="play" disabled={!selected} onClick={sendSelectedToPreview}>
              Send to Preview
            </Button>
            <Button variant="primary" icon="plus" onClick={handleNew}>
              New note
            </Button>
          </>
        }
      />

      <div className="production-grid">
        <Card title={`Notes (${filtered.length})`} className="production-list-card">
          <div className="col">
            <SearchInput
              value={search}
              onChange={setSearch}
              placeholder="Search notes…"
              ariaLabel="Search notes"
            />
            {filtered.length === 0 ? (
              <EmptyState
                compact
                icon="notes"
                title={notes.length === 0 ? 'No notes yet' : 'No matching notes'}
                message={
                  notes.length === 0
                    ? 'Create notes with a heading and text to show as lower thirds.'
                    : 'Change the search above.'
                }
                action={
                  notes.length === 0 ? (
                    <Button variant="primary" icon="plus" onClick={handleNew}>
                      New note
                    </Button>
                  ) : undefined
                }
              />
            ) : (
              <div className="list list-scroll">
                {filtered.map((note, index) => (
                  <div
                    key={note.id}
                    className={`list-item production-list-item${note.id === selectedId ? ' active' : ''}`}
                  >
                    <button
                      type="button"
                      className="production-item-main"
                      onClick={() => selectNote(note)}
                    >
                      <span className="production-item-index mono">
                        {String(index + 1).padStart(2, '0')}
                      </span>
                      <span className="grow">
                        <span className="list-item-title truncate">
                          {note.heading || '(untitled note)'}
                        </span>
                        <span className="list-item-sub clamp-2">
                          {note.text || 'No note text yet'}
                        </span>
                      </span>
                    </button>
                    <div className="production-item-actions">
                      <IconButton
                        icon="copy"
                        label={`Duplicate ${note.heading || 'note'}`}
                        variant="secondary"
                        onClick={() => handleDuplicate(note)}
                      />
                      <IconButton
                        icon="chevronUp"
                        label={`Move ${note.heading || 'note'} up`}
                        variant="secondary"
                        disabled={index === 0}
                        onClick={() => useAppStore.getState().moveNote(note.id, -1)}
                      />
                      <IconButton
                        icon="chevronDown"
                        label={`Move ${note.heading || 'note'} down`}
                        variant="secondary"
                        disabled={index === filtered.length - 1}
                        onClick={() => useAppStore.getState().moveNote(note.id, 1)}
                      />
                      <IconButton
                        icon="trash"
                        label={`Delete ${note.heading || 'note'}`}
                        variant="danger"
                        onClick={() => setDeleteTarget(note)}
                      />
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </Card>

        <div className="col col-gap-lg">
          <PreviewPanel feature="notes" title="Notes Preview" />

          {selected ? (
            <Card
              title="Note editor"
              description="Changes save automatically and update Preview instantly. Use the format switch above to choose Lower third (default) or Full screen."
              actions={
                <>
                  <Button size="sm" variant="primary" icon="play" onClick={sendSelectedToPreview}>
                    Send to Preview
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
              <div className="col col-gap-lg">
                <Field label="Note heading">
                  <Input
                    value={selected.heading}
                    onChange={(e) => updateSelected({ heading: e.target.value })}
                    placeholder="e.g. Faith pleases God"
                  />
                </Field>
                <Field label="Note text">
                  <Textarea
                    rows={4}
                    value={selected.text}
                    onChange={(e) => updateSelected({ text: e.target.value })}
                    placeholder="Write the note to display as a lower third."
                  />
                </Field>
                {selectedIndex >= 0 && (
                  <span className="tiny dim">
                    Note {selectedIndex + 1} of {filtered.length} in the current Preview queue. The
                    outlined slide number updates as you move between notes.
                  </span>
                )}
              </div>
            </Card>
          ) : (
            <Card>
              <EmptyState
                icon="notes"
                title="No note selected"
                message="Select or create a note to edit it and view it as a lower third in Preview."
                action={
                  <Button variant="primary" icon="plus" onClick={handleNew}>
                    New note
                  </Button>
                }
              />
            </Card>
          )}
        </div>
      </div>

      <ConfirmDialog
        open={deleteTarget !== null}
        title="Delete note?"
        message={`"${deleteTarget?.heading ?? 'This note'}" will be removed.`}
        confirmLabel="Delete note"
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => {
          if (deleteTarget) {
            useAppStore.getState().deleteNote(deleteTarget.id);
            setSelectedId(null);
            const preview = usePreviewStore.getState();
            if (preview.feature === 'notes') {
              const remaining = useAppStore.getState().data.notes;
              if (remaining.length > 0) {
                preview.updateSlides(notesToFullscreenSlides(remaining));
              } else {
                preview.clearPreview();
              }
              syncPreviewToChannel();
            }
            toast('Note deleted.');
          }
          setDeleteTarget(null);
        }}
      />
    </div>
  );
}
