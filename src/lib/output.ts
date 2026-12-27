import { isValidRelayUrl } from './live/relayUrl';

/**
 * The URL an OBS Browser Source or output window should load.
 * When a custom relay URL is configured (for static hosting such as Vercel),
 * it is passed as a hash query parameter so the output connects to the same
 * relay. Example: https://example.vercel.app/#/output?relay=ws%3A%2F%2F127.0.0.1%3A4173
 */
export function getOutputUrl(relayUrl?: string | null, view?: 'preview'): string {
  if (typeof window === 'undefined') return '';
  const { origin, pathname } = window.location;
  const base = `${origin}${pathname}#/output`;
  const params: string[] = [];
  if (view === 'preview') params.push('view=preview');
  const relay = relayUrl?.trim();
  if (relay && isValidRelayUrl(relay)) params.push(`relay=${encodeURIComponent(relay)}`);
  return params.length > 0 ? `${base}?${params.join('&')}` : base;
}

/** URL for the independent OBS Preview output (renders the preview channel). */
export function getPreviewOutputUrl(relayUrl?: string | null): string {
  return getOutputUrl(relayUrl, 'preview');
}

/** URL for an additional OBS Preview slot (slot 1 is the standard preview URL). */
export function getPreviewOutputUrlForSlot(relayUrl?: string | null, slot = 1): string {
  if (slot <= 1) return getPreviewOutputUrl(relayUrl);
  const base = getPreviewOutputUrl(relayUrl);
  const channel = `preview:${Math.floor(slot)}`;
  if (base.includes('#')) {
    const [beforeHash, hash] = base.split('#');
    const separator = hash.includes('?') ? '&' : '?';
    return `${beforeHash}#${hash}${separator}channel=${encodeURIComponent(channel)}`;
  }
  return base;
}

/**
 * Open the audience output in a separate window. When `fullscreen` is true
 * we attempt to enter fullscreen on the new window (same-origin); if the
 * browser blocks that, the output window still opens and supports F / double-click.
 */
export function openOutputWindow(fullscreen = false, relayUrl?: string | null): Window | null {
  if (typeof window === 'undefined') return null;
  const url = getOutputUrl(relayUrl);
  const features = fullscreen ? 'popup=yes,width=1280,height=720' : 'width=1280,height=720';
  const win = window.open(url, 'oriens-output', features);
  if (!win) return null;
  if (fullscreen) {
    try {
      const root = win.document.documentElement;
      const result = root.requestFullscreen?.() as Promise<void> | undefined;
      if (result && typeof result.catch === 'function') result.catch(() => undefined);
    } catch {
      /* requires a user gesture in the output window; handled there */
    }
  }
  return win;
}
