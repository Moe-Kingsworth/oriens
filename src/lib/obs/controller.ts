import type { ObsSettings } from '../../types';

export type ObsStatus = 'disconnected' | 'connecting' | 'connected' | 'reconnecting';

export interface ObsSnapshot {
  status: ObsStatus;
  error: string | null;
  sceneName: string | null;
  obsVersion: string | null;
  sourceReady: boolean;
  sourceVisible: boolean | null;
  /** OBS Studio Mode (actual OBS Preview) availability. */
  studioModeEnabled: boolean | null;
  previewSceneName: string | null;
  previewSourceReady: boolean;
  lastMessage: string | null;
}

export interface ObsSocketLike {
  connect(url: string, password?: string): Promise<unknown>;
  disconnect(): Promise<void>;
  call(requestType: string, requestData?: Record<string, unknown>): Promise<unknown>;
  on(event: string, listener: (...args: unknown[]) => void): void;
}

export interface ObsOutputInfo {
  outputUrl: string;
  /** Optional separate Preview output URL (independent OBS Preview channel). */
  previewUrl?: string;
  width: number;
  height: number;
}

export interface ObsControllerConfig extends ObsSettings, ObsOutputInfo {
  /** Dedicated OBS Preview scene name (Studio Mode). */
  previewSceneName?: string;
}

export interface ObsControllerOptions {
  createSocket: () => ObsSocketLike;
  onChange?: (snapshot: ObsSnapshot) => void;
  connectTimeoutMs?: number;
  reconnectBaseMs?: number;
  reconnectMaxMs?: number;
}

