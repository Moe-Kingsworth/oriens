import { useEffect, useMemo, useRef, useState } from 'react';
import type { MediaAsset, MediaCategory } from '../types';
import {
  CATEGORY_LABELS,
  acceptForCategory,
  formatBytes,
  importMediaFile,
  suggestCategory,
} from '../lib/mediaLibrary';
import { getMediaUrl, useMediaUrl } from '../lib/media';
import { useAppStore } from '../store/appStore';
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
  Notice,
  PageHeader,
  SearchInput,
  Select,
} from '../components/ui';
import { Icon } from '../components/ui/Icon';

const CATEGORIES: MediaCategory[] = [
  'image',
  'logo',
  'background',
  'video',
  'document',
  'speaker-photo',
  'asset',
];

function MediaThumb({ asset }: { asset: MediaAsset }) {
  const url = useMediaUrl(asset.id);
  const isVideo = asset.mime.startsWith('video/');
  if (!url) {
    return (
      <div className="col" style={{ alignItems: 'center', gap: 4 }}>
        <Icon
          name={isVideo ? 'film' : asset.mime === 'application/pdf' ? 'file' : 'image'}
          size={26}
        />
        <span className="tiny dim">Loading…</span>
      </div>
    );
  }
  if (asset.mime.startsWith('image/')) {
    return <img src={url} alt={asset.name} loading="lazy" />;
  }
  if (isVideo) {
    return <video src={url} muted playsInline preload="metadata" />;
  }
  return (
    <div className="col" style={{ alignItems: 'center', gap: 4 }}>
      <Icon name={asset.mime === 'application/pdf' ? 'file' : 'notes'} size={28} />
      <span className="tiny dim">{asset.mime || 'File'}</span>
    </div>
  );
}

function PreviewContent({ asset }: { asset: MediaAsset }) {
  const url = useMediaUrl(asset.id);
  const [text, setText] = useState<string | null>(null);
  const isText = asset.mime.startsWith('text/') || /\.(txt|md|csv)$/i.test(asset.name);
  const isPdf = asset.mime === 'application/pdf' || asset.name.toLowerCase().endsWith('.pdf');
  const isImage = asset.mime.startsWith('image/');
  const isVideo = asset.mime.startsWith('video/');

  useEffect(() => {
    let cancelled = false;
    setText(null);
    if (!url || !isText) return;
    fetch(url)
      .then((r) => r.text())
      .then((value) => {
        if (!cancelled) setText(value.slice(0, 20000));
      })
      .catch(() => {
        if (!cancelled) setText('Could not read text preview.');
      });
    return () => {
      cancelled = true;
    };
  }, [url, isText]);

  if (!url) return <EmptyState compact icon="folder" title="Loading preview…" />;
  if (isImage) {
    return (
      <img
        src={url}
        alt={asset.name}
        style={{
          maxWidth: '100%',
          maxHeight: '58vh',
          display: 'block',
          margin: '0 auto',
          borderRadius: 8,
        }}
      />
    );
  }
  if (isVideo) {
    return (
      <video
        src={url}
        controls
        playsInline
        style={{
          maxWidth: '100%',
          maxHeight: '58vh',
          display: 'block',
          margin: '0 auto',
          borderRadius: 8,
        }}
      />
    );
  }
  if (isPdf) {
    return <iframe className="doc-preview-frame" src={url} title={`Preview of ${asset.name}`} />;
  }
  if (isText) {
    return <div className="doc-text-preview">{text ?? 'Loading text…'}</div>;
  }
  return (
    <Notice tone="info">
      In-browser preview isn’t available for this file type. Use “Open in new tab” to view it with
      an external application.
    </Notice>
  );
}

