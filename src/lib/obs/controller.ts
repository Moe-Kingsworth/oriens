import type { ObsSettings } from '../../types';

export type ObsStatus = 'disconnected' | 'connecting' | 'connected' | 'reconnecting';

export interface ObsSnapshot {
  status: ObsStatus;
  error: string | null;
  /** Current OBS Program scene name (read-only diagnostics). */
  sceneName: string | null;
  obsVersion: string | null;
  /** Current OBS Preview scene name when Studio Mode is enabled (read-only). */
  previewSceneName: string | null;
  /** True when OBS Studio Mode is enabled (read-only). */
  studioModeEnabled: boolean | null;
  /** True when a Browser Source pointing at the OBS output URL exists in OBS. */
  outputSourceFound: boolean;
  /** Browser Source names pointing at the ORIENS audience output URL. */
  outputSourceNames: string[];
  lastMessage: string | null;
}

export interface ObsSocketLike {
  connect(url: string, password?: string): Promise<unknown>;
  disconnect(): Promise<void>;
  call(requestType: string, requestData?: Record<string, unknown>): Promise<unknown>;
  on(event: string, listener: (...args: unknown[]) => void): void;
}

export interface ObsOutputInfo {
  /** Stable audience output URL used by the OBS Browser Source. */
  outputUrl: string;
  width: number;
  height: number;
}

export interface ObsControllerConfig extends ObsSettings, ObsOutputInfo {}

export interface ObsControllerOptions {
  createSocket: () => ObsSocketLike;
  onChange?: (snapshot: ObsSnapshot) => void;
  connectTimeoutMs?: number;
  reconnectBaseMs?: number;
  reconnectMaxMs?: number;
}

const BROWSER_SOURCE_KIND = 'browser_source';

/** True when the OBS address is on the local loopback interface. */
export function isLoopbackObsAddress(address: string): boolean {
  const trimmed = address.trim().toLowerCase();
  if (!trimmed) return true;
  if (trimmed === 'localhost' || trimmed === '::1' || trimmed === '[::1]') return true;
  return /^127(?:\.(?:25[0-5]|2[0-4]\d|1?\d?\d)){3}$/.test(trimmed);
}

/** Build a ws:// URL from the operator's address and port settings. */
export function buildObsUrl(address: string, port: number): string {
  const trimmed = address.trim().replace(/\/+$/, '');
  if (!trimmed) throw new Error('OBS WebSocket address is required.');
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error('OBS WebSocket port must be between 1 and 65535.');
  }
  if (/^wss?:\/\//i.test(trimmed)) {
    try {
      const parsed = new URL(trimmed);
      if (!parsed.port) parsed.port = String(port);
      return parsed.toString().replace(/\/$/, '');
    } catch {
      return trimmed;
    }
  }
  return `ws://${trimmed}:${port}`;
}

function errorMessage(err: unknown): string {
  if (err instanceof Error) return err.message;
  if (typeof err === 'string') return err;
  return 'Unknown OBS error';
}

/**
 * Optional OBS Studio WebSocket diagnostics client.
 *
 * ORIENS does NOT use OBS WebSocket to publish ordinary content, to allocate
 * scenes/Preview sources, to inspect Program identity, or to trigger scene
 * transitions. Audience output is published over the single persistent
 * ORIENS output channel and displayed by one OBS Browser Source added manually
 * in OBS Studio. This controller only provides optional read-only status
 * diagnostics: connection state, OBS version, current Program/Preview scene
 * names and whether a Browser Source pointing at the ORIENS output URL exists.
 *
 * It never calls SetCurrentProgramScene, TriggerStudioModeTransition,
 * TriggerStudioModeTransitionWithDuration, SetCurrentPreviewScene, CreateScene,
 * CreateInput, SetInputSettings, SetSceneItemEnabled or PressInputPropertiesButton.
 */
export class ObsController {
  private socket: ObsSocketLike | null = null;
  private generation = 0;
  private config: ObsControllerConfig | null = null;
  private manualDisconnect = false;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private reconnectAttempts = 0;
  private snapshot: ObsSnapshot = {
    status: 'disconnected',
    error: null,
    sceneName: null,
    obsVersion: null,
    previewSceneName: null,
    studioModeEnabled: null,
    outputSourceFound: false,
    outputSourceNames: [],
    lastMessage: null,
  };
  private readonly opts: ObsControllerOptions;

  constructor(options: ObsControllerOptions) {
    this.opts = options;
  }

