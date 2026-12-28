/**
 * Service worker registration + safe update handling.
 *
 * - Registers `/sw.js` only in production browser contexts (not in tests or
 *   non-HTTP environments).
 * - First installation activates normally without a reload.
 * - Subsequent updates are downloaded and left WAITING. They are never
 *   activated automatically and the page never reloads automatically.
 * - Update activation is explicit and only allowed when authoritative
 *   projection state (IndexedDB + persisted mirror + runtime state) says
 *   projection is inactive. During an active projection the current audience
 *   output stays untouched.
 * - After an approved activation the control panel reloads exactly once via a
 *   guarded controllerchange handler (no reload loops). Audience output pages
 *   never auto-reload.
 * - Never interferes with BroadcastChannel, IndexedDB or the local relay.
 */
import { flushProjectionStatePersistence, isProjectionActivePersisted } from '../live/outputState';

export interface SwUpdateSnapshot {
  supported: boolean;
  firstInstall: boolean;
  updateAvailable: boolean;
  applying: boolean;
  error: string | null;
}

export interface SwApplyOptions {
  /** Optional runtime projection check (in addition to authoritative persistence). */
  isProjectionActive?: () => boolean;
}

export type SwApplyResult =
  | { applied: true }
  | {
      applied: false;
      reason: 'unsupported' | 'no-update' | 'projection-active' | 'timeout' | 'error';
    };

export interface SwRegistrationHandle {
  supported: boolean;
  getState: () => SwUpdateSnapshot;
  subscribe: (listener: (state: SwUpdateSnapshot) => void) => () => void;
  /** Check for a newer worker without activating it. */
  updateNow: () => Promise<void>;
  /** Explicit safe activation. Refuses while projection is active. */
  applyUpdate: (options?: SwApplyOptions) => Promise<SwApplyResult>;
  dispose: () => void;
}

const INITIAL_SNAPSHOT: SwUpdateSnapshot = {
  supported: false,
  firstInstall: false,
  updateAvailable: false,
  applying: false,
  error: null,
};

let activeHandle: SwRegistrationHandle | null = null;
let moduleSnapshot: SwUpdateSnapshot = { ...INITIAL_SNAPSHOT };
const moduleListeners = new Set<(state: SwUpdateSnapshot) => void>();

function emitSnapshot(snapshot: SwUpdateSnapshot): void {
  moduleSnapshot = snapshot;
  for (const listener of moduleListeners) listener(moduleSnapshot);
}

export function getServiceWorkerUpdateState(): SwUpdateSnapshot {
  return activeHandle ? activeHandle.getState() : moduleSnapshot;
}

export function subscribeServiceWorkerUpdate(
  listener: (state: SwUpdateSnapshot) => void,
): () => void {
  moduleListeners.add(listener);
  return () => moduleListeners.delete(listener);
}

/** Trigger an update check without activating a waiting worker. */
export async function checkForServiceWorkerUpdate(): Promise<void> {
  if (!activeHandle) return;
  await activeHandle.updateNow();
}

/** Explicitly activate a waiting update when safe (never during projection). */
export async function applyServiceWorkerUpdate(options?: SwApplyOptions): Promise<SwApplyResult> {
  if (!activeHandle) return { applied: false, reason: 'unsupported' };
  return activeHandle.applyUpdate(options);
}

