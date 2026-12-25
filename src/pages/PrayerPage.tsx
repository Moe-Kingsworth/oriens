import { useEffect, useMemo, useState } from 'react';
import type { Prayer } from '../types';
import { prayerToSlide, prayersToSlides } from '../lib/slides/features';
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
  Modal,
  PageHeader,
  SearchInput,
  Textarea,
} from '../components/ui';
import { PreviewPanel } from '../components/presentation/PreviewPanel';
import { SlidePreview } from '../components/presentation/SlidePreview';

const EMPTY_DRAFT = { title: '', text: '', reference: '', scriptureText: '' };

export function PrayerPage() {
  const prayers = useAppStore((s) => s.data.prayers);
  const activeProgrammeId = useAppStore((s) => s.data.activeProgrammeId);
  const programmes = useAppStore((s) => s.data.programmes);

  const [search, setSearch] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(prayers[0]?.id ?? null);
  const [editorOpen, setEditorOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draft, setDraft] = useState(EMPTY_DRAFT);
  const [deleteTarget, setDeleteTarget] = useState<Prayer | null>(null);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return prayers;
    return prayers.filter((p) =>
      [p.title, p.text, p.reference, p.scriptureText].join('\n').toLowerCase().includes(q),
    );
  }, [prayers, search]);

  const selectedIndex = filtered.findIndex((p) => p.id === selectedId);
  const selected = prayers.find((p) => p.id === selectedId) ?? null;

  useEffect(() => {
    if (selected) return;
    if (filtered.length > 0) setSelectedId(filtered[0].id);
    else setSelectedId(null);
  }, [selected, filtered]);

  const draftSlide = useMemo(
    () =>
      prayerToSlide({
        id: editingId ?? 'draft',
        title: draft.title,
        text: draft.text,
        reference: draft.reference,
        scriptureText: draft.scriptureText,
        createdAt: '',
        updatedAt: '',
      }),
    [draft, editingId],
  );

  const sendQueueToPreview = (startIndex = 0, queue: Prayer[] = filtered) => {
    if (queue.length === 0) return;
    const slides = prayersToSlides(queue);
    preparePreview({
      slides,
      title: 'Prayer Points',
      feature: 'prayers',
      index: Math.max(0, Math.min(startIndex, slides.length - 1)),
    });
  };

  const previewPrayer = (prayer: Prayer) => {
    const queue = filtered.some((p) => p.id === prayer.id) ? filtered : prayers;
    const queueIndex = Math.max(
      0,
      queue.findIndex((p) => p.id === prayer.id),
    );
    const offset = queue
      .slice(0, queueIndex)
      .reduce((sum, p) => sum + prayersToSlides([p]).length, 0);
    preparePreview({
      slides: prayersToSlides(queue),
      title: 'Prayer Points',
      feature: 'prayers',
      index: offset,
    });
  };

  const selectPrayer = (prayer: Prayer) => {
    setSelectedId(prayer.id);
    previewPrayer(prayer);
  };

  const openNewPrayer = () => {
    setEditingId(null);
    setDraft(EMPTY_DRAFT);
    setEditorOpen(true);
  };

  const openEditPrayer = (prayer: Prayer) => {
    setEditingId(prayer.id);
    setDraft({
      title: prayer.title,
      text: prayer.text,
      reference: prayer.reference,
      scriptureText: prayer.scriptureText,
    });
    setEditorOpen(true);
  };

  const handleSave = (andPreview = false) => {
    if (!draft.title.trim() && !draft.text.trim() && !draft.reference.trim()) {
      toast('Enter a prayer title, prayer text or scripture reference first.', 'error');
      return;
    }
    const store = useAppStore.getState();
    let saved: Prayer | null = null;
    if (editingId) {
      store.updatePrayer(editingId, draft);
      saved = useAppStore.getState().data.prayers.find((p) => p.id === editingId) ?? null;
    } else {
      saved = store.addPrayer({ ...draft, title: draft.title.trim() || 'Prayer Point' });
    }
    setEditorOpen(false);
    if (saved) {
      setSelectedId(saved.id);
      const currentPreview = usePreviewStore.getState();
      if (
        andPreview ||
        (currentPreview.feature === 'prayers' && currentPreview.slides.length > 0)
      ) {
        const latestFiltered = (() => {
          const q = search.trim().toLowerCase();
          const list = useAppStore.getState().data.prayers;
          if (!q) return list;
          return list.filter((p) =>
            [p.title, p.text, p.reference, p.scriptureText].join('\n').toLowerCase().includes(q),
          );
        })();
        const queue = latestFiltered.some((p) => p.id === saved.id) ? latestFiltered : [saved];
        const start = queue
          .slice(
            0,
            Math.max(
              0,
              queue.findIndex((p) => p.id === saved.id),
            ),
          )
          .reduce((sum, p) => sum + prayersToSlides([p]).length, 0);
        sendQueueToPreview(start, queue);
      }
    }
    toast(editingId ? 'Prayer updated.' : 'Prayer created.');
  };

  const handleDuplicate = (prayer: Prayer) => {
    const copy = useAppStore.getState().duplicatePrayer(prayer.id);
    if (copy) {
      setSelectedId(copy.id);
      toast('Prayer duplicated.');
    }
  };

  const handleDelete = () => {
    if (!deleteTarget) return;
    const targetId = deleteTarget.id;
    useAppStore.getState().deletePrayer(targetId);
    setDeleteTarget(null);
    setSelectedId(null);
    const preview = usePreviewStore.getState();
    if (preview.feature === 'prayers') {
      const remaining = useAppStore.getState().data.prayers;
      if (remaining.length > 0) {
        usePreviewStore.getState().updateSlides(prayersToSlides(remaining));
        syncPreviewToChannel();
      } else {
        preview.clearPreview();
        syncPreviewToChannel();
      }
    }
    toast('Prayer deleted.');
  };

  const addToProgramme = (prayer: Prayer) => {
    if (!activeProgrammeId || !programmes.some((p) => p.id === activeProgrammeId)) {
      toast('Select an active programme first in Service Programme or on the Dashboard.', 'error');
      return;
    }
    useAppStore.getState().addProgrammeItem(activeProgrammeId, {
      kind: 'prayer',
      title: prayer.title || 'Prayer Point',
      refId: prayer.id,
    });
    toast('Added to the active service programme.');
  };

  return (
    <div className="page">
      <PageHeader
        title="Prayers"
        subtitle="Write individual prayers and present them one slide at a time through Preview."
        actions={
          <>
            <Button
              icon="play"
              disabled={filtered.length === 0}
              onClick={() => sendQueueToPreview(0)}
            >
              Send all to Preview
            </Button>
            <Button variant="primary" icon="plus" onClick={openNewPrayer}>
              New prayer
            </Button>
          </>
        }
      />

      <div className="production-grid">
        <Card title={`Prayers (${filtered.length})`} className="production-list-card">
          <div className="col">
            <SearchInput
              value={search}
              onChange={setSearch}
              placeholder="Search prayers…"
              ariaLabel="Search prayers"
            />
            {filtered.length === 0 ? (
              <EmptyState
                compact
                icon="pray"
                title={prayers.length === 0 ? 'No prayers yet' : 'No matching prayers'}
                message={
                  prayers.length === 0
                    ? 'Create a prayer with a title, prayer text, scripture reference and Bible text.'
                    : 'Change the search above.'
                }
                action={
                  prayers.length === 0 ? (
                    <Button variant="primary" icon="plus" onClick={openNewPrayer}>
                      New prayer
                    </Button>
                  ) : undefined
                }
              />
            ) : (
              <div className="list list-scroll">
                {filtered.map((prayer, index) => (
                  <div
                    key={prayer.id}
                    className={`list-item production-list-item${prayer.id === selectedId ? ' active' : ''}`}
                  >
                    <button
                      type="button"
                      className="production-item-main"
                      onClick={() => selectPrayer(prayer)}
                    >
                      <span className="production-item-index mono">
                        {String(index + 1).padStart(2, '0')}
                      </span>
                      <span className="grow">
                        <span className="list-item-title truncate">
                          {prayer.title || '(untitled prayer)'}
                        </span>
                        <span className="list-item-sub clamp-2">
                          {prayer.text || prayer.scriptureText || 'No prayer text yet'}
                        </span>
                        {prayer.reference && <span className="tiny gold">{prayer.reference}</span>}
                      </span>
                    </button>
                    <div className="production-item-actions">
                      <IconButton
                        icon="edit"
                        label={`Edit ${prayer.title || 'prayer'}`}
                        variant="secondary"
                        onClick={() => openEditPrayer(prayer)}
                      />
                      <IconButton
                        icon="copy"
                        label={`Duplicate ${prayer.title || 'prayer'}`}
                        variant="secondary"
                        onClick={() => handleDuplicate(prayer)}
                      />
                      <IconButton
                        icon="chevronUp"
                        label={`Move ${prayer.title || 'prayer'} up`}
                        variant="secondary"
                        disabled={index === 0}
                        onClick={() => {
                          useAppStore.getState().movePrayer(prayer.id, -1);
                        }}
                      />
                      <IconButton
                        icon="chevronDown"
                        label={`Move ${prayer.title || 'prayer'} down`}
                        variant="secondary"
                        disabled={index === filtered.length - 1}
                        onClick={() => {
                          useAppStore.getState().movePrayer(prayer.id, 1);
                        }}
                      />
                      <IconButton
                        icon="calendar"
                        label={`Add ${prayer.title || 'prayer'} to programme`}
                        variant="secondary"
                        onClick={() => addToProgramme(prayer)}
                      />
                      <IconButton
                        icon="trash"
                        label={`Delete ${prayer.title || 'prayer'}`}
                        variant="danger"
                        onClick={() => setDeleteTarget(prayer)}
                      />
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </Card>

        <div className="col col-gap-lg">
          <PreviewPanel feature="prayers" title="Prayer Preview" />

          <Card
            title="Prayer slide previews"
            description="Each prayer is its own presentation slide. Select a slide to send it to Preview."
            actions={
              <Button
                size="sm"
                icon="play"
                disabled={filtered.length === 0}
                onClick={() => sendQueueToPreview(0)}
              >
                Preview all
              </Button>
            }
          >
            {filtered.length === 0 ? (
              <EmptyState compact icon="pray" title="No prayer slides yet" />
            ) : (
              <div className="slide-preview-grid">
                {filtered.map((prayer, index) => (
                  <button
                    key={prayer.id}
                    type="button"
                    className={`slide-preview-card${prayer.id === selectedId ? ' active' : ''}`}
                    onClick={() => selectPrayer(prayer)}
                    aria-label={`Send prayer slide ${prayer.title || 'Prayer Point'} to Preview`}
                  >
                    <span className="slide-preview-card-head">
                      <span className="mono">{String(index + 1).padStart(2, '0')}</span>
                      <span className="truncate">{prayer.title || 'Prayer Point'}</span>
                    </span>
                    <span className="stage-frame slide-preview-thumb">
                      <SlidePreview slide={prayerToSlide(prayer)} />
                    </span>
                  </button>
                ))}
              </div>
            )}
          </Card>

          {selected && (
            <Card
              title="Selected prayer"
              actions={
                <>
                  <Button size="sm" icon="edit" onClick={() => openEditPrayer(selected)}>
                    Edit
                  </Button>
                  <Button
                    size="sm"
                    variant="primary"
                    icon="play"
                    onClick={() => previewPrayer(selected)}
                  >
                    Send to Preview
                  </Button>
                </>
              }
            >
              <div className="col col-gap-sm">
                <div className="selected-title">{selected.title || 'Prayer Point'}</div>
                {selected.text && <p className="selected-text">{selected.text}</p>}
                {(selected.reference || selected.scriptureText) && (
                  <div className="selected-scripture">
                    {selected.reference && (
                      <span className="gold strong">{selected.reference}</span>
                    )}
                    {selected.scriptureText && <q>{selected.scriptureText}</q>}
                  </div>
                )}
                {selectedIndex >= 0 && (
                  <span className="tiny dim">
                    Slide {selectedIndex + 1} of {filtered.length} in the current list
                  </span>
                )}
              </div>
            </Card>
          )}
        </div>
      </div>

      <Modal
        open={editorOpen}
        title={editingId ? 'Edit prayer' : 'New prayer'}
        onClose={() => setEditorOpen(false)}
        size="lg"
        footer={
          <>
            <Button onClick={() => setEditorOpen(false)}>Cancel</Button>
            <Button icon="play" onClick={() => handleSave(true)}>
              Save &amp; preview
            </Button>
            <Button variant="primary" icon="check" onClick={() => handleSave(false)}>
              Save prayer
            </Button>
          </>
        }
      >
        <div className="editor-with-preview">
          <div className="col col-gap-lg">
            <Field label="Prayer title">
              <Input
                value={draft.title}
                onChange={(e) => setDraft((d) => ({ ...d, title: e.target.value }))}
                placeholder="e.g. Pray for the church family"
              />
            </Field>
            <Field label="Prayer text">
              <Textarea
                rows={6}
                value={draft.text}
                onChange={(e) => setDraft((d) => ({ ...d, text: e.target.value }))}
                placeholder="Write the prayer point in the words the congregation should pray."
              />
            </Field>
            <div className="form-grid">
              <Field label="Scripture reference">
                <Input
                  value={draft.reference}
                  onChange={(e) => setDraft((d) => ({ ...d, reference: e.target.value }))}
                  placeholder="e.g. Ephesians 4:1-3"
                />
              </Field>
              <Field label="Bible text" className="span-2">
                <Textarea
                  rows={3}
                  value={draft.scriptureText}
                  onChange={(e) => setDraft((d) => ({ ...d, scriptureText: e.target.value }))}
                  placeholder="Bible text for the reference."
                />
              </Field>
            </div>
          </div>
          <div className="editor-preview">
            <span className="section-label">Slide preview</span>
            <div className="stage-frame">
              <SlidePreview slide={draftSlide} />
            </div>
          </div>
        </div>
      </Modal>

      <ConfirmDialog
        open={deleteTarget !== null}
        title="Delete prayer?"
        message={`"${deleteTarget?.title ?? 'This prayer'}" will be removed.`}
        confirmLabel="Delete prayer"
        onCancel={() => setDeleteTarget(null)}
        onConfirm={handleDelete}
      />
    </div>
  );
}