  getSnapshot(): ObsSnapshot {
    return this.snapshot;
  }

  private update(patch: Partial<ObsSnapshot>): void {
    this.snapshot = { ...this.snapshot, ...patch };
    this.opts.onChange?.(this.snapshot);
  }

  setOutputInfo(info: ObsOutputInfo): void {
    if (this.config) this.config = { ...this.config, ...info };
  }

  private async connectInternal(isReconnect: boolean): Promise<void> {
    if (!this.config) return;
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    const generation = ++this.generation;
    let url: string;
    try {
      url = buildObsUrl(this.config.address, this.config.port);
    } catch (err) {
      this.update({ status: 'disconnected', error: errorMessage(err) });
      return;
    }
    if (this.socket) {
      try {
        await this.socket.disconnect();
      } catch {
        /* ignore */
      }
      this.socket = null;
    }
    const socket = this.opts.createSocket();
    this.socket = socket;
    this.update({
      status: isReconnect ? 'reconnecting' : 'connecting',
      error: null,
      lastMessage: null,
    });

    const handleDrop = (err?: unknown) => {
      if (generation !== this.generation) return;
      this.socket = null;
      if (this.manualDisconnect) {
        this.update({ status: 'disconnected' });
        return;
      }
      this.update({
        status: this.config?.autoReconnect ? 'reconnecting' : 'disconnected',
        error: err ? errorMessage(err) : 'Connection to OBS was closed.',
      });
      this.scheduleReconnect();
    };
    socket.on('ConnectionClosed', (data) => handleDrop(data));
    socket.on('ConnectionError', (data) => handleDrop(data));
    socket.on('CurrentProgramSceneChanged', () => {
      if (generation === this.generation) void this.refreshDiagnostics();
    });
    socket.on('StudioModeStateChanged', () => {
      if (generation === this.generation) void this.refreshDiagnostics();
    });

    const timeoutMs = this.opts.connectTimeoutMs ?? 6000;
    let timeoutHandle: ReturnType<typeof setTimeout> | null = null;
    try {
      await Promise.race([
        socket.connect(url, this.config.password || undefined),
        new Promise<never>((_, reject) => {
          timeoutHandle = setTimeout(
            () =>
              reject(
                new Error(
                  'Connection to OBS timed out. Is OBS Studio running with WebSocket Server enabled?',
                ),
              ),
            timeoutMs,
          );
        }),
      ]);
    } catch (err) {
      if (timeoutHandle) clearTimeout(timeoutHandle);
      if (generation !== this.generation) return;
      try {
        await socket.disconnect();
      } catch {
        /* ignore */
      }
      this.socket = null;
      if (this.manualDisconnect) {
        this.update({ status: 'disconnected' });
        return;
      }
      this.update({
        status: this.config.autoReconnect ? 'reconnecting' : 'disconnected',
        error: errorMessage(err),
      });
      this.scheduleReconnect();
      return;
    }
    if (timeoutHandle) clearTimeout(timeoutHandle);
    if (generation !== this.generation || this.manualDisconnect) return;
    this.reconnectAttempts = 0;
    this.update({ status: 'connected', error: null });
    await this.refreshDiagnostics();
  }

  /** Read-only diagnostics: version, scenes and Browser Sources in OBS. */
  private async refreshDiagnostics(): Promise<void> {
    const socket = this.socket;
    if (!socket) return;
    try {
      const version = (await socket.call('GetVersion')) as { obsVersion?: string };
      this.update({ obsVersion: version?.obsVersion ?? null });
    } catch {
      /* non-fatal */
    }
    let sceneName: string | null = null;
    try {
      const program = (await socket.call('GetCurrentProgramScene')) as {
        currentProgramSceneName?: string;
        sceneName?: string;
      };
      sceneName = program?.currentProgramSceneName ?? program?.sceneName ?? null;
    } catch {
      sceneName = null;
    }
    let studioModeEnabled: boolean | null = null;
    try {
      const studio = (await socket.call('GetStudioModeEnabled')) as {
        studioModeEnabled?: unknown;
      };
      if (typeof studio?.studioModeEnabled === 'boolean') {
        studioModeEnabled = studio.studioModeEnabled;
      }
    } catch {
      studioModeEnabled = null;
    }
    let previewSceneName: string | null = null;
    if (studioModeEnabled) {
      try {
        const preview = (await socket.call('GetCurrentPreviewScene')) as {
          currentPreviewSceneName?: string;
          sceneName?: string;
        };
        previewSceneName = preview?.currentPreviewSceneName ?? preview?.sceneName ?? null;
      } catch {
        previewSceneName = null;
      }
    }
    const outputSourceNames = await this.findOutputSources();
    this.update({
      sceneName,
      studioModeEnabled,
      previewSceneName,
      outputSourceFound: outputSourceNames.length > 0,
      outputSourceNames,
    });
  }

