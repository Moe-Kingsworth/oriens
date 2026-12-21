import { beforeEach, describe, expect, it } from 'vitest';
import { readBlobArrayBuffer } from '../src/lib/bytes';
import {
  MAX_MEDIA_BYTES,
  formatBytes,
  hashBlob,
  importMediaFile,
  suggestCategory,
  validateMediaFile,
} from '../src/lib/mediaLibrary';
import { MemoryRepository, setRepository } from '../src/lib/storage/repository';
import { useAppStore } from '../src/store/appStore';
import { resetAppStore } from './helpers';

const fakeFile = (name: string, type: string, content: string): File =>
  new File([content], name, { type });

async function blobText(blob: Blob): Promise<string> {
  return new TextDecoder().decode(await readBlobArrayBuffer(blob));
}

describe('validateMediaFile', () => {
  it('accepts supported files', () => {
    expect(validateMediaFile({ name: 'a.png', type: 'image/png', size: 100 }, 'image').valid).toBe(
      true,
    );
    expect(validateMediaFile({ name: 'a.mp4', type: 'video/mp4', size: 100 }, 'video').valid).toBe(
      true,
    );
    expect(
      validateMediaFile({ name: 'a.pdf', type: 'application/pdf', size: 100 }, 'document').valid,
    ).toBe(true);
  });

  it('rejects empty, oversized and mismatched files', () => {
    expect(validateMediaFile({ name: 'a.png', type: 'image/png', size: 0 }, 'image').valid).toBe(
      false,
    );
    expect(
      validateMediaFile({ name: 'a.png', type: 'image/png', size: MAX_MEDIA_BYTES + 1 }, 'image')
        .error,
    ).toMatch(/larger than/);
    expect(
      validateMediaFile({ name: 'a.exe', type: 'application/x-msdownload', size: 10 }, 'image')
        .valid,
    ).toBe(false);
    expect(
      validateMediaFile({ name: 'a.mp4', type: 'video/mp4', size: 10 }, 'document').valid,
    ).toBe(false);
    expect(validateMediaFile({ name: 'a.exe', type: '', size: 10 }, 'asset').valid).toBe(false);
    expect(validateMediaFile({ name: 'a.png', type: '', size: 10 }, 'image').valid).toBe(true);
  });

  it('suggests categories from MIME type and name', () => {
    expect(suggestCategory('image/png', 'logo-church.png')).toBe('logo');
    expect(suggestCategory('image/jpeg', 'stage-background.jpg')).toBe('background');
    expect(suggestCategory('image/png', 'photo.png')).toBe('image');
    expect(suggestCategory('video/mp4', 'clip.mp4')).toBe('video');
    expect(suggestCategory('application/pdf', 'notes.pdf')).toBe('document');
    expect(suggestCategory('application/octet-stream', 'data.bin')).toBe('asset');
  });

  it('formats byte sizes', () => {
    expect(formatBytes(512)).toBe('512 B');
    expect(formatBytes(2048)).toBe('2.0 KB');
    expect(formatBytes(5 * 1024 * 1024)).toBe('5.0 MB');
  });
});

describe('importMediaFile', () => {
  let repo: MemoryRepository;

  beforeEach(async () => {
    repo = await resetAppStore(new MemoryRepository());
  });

  it('stores the blob, registers metadata and deduplicates identical uploads', async () => {
    const file = fakeFile('photo.png', 'image/png', 'same-content');
    const first = await importMediaFile(file, 'image');
    expect(first.error).toBeUndefined();
    expect(first.duplicate).toBeUndefined();
    expect(first.asset?.name).toBe('photo.png');
    expect(useAppStore.getState().data.media).toHaveLength(1);

    const stored = await repo.loadMediaBlob(first.asset!.id);
    expect(await blobText(stored!)).toBe('same-content');

    const second = await importMediaFile(
      fakeFile('copy.png', 'image/png', 'same-content'),
      'image',
    );
    expect(second.duplicate).toBe(true);
    expect(second.asset?.id).toBe(first.asset?.id);
    expect(useAppStore.getState().data.media).toHaveLength(1);

    const third = await importMediaFile(
      fakeFile('other.png', 'image/png', 'other-content'),
      'image',
    );
    expect(third.duplicate).toBeUndefined();
    expect(useAppStore.getState().data.media).toHaveLength(2);
  });

  it('returns a validation error without storing anything', async () => {
    const result = await importMediaFile(
      fakeFile('script.exe', 'application/x-msdownload', 'MZ'),
      'image',
    );
    expect(result.error).toBeTruthy();
    expect(useAppStore.getState().data.media).toHaveLength(0);
  });

  it('deletes blobs when media assets are removed', async () => {
    const result = await importMediaFile(fakeFile('photo.png', 'image/png', 'bytes'), 'image');
    const id = result.asset!.id;
    expect(await repo.loadMediaBlob(id)).not.toBeNull();
    useAppStore.getState().deleteMediaAsset(id);
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(useAppStore.getState().data.media).toHaveLength(0);
    expect(await repo.loadMediaBlob(id)).toBeNull();
  });

  it('produces stable hashes for identical content', async () => {
    const a = await hashBlob(fakeFile('a', 'text/plain', 'hello'));
    const b = await hashBlob(fakeFile('b', 'text/plain', 'hello'));
    const c = await hashBlob(fakeFile('c', 'text/plain', 'different'));
    expect(a).toBe(b);
    expect(a).not.toBe(c);
    expect(a.length).toBeGreaterThan(10);
  });
});

// Keep setRepository referenced for future test extensions.
void setRepository;
