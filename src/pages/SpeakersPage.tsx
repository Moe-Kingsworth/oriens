import { useEffect, useMemo, useRef, useState } from 'react';
import type { LiveState, Speaker } from '../types';
import { createSlide } from '../lib/slides/generate';
import { importMediaFile } from '../lib/mediaLibrary';
import { useAppStore } from '../store/appStore';
import { useLiveStore } from '../store/liveStore';
import { buildPreviewPresentation, usePreviewStore } from '../store/previewStore';
import { prepareSpeakerPreview, syncPreviewToChannel } from '../lib/live/previewBridge';
import { toast } from '../store/uiStore';
import {
  Badge,
  Button,
  Card,
  ColorField,
  ConfirmDialog,
  EmptyState,
  Field,
  IconButton,
  Input,
  PageHeader,
  RangeField,
  Segmented,
  Select,
  Textarea,
  Toggle,
} from '../components/ui';
import { MediaVisual } from '../components/presentation/MediaVisual';
import { PresentationStage } from '../components/presentation/PresentationStage';

export function SpeakersPage() {
  const speakers = useAppStore((s) => s.data.speakers);
  const media = useAppStore((s) => s.data.media);
  const settings = useAppStore((s) => s.data.settings);
  const lowerThirdOptions = settings.lowerThird;
  const appearance = settings.theme.lowerThird;
  const liveState = useLiveStore((s) => s.liveState);
  const preview = usePreviewStore();

  const [selectedId, setSelectedId] = useState<string | null>(speakers[0]?.id ?? null);
  const [deleteTarget, setDeleteTarget] = useState<Speaker | null>(null);
  const [uploading, setUploading] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const selected = speakers.find((s) => s.id === selectedId) ?? null;
  const imageAssets = media.filter((m) => m.mime.startsWith('image/'));

  useEffect(() => {
    if (!selected && speakers.length > 0) setSelectedId(speakers[0].id);
  }, [selected, speakers]);

  // Editing the selected speaker refreshes the shared Preview (and OBS Preview)
  // when that Pastor Card is the prepared Preview content.
  useEffect(() => {
    if (!selected) return;
    const current = usePreviewStore.getState();
    if (current.speakerCard && current.sourceId === selected.id) {
      usePreviewStore.getState().setSpeakerPreview(selected, selected.id);
      syncPreviewToChannel();
    }
  }, [selected]);

  const updateSelected = (patch: Partial<Speaker>) => {
    if (!selected) return;
    useAppStore.getState().updateSpeaker(selected.id, patch);
  };

  const setOptions = (patch: Partial<typeof lowerThirdOptions>) =>
    useAppStore.getState().updateLowerThirdOptions(patch);
  const setAppearance = (patch: Partial<typeof appearance>) =>
    useAppStore.getState().updateLowerThirdAppearance(patch);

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
    toast(`Speaker card prepared in OBS Preview: ${speaker.name}`);
  };

  const selectSpeaker = (speaker: Speaker) => {
    setSelectedId(speaker.id);
    prepareSpeakerPreview(speaker, speaker.id);
  };

  const clearPreparedPreview = () => {
    usePreviewStore.getState().clearPreview();
    syncPreviewToChannel();
    toast('Preview cleared.');
  };

  const previewSlide =
    liveState.slide ??
    createSlide('title', {
      kicker: 'SERVICE',
      title: 'Welcome to Service',
      body: 'Lower third preview over the current theme',
    });
  const photoMime = selected?.photoMediaId
    ? (media.find((m) => m.id === selected.photoMediaId)?.mime ?? 'image/png')
    : '';
  const previewState: LiveState = {
    ...liveState,
    mode: 'live',
    slide: previewSlide,
    sourceTitle: 'Lower third preview',
    ticker: { ...liveState.ticker, enabled: false },
    mediaTypes: {
      ...liveState.mediaTypes,
      ...(selected?.photoMediaId ? { [selected.photoMediaId]: photoMime } : {}),
    },
    lowerThird: {
      visible: true,
      name: selected?.name || 'Pastor Name',
      title: selected?.title || 'Senior Pastor',
      description: selected?.description || '',
      photoMediaId: selected?.photoMediaId,
      options: { ...lowerThirdOptions },
      appearance: { ...appearance },
    },
  };

  const sharedSpeakerPreview = useMemo(() => {
    if (!preview.speakerCard || preview.sourceId !== selected?.id) return null;
    return buildPreviewPresentation(preview, settings, media, liveState);
  }, [preview, selected?.id, settings, media, liveState]);
  const speakerPreviewState = sharedSpeakerPreview ?? previewState;

  const nothingShown =
    !(lowerThirdOptions.showPhoto && selected?.photoMediaId) &&
    !(lowerThirdOptions.showName && (selected?.name || 'Pastor Name')) &&
    !(lowerThirdOptions.showTitle && (selected?.title || 'Senior Pastor')) &&
    !(lowerThirdOptions.showDescription && selected?.description);

  return (
    <div className="page">
      <PageHeader
        title="Speakers & Lower Thirds"
        subtitle="Store speaker names, ministerial titles and photographs, then display them as polished lower-third graphics over any slide."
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
            <Button icon="eyeOff" disabled={!preview.speakerCard} onClick={clearPreparedPreview}>
              Clear preview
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

          <Card title="Preview status">
            <div className="obs-status-row">
              <span className={`status-dot${preview.speakerCard ? ' ready' : ''}`} />
              <span className="grow">
                {preview.speakerCard
                  ? `Prepared in OBS Preview: ${preview.speakerCard.name}`
                  : 'No speaker card prepared in Preview'}
              </span>
            </div>
            {preview.speakerCard && (
              <Button
                size="sm"
                icon="eyeOff"
                style={{ marginTop: 10 }}
                onClick={clearPreparedPreview}
              >
                Clear preview
              </Button>
            )}
          </Card>
        </div>

        <div className="col col-gap-lg">
          <Card
            title="Lower third preview"
            description="Preview with the selected speaker and current appearance settings, published to OBS Preview."
          >
            <div className="stage-frame">
              <PresentationStage state={speakerPreviewState} variant="preview" />
            </div>
            {nothingShown && (
              <p className="small muted" style={{ marginTop: 8 }}>
                Nothing is currently shown — enable at least one element below (photo, name, title
                or description).
              </p>
            )}
          </Card>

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
            description="Show or hide each element independently, or start from a preset. These options apply to every lower third."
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
                Changes update the prepared Preview and OBS Preview automatically.
              </p>
            </div>
          </Card>

          <Card title="Lower third appearance">
            <p className="small muted" style={{ marginBottom: 10 }}>
              Complete card sizing — scale, dimensions, position, spacing, image and typography — is
              in <strong>Settings → Pastor Card</strong>.
            </p>
            <div className="form-grid">
              <ColorField
                label="Panel background"
                value={appearance.backgroundColor}
                onChange={(backgroundColor) => setAppearance({ backgroundColor })}
              />
              <ColorField
                label="Name colour"
                value={appearance.textColor}
                onChange={(textColor) => setAppearance({ textColor })}
              />
              <ColorField
                label="Title colour"
                value={appearance.titleColor}
                onChange={(titleColor) => setAppearance({ titleColor })}
              />
              <ColorField
                label="Accent colour"
                value={appearance.accentColor}
                onChange={(accentColor) => setAppearance({ accentColor })}
              />
              <RangeField
                label="Name font size"
                value={appearance.fontSize}
                min={16}
                max={180}
                unit="px"
                onChange={(fontSize) => setAppearance({ fontSize })}
              />
              <RangeField
                label="Corner radius"
                value={appearance.radius}
                min={0}
                max={120}
                unit="px"
                onChange={(radius) => setAppearance({ radius })}
              />
              <Field label="Horizontal position">
                <Segmented
                  value={appearance.position}
                  onChange={(position) => setAppearance({ position })}
                  ariaLabel="Lower third position"
                  options={[
                    { value: 'left', label: 'Left' },
                    { value: 'center', label: 'Centre' },
                    { value: 'right', label: 'Right' },
                  ]}
                />
              </Field>
              <div className="row" style={{ alignItems: 'flex-end' }}>
                <Badge tone="gold">Preview updates</Badge>
              </div>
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