  /** Identify any Browser Sources whose URL is the ORIENS audience output (read-only). */
  private async findOutputSources(): Promise<string[]> {
    const socket = this.socket;
    if (!socket || !this.config?.outputUrl) return [];
    const found = new Set<string>();
    try {
      const list = (await socket.call('GetSceneList')) as {
        scenes?: { sceneName?: string }[];
      };
      const scenes = Array.isArray(list?.scenes)
        ? list.scenes
            .map((scene) => (typeof scene?.sceneName === 'string' ? scene.sceneName : ''))
            .filter(Boolean)
        : [];
      const inputs = new Set<string>();
      for (const sceneName of scenes) {
        try {
          const items = (await socket.call('GetSceneItemList', { sceneName })) as {
            sceneItems?: { sourceName?: string; inputKind?: string; isGroup?: boolean }[];
          };
          for (const item of items?.sceneItems ?? []) {
            if (!item) continue;
            if (item.isGroup === true && item.sourceName) {
              try {
                const groupItems = (await socket.call('GetGroupSceneItemList', {
                  groupName: item.sourceName,
                })) as { sceneItems?: { sourceName?: string }[] };
                for (const groupItem of groupItems?.sceneItems ?? []) {
                  if (groupItem?.sourceName) inputs.add(groupItem.sourceName);
                }
              } catch {
                /* optional group inspection */
              }
            }
            if (item.sourceName) inputs.add(item.sourceName);
          }
        } catch {
          /* continue with other scenes */
        }
      }
      for (const inputName of inputs) {
        try {
          const details = (await socket.call('GetInputSettings', { inputName })) as {
            inputKind?: string;
            inputSettings?: { url?: unknown };
          };
          if (details?.inputKind !== BROWSER_SOURCE_KIND) continue;
          const url =
            typeof details.inputSettings?.url === 'string' ? details.inputSettings.url : '';
          if (this.matchesOutputUrl(url)) found.add(inputName);
        } catch {
          /* input is not a browser source or not readable */
        }
      }
    } catch {
      /* optional diagnostics fail softly */
    }
    return [...found];
  }

  private matchesOutputUrl(url: string): boolean {
    const expected = this.config?.outputUrl ?? '';
    if (!url || !expected) return false;
    try {
      const a = new URL(url);
      const b = new URL(expected);
      if (a.origin !== b.origin) return false;
      const normHash = (value: string) => {
        const hash = value.replace(/^#/, '').replace(/\?relay=[^&]*&?/, '');
        return hash.replace(/\?$/, '');
      };
      return normHash(a.hash) === normHash(b.hash);
    } catch {
      return url === expected;
    }
  }

  /** Refresh optional read-only OBS diagnostics. */
  async refreshProgramState(): Promise<string | null> {
    if (!this.socket || this.snapshot.status !== 'connected') return null;
    await this.refreshDiagnostics();
    return this.snapshot.sceneName;
  }

  private scheduleReconnect(): void {
    if (!this.config || this.manualDisconnect || !this.config.autoReconnect) return;
    if (this.reconnectTimer) return;
    const base = this.opts.reconnectBaseMs ?? 2000;
    const max = this.opts.reconnectMaxMs ?? 15000;
    const delay = Math.min(base * 2 ** this.reconnectAttempts, max);
    this.reconnectAttempts += 1;
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      if (!this.manualDisconnect) void this.connectInternal(true);
    }, delay);
  }

  async connect(config: ObsControllerConfig): Promise<void> {
    this.config = { ...config };
    this.manualDisconnect = false;
    this.reconnectAttempts = 0;
    await this.connectInternal(false);
  }

  async disconnect(): Promise<void> {
    this.manualDisconnect = true;
    this.generation += 1;
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    const socket = this.socket;
    this.socket = null;
    if (socket) {
      try {
        await socket.disconnect();
      } catch {
        /* ignore */
      }
    }
    this.update({
      status: 'disconnected',
      error: null,
      sceneName: null,
      obsVersion: null,
      previewSceneName: null,
      studioModeEnabled: null,
      outputSourceFound: false,
      outputSourceNames: [],
      lastMessage: null,
    });
  }
}
