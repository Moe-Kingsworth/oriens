import { getRepository } from '../storage/repository';
import { normalizeRelayUrl, relayMediaUrl, type RelayEndpoint } from './relayUrl';

/**
 * Pushes media blobs used in the live presentation to the relay media cache
 * so that an OBS Browser Source (separate browser storage) can load them.
 *
 * Three modes are supported:
 *  - auto:     same-origin relay (`/live/media/:id`), used by `npm run dev`,
 *              `npm run preview` and `npm start`; disabled when a probe shows
 *              no relay is available (e.g. static Vercel hosting).
 *  - custom:   an explicit relay URL configured by the operator for static
 *              deployments using the existing local relay server.
 *  - disabled: no relay available; pushes are skipped silently.
 */
type RelayMode = 'auto' | 'custom' | 'disabled';

let mode: RelayMode = 'auto';
let endpoint: RelayEndpoint | null = null;
let relayUnavailable = false;
const pushed = new Set<string>();
const inFlight = new Set<string>();

/** Configure the relay transport (null/empty = same-origin auto mode). */
export function configureMediaRelay(relayUrl?: string | null): void {
  const normalized = normalizeRelayUrl(relayUrl);
  endpoint = normalized;
  mode = normalized ? 'custom' : 'auto';
  relayUnavailable = false;
  pushed.clear();
  inFlight.clear();
}

/** Called by the sync client after probing the same-origin relay endpoint. */
export function setSameOriginRelayAvailable(available: boolean): void {
  if (mode === 'custom') return;
  const next: RelayMode = available ? 'auto' : 'disabled';
  if (mode === next) return;
  mode = next;
  relayUnavailable = false;
  pushed.clear();
  inFlight.clear();
}

/** Resolve the URL for a relayed media asset, or null when no relay is active. */
export function getRelayMediaUrl(id: string): string | null {
  if (mode === 'disabled') return null;
  if (mode === 'custom' && endpoint) return relayMediaUrl(endpoint, id);
  return `/live/media/${encodeURIComponent(id)}`;
}

/** Allow media referenced by the current live state to be pushed again. */
export function resetMediaRelayState(): void {
  pushed.clear();
  inFlight.clear();
  relayUnavailable = false;
}

export async function syncMediaToRelay(ids: (string | null | undefined)[]): Promise<void> {
  if (typeof fetch === 'undefined' || typeof window === 'undefined') return;
  if (!['http:', 'https:'].includes(window.location.protocol)) return;
  if (relayUnavailable || mode === 'disabled') return;
  for (const id of ids) {
    if (!id || pushed.has(id) || inFlight.has(id)) continue;
    const url = getRelayMediaUrl(id);
    if (!url) continue;
    inFlight.add(id);
    void (async () => {
      try {
        const blob = await getRepository().loadMediaBlob(id);
        if (!blob) return;
        const res = await fetch(url, {
          method: 'PUT',
          headers: { 'Content-Type': blob.type || 'application/octet-stream' },
          body: blob,
        });
        if (res.ok) pushed.add(id);
        else if (res.status === 404 || res.status === 405 || res.status === 501) {
          if (mode === 'auto') setSameOriginRelayAvailable(false);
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