const BROWSER_SOURCE_KIND = 'browser_source';
/** Separate Browser Source shown in OBS Studio's actual Preview (Studio Mode). */
export const PREVIEW_SOURCE_SUFFIX = ' Preview';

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
 * Manages the OBS Studio WebSocket connection: connect/disconnect, automatic
 * reconnection with backoff, browser-source provisioning, visibility and
 * refresh. All transport access goes through ObsSocketLike for testability.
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
    sourceReady: false,
    sourceVisible: null,
    studioModeEnabled: null,
    previewSceneName: null,
    previewSourceReady: false,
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
    // Clean up any previous socket.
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
        this.update({ status: 'disconnected', sourceReady: false, sourceVisible: null });
        return;
      }
      this.update({
        status: this.config?.autoReconnect ? 'reconnecting' : 'disconnected',
        error: err ? errorMessage(err) : 'Connection to OBS was closed.',
        sourceReady: false,
        sourceVisible: null,
      });
      this.scheduleReconnect();
    };
    socket.on('ConnectionClosed', (data) => handleDrop(data));
    socket.on('ConnectionError', (data) => handleDrop(data));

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
        sourceReady: false,
        sourceVisible: null,
      });
      this.scheduleReconnect();
      return;
    }
    if (timeoutHandle) clearTimeout(timeoutHandle);
    if (generation !== this.generation || this.manualDisconnect) return;
    this.reconnectAttempts = 0;
    this.update({ status: 'connected', error: null });
    await this.refreshObsInfo();
  }

  /** Fetch OBS version and current program scene, and inspect the source. */
  private async refreshObsInfo(): Promise<void> {
    const socket = this.socket;
    if (!socket) return;
    try {
      const version = (await socket.call('GetVersion')) as { obsVersion?: string };
      this.update({ obsVersion: version?.obsVersion ?? null });
    } catch {
      /* non-fatal */
    }
    try {
      const scene = (await socket.call('GetCurrentProgramScene')) as {
        currentProgramSceneName?: string;
        sceneName?: string;
      };
      this.update({ sceneName: scene?.currentProgramSceneName ?? scene?.sceneName ?? null });
    } catch {
      /* non-fatal */
    }
    try {
      const settings = (await socket.call('GetInputSettings', {
        inputName: this.config?.sourceName,
      })) as { inputKind?: string };
      const isBrowser = settings?.inputKind === BROWSER_SOURCE_KIND;
      this.update({ sourceReady: isBrowser });
    } catch {
      this.update({ sourceReady: false });
    }
    try {
      const studio = (await socket.call('GetStudioModeEnabled')) as {
        studioModeEnabled?: boolean;
      };
      const enabled = Boolean(studio?.studioModeEnabled);
      const previewScene = enabled
        ? ((await socket.call('GetCurrentPreviewScene')) as {
            currentPreviewSceneName?: string;
            sceneName?: string;
          })
        : null;
      this.update({
        studioModeEnabled: enabled,
        previewSceneName: previewScene?.currentPreviewSceneName ?? previewScene?.sceneName ?? null,
      });
    } catch {
      this.update({ studioModeEnabled: null, previewSceneName: null });
    }
    try {
      const settings = (await socket.call('GetInputSettings', {
        inputName: this.previewSourceName(),
      })) as { inputKind?: string };
      this.update({ previewSourceReady: settings?.inputKind === BROWSER_SOURCE_KIND });
    } catch {
      this.update({ previewSourceReady: false });
    }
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
      sourceReady: false,
      sourceVisible: null,
      sceneName: null,
      studioModeEnabled: null,
      previewSceneName: null,
      previewSourceReady: false,
      lastMessage: null,
    });
  }

  private browserSourceSettings(url = this.config?.outputUrl ?? ''): Record<string, unknown> {
    return {
      url,
      width: this.config?.width ?? 1920,
      height: this.config?.height ?? 1080,
      shutdown: false,
      reroute_audio: false,
      local_file: false,
    };
  }

  /** The Browser Source name that feeds OBS Studio's actual Preview. */
  previewSourceName(): string {
    const base = this.config?.sourceName || 'ORIENS Presentation';
    return `${base}${PREVIEW_SOURCE_SUFFIX}`;
  }

  private async getCurrentScene(): Promise<string> {
    const socket = this.socket;
    if (!socket) throw new Error('Not connected to OBS.');
    const scene = (await socket.call('GetCurrentProgramScene')) as {
      currentProgramSceneName?: string;
      sceneName?: string;
    };
    const name = scene?.currentProgramSceneName ?? scene?.sceneName;
    if (!name) throw new Error('Could not determine the current OBS scene.');
    return name;
  }

  /** The dedicated OBS scene that holds the Preview browser source. */
  previewSceneName(): string {
    return this.config?.previewSceneName || 'ORIENS Preview';
  }

  /** Query whether OBS Studio Mode (the actual OBS Preview) is enabled. */
  async getStudioModeEnabled(): Promise<boolean> {
    const socket = this.socket;
    if (!socket || this.snapshot.status !== 'connected') return false;
    try {
      const result = (await socket.call('GetStudioModeEnabled')) as {
        studioModeEnabled?: boolean;
      };
      const enabled = Boolean(result?.studioModeEnabled);
      this.update({ studioModeEnabled: enabled });
      return enabled;
    } catch {
      this.update({ studioModeEnabled: null });
      return false;
    }
  }

  /**
   * Ensure the Preview Browser Source exists in a dedicated scene and, when
   * OBS Studio Mode is enabled, make that scene OBS's current Preview scene so
   * the operator checks the actual OBS Preview. Preview content is sent over
   * an independent channel and never modifies Live.
   */
  async ensurePreviewSource(): Promise<boolean> {
    const socket = this.socket;
    if (!socket || this.snapshot.status !== 'connected' || !this.config) {
      this.update({ error: 'Connect to OBS first.' });
      return false;
    }
    const previewUrl = this.config.previewUrl || this.config.outputUrl;
    const sceneName = this.previewSceneName();
    const sourceName = this.previewSourceName();
    const settings = this.browserSourceSettings(previewUrl);
    try {
      // Ensure the dedicated scene exists.
      let scenes: string[] = [];
      try {
        const list = (await socket.call('GetSceneList')) as {
          scenes?: { sceneName?: string }[];
        };
        scenes = (list?.scenes ?? []).map((item) => String(item.sceneName ?? ''));
      } catch {
        scenes = [];
      }
      if (!scenes.includes(sceneName)) {
        try {
          await socket.call('CreateScene', { sceneName });
        } catch {
          /* scene may have been created by the user */
        }
      }
      let inputExists = false;
      try {
        await socket.call('GetInputSettings', { inputName: sourceName });
        inputExists = true;
      } catch {
        inputExists = false;
      }
      if (!inputExists) {
        await socket.call('CreateInput', {
          sceneName,
          inputName: sourceName,
          inputKind: BROWSER_SOURCE_KIND,
          inputSettings: settings,
          sceneItemEnabled: true,
        });
      } else {
        await socket.call('SetInputSettings', {
          inputName: sourceName,
          inputSettings: settings,
          overlay: true,
        });
        let sceneItemId: number | null = null;
        try {
          const found = (await socket.call('GetSceneItemId', { sceneName, sourceName })) as {
            sceneItemId?: number;
          };
          sceneItemId = found?.sceneItemId ?? null;
        } catch {
          sceneItemId = null;
        }
        if (sceneItemId === null) {
          await socket.call('CreateSceneItem', {
            sceneName,
            sourceName,
            sceneItemEnabled: true,
          });
        } else {
          await socket.call('SetSceneItemEnabled', {
            sceneName,
            sceneItemId,
            sceneItemEnabled: true,
          });
        }
      }
      const studioMode = await this.getStudioModeEnabled();
      if (studioMode) {
        await socket.call('SetCurrentPreviewScene', { sceneName });
        this.update({ previewSceneName: sceneName });
      }
      this.update({
        previewSourceReady: true,
        error: null,
        lastMessage: studioMode
          ? `OBS Preview source "${sourceName}" ready in Preview scene "${sceneName}".`
          : `Preview source "${sourceName}" ready in scene "${sceneName}". Enable OBS Studio Mode to see it in OBS's actual Preview.`,
      });
      return true;
    } catch (err) {
      this.update({ error: errorMessage(err) });
      return false;
    }
  }

  /** Tell OBS to transition its Preview scene to Program (Studio Mode). */
  async triggerStudioTransition(): Promise<boolean> {
    const socket = this.socket;
    if (!socket || this.snapshot.status !== 'connected') {
      this.update({ error: 'Connect to OBS first.' });
      return false;
    }
    try {
      const enabled = await this.getStudioModeEnabled();
      if (!enabled) {
        this.update({
          lastMessage: 'OBS Studio Mode is not enabled; Live is updated in the program scene.',
        });
        return true;
      }
      await socket.call('TriggerStudioModeTransition');
      this.update({ error: null, lastMessage: 'OBS Studio Mode transition triggered.' });
      return true;
    } catch (err) {
      this.update({ error: errorMessage(err) });
      return false;
    }
  }

  /**
   * Ensure the ORIENS browser source exists in the current program scene and
   * points at the audience output URL. Creates it when missing, updates it
   * when present, and optionally shows/hides it.
   */
  async ensureSource(visible = true): Promise<boolean> {
    const socket = this.socket;
    if (!socket || this.snapshot.status !== 'connected' || !this.config) {
      this.update({ error: 'Connect to OBS first.' });
      return false;
    }
    const sourceName = this.config.sourceName || 'ORIENS Presentation';
    const settings = this.browserSourceSettings();
    try {
      const sceneName = await this.getCurrentScene();
      let inputExists = false;
      try {
        await socket.call('GetInputSettings', { inputName: sourceName });
        inputExists = true;
      } catch {
        inputExists = false;
      }
      if (!inputExists) {
        await socket.call('CreateInput', {
          sceneName,
          inputName: sourceName,
          inputKind: BROWSER_SOURCE_KIND,
          inputSettings: settings,
          sceneItemEnabled: visible,
        });
      } else {
        await socket.call('SetInputSettings', {
          inputName: sourceName,
          inputSettings: settings,
          overlay: true,
        });
        let sceneItemId: number | null = null;
        try {
          const found = (await socket.call('GetSceneItemId', { sceneName, sourceName })) as {
            sceneItemId?: number;
          };
          sceneItemId = found?.sceneItemId ?? null;
        } catch {
          sceneItemId = null;
        }
        if (sceneItemId === null) {
          const created = (await socket.call('CreateSceneItem', {
            sceneName,
            sourceName,
            sceneItemEnabled: visible,
          })) as { sceneItemId?: number };
          sceneItemId = created?.sceneItemId ?? null;
        } else {
          await socket.call('SetSceneItemEnabled', {
            sceneName,
            sceneItemId,
            sceneItemEnabled: visible,
          });
        }
      }
      this.update({
        sceneName,
        sourceReady: true,
        sourceVisible: visible,
        error: null,
        lastMessage: inputExists
          ? `Browser source "${sourceName}" updated in scene "${sceneName}".`
          : `Browser source "${sourceName}" created in scene "${sceneName}".`,
      });
      return true;
    } catch (err) {
      this.update({ error: errorMessage(err) });
      return false;
    }
  }

  /** Show or hide the ORIENS browser source in OBS. */
  async setSourceVisible(visible: boolean): Promise<boolean> {
    const socket = this.socket;
    if (!socket || this.snapshot.status !== 'connected') {
      this.update({ error: 'Connect to OBS first.' });
      return false;
    }
    const sourceName = this.config?.sourceName || 'ORIENS Presentation';
    try {
      const sceneName = await this.getCurrentScene();
      let sceneItemId: number | null = null;
      try {
        const found = (await socket.call('GetSceneItemId', { sceneName, sourceName })) as {
          sceneItemId?: number;
        };
        sceneItemId = found?.sceneItemId ?? null;
      } catch {
        sceneItemId = null;
      }
      if (sceneItemId === null) {
        return this.ensureSource(visible);
      }
      await socket.call('SetSceneItemEnabled', {
        sceneName,
        sceneItemId,
        sceneItemEnabled: visible,
      });
      this.update({
        sceneName,
        sourceReady: true,
        sourceVisible: visible,
        error: null,
        lastMessage: visible ? 'Presentation shown in OBS.' : 'Presentation hidden in OBS.',
      });
      return true;
    } catch (err) {
      this.update({ error: errorMessage(err) });
      return false;
    }
  }

  /** Reload the browser source contents without restarting OBS. */
  async refreshSource(): Promise<boolean> {
    const socket = this.socket;
    if (!socket || this.snapshot.status !== 'connected') {
      this.update({ error: 'Connect to OBS first.' });
      return false;
    }
    const sourceName = this.config?.sourceName || 'ORIENS Presentation';
    try {
      await socket.call('PressInputPropertiesButton', {
        inputName: sourceName,
        propertyName: 'refreshnocache',
      });
      this.update({ error: null, lastMessage: 'Browser source refreshed.' });
      return true;
    } catch (err) {
      // Older OBS versions may lack the refresh button; fall back to re-applying settings.
      try {
        await socket.call('SetInputSettings', {
          inputName: sourceName,
          inputSettings: this.browserSourceSettings(),
          overlay: true,
        });
        this.update({ error: null, lastMessage: 'Browser source settings re-applied.' });
        return true;
      } catch {
        this.update({ error: errorMessage(err) });
        return false;
      }
    }
  }
}
