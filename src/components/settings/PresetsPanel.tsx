import { useState } from 'react';
import type { StylePreset } from '../../types';
import { FEATURE_KEYS, FEATURE_LABELS } from '../../lib/features';
import { useAppStore } from '../../store/appStore';
import { toast } from '../../store/uiStore';
import { Badge, Button, Card, ConfirmDialog, Field, IconButton, Input, Textarea } from '../ui';

export function PresetsPanel() {
  const presets = useAppStore((s) => s.data.settings.presets);
  const activePresetId = useAppStore((s) => s.data.settings.activePresetId);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const [editDescription, setEditDescription] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<StylePreset | null>(null);

  const handleCreate = () => {
    if (!name.trim()) {
      toast('Give the preset a name first.', 'error');
      return;
    }
    const preset = useAppStore.getState().createStylePreset(name, description);
    setName('');
    setDescription('');
    toast(`Preset "${preset.name}" saved from the current settings.`, 'success');
  };

  const beginEdit = (preset: StylePreset) => {
    setEditingId(preset.id);
    setEditName(preset.name);
    setEditDescription(preset.description);
  };

  const saveEdit = () => {
    if (!editingId) return;
    if (!editName.trim()) {
      toast('Preset name cannot be empty.', 'error');
      return;
    }
    useAppStore.getState().updateStylePresetDetails(editingId, editName, editDescription);
    setEditingId(null);
    toast('Preset details updated.');
  };

  return (
    <div className="col col-gap-lg">
      <Card
        title="Saved presets"
        description="Save reusable configurations such as Sunday Service, Midweek Service, CHOP, Special Programme or Custom. Each preset keeps independent settings for Bible, Prayers, Announcements, Hymns and Notes."
      >
        <div className="form-grid">
          <Field label="New preset name">
            <Input
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Sunday Service"
            />
          </Field>
          <Field label="Description (optional)">
            <Input
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="What is this preset for?"
            />
          </Field>
          <div className="span-2">
            <Button variant="primary" icon="plus" onClick={handleCreate}>
              Save current settings as preset
            </Button>
          </div>
        </div>
      </Card>

      <Card title={`Presets (${presets.length})`}>
        {presets.length === 0 ? (
          <p className="small muted">No presets yet. Save the current configuration above.</p>
        ) : (
          <div className="col col-gap-lg">
            {presets.map((preset) => {
              const active = activePresetId === preset.id;
              const editing = editingId === preset.id;
              return (
                <div key={preset.id} className={`preset-card${active ? ' active' : ''}`}>
                  {editing ? (
                    <div className="col col-gap-sm">
                      <Field label="Preset name">
                        <Input value={editName} onChange={(e) => setEditName(e.target.value)} />
                      </Field>
                      <Field label="Description">
                        <Textarea
                          rows={2}
                          value={editDescription}
                          onChange={(e) => setEditDescription(e.target.value)}
                        />
                      </Field>
                      <div className="row-wrap">
                        <Button size="sm" variant="primary" icon="check" onClick={saveEdit}>
                          Save details
                        </Button>
                        <Button size="sm" onClick={() => setEditingId(null)}>
                          Cancel
                        </Button>
                      </div>
                    </div>
                  ) : (
                    <>
                      <div className="row-between" style={{ alignItems: 'flex-start' }}>
                        <div>
                          <div className="row-wrap">
                            <strong>{preset.name}</strong>
                            {active && <Badge tone="gold">Current preset</Badge>}
                          </div>
                          {preset.description && (
                            <p className="small muted" style={{ marginTop: 2 }}>
                              {preset.description}
                            </p>
                          )}
                        </div>
                        <div className="row-wrap">
                          <Button
                            size="sm"
                            variant="primary"
                            icon="check"
                            onClick={() => {
                              useAppStore.getState().applyStylePreset(preset.id);
                              toast(`Applied preset: ${preset.name}`);
                            }}
                          >
                            Apply
                          </Button>
                          <Button
                            size="sm"
                            icon="check"
                            title="Edit this preset by replacing its settings with the current feature settings"
                            onClick={() => {
                              useAppStore.getState().updateStylePresetFromCurrent(preset.id);
                              toast(`Preset "${preset.name}" updated from current settings.`);
                            }}
                          >
                            Update with current
                          </Button>
                          <Button size="sm" icon="edit" onClick={() => beginEdit(preset)}>
                            Rename / edit
                          </Button>
                          <Button
                            size="sm"
                            icon="copy"
                            onClick={() => {
                              const copy = useAppStore.getState().duplicateStylePreset(preset.id);
                              if (copy) toast(`Duplicated as "${copy.name}".`);
                            }}
                          >
                            Duplicate
                          </Button>
                          <IconButton
                            icon="trash"
                            label={`Delete preset ${preset.name}`}
                            variant="danger"
                            onClick={() => setDeleteTarget(preset)}
                          />
                        </div>
                      </div>
                      <div className="preset-feature-grid">
                        {FEATURE_KEYS.map((feature) => {
                          const fs = preset.featureStyles[feature];
                          return (
                            <div key={feature} className="preset-feature-item">
                              <span className="tiny strong">{FEATURE_LABELS[feature]}</span>
                              <span className="tiny dim">
                                {fs.backgroundType} · {fs.textAlign} · {fs.fontSize}px ·{' '}
                                {fs.animation.type}
                              </span>
                            </div>
                          );
                        })}
                      </div>
                      <p className="tiny dim">
                        To edit a preset's appearance: Apply it, adjust the feature settings in the
                        Bible / Prayers / Announcements / Hymns / Notes / Animations sections, then
                        press “Update with current”.
                      </p>
                    </>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </Card>

      <ConfirmDialog
        open={deleteTarget !== null}
        title="Delete preset?"
        message={`"${deleteTarget?.name ?? ''}" will be removed. Current feature settings stay unchanged.`}
        confirmLabel="Delete preset"
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => {
          if (deleteTarget) {
            useAppStore.getState().deleteStylePreset(deleteTarget.id);
            toast('Preset deleted.');
          }
          setDeleteTarget(null);
        }}
      />
    </div>
  );
}
