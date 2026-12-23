import type { AppData, BibleTranslation, Hymn, MediaAsset } from '../types';
import { readBlobArrayBuffer } from './bytes';
import { newId, nowIso } from './id';
import { normalizeAppData } from './storage/normalize';
import type { OriensRepository } from './storage/repository';

export const BACKUP_APP_ID = 'oriens';
/** Backups exported by the previous SHILOH name remain importable. */
export const LEGACY_BACKUP_APP_IDS = ['shiloh'];
export const BACKUP_KIND = 'backup';
export const BACKUP_VERSION = 1;
export const HYMN_COLLECTION_KIND = 'hymn-collection';
export const MAX_INLINE_MEDIA_BYTES = 20 * 1024 * 1024;

export interface BackupMediaEntry {
  asset: MediaAsset;
  dataUrl: string;
}

export interface BackupFile {
  app: typeof BACKUP_APP_ID;
  kind: typeof BACKUP_KIND;
  version: typeof BACKUP_VERSION;
  exportedAt: string;
  data: AppData;
  translations: BibleTranslation[];
  media: BackupMediaEntry[];
  skippedMedia: { name: string; reason: string }[];
}

export interface BackupOptions {
  includeMedia?: boolean;
  includeTranslations?: boolean;
  maxInlineMediaBytes?: number;
}

export async function blobToDataUrl(blob: Blob): Promise<string> {
  const buffer = await readBlobArrayBuffer(blob);
  const bytes = new Uint8Array(buffer);
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  const base64 = btoa(binary);
  return `data:${blob.type || 'application/octet-stream'};base64,${base64}`;
}

export function dataUrlToBlob(dataUrl: string, fallbackMime = 'application/octet-stream'): Blob {
  const match = dataUrl.match(/^data:([^;,]+)?(;base64)?,(.*)$/s);
  if (!match) throw new Error('Invalid media data URL in backup.');
  const mime = match[1] || fallbackMime;
  if (match[2]) {
    const binary = atob(match[3]);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    return new Blob([bytes], { type: mime });
  }
  return new Blob([decodeURIComponent(match[3])], { type: mime });
}

/**
 * Create a complete JSON backup: library data, settings, translations and
 * (optionally) media files encoded inline. Very large media files are skipped
 * and reported rather than silently truncated.
 */
export async function exportBackup(
  data: AppData,
  repo: OriensRepository,
  options: BackupOptions = {},
): Promise<{ backup: BackupFile; json: string }> {
  const includeMedia = options.includeMedia ?? true;
  const includeTranslations = options.includeTranslations ?? true;
  const maxInline = options.maxInlineMediaBytes ?? MAX_INLINE_MEDIA_BYTES;
  const translations: BibleTranslation[] = [];
  if (includeTranslations) {
    for (const meta of data.translations) {
      const translation = await repo.loadTranslation(meta.id);
      if (translation) translations.push(translation);
    }
  }
  const media: BackupMediaEntry[] = [];
  const skippedMedia: { name: string; reason: string }[] = [];
  if (includeMedia) {
    for (const asset of data.media) {
      if (asset.size > maxInline) {
        skippedMedia.push({
          name: asset.name,
          reason: `Larger than ${Math.round(maxInline / (1024 * 1024))} MB inline limit`,
        });
        continue;
      }
      const blob = await repo.loadMediaBlob(asset.id);
      if (!blob) {
        skippedMedia.push({ name: asset.name, reason: 'File data missing from local storage' });
        continue;
      }
      media.push({ asset, dataUrl: await blobToDataUrl(blob) });
    }
  }
  const backup: BackupFile = {
    app: BACKUP_APP_ID,
    kind: BACKUP_KIND,
    version: BACKUP_VERSION,
    exportedAt: nowIso(),
    data,
    translations,
    media,
    skippedMedia,
  };
  return { backup, json: JSON.stringify(backup, null, 2) };
}

export interface BackupImportResult {
  data: AppData;
  mediaImported: number;
  translationsImported: number;
  skippedMedia: number;
}

/** Validate and restore a backup, saving media blobs and translations. */
export async function importBackup(
  text: string,
  repo: OriensRepository,
): Promise<BackupImportResult> {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new Error('The backup file is not valid JSON.');
  }
  if (!parsed || typeof parsed !== 'object')
    throw new Error('The backup file is empty or invalid.');
  const obj = parsed as Partial<BackupFile>;
  if (!isAcceptedAppId(obj.app) || obj.kind !== BACKUP_KIND) {
    throw new Error('This is not an ORIENS backup file.');
  }
  if (obj.version !== BACKUP_VERSION) {
    throw new Error(`Unsupported backup version: ${String(obj.version)}`);
  }
  if (!obj.data || typeof obj.data !== 'object') {
    throw new Error('The backup file does not contain application data.');
  }
  const data = normalizeAppData(obj.data);
  let mediaImported = 0;
  let skippedMedia = 0;
  if (Array.isArray(obj.media)) {
    for (const entry of obj.media) {
      if (!entry || typeof entry !== 'object' || !entry.asset?.id || !entry.dataUrl) {
        skippedMedia++;
        continue;
      }
      try {
        const blob = dataUrlToBlob(entry.dataUrl, entry.asset.mime);
        await repo.saveMediaBlob(entry.asset.id, blob);
        if (!data.media.some((m) => m.id === entry.asset.id)) {
          data.media.push(entry.asset);
        }
        mediaImported++;
      } catch {
        skippedMedia++;
      }
    }
  }
  let translationsImported = 0;
  if (Array.isArray(obj.translations)) {
    for (const translation of obj.translations) {
      if (!translation?.meta?.id || !translation.books) continue;
      await repo.saveTranslation(translation);
      if (!data.translations.some((t) => t.id === translation.meta.id)) {
        data.translations.push(translation.meta);
      }
      translationsImported++;
    }
  }
  return {
    data,
    mediaImported,
    translationsImported,
    skippedMedia: skippedMedia + (Array.isArray(obj.skippedMedia) ? obj.skippedMedia.length : 0),
  };
}