export function registerServiceWorker(
  options: { enabled?: boolean } = {},
): SwRegistrationHandle | null {
  if (typeof window === 'undefined') return null;
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return null;
  const enabled =
    options.enabled ??
    (import.meta.env.PROD && ['http:', 'https:'].includes(window.location.protocol));
  if (!enabled) return null;
  if (activeHandle) return activeHandle;

  let registration: ServiceWorkerRegistration | null = null;
  let disposed = false;
  let interval: ReturnType<typeof setInterval> | null = null;
  let reloading = false;
  let reloadApproved = false;
  let controllerChangeResolvers: (() => void)[] = [];
  let firstInstall = !navigator.serviceWorker.controller;

  let snapshot: SwUpdateSnapshot = {
    supported: true,
    firstInstall,
    updateAvailable: false,
    applying: false,
    error: null,
  };
  const listeners = new Set<(state: SwUpdateSnapshot) => void>();

  const updateSnapshot = (patch: Partial<SwUpdateSnapshot>) => {
    snapshot = { ...snapshot, ...patch };
    emitSnapshot(snapshot);
    for (const listener of listeners) listener(snapshot);
  };

  const reloadOnce = () => {
    if (reloading) return;
    reloading = true;
    window.location.reload();
  };

  const refreshWaitingState = () => {
    if (disposed) return;
    const hasWaiting = Boolean(registration?.waiting);
    const hasController = Boolean(navigator.serviceWorker.controller);
    // A first install has no previous controller and does not show an update
    // prompt. A waiting worker alongside an existing controller is an update.
    if (hasWaiting && hasController) {
      updateSnapshot({ firstInstall: false, updateAvailable: true, error: null });
    } else if (!hasWaiting && snapshot.updateAvailable && !snapshot.applying) {
      updateSnapshot({ updateAvailable: false });
    }
  };

  const onControllerChange = () => {
    if (disposed) return;
    const resolvers = controllerChangeResolvers;
    controllerChangeResolvers = [];
    for (const resolve of resolvers) resolve();
    if (reloadApproved) {
      // Explicitly approved update activation: reload exactly once.
      reloadApproved = false;
      updateSnapshot({ updateAvailable: false, applying: false });
      reloadOnce();
    } else {
      // First installation claiming the page or another tab activating an
      // update: never reload automatically, and keep the current output visible.
      if (firstInstall) {
        firstInstall = false;
        updateSnapshot({ firstInstall: false });
      }
      refreshWaitingState();
    }
  };

  const checkWaiting = async (): Promise<void> => {
    try {
      if (registration) await registration.update();
    } catch {
      /* update check is best-effort */
    }
    if (disposed) return;
    refreshWaitingState();
  };

  const register = async () => {
    try {
      registration = await navigator.serviceWorker.register('/sw.js', {
        scope: '/',
        updateViaCache: 'none',
      });
      if (disposed) return;
      // A waiting worker from a previous visit is never auto-activated.
      refreshWaitingState();
      registration.addEventListener('updatefound', () => {
        const installing = registration?.installing;
        if (!installing) return;
        installing.addEventListener('statechange', () => {
          if (installing.state !== 'installed') return;
          if (navigator.serviceWorker.controller) {
            // New version is ready and waiting. Do NOT post SKIP_WAITING.
            updateSnapshot({ firstInstall: false, updateAvailable: true, error: null });
          } else {
            // First installation: the worker activates normally; no reload.
            firstInstall = true;
            updateSnapshot({ firstInstall: true });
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

  const applyUpdate = async (applyOptions: SwApplyOptions = {}): Promise<SwApplyResult> => {
    if (disposed || !registration) return { applied: false, reason: 'unsupported' };
    const waiting = registration.waiting;
    if (!waiting) {
      refreshWaitingState();
      if (!registration.waiting) return { applied: false, reason: 'no-update' };
    }
    const worker = registration.waiting;
    if (!worker) return { applied: false, reason: 'no-update' };
    if (snapshot.applying) return { applied: false, reason: 'no-update' };

    // Authoritative projection check: await queued persistence writes, read
    // IndexedDB first (with localStorage fallback), plus the live runtime flag.
    try {
      await flushProjectionStatePersistence();
      const persistedActive = await isProjectionActivePersisted();
      const runtimeActive = applyOptions.isProjectionActive?.() === true;
      if (persistedActive || runtimeActive) {
        updateSnapshot({
          updateAvailable: true,
          error: 'Stop projection before applying the update.',
        });
        return { applied: false, reason: 'projection-active' };
      }
    } catch {
      // If projection state cannot be verified, fail closed and do not activate.
      updateSnapshot({ error: 'Could not verify projection state before updating.' });
      return { applied: false, reason: 'error' };
    }

    updateSnapshot({ applying: true, error: null });
    reloadApproved = true;
    const changed = new Promise<void>((resolve) => {
      controllerChangeResolvers.push(resolve);
    });
    try {
      worker.postMessage({ type: 'SKIP_WAITING' });
    } catch {
      reloadApproved = false;
      updateSnapshot({ applying: false, error: 'Could not activate the update.' });
      return { applied: false, reason: 'error' };
    }
    const timeoutMs = 5000;
    let timeoutHandle: ReturnType<typeof setTimeout> | null = null;
    const timedOut = await Promise.race([
      changed.then(() => false),
      new Promise<boolean>((resolve) => {
        timeoutHandle = setTimeout(() => resolve(true), timeoutMs);
      }),
    ]);
    if (timeoutHandle) clearTimeout(timeoutHandle);
    if (timedOut) {
      reloadApproved = false;
      updateSnapshot({
        applying: false,
        error: 'The update did not activate in time. Try again.',
      });
      return { applied: false, reason: 'timeout' };
    }
    return { applied: true };
  };

  navigator.serviceWorker.addEventListener('controllerchange', onControllerChange);
  const handleOnline = () => {
    if (!disposed && registration) void registration.update().catch(() => undefined);
  };
  window.addEventListener('online', handleOnline);
  const onVisibility = () => {
    if (!disposed && document.visibilityState === 'visible' && registration) {
      void registration.update().catch(() => undefined);
    }
  };
  document.addEventListener('visibilitychange', onVisibility);
  void register();

  const handle: SwRegistrationHandle = {
    supported: true,
    getState: () => snapshot,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    updateNow: checkWaiting,
    applyUpdate,
    dispose: () => {
      disposed = true;
      reloadApproved = false;
      if (interval) clearInterval(interval);
      interval = null;
      navigator.serviceWorker.removeEventListener('controllerchange', onControllerChange);
      window.removeEventListener('online', handleOnline);
      document.removeEventListener('visibilitychange', onVisibility);
      listeners.clear();
      if (activeHandle === handle) {
        activeHandle = null;
        moduleSnapshot = { ...INITIAL_SNAPSHOT };
        for (const listener of moduleListeners) listener(moduleSnapshot);
      }
    },
  };
  activeHandle = handle;
  emitSnapshot(snapshot);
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
