import { useEffect, useMemo, useState } from 'react';
import type { PrayerCategory, PrayerPoint } from '../types';
import { prayerPointToSlides } from '../lib/slides/generate';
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
  Modal,
  PageHeader,
  Textarea,
} from '../components/ui';
import { SlidePreview } from '../components/presentation/SlidePreview';

const EMPTY_DRAFT = { title: '', description: '', reference: '', scriptureText: '' };

export function PrayerPage() {
  const categories = useAppStore((s) => s.data.prayerCategories);
  const activeProgrammeId = useAppStore((s) => s.data.activeProgrammeId);
  const programmes = useAppStore((s) => s.data.programmes);
  const refColor = useAppStore((s) => s.data.settings.theme.scriptureRefColor);
  const [activeCategoryId, setActiveCategoryId] = useState<string>(categories[0]?.id ?? '');
  const [addCategoryOpen, setAddCategoryOpen] = useState(false);
  const [newCategoryName, setNewCategoryName] = useState('');
  const [deleteCategoryTarget, setDeleteCategoryTarget] = useState<PrayerCategory | null>(null);
  const [deletePointTarget, setDeletePointTarget] = useState<PrayerPoint | null>(null);
  const [editorOpen, setEditorOpen] = useState(false);
  const [editingPointId, setEditingPointId] = useState<string | null>(null);
  const [draft, setDraft] = useState(EMPTY_DRAFT);

  useEffect(() => {
    if (categories.length === 0) {
      setActiveCategoryId('');
      return;
    }
    if (!categories.some((c) => c.id === activeCategoryId)) {
      setActiveCategoryId(categories[0].id);
    }
  }, [categories, activeCategoryId]);

  const activeCategory = categories.find((c) => c.id === activeCategoryId) ?? null;

  const draftSlides = useMemo(() => {
    if (!activeCategory) return [];
    return prayerPointToSlides(activeCategory.name, {
      id: 'draft',
      ...draft,
    });
  }, [activeCategory, draft]);

  const presentPoint = (category: PrayerCategory, point: PrayerPoint) => {
    const slides = prayerPointToSlides(category.name, point);
    useLiveStore.getState().presentSlides(slides, point.title || category.name);
    toast(
      `Presenting: ${point.title || 'Prayer Point'} (${slides.length} slide${slides.length === 1 ? '' : 's'})`,
    );
  };

  const openNewPoint = () => {
    setEditingPointId(null);
    setDraft(EMPTY_DRAFT);
    setEditorOpen(true);
  };

  const openEditPoint = (point: PrayerPoint) => {
    setEditingPointId(point.id);
    setDraft({
      title: point.title,
      description: point.description,
      reference: point.reference,
      scriptureText: point.scriptureText,
    });
    setEditorOpen(true);
  };

  const handleSavePoint = (andPresent: boolean) => {
    if (!activeCategory) return;
    if (
      !draft.title.trim() &&
      !draft.description.trim() &&
      !draft.reference.trim() &&
      !draft.scriptureText.trim()
    ) {
      toast('Add a title, description, reference or scripture text first.', 'error');
      return;
    }
    const store = useAppStore.getState();
    let pointId = editingPointId;
    if (editingPointId) {
      store.updatePrayerPoint(activeCategory.id, editingPointId, draft);
    } else {
      const created = store.addPrayerPoint(activeCategory.id, draft);
      pointId = created?.id ?? null;
    }
    setEditorOpen(false);
    toast(editingPointId ? 'Prayer point updated.' : 'Prayer point added.');
    if (andPresent && pointId) {
      const updatedCategory = useAppStore
        .getState()
        .data.prayerCategories.find((c) => c.id === activeCategory.id);
      const point = updatedCategory?.points.find((p) => p.id === pointId);
      if (updatedCategory && point) presentPoint(updatedCategory, point);
    }
  };

  const handleAddCategory = () => {
    const created = useAppStore
      .getState()
      .addPrayerCategory(newCategoryName.trim() || 'New Category');
    setNewCategoryName('');
    setAddCategoryOpen(false);
    setActiveCategoryId(created.id);
    toast('Category added.');
  };

  const handleRestoreDefaults = () => {
    const existingNames = new Set(categories.map((c) => c.name.trim().toLowerCase()));
    for (let n = 1; n <= 5; n++) {
      const name = `Intercession ${n}`;
      if (!existingNames.has(name.toLowerCase())) {
        useAppStore.getState().addPrayerCategory(name);
      }
    }
    toast('Default intercession categories restored.');
  };

  const addToProgramme = (category: PrayerCategory, point: PrayerPoint) => {
    if (!activeProgrammeId) {
      toast('Select an active programme first in Service Programme or on the Dashboard.', 'error');
      return;
    }
    if (!programmes.some((p) => p.id === activeProgrammeId)) return;
    useAppStore.getState().addProgrammeItem(activeProgrammeId, {
      kind: 'prayer',
      title: point.title || 'Prayer Point',
      refId: point.id,
      note: category.name,
    });
    toast('Added to the active service programme.');
  };

  return (
    <div className="page">
      <PageHeader
        title="Prayer Points & Intercessions"
        subtitle="Organise intercessions into categories, write prayer points with scripture, and project them slide by slide."
        actions={
          <>
            <Button icon="plus" onClick={() => setAddCategoryOpen(true)}>
              Add category
            </Button>
            <Button variant="primary" icon="plus" disabled={!activeCategory} onClick={openNewPoint}>
              Add prayer point
            </Button>
          </>
        }
      />

      {categories.length === 0 ? (
        <Card>
          <EmptyState
            icon="pray"
            title="No prayer categories"
            message="The default setup includes five intercession categories (Intercession 1–5) that you can rename freely. Restore them below or add your own."
            action={
              <Button variant="primary" icon="refresh" onClick={handleRestoreDefaults}>
                Restore default intercession categories
              </Button>
            }
          />
        </Card>
      ) : (
        <>
          <div className="row-wrap" role="tablist" aria-label="Prayer categories">
            {categories.map((c) => (
              <button
                key={c.id}
                type="button"
                role="tab"
                aria-selected={c.id === activeCategoryId}
                className={`chip${c.id === activeCategoryId ? ' active' : ''}`}
                onClick={() => setActiveCategoryId(c.id)}
              >
                {c.name}
                <span className="badge">{c.points.length}</span>
              </button>
            ))}
          </div>

          {activeCategory && (
            <>
              <Card>
                <div className="row-wrap" style={{ alignItems: 'flex-end' }}>
                  <Field label="Category name" className="grow" style={{ minWidth: 240 }}>
                    <Input
                      value={activeCategory.name}
                      aria-label="Edit category name"
                      onChange={(e) =>
                        useAppStore
                          .getState()
                          .renamePrayerCategory(activeCategory.id, e.target.value)
                      }
                    />
                  </Field>
                  <div className="row">
                    <Badge tone="gold">
                      {activeCategory.points.length} point
                      {activeCategory.points.length === 1 ? '' : 's'}
                    </Badge>
                    <Button
                      variant="danger"
                      icon="trash"
                      onClick={() => setDeleteCategoryTarget(activeCategory)}
                    >
                      Delete category
                    </Button>
                  </div>
                </div>
                <p className="tiny dim" style={{ marginTop: 8 }}>
                  Category names are fully editable — e.g. “Intercession 1 — The Church”, “Nation”,
                  “Leaders”.
                </p>
              </Card>

              {activeCategory.points.length === 0 ? (
                <Card>
                  <EmptyState
                    icon="pray"
                    title={`No prayer points in ${activeCategory.name}`}
                    message="Add a prayer point with a title, description, Bible reference and scripture text. Long points are split across multiple slides automatically."
                    action={
                      <Button variant="primary" icon="plus" onClick={openNewPoint}>
                        Add prayer point
                      </Button>
                    }
                  />
                </Card>
              ) : (
                <div className="col col-gap-lg">
                  {activeCategory.points.map((point) => {
                    const slideCount = prayerPointToSlides(activeCategory.name, point).length;
                    return (
                      <div className="prayer-point" key={point.id}>
                        <div className="row-between" style={{ alignItems: 'flex-start' }}>
                          <div className="grow">
                            <div className="row-wrap">
                              <span className="prayer-point-title">
                                {point.title || '(untitled point)'}
                              </span>
                              {point.reference.trim() && (
                                <Badge tone="gold">{point.reference}</Badge>
                              )}
                              <Badge icon="slides">
                                {slideCount} slide{slideCount === 1 ? '' : 's'}
                              </Badge>
                            </div>
                          </div>
                          <div className="row">
                            <Button
                              size="sm"
                              variant="primary"
                              icon="play"
                              onClick={() => presentPoint(activeCategory, point)}
                            >
                              Present
                            </Button>
                            <IconButton
                              icon="calendar"
                              label="Add to active service programme"
                              onClick={() => addToProgramme(activeCategory, point)}
                            />
                            <IconButton
                              icon="edit"
                              label="Edit prayer point"
                              onClick={() => openEditPoint(point)}
                            />
                            <IconButton
                              icon="trash"
                              label="Delete prayer point"
                              variant="danger"
                              onClick={() => setDeletePointTarget(point)}
                            />
                          </div>
                        </div>
                        {point.description && (
                          <p
                            className="small"
                            style={{ whiteSpace: 'pre-wrap', color: 'var(--text)' }}
                          >
                            {point.description}
                          </p>
                        )}
                        {(point.reference || point.scriptureText) && (
                          <div className="small" style={{ color: 'var(--text-muted)' }}>
                            {point.reference && (
                              <span style={{ color: refColor, fontWeight: 600 }}>
                                {point.reference}
                              </span>
                            )}
                            {point.scriptureText && <span> — {point.scriptureText}</span>}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </>
          )}
        </>
      )}

      <Modal
        open={addCategoryOpen}
        title="Add intercession category"
        onClose={() => setAddCategoryOpen(false)}
        size="sm"
        footer={
          <>
            <Button onClick={() => setAddCategoryOpen(false)}>Cancel</Button>
            <Button variant="primary" icon="plus" onClick={handleAddCategory}>
              Add category
            </Button>
          </>
        }
      >
        <Field label="Category name">
          <Input
            autoFocus
            value={newCategoryName}
            onChange={(e) => setNewCategoryName(e.target.value)}
            placeholder="e.g. Intercession 6 — Missions"
            onKeyDown={(e) => {
              if (e.key === 'Enter') handleAddCategory();
            }}
          />
        </Field>
      </Modal>

      <Modal
        open={editorOpen}
        title={editingPointId ? 'Edit prayer point' : 'Add prayer point'}
        onClose={() => setEditorOpen(false)}
        size="lg"
        footer={
          <>
            <Button onClick={() => setEditorOpen(false)}>Cancel</Button>
            <Button icon="play" onClick={() => handleSavePoint(true)}>
              Save & present
            </Button>
            <Button variant="primary" icon="check" onClick={() => handleSavePoint(false)}>
              Save prayer point
            </Button>
          </>
        }
      >
        <div className="form-grid">
          <Field label="Title" className="span-2">
            <Input
              autoFocus
              value={draft.title}
              onChange={(e) => setDraft({ ...draft, title: e.target.value })}
              placeholder="e.g. Pray for wisdom for church leaders"
            />
          </Field>
          <Field
            label="Description / prayer guide"
            className="span-2"
            hint="Long descriptions are automatically split into multiple presentation slides."
          >
            <Textarea
              rows={6}
              value={draft.description}
              onChange={(e) => setDraft({ ...draft, description: e.target.value })}
              placeholder="Write the prayer points and prompts for the congregation…"
            />
          </Field>
          <Field label="Bible reference">
            <Input
              value={draft.reference}
              onChange={(e) => setDraft({ ...draft, reference: e.target.value })}
              placeholder="e.g. James 1:5"
            />
          </Field>
          <Field label="Scripture text">
            <Input
              value={draft.scriptureText}
              onChange={(e) => setDraft({ ...draft, scriptureText: e.target.value })}
              placeholder="Paste or type the verse text"
            />
          </Field>
          <div className="span-2">
            <div className="row-between" style={{ marginBottom: 6 }}>
              <span className="section-label" style={{ marginBottom: 0 }}>
                Slide preview
              </span>
              <Badge tone="gold" icon="slides">
                {draftSlides.length} slide{draftSlides.length === 1 ? '' : 's'} generated
              </Badge>
            </div>
            <div className="stage-frame">
              <SlidePreview slide={draftSlides[0] ?? null} />
            </div>
          </div>
        </div>
      </Modal>

      <ConfirmDialog
        open={deletePointTarget !== null}
        title="Delete prayer point?"
        message={`"${deletePointTarget?.title || 'Untitled point'}" will be removed from this category.`}
        confirmLabel="Delete point"
        onCancel={() => setDeletePointTarget(null)}
        onConfirm={() => {
          if (activeCategory && deletePointTarget) {
            useAppStore.getState().deletePrayerPoint(activeCategory.id, deletePointTarget.id);
            toast('Prayer point deleted.');
          }
          setDeletePointTarget(null);
        }}
      />

      <ConfirmDialog
        open={deleteCategoryTarget !== null}
        title="Delete category?"
        message={`"${deleteCategoryTarget?.name ?? ''}" and all ${deleteCategoryTarget?.points.length ?? 0} prayer point(s) in it will be removed.`}
        confirmLabel="Delete category"
        onCancel={() => setDeleteCategoryTarget(null)}
        onConfirm={() => {
          if (deleteCategoryTarget) {
            useAppStore.getState().deletePrayerCategory(deleteCategoryTarget.id);
            toast('Category deleted.');
          }
          setDeleteCategoryTarget(null);
        }}
      />
    </div>
  );
}
