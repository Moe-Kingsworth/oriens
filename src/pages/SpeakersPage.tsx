import { useEffect, useRef, useState } from 'react';
import type { Speaker } from '../types';
import { importMediaFile } from '../lib/mediaLibrary';
import { useAppStore } from '../store/appStore';
import { usePreviewStore } from '../store/previewStore';
import { prepareSpeakerPreview, syncPreviewOutput } from '../lib/live/previewBridge';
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
  Segmented,
  Select,
  Textarea,
  Toggle,
} from '../components/ui';
import { MediaVisual } from '../components/presentation/MediaVisual';
import { useWorkspaceQuickActions } from '../components/layout/QuickActionsContext';
import { PreviewQuickActions } from '../components/presentation/PreviewQuickActions';

export function SpeakersPage() {
  const speakers = useAppStore((s) => s.data.speakers);
  const media = useAppStore((s) => s.data.media);
  const settings = useAppStore((s) => s.data.settings);
  const lowerThirdOptions = settings.lowerThird;

  const [selectedId, setSelectedId] = useState<string | null>(speakers[0]?.id ?? null);
  const [deleteTarget, setDeleteTarget] = useState<Speaker | null>(null);
  const [uploading, setUploading] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const selected = speakers.find((s) => s.id === selectedId) ?? null;
  const imageAssets = media.filter((m) => m.mime.startsWith('image/'));

  useEffect(() => {
    if (!selected && speakers.length > 0) setSelectedId(speakers[0].id);
  }, [selected, speakers]);

  // Editing the selected speaker refreshes the shared Preview (and internal preview)
  // when that Pastor Card is the prepared Preview content.
  useEffect(() => {
    if (!selected) return;
    const current = usePreviewStore.getState();
    if (current.speakerCard && current.sourceId === selected.id) {
      usePreviewStore.getState().setSpeakerPreview(selected, selected.id);
      syncPreviewOutput();
    }
  }, [selected]);

  const updateSelected = (patch: Partial<Speaker>) => {
    if (!selected) return;
    useAppStore.getState().updateSpeaker(selected.id, patch);
  };

  const setOptions = (patch: Partial<typeof lowerThirdOptions>) =>
    useAppStore.getState().updateLowerThirdOptions(patch);

  const handleNew = () => {
    const created = useAppStore.getState().addSpeaker({ name: 'New Speaker', title: '' });
    setSelectedId(created.id);
    prepareSpeakerPreview(created, created.id);
    toast('Speaker added. Enter their details and upload a photo.');
  };

  const handlePhotoUpload = async (file: File | undefined) => {
    if (!file || !selected) return;
    setUploading(true);
    try {
      const result = await importMediaFile(file, 'speaker-photo');
      if (result.error) {
        toast(result.error, 'error');
        return;
      }
      if (result.asset) {
        updateSelected({ photoMediaId: result.asset.id });
        toast(
          result.duplicate ? 'Photo already in the media library — linked it.' : 'Photo uploaded.',
        );
      }
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const previewSelected = (speaker: Speaker) => {
    prepareSpeakerPreview(speaker, speaker.id);
    setSelectedId(speaker.id);
    toast(`Speaker card prepared in the internal preview: ${speaker.name}`);
  };

  const selectSpeaker = (speaker: Speaker) => {
    setSelectedId(speaker.id);
    prepareSpeakerPreview(speaker, speaker.id);
  };

  const photoMime = selected?.photoMediaId
    ? (media.find((m) => m.id === selected.photoMediaId)?.mime ?? 'image/png')
    : '';

  const nothingShown =
    !(lowerThirdOptions.showPhoto && selected?.photoMediaId) &&
    !(lowerThirdOptions.showName && (selected?.name || 'Pastor Name')) &&
    !(lowerThirdOptions.showTitle && (selected?.title || 'Senior Pastor')) &&
    !(lowerThirdOptions.showDescription && selected?.description);

  useWorkspaceQuickActions(
    <div className="col" style={{ gap: 10 }}>
      <div className="qa-section">
        <div className="qa-section-title">Speaker card</div>
        <div className="qa-info">
          {selected
            ? `${selected.name}${selected.title ? ` · ${selected.title}` : ''}`
            : 'No speaker selected'}
        </div>
        <div className="qa-actions">
          <Button
            size="sm"
            variant="primary"
            icon="user"
            disabled={!selected}
            onClick={() => selected && previewSelected(selected)}
          >
            Prepare speaker card
          </Button>
        </div>
      </div>
      <div className="qa-section">
        <div className="qa-section-title">Layout elements</div>
        <Toggle
          checked={lowerThirdOptions.showPhoto}
          onChange={(showPhoto) => setOptions({ showPhoto })}
          label="Show photograph"
        />
        <Toggle
          checked={lowerThirdOptions.showName}
          onChange={(showName) => setOptions({ showName })}
          label="Show name"
        />
        <Toggle
          checked={lowerThirdOptions.showTitle}
          onChange={(showTitle) => setOptions({ showTitle })}
          label="Show title"
        />
        <Toggle
          checked={lowerThirdOptions.showDescription}
          onChange={(showDescription) => setOptions({ showDescription })}
          label="Show description"
        />
        <Segmented
          value={lowerThirdOptions.layout}
          onChange={(layout) => setOptions({ layout })}
          ariaLabel="Lower third layout"
          options={[
            { value: 'bar', label: 'Bar' },
            { value: 'card', label: 'Card' },
            { value: 'minimal', label: 'Minimal' },
          ]}
        />
      </div>
      <PreviewQuickActions showFormat={false} showNavigation={false} />
    </div>,
  );

  return (
    <div className="page">
      <PageHeader
        title="Speakers"
        subtitle="Speaker cards and lower thirds. Select a speaker to prepare their card in internal preview."
        actions={
          <>
            <Button
              icon="user"
              variant="primary"
              disabled={!selected}
              onClick={() => selected && previewSelected(selected)}
            >
              Preview lower third
            </Button>
            <Button icon="plus" onClick={handleNew}>
              New speaker
            </Button>
          </>
        }
      />

      <div className="two-pane">
        <div className="col col-gap-lg side-sticky">
          <Card title={`Speakers (${speakers.length})`}>
            {speakers.length === 0 ? (
              <EmptyState
                compact
                icon="user"
                title="No speakers yet"
                message="Add pastors, ministers and guest speakers with their photos and titles."
                action={
                  <Button size="sm" variant="primary" icon="plus" onClick={handleNew}>
                    New speaker
                  </Button>
                }
              />
            ) : (
              <div className="list list-scroll">
                {speakers.map((speaker) => (
                  <div
                    key={speaker.id}
                    className={`list-item${speaker.id === selectedId ? ' active' : ''}`}
                    style={{ cursor: 'pointer' }}
                    role="button"
                    tabIndex={0}
                    onClick={() => selectSpeaker(speaker)}
                    onKeyDown={(e) => {
                      if (e.target !== e.currentTarget) return;
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        selectSpeaker(speaker);
                      }
                    }}
                  >
                    <span
                      style={{
                        width: 38,
                        height: 38,
                        borderRadius: 10,
                        overflow: 'hidden',
                        flex: 'none',
                        background: 'var(--bg-input)',
                      }}
                    >
                      <MediaVisual
                        mediaId={speaker.photoMediaId}
                        mime={media.find((m) => m.id === speaker.photoMediaId)?.mime}
                        alt={speaker.name}
                        allowVideo={false}
                        fallbackIcon
                      />
                    </span>
                    <div className="grow">
                      <div className="list-item-title truncate">{speaker.name}</div>
                      <div className="list-item-sub truncate">{speaker.title || 'No title'}</div>
                    </div>
                    <IconButton
                      icon="eye"
                      label={`Preview lower third for ${speaker.name}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        previewSelected(speaker);
                      }}
                    />
                  </div>
                ))}
              </div>
            )}
          </Card>
        </div>

        <div className="col col-gap-lg">
          {nothingShown && selected && (
            <p className="small muted" style={{ marginTop: -4 }}>
              Nothing is currently shown — enable at least one element below (photo, name, title or
              description).
            </p>
          )}

          {selected ? (
            <Card
              title="Speaker details"
              description="Saved automatically. The photo is stored in the local media library."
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
              <div className="row-start" style={{ flexWrap: 'wrap' }}>
                <div style={{ width: 140 }}>
                  <div
                    style={{
                      width: 140,
                      height: 140,
                      borderRadius: 14,
                      overflow: 'hidden',
                      border: '1px solid var(--border)',
                      background: 'var(--bg-input)',
                      display: 'grid',
                      placeItems: 'center',
                    }}
                  >
                    <MediaVisual
                      mediaId={selected.photoMediaId}
                      mime={photoMime}
                      alt={selected.name}
                      allowVideo={false}
                      fallbackIcon
                    />
                  </div>
                </div>
                <div className="col grow" style={{ minWidth: 220 }}>
                  <div className="row-wrap">
                    <Button
                      icon="upload"
                      disabled={uploading}
                      onClick={() => fileInputRef.current?.click()}
                    >
                      {uploading ? 'Uploading…' : 'Upload photo'}
                    </Button>
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept="image/*"
                      style={{ display: 'none' }}
                      aria-label="Upload speaker photo"
                      onChange={(e) => void handlePhotoUpload(e.target.files?.[0])}
                    />
                    {selected.photoMediaId && (
                      <Button
                        icon="x"
                        variant="ghost"
                        onClick={() => updateSelected({ photoMediaId: undefined })}
                      >
                        Remove photo
                      </Button>
                    )}
                  </div>
                  <Field label="Or choose an existing image from the media library">
                    <Select
                      value={selected.photoMediaId ?? ''}
                      onChange={(e) =>
                        updateSelected({ photoMediaId: e.target.value || undefined })
                      }
                    >
                      <option value="">— No photo —</option>
                      {imageAssets.map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.name}
                        </option>
                      ))}
                    </Select>
                  </Field>
                </div>
              </div>

              <div className="form-grid" style={{ marginTop: 14 }}>
                <Field label="Full name">
                  <Input
                    value={selected.name}
                    onChange={(e) => updateSelected({ name: e.target.value })}
                    placeholder="e.g. Pastor John Adewale"
                  />
                </Field>
                <Field label="Title / ministerial position">
                  <Input
                    value={selected.title}
                    onChange={(e) => updateSelected({ title: e.target.value })}
                    placeholder="e.g. Senior Pastor, Guest Minister"
                  />
                </Field>
                <Field label="Description (optional)" className="span-2">
                  <Textarea
                    rows={2}
                    value={selected.description}
                    onChange={(e) => updateSelected({ description: e.target.value })}
                    placeholder="e.g. Guest speaker — Regional Overseer"
                  />
                </Field>
              </div>
            </Card>
          ) : (
            <Card>
              <EmptyState
                icon="user"
                title="Select or add a speaker"
                message="Speaker details appear as lower-third graphics over the presentation."
                action={
                  <Button variant="primary" icon="plus" onClick={handleNew}>
                    New speaker
                  </Button>
                }
              />
            </Card>
          )}

          <Card
            title="Elements & layout"
            description="Show or hide each element independently, or start from a preset. Colours, sizing and typography are in Settings → Pastor Card."
          >
            <div className="col col-gap-lg">
              <div className="row-wrap">
                <Button
                  size="sm"
                  icon="user"
                  variant={
                    !lowerThirdOptions.showPhoto &&
                    lowerThirdOptions.showName &&
                    !lowerThirdOptions.showTitle &&
                    !lowerThirdOptions.showDescription
                      ? 'primary'
                      : 'secondary'
                  }
                  onClick={() =>
                    setOptions({
                      showPhoto: false,
                      showName: true,
                      showTitle: false,
                      showDescription: false,
                    })
                  }
                >
                  Pastor name only
                </Button>
                <Button
                  size="sm"
                  icon="image"
                  variant={
                    lowerThirdOptions.showPhoto &&
                    !lowerThirdOptions.showName &&
                    !lowerThirdOptions.showTitle &&
                    !lowerThirdOptions.showDescription
                      ? 'primary'
                      : 'secondary'
                  }
                  onClick={() =>
                    setOptions({
                      showPhoto: true,
                      showName: false,
                      showTitle: false,
                      showDescription: false,
                    })
                  }
                >
                  Photograph only
                </Button>
                <Button
                  size="sm"
                  icon="user"
                  variant={
                    !lowerThirdOptions.showPhoto &&
                    lowerThirdOptions.showName &&
                    lowerThirdOptions.showTitle &&
                    !lowerThirdOptions.showDescription
                      ? 'primary'
                      : 'secondary'
                  }
                  onClick={() =>
                    setOptions({
                      showPhoto: false,
                      showName: true,
                      showTitle: true,
                      showDescription: false,
                    })
                  }
                >
                  Name and title
                </Button>
                <Button
                  size="sm"
                  icon="user"
                  variant={
                    lowerThirdOptions.showPhoto &&
                    lowerThirdOptions.showName &&
                    lowerThirdOptions.showTitle &&
                    !lowerThirdOptions.showDescription
                      ? 'primary'
                      : 'secondary'
                  }
                  onClick={() =>
                    setOptions({
                      showPhoto: true,
                      showName: true,
                      showTitle: true,
                      showDescription: false,
                    })
                  }
                >
                  Photo, name and title
                </Button>
              </div>
              <div className="grid-2">
                <Toggle
                  checked={lowerThirdOptions.showPhoto}
                  onChange={(showPhoto) => setOptions({ showPhoto })}
                  label="Show photograph"
                />
                <Toggle
                  checked={lowerThirdOptions.showName}
                  onChange={(showName) => setOptions({ showName })}
                  label="Show name"
                />
                <Toggle
                  checked={lowerThirdOptions.showTitle}
                  onChange={(showTitle) => setOptions({ showTitle })}
                  label="Show title / position"
                />
                <Toggle
                  checked={lowerThirdOptions.showDescription}
                  onChange={(showDescription) => setOptions({ showDescription })}
                  label="Show description"
                />
              </div>
              <Field label="Layout style">
                <Segmented
                  value={lowerThirdOptions.layout}
                  onChange={(layout) => setOptions({ layout })}
                  ariaLabel="Lower third layout"
                  options={[
                    { value: 'bar', label: 'Bar' },
                    { value: 'card', label: 'Card' },
                    { value: 'minimal', label: 'Minimal' },
                  ]}
                />
              </Field>
              <p className="tiny dim">
                Custom layouts are built by combining the element toggles with any layout style.
                Changes update the prepared Preview and internal preview automatically.
              </p>
            </div>
          </Card>
        </div>
      </div>

      <ConfirmDialog
        open={deleteTarget !== null}
        title="Delete speaker?"
        message={`"${deleteTarget?.name ?? ''}" will be removed. The uploaded photo stays in the media library.`}
        confirmLabel="Delete speaker"
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => {
          if (deleteTarget) {
            useAppStore.getState().deleteSpeaker(deleteTarget.id);
            if (selectedId === deleteTarget.id) setSelectedId(null);
            toast('Speaker deleted.');
          }
          setDeleteTarget(null);
        }}
      />
    </div>
  );
}