export function MediaPage() {
  const media = useAppStore((s) => s.data.media);
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<'all' | MediaCategory>('all');
  const [uploadCategory, setUploadCategory] = useState<'auto' | MediaCategory>('auto');
  const [uploading, setUploading] = useState(false);
  const [uploadResults, setUploadResults] = useState<string[]>([]);
  const [previewId, setPreviewId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<MediaAsset | null>(null);
  const [dragActive, setDragActive] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return media.filter((m) => {
      if (categoryFilter !== 'all' && m.category !== categoryFilter) return false;
      if (q && !`${m.name}\n${m.tags.join(' ')}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [media, search, categoryFilter]);

  const previewAsset = media.find((m) => m.id === previewId) ?? null;
  const totalBytes = useMemo(() => media.reduce((sum, m) => sum + m.size, 0), [media]);

  const handleFiles = async (files: FileList | File[] | null) => {
    if (!files) return;
    const list = Array.from(files);
    if (list.length === 0) return;
    setUploading(true);
    const results: string[] = [];
    let added = 0;
    let duplicates = 0;
    let errors = 0;
    for (const file of list) {
      const category =
        uploadCategory === 'auto' ? suggestCategory(file.type || '', file.name) : uploadCategory;
      const result = await importMediaFile(file, category);
      if (result.error) {
        errors++;
        results.push(`✗ ${file.name}: ${result.error}`);
      } else if (result.duplicate && result.asset) {
        duplicates++;
        results.push(
          `↺ ${file.name}: already in the library as “${result.asset.name}” — reused instead of duplicating.`,
        );
      } else if (result.asset) {
        added++;
        results.push(
          `✓ ${file.name}: uploaded as ${CATEGORY_LABELS[category]}${result.warning ? ` — ${result.warning}` : ''}`,
        );
      }
    }
    setUploadResults(results);
    setUploading(false);
    if (fileInputRef.current) fileInputRef.current.value = '';
    if (added > 0 || duplicates > 0) {
      toast(
        `Upload complete: ${added} added${duplicates ? `, ${duplicates} duplicate${duplicates === 1 ? '' : 's'} reused` : ''}${errors ? `, ${errors} failed` : ''}.`,
        errors ? 'error' : 'success',
      );
    } else if (errors > 0) {
      toast('No files were uploaded. See the messages above.', 'error');
    }
  };

  const handleDelete = (asset: MediaAsset) => {
    useAppStore.getState().deleteMediaAsset(asset.id);
    const settings = useAppStore.getState().data.settings;
    if (settings.theme.backgroundImageId === asset.id) {
      useAppStore.getState().updateTheme({ backgroundImageId: null });
    }
    if (previewId === asset.id) setPreviewId(null);
    toast('File deleted from the media library.');
  };

  return (
    <div className="page">
      <PageHeader
        title="Media Library"
        subtitle="Upload images, logos, backgrounds, videos and documents once and reuse them across presentations, announcements, testimonies, speakers and themes."
        actions={
          <Badge tone="gold" icon="folder">
            {media.length} file{media.length === 1 ? '' : 's'} · {formatBytes(totalBytes)}
          </Badge>
        }
      />

      <Card
        title="Upload files"
        description="Files are stored locally in this browser. Duplicate files are detected by content hash and reused."
      >
        <div className="col">
          <div
            className="upload-drop"
            style={
              dragActive
                ? { borderColor: 'var(--gold)', background: 'rgba(240,180,41,0.06)' }
                : undefined
            }
            onDragOver={(e) => {
              e.preventDefault();
              setDragActive(true);
            }}
            onDragLeave={() => setDragActive(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragActive(false);
              void handleFiles(e.dataTransfer.files);
            }}
          >
            <Field label="Upload as" style={{ minWidth: 190 }}>
              <Select
                value={uploadCategory}
                onChange={(e) => setUploadCategory(e.target.value as 'auto' | MediaCategory)}
              >
                <option value="auto">Auto-detect from file type</option>
                {CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {CATEGORY_LABELS[c]}
                  </option>
                ))}
              </Select>
            </Field>
            <input
              ref={fileInputRef}
              type="file"
              multiple
              accept={uploadCategory === 'auto' ? undefined : acceptForCategory(uploadCategory)}
              style={{ display: 'none' }}
              aria-label="Upload media files"
              onChange={(e) => void handleFiles(e.target.files)}
            />
            <Button
              variant="primary"
              icon="upload"
              disabled={uploading}
              onClick={() => fileInputRef.current?.click()}
            >
              {uploading ? 'Uploading…' : 'Choose files'}
            </Button>
            <span className="small muted grow" style={{ minWidth: 180 }}>
              Drag and drop files here. Images, logos, backgrounds, videos, PDFs and documents are
              supported (up to 250 MB each).
            </span>
          </div>

          {uploadResults.length > 0 && (
            <div className="col col-gap-sm">
              <div className="row-between">
                <span className="section-label" style={{ marginBottom: 0 }}>
                  Last upload
                </span>
                <Button size="sm" variant="ghost" onClick={() => setUploadResults([])}>
                  Dismiss
                </Button>
              </div>
              <Notice
                tone={uploadResults.some((r) => r.startsWith('✗')) ? 'warning' : 'success'}
                icon="check"
              >
                <ul style={{ margin: 0, paddingLeft: 18 }}>
                  {uploadResults.map((line, i) => (
                    <li key={i}>{line}</li>
                  ))}
                </ul>
              </Notice>
            </div>
          )}
        </div>
      </Card>

      <Card
        title={`Files (${filtered.length}${filtered.length !== media.length ? ` of ${media.length}` : ''})`}
      >
        <div className="col col-gap-lg">
          <div className="row-wrap">
            <SearchInput
              value={search}
              onChange={setSearch}
              placeholder="Search by name or tag…"
              ariaLabel="Search media library"
              className="grow"
            />
            <div className="row-wrap">
              <button
                type="button"
                className={`chip${categoryFilter === 'all' ? ' active' : ''}`}
                onClick={() => setCategoryFilter('all')}
              >
                All
              </button>
              {CATEGORIES.map((c) => {
                const count = media.filter((m) => m.category === c).length;
                if (count === 0 && categoryFilter !== c) return null;
                return (
                  <button
                    key={c}
                    type="button"
                    className={`chip${categoryFilter === c ? ' active' : ''}`}
                    onClick={() => setCategoryFilter(c)}
                  >
                    {CATEGORY_LABELS[c]} ({count})
                  </button>
                );
              })}
            </div>
          </div>

          {media.length === 0 ? (
            <EmptyState
              icon="folder"
              title="The media library is empty"
              message="Upload speaker photographs, announcement images, backgrounds, logos, videos or testimony documents to reuse them across ORIENS."
              action={
                <Button
                  variant="primary"
                  icon="upload"
                  onClick={() => fileInputRef.current?.click()}
                >
                  Upload files
                </Button>
              }
            />
          ) : filtered.length === 0 ? (
            <EmptyState
              compact
              icon="search"
              title="No files match your filters"
              message="Try a different search or category."
            />
          ) : (
            <div className="media-grid">
              {filtered.map((asset) => (
                <div className="media-card" key={asset.id}>
                  <div
                    className="media-thumb"
                    style={{ cursor: 'pointer' }}
                    onClick={() => setPreviewId(asset.id)}
                    role="button"
                    tabIndex={0}
                    aria-label={`Preview ${asset.name}`}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        setPreviewId(asset.id);
                      }
                    }}
                  >
                    <MediaThumb asset={asset} />
                  </div>
                  <div className="media-info">
                    <span className="media-name" title={asset.name}>
                      {asset.name}
                    </span>
                    <div className="row-between">
                      <Badge>{CATEGORY_LABELS[asset.category]}</Badge>
                      <span className="tiny dim">{formatBytes(asset.size)}</span>
                    </div>
                    <div className="row">
                      <Button size="sm" icon="eye" onClick={() => setPreviewId(asset.id)}>
                        Preview
                      </Button>
                      <IconButton
                        icon="trash"
                        label={`Delete ${asset.name}`}
                        variant="danger"
                        onClick={() => setDeleteTarget(asset)}
                      />
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </Card>

      <Modal
        open={previewAsset !== null}
        title={previewAsset?.name ?? 'Preview'}
        onClose={() => setPreviewId(null)}
        size="lg"
        footer={
          previewAsset ? (
            <>
              <Button
                icon="external"
                onClick={() => {
                  void getMediaUrl(previewAsset.id).then((url) => {
                    if (url) window.open(url, '_blank', 'noopener');
                  });
                }}
              >
                Open in new tab
              </Button>
              <Button
                variant="danger"
                icon="trash"
                onClick={() => {
                  setDeleteTarget(previewAsset);
                  setPreviewId(null);
                }}
              >
                Delete
              </Button>
              <Button variant="primary" onClick={() => setPreviewId(null)}>
                Done
              </Button>
            </>
          ) : undefined
        }
      >
        {previewAsset && (
          <div className="col col-gap-lg">
            <PreviewContent asset={previewAsset} />
            <div className="form-grid">
              <Field label="File name">
                <Input
                  value={previewAsset.name}
                  onChange={(e) =>
                    useAppStore
                      .getState()
                      .updateMediaAsset(previewAsset.id, { name: e.target.value })
                  }
                />
              </Field>
              <Field label="Category">
                <Select
                  value={previewAsset.category}
                  onChange={(e) =>
                    useAppStore.getState().updateMediaAsset(previewAsset.id, {
                      category: e.target.value as MediaCategory,
                    })
                  }
                >
                  {CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {CATEGORY_LABELS[c]}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Tags" hint="Comma separated; searchable in the library">
                <Input
                  value={previewAsset.tags.join(', ')}
                  onChange={(e) =>
                    useAppStore.getState().updateMediaAsset(previewAsset.id, {
                      tags: e.target.value
                        .split(',')
                        .map((t) => t.trim())
                        .filter(Boolean),
                    })
                  }
                />
              </Field>
              <Field label="Details">
                <span className="small muted" style={{ paddingTop: 8 }}>
                  {previewAsset.mime || 'Unknown type'} · {formatBytes(previewAsset.size)} ·
                  uploaded {new Date(previewAsset.createdAt).toLocaleDateString()}
                </span>
              </Field>
            </div>
          </div>
        )}
      </Modal>

      <ConfirmDialog
        open={deleteTarget !== null}
        title="Delete file?"
        message={`"${deleteTarget?.name ?? ''}" will be removed from the media library. Slides or themes that referenced it will no longer display it.`}
        confirmLabel="Delete file"
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => {
          if (deleteTarget) handleDelete(deleteTarget);
          setDeleteTarget(null);
        }}
      />
    </div>
  );
}
