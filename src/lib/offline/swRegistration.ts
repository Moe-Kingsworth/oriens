/**
 * Service worker registration + safe update handling.
 *
 * - Registers `/sw.js` only in production browser contexts (not in tests or
 *   non-HTTP environments).
 * - Never interferes with BroadcastChannel, IndexedDB or the local relay.
 * - Checks for updates on load and periodically, activates a new worker safely
 *   and refreshes the page once so users are not stuck on an outdated build.
 */
export interface SwRegistrationHandle {
  supported: boolean;
  updateNow: () => Promise<void>;
  dispose: () => void;
}

let activeHandle: SwRegistrationHandle | null = null;

export function registerServiceWorker(
  options: { enabled?: boolean } = {},
): SwRegistrationHandle | null {
  if (typeof window === 'undefined') return null;
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return null;
  const enabled =
    options.enabled ??
    (import.meta.env.PROD && ['http:', 'https:'].includes(window.location.protocol));
  if (!enabled || activeHandle) return activeHandle;

  let registration: ServiceWorkerRegistration | null = null;
  let disposed = false;
  let refreshing = false;
  let interval: ReturnType<typeof setInterval> | null = null;
  let updateAvailable = false;

  const reloadOnce = () => {
    if (refreshing) return;
    refreshing = true;
    window.location.reload();
  };

  const activateWaiting = (reg: ServiceWorkerRegistration) => {
    const waiting = reg.waiting;
    if (!waiting) return;
    try {
      waiting.postMessage({ type: 'SKIP_WAITING' });
    } catch {
      /* ignore */
    }
  };

  const onControllerChange = () => {
    if (!updateAvailable || disposed) return;
    updateAvailable = false;
    reloadOnce();
  };

  const register = async () => {
    try {
      registration = await navigator.serviceWorker.register('/sw.js', {
        scope: '/',
        updateViaCache: 'none',
      });
      if (disposed) return;
      if (registration.waiting) activateWaiting(registration);
      registration.addEventListener('updatefound', () => {
        const installing = registration?.installing;
        if (!installing) return;
        installing.addEventListener('statechange', () => {
          if (installing.state !== 'installed') return;
          if (navigator.serviceWorker.controller) {
            updateAvailable = true;
            try {
              installing.postMessage({ type: 'SKIP_WAITING' });
            } catch {
              /* ignore */
            }
          }
        });
      });
      interval = setInterval(
        () => {
          if (disposed || !registration) return;
          void registration.update().catch(() => undefined);
        },
        30 * 60 * 1000,
      );
      void registration.update().catch(() => undefined);
    } catch {
      /* Service worker is an enhancement; offline basics still work via app storage. */
    }
  };

  navigator.serviceWorker.addEventListener('controllerchange', onControllerChange);
  const handleOnline = () => {
    if (!disposed && registration) void registration.update().catch(() => undefined);
  };
  window.addEventListener('online', handleOnline);
  void register();

  const handle: SwRegistrationHandle = {
    supported: true,
    updateNow: async () => {
      if (!registration) return;
      try {
        await registration.update();
        if (registration.waiting) activateWaiting(registration);
      } catch {
        /* ignore */
      }
    },
    dispose: () => {
      disposed = true;
      if (interval) clearInterval(interval);
      interval = null;
      navigator.serviceWorker.removeEventListener('controllerchange', onControllerChange);
      window.removeEventListener('online', handleOnline);
      activeHandle = null;
    },
  };
  activeHandle = handle;
  return handle;
}

/** Unregister the service worker (tests / support tooling). */
export async function unregisterServiceWorkers(): Promise<void> {
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return;
  try {
    const registrations = await navigator.serviceWorker.getRegistrations();
    await Promise.all(registrations.map((registration) => registration.unregister()));
  } catch {
    /* ignore */
  }
}
