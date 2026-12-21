import type { MediaAsset, MediaCategory } from '../types';
import { useAppStore } from '../store/appStore';
import { readBlobArrayBuffer } from './bytes';
import { getRepository } from './storage/repository';
import { newId } from './id';
import { syncMediaToRelay } from './live/mediaRelay';

export const MAX_MEDIA_BYTES = 250 * 1024 * 1024; // 250 MB per file
export const RELAY_SAFE_BYTES = 140 * 1024 * 1024;

const EXTENSIONS = {
  image: ['png', 'jpg', 'jpeg', 'webp', 'gif', 'svg', 'bmp', 'avif'],
  video: ['mp4', 'webm', 'ogv', 'mov', 'm4v'],
  document: ['pdf', 'txt', 'md', 'rtf', 'doc', 'docx', 'ppt', 'pptx', 'xls', 'xlsx', 'csv'],
};

const MIME_PREFIXES: Record<MediaCategory, string[]> = {
  image: ['image/'],
  logo: ['image/'],
  background: ['image/', 'video/'],
  'speaker-photo': ['image/'],
  video: ['video/'],
  document: [
    'application/pdf',
    'text/',
    'application/msword',
    'application/vnd.openxmlformats',
    'application/vnd.ms-',
    'application/rtf',
  ],
  asset: ['image/', 'video/', 'application/pdf', 'text/', 'application/vnd.', 'application/msword'],
};

export const CATEGORY_LABELS: Record<MediaCategory, string> = {
  image: 'Image',
  logo: 'Logo',
  background: 'Background',
  video: 'Video',
  document: 'Document',
  'speaker-photo': 'Speaker photo',
  asset: 'Asset',
};

export function fileExtension(name: string): string {
  const idx = name.lastIndexOf('.');
  return idx >= 0 ? name.slice(idx + 1).toLowerCase() : '';
}

export function validateMediaFile(
  file: Pick<File, 'name' | 'type' | 'size'>,
  category: MediaCategory,
): { valid: boolean; error?: string } {
  if (file.size <= 0) return { valid: false, error: 'The file is empty.' };
  if (file.size > MAX_MEDIA_BYTES) {
    const mb = Math.round(MAX_MEDIA_BYTES / (1024 * 1024));
    return { valid: false, error: `File is larger than the ${mb} MB limit.` };
  }
  const mime = (file.type || '').toLowerCase();
  const ext = fileExtension(file.name);
  const prefixes = MIME_PREFIXES[category];
  const allowedExts =
    category === 'image' ||
    category === 'logo' ||
    category === 'background' ||
    category === 'speaker-photo'
      ? [...EXTENSIONS.image, ...(category === 'background' ? EXTENSIONS.video : [])]
      : category === 'video'
        ? EXTENSIONS.video
        : category === 'document'
          ? EXTENSIONS.document
          : [...EXTENSIONS.image, ...EXTENSIONS.video, ...EXTENSIONS.document];
  if (mime) {
    const mimeOk = prefixes.some((p) => mime.startsWith(p));
    if (!mimeOk) {
      return {
        valid: false,
        error: `This file type (${file.type || 'unknown'}) is not supported here.`,
      };
    }
    if (category === 'document' && mime === 'image/svg+xml') {
      return { valid: false, error: 'SVG files are not accepted as documents.' };
    }
    return { valid: true };
  }
  if (!allowedExts.includes(ext)) {
    return { valid: false, error: `This file type (.${ext || 'unknown'}) is not supported here.` };
  }
  return { valid: true };
}

export function suggestCategory(mime: string, name = ''): MediaCategory {
  const m = mime.toLowerCase();
  if (m.startsWith('video/')) return 'video';
  if (
    m === 'application/pdf' ||
    m.startsWith('text/') ||
    m.startsWith('application/vnd.') ||
    m.startsWith('application/msword')
  ) {
    return 'document';
  }
  if (m.startsWith('image/')) {
    const lower = name.toLowerCase();
    if (lower.includes('logo')) return 'logo';
    if (lower.includes('background') || lower.includes('bg')) return 'background';
    return 'image';
  }
  return 'asset';
}

async function sha256Hex(buffer: ArrayBuffer): Promise<string> {
  if (
    typeof crypto !== 'undefined' &&
    crypto.subtle &&
    typeof crypto.subtle.digest === 'function'
  ) {
    const digest = await crypto.subtle.digest('SHA-256', buffer);
    return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
  }
  // Fallback hash for environments without SubtleCrypto.
  const bytes = new Uint8Array(buffer);
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  for (let i = 0; i < bytes.length; i++) {
    h1 = Math.imul(h1 ^ bytes[i], 0x01000193) >>> 0;
    h2 = Math.imul(h2 + bytes[i], 0x85ebca6b) >>> 0;
  }
  return `${h1.toString(16).padStart(8, '0')}${h2.toString(16).padStart(8, '0')}${bytes.length.toString(16)}`;
}

export async function hashBlob(blob: Blob): Promise<string> {
  const buffer = await readBlobArrayBuffer(blob);
  return sha256Hex(buffer);
}

export interface MediaImportResult {
  asset?: MediaAsset;
  duplicate?: boolean;
  error?: string;
  warning?: string;
}

/**
 * Validate, deduplicate (by content hash + size), store and register a file.
 * Identical files reuse the existing media asset instead of uploading again.
 */
export async function importMediaFile(
  file: File,
  category: MediaCategory,
): Promise<MediaImportResult> {
  const validation = validateMediaFile(file, category);
  if (!validation.valid) return { error: validation.error };
  try {
    const hash = await hashBlob(file);
    const existing = useAppStore
      .getState()
      .data.media.find((m) => m.hash === hash && m.size === file.size);
    if (existing) {
      return { asset: existing, duplicate: true };
    }
    const id = newId('media');
    await getRepository().saveMediaBlob(id, file);
    const asset = useAppStore.getState().addMediaAsset({
      id,
      name: file.name || 'Untitled file',
      category,
      mime: file.type || 'application/octet-stream',
      size: file.size,
      hash,
      tags: [],
    });
    if (file.size <= RELAY_SAFE_BYTES) void syncMediaToRelay([asset.id]);
    const warning =
      file.size > RELAY_SAFE_BYTES
        ? 'Large file: it works in browser output, but may exceed the OBS live relay cache limit.'
        : undefined;
    return { asset, warning };
  } catch (err) {
    return { error: err instanceof Error ? err.message : 'Upload failed.' };
  }
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return '';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

export function acceptForCategory(category: MediaCategory): string {
  switch (category) {
    case 'video':
      return 'video/*';
    case 'document':
      return '.pdf,.txt,.md,.rtf,.doc,.docx,.ppt,.pptx,.xls,.xlsx,.csv,application/pdf,text/plain';
    case 'speaker-photo':
    case 'image':
    case 'logo':
      return 'image/*';
    case 'background':
      return 'image/*,video/*';
    default:
      return 'image/*,video/*,.pdf,.txt,.doc,.docx,.ppt,.pptx';
  }
}
