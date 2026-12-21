/** The URL an OBS Browser Source or output window should load. */
export function getOutputUrl(): string {
  if (typeof window === 'undefined') return '';
  const { origin, pathname } = window.location;
  return `${origin}${pathname}#/output`;
}

/**
 * Open the audience output in a separate window. When `fullscreen` is true
 * we attempt to enter fullscreen on the new window (same-origin); if the
 * browser blocks that, the output window still opens and supports F / double-click.
 */
export function openOutputWindow(fullscreen = false): Window | null {
  if (typeof window === 'undefined') return null;
  const url = getOutputUrl();
  const features = fullscreen ? 'popup=yes,width=1280,height=720' : 'width=1280,height=720';
  const win = window.open(url, 'shiloh-output', features);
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
