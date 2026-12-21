import { getRepository } from '../storage/repository';

/**
 * Pushes media blobs used in the live presentation to the local relay cache
 * so that an OBS Browser Source (separate browser storage) can load them.
 * When no relay is available (static hosting), this silently does nothing.
 */
const pushed = new Set<string>();
const inFlight = new Set<string>();
let relayUnavailable = false;

export function resetMediaRelayState(): void {
  pushed.clear();
  inFlight.clear();
  relayUnavailable = false;
}

export async function syncMediaToRelay(ids: (string | null | undefined)[]): Promise<void> {
  if (typeof fetch === 'undefined' || typeof window === 'undefined') return;
  if (!['http:', 'https:'].includes(window.location.protocol)) return;
  if (relayUnavailable) return;
  for (const id of ids) {
    if (!id || pushed.has(id) || inFlight.has(id)) continue;
    inFlight.add(id);
    void (async () => {
      try {
        const blob = await getRepository().loadMediaBlob(id);
        if (!blob) return;
        const res = await fetch(`/live/media/${encodeURIComponent(id)}`, {
          method: 'PUT',
          headers: { 'Content-Type': blob.type || 'application/octet-stream' },
          body: blob,
        });
        if (res.ok) pushed.add(id);
        else if (res.status === 404 || res.status === 405 || res.status === 501) {
          relayUnavailable = true;
        }
      } catch {
        relayUnavailable = true;
      } finally {
        inFlight.delete(id);
      }
    })();
  }
}