/* --------------------------- Hymn collections ---------------------------- */

export interface HymnCollectionFile {
  app: typeof BACKUP_APP_ID;
  kind: typeof HYMN_COLLECTION_KIND;
  version: 1;
  exportedAt: string;
  collection?: string;
  hymns: Omit<Hymn, 'id' | 'createdAt' | 'updatedAt'>[];
}

export function exportHymnCollection(hymns: Hymn[], collection?: string): string {
  const file: HymnCollectionFile = {
    app: BACKUP_APP_ID,
    kind: HYMN_COLLECTION_KIND,
    version: 1,
    exportedAt: nowIso(),
    collection,
    hymns: hymns.map(({ id: _id, createdAt: _createdAt, updatedAt: _updatedAt, ...rest }) => rest),
  };
  return JSON.stringify(file, null, 2);
}

function normalizeHymnInput(raw: unknown): Hymn | null {
  if (!raw || typeof raw !== 'object') return null;
  const input = raw as Record<string, unknown>;
  const title = typeof input.title === 'string' ? input.title.trim() : '';
  if (!title) return null;
  let verses: string[] = [];
  if (Array.isArray(input.verses)) {
    verses = input.verses
      .map((v) => (typeof v === 'string' ? v : ''))
      .filter((v) => v.trim() !== '');
  } else if (typeof input.verses === 'string') {
    verses = input.verses
      .split(/\n\s*\n/)
      .map((v) => v.trim())
      .filter(Boolean);
  } else if (typeof input.lyrics === 'string') {
    verses = input.lyrics
      .split(/\n\s*\n/)
      .map((v) => v.trim())
      .filter(Boolean);
  }
  const refrain =
    typeof input.refrain === 'string'
      ? input.refrain
      : typeof input.chorus === 'string'
        ? input.chorus
        : '';
  const tags = Array.isArray(input.tags)
    ? input.tags.filter((t): t is string => typeof t === 'string')
    : [];
  const ts = nowIso();
  return {
    id: newId('hymn'),
    title,
    author: typeof input.author === 'string' ? input.author : '',
    composer: typeof input.composer === 'string' ? input.composer : '',
    verses,
    refrain,
    tags,
    collection: typeof input.collection === 'string' ? input.collection : '',
    createdAt: ts,
    updatedAt: ts,
  };
}

function isAcceptedAppId(app: unknown): boolean {
  return app === BACKUP_APP_ID || LEGACY_BACKUP_APP_IDS.includes(String(app));
}

/**
 * Parse an exported hymn collection (ORIENS format, or a plain array of hymn
 * objects with title/verses/refrain). Imported hymns get fresh ids.
 */
export function parseHymnCollection(text: string): { hymns: Hymn[]; skipped: number } {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new Error('The hymn collection file is not valid JSON.');
  }
  let rawList: unknown[] = [];
  if (Array.isArray(parsed)) {
    rawList = parsed;
  } else if (parsed && typeof parsed === 'object') {
    const obj = parsed as Partial<HymnCollectionFile>;
    if (obj.app && !isAcceptedAppId(obj.app)) {
      throw new Error('This file is not an ORIENS hymn collection.');
    }
    if (!Array.isArray(obj.hymns)) {
      throw new Error('The file does not contain a "hymns" list.');
    }
    rawList = obj.hymns;
  } else {
    throw new Error('The hymn collection file is empty or invalid.');
  }
  const hymns: Hymn[] = [];
  let skipped = 0;
  for (const raw of rawList) {
    const hymn = normalizeHymnInput(raw);
    if (hymn) hymns.push(hymn);
    else skipped++;
  }
  if (hymns.length === 0) {
    throw new Error('No valid hymns were found in the file. Each hymn needs a title.');
  }
  return { hymns, skipped };
}

/* ------------------------------- Utilities ------------------------------- */

export function downloadTextFile(filename: string, text: string, mime = 'application/json'): void {
  if (typeof document === 'undefined') return;
  const blob = new Blob([text], { type: `${mime};charset=utf-8` });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function readFileAsText(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ''));
    reader.onerror = () => reject(reader.error ?? new Error('Could not read the file.'));
    reader.readAsText(file);
  });
}
