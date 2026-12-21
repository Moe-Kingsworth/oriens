import { useEffect, useState } from 'react';
import { getRelayMediaUrl } from './live/mediaRelay';
import { getRepository } from './storage/repository';

const urlCache = new Map<string, string>();
const pending = new Map<string, Promise<string | null>>();

/**
 * Resolve a media asset id to an object URL backed by its locally stored blob.
 * Object URLs are cached for the lifetime of the page and revoked on delete.
 */
export async function getMediaUrl(id: string): Promise<string | null> {
  const cached = urlCache.get(id);
  if (cached) return cached;
  const inFlight = pending.get(id);
  if (inFlight) return inFlight;
  const promise = (async () => {
    try {
      const blob = await getRepository().loadMediaBlob(id);
      let resolved: Blob | null = blob;
      const relayUrl = !resolved ? getRelayMediaUrl(id) : null;
      if (!resolved && relayUrl && typeof fetch === 'function' && typeof window !== 'undefined') {
        // An OBS Browser Source has its own browser storage; fall back to the
        // live relay's media cache when the local blob is not present.
        try {
          const res = await fetch(relayUrl);
          if (res.ok) resolved = await res.blob();
        } catch {
          /* relay not available */
        }
      }
      if (!resolved) return null;
      if (typeof URL === 'undefined' || typeof URL.createObjectURL !== 'function') return null;
      const url = URL.createObjectURL(resolved);
      urlCache.set(id, url);
      return url;
    } catch {
      return null;
    } finally {
      pending.delete(id);
    }
  })();
  pending.set(id, promise);
  return promise;
}

export function invalidateMediaUrl(id: string): void {
  const url = urlCache.get(id);
  if (url && typeof URL !== 'undefined' && typeof URL.revokeObjectURL === 'function') {
    URL.revokeObjectURL(url);
  }
  urlCache.delete(id);
  pending.delete(id);
}

export function clearMediaUrlCache(): void {
  for (const id of [...urlCache.keys()]) invalidateMediaUrl(id);
}

export function useMediaUrl(id: string | undefined | null): string | null {
  const [url, setUrl] = useState<string | null>(() => (id ? (urlCache.get(id) ?? null) : null));
  useEffect(() => {
    let cancelled = false;
    if (!id) {
      setUrl(null);
      return;
    }
    const cached = urlCache.get(id);
    if (cached) {
      setUrl(cached);
      return;
    }
    setUrl(null);
    getMediaUrl(id).then((result) => {
      if (!cancelled) setUrl(result);
    });
    return () => {
      cancelled = true;
    };
  }, [id]);
  return url;
}
