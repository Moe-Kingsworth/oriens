import type { ObsSettings } from '../../types';
import { selectPreviewSlot } from '../live/previewSlotSelection';

export type ObsStatus = 'disconnected' | 'connecting' | 'connected' | 'reconnecting';

export interface ObsSnapshot {
  status: ObsStatus;
  error: string | null;
  /** The current OBS Program scene (read-only status; ORIENS never modifies it). */
  sceneName: string | null;
  obsVersion: string | null;
  /** OBS Studio Mode (actual OBS Preview) availability. */
  studioModeEnabled: boolean | null;
  previewSceneName: string | null;
  previewSourceReady: boolean;
  /** Channel currently rendered by ORIENS sources in the OBS Program scene (read-only). */
  programOutputChannel: string | null;
  /** True when the OBS Program scene's ORIENS output channel was read unambiguously. */
  programChannelVerified: boolean;
  /** Channels assigned to the configured Preview source slots. */
  previewChannels: string[];
  /** Slot that the next Preview source update will use (1-based; 0 = none verified). */
  previewTargetSlot: number;
  /** Preview slots that are currently unsafe to use (Program scope/ownership). */
  previewUnavailableSlots: number[];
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
const MAX_PREVIEW_CANDIDATES = 10;
const UNSAFE_PREVIEW_ERROR =
  'Refusing to modify OBS: could not verify a safe Preview scene outside the Program scene.';
/** Actionable message shown when OBS Studio Mode is disabled or ambiguous. */
export const STUDIO_MODE_REQUIRED_MESSAGE =
  'Enable Studio Mode in OBS Studio (Studio Mode button) before setting up, updating, refreshing or assigning the OBS Preview source.';

interface SafeObsState {
  studioMode: true;
  programScene: string;
  previewScene: string | null;
  scenes: string[];
  sceneItems: Map<string, string[]>;
}

interface SceneItemEntry {
  sourceName: string;
  isGroup: boolean;
}

interface PreviewTarget {
  sceneName: string;
  sourceName: string;
  sceneExists: boolean;
  inputKind: 'missing' | 'browser';
  slot: number;
}

type InputKindResult = { status: 'ok'; kind: string } | { status: 'missing' } | { status: 'error' };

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
    studioModeEnabled: null,
    previewSceneName: null,
    previewSourceReady: false,
    programOutputChannel: null,
    programChannelVerified: false,
    previewChannels: [],
    previewTargetSlot: 0,
    previewUnavailableSlots: [],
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
        this.update({ status: 'disconnected' });
        return;
      }
      this.update({
        status: this.config?.autoReconnect ? 'reconnecting' : 'disconnected',
        error: err ? errorMessage(err) : 'Connection to OBS was closed.',
        // Never assume the previously verified Program/Preview channel split
        // remains valid while OBS is disconnected.
        programChannelVerified: false,
        previewSourceReady: false,
      });
      this.scheduleReconnect();
    };
    socket.on('ConnectionClosed', (data) => handleDrop(data));
    socket.on('ConnectionError', (data) => handleDrop(data));
    // Read-only scene notifications: keep Program/Preview identity current after
    // transitions performed externally in OBS Studio.
    socket.on('CurrentProgramSceneChanged', () => {
      if (generation === this.generation) void this.refreshObsInfo();
    });
    socket.on('StudioModeStateChanged', () => {
      if (generation === this.generation) void this.refreshObsInfo();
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
    await this.refreshObsInfo();
  }

  /** Fetch OBS version, current Program/Preview scenes and Preview source readiness. */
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
      const studioMode = await this.readStudioModeEnabled();
      if (!studioMode) {
        // Studio Mode is off: there is no OBS Preview workflow, so ORIENS must
        // not report the Preview source as ready.
        let programScene: string | null = null;
        try {
          programScene = await this.readProgramSceneName();
        } catch {
          programScene = null;
        }
        this.update({
          sceneName: programScene,
          studioModeEnabled: false,
          previewSceneName: null,
          previewSourceReady: false,
          programOutputChannel: null,
          programChannelVerified: false,
          previewChannels: [],
          previewTargetSlot: 0,
          previewUnavailableSlots: [],
        });
        return;
      }
      const state = await this.readSafeObsState();
      const programInfo = await this.readProgramOutputInfo(state);
      const previewTarget = await this.findPreviewTarget(state, programInfo);
      this.update({
        sceneName: state.programScene,
        studioModeEnabled: true,
        previewSceneName: state.previewScene,
        previewSourceReady: previewTarget?.inputKind === 'browser',
        programOutputChannel: programInfo.programOutputChannel,
        programChannelVerified: programInfo.programChannelVerified,
        previewChannels: programInfo.previewChannels,
        previewTargetSlot: previewTarget?.slot ?? 0,
        previewUnavailableSlots: this.lastUnavailablePreviewSlots,
      });
    } catch {
      this.update({
        sceneName: null,
        studioModeEnabled: null,
        previewSceneName: null,
        previewSourceReady: false,
        programOutputChannel: null,
        programChannelVerified: false,
        previewChannels: [],
        previewTargetSlot: 0,
        previewUnavailableSlots: [],
      });
      return;
    }
  }

  /** Read the current Program scene name. */
  private async readProgramSceneName(): Promise<string> {
    const socket = this.socket;
    if (!socket) throw new Error('Not connected to OBS.');
    const program = (await socket.call('GetCurrentProgramScene')) as {
      currentProgramSceneName?: string;
      sceneName?: string;
    };
    const programScene = program?.currentProgramSceneName ?? program?.sceneName;
    if (!programScene) throw new Error('Could not determine the current OBS Program scene.');
    return programScene;
  }

  /**
   * Read whether OBS Studio Mode is enabled. Throws when the state cannot be
   * determined or the response is ambiguous so callers fail closed.
   */
  private async readStudioModeEnabled(): Promise<boolean> {
    const socket = this.socket;
    if (!socket) throw new Error('Not connected to OBS.');
    const studio = (await socket.call('GetStudioModeEnabled')) as {
      studioModeEnabled?: unknown;
    };
    if (typeof studio?.studioModeEnabled !== 'boolean') {
      throw new Error('Could not determine whether OBS Studio Mode is enabled.');
    }
    return studio.studioModeEnabled;
  }

  /**
   * Read-only inspection of the OBS Program scene to identify which ORIENS
   * output channel (if any) is currently displayed there, and which Preview
   * source channels exist. Never mutates OBS.
   */
  private async readProgramOutputInfo(state: SafeObsState): Promise<{
    programOutputChannel: string | null;
    programChannelVerified: boolean;
    previewChannels: string[];
  }> {
    const socket = this.socket;
    if (!socket) {
      return { programOutputChannel: null, programChannelVerified: false, previewChannels: [] };
    }
    const channels = new Set<string>();
    const previewChannels: string[] = [];
    let inspectionFailed = false;
    try {
      const scope = this.programScope(state);
      for (const sourceName of scope.sources) {
        const result = await this.inputSettingsOf(sourceName);
        if (result.status === 'missing') continue;
        if (result.status === 'error') {
          // A Program scope member could not be read: fail safe.
          inspectionFailed = true;
          continue;
        }
        if (result.kind !== BROWSER_SOURCE_KIND) continue;
        const channel = this.channelFromOpiensOutputUrl(result.url);
        if (channel) channels.add(channel);
      }
      for (let slot = 1; slot <= MAX_PREVIEW_CANDIDATES; slot += 1) {
        const sourceName = this.previewSourceNameForSlot(slot);
        const input = await this.inputKindOf(sourceName);
        if (input.status === 'ok' && input.kind === BROWSER_SOURCE_KIND) {
          previewChannels.push(this.channelForSlot(slot));
        }
      }
    } catch {
      inspectionFailed = true;
    }
    // More than one ORIENS channel in Program is ambiguous: fail safe.
    const unambiguous = !inspectionFailed && channels.size <= 1;
    const programOutputChannel = unambiguous && channels.size === 1 ? [...channels][0] : null;
    return {
      programOutputChannel,
      programChannelVerified: unambiguous,
      previewChannels,
    };
  }

  /** Read a source's kind/url, distinguishing missing inputs from lookup failures. */
  private async inputSettingsOf(
    sourceName: string,
  ): Promise<
    { status: 'ok'; kind: string; url: string } | { status: 'missing' } | { status: 'error' }
  > {
    const socket = this.socket;
    if (!socket) return { status: 'error' };
    try {
      const settings = (await socket.call('GetInputSettings', { inputName: sourceName })) as {
        inputKind?: unknown;
        inputSettings?: { url?: unknown };
      };
      if (typeof settings?.inputKind !== 'string') return { status: 'error' };
      return {
        status: 'ok',
        kind: settings.inputKind,
        url: typeof settings.inputSettings?.url === 'string' ? settings.inputSettings.url : '',
      };
    } catch (err) {
      const code = (err as { code?: unknown } | null)?.code;
      if (code === 600 || /no source|not found|does not exist/i.test(errorMessage(err))) {
        return { status: 'missing' };
      }
      return { status: 'error' };
    }
  }

  /** Derive the ORIENS output channel from a Browser Source URL (or null). */
  private channelFromOpiensOutputUrl(url: string): string | null {
    if (!url || !/^https?:/i.test(url)) return null;
    try {
      const parsed = new URL(url);
      if (!parsed.hash.startsWith('#/output')) return null;
      const query = parsed.hash.includes('?') ? parsed.hash.slice(parsed.hash.indexOf('?')) : '';
      const params = new URLSearchParams(query);
      if (params.get('view') === 'preview') {
        const channel = params.get('channel');
        return channel && /^preview(:\d+)?$/.test(channel) ? channel : 'preview';
      }
      return 'live';
    } catch {
      return null;
    }
  }

  /** Refresh read-only Program/Preview identity information. */
  async refreshProgramState(): Promise<string | null> {
    if (!this.socket || this.snapshot.status !== 'connected') return null;
    await this.refreshObsInfo();
    return this.snapshot.programOutputChannel;
  }

  /** Read-only current state for OBS integration and tests. */
  async readCurrentProgramChannel(): Promise<string | null> {
    if (!this.socket || this.snapshot.status !== 'connected') return null;
    try {
      const state = await this.readSafeObsState();
      const info = await this.readProgramOutputInfo(state);
      this.update({
        programOutputChannel: info.programOutputChannel,
        programChannelVerified: info.programChannelVerified,
      });
      return info.programOutputChannel;
    } catch {
      return null;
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
      sceneName: null,
      studioModeEnabled: null,
      previewSceneName: null,
      previewSourceReady: false,
      programOutputChannel: null,
      programChannelVerified: false,
      previewChannels: [],
      previewTargetSlot: 0,
      previewUnavailableSlots: [],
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

  /**
   * The URL assigned to the Preview browser source. It always targets the
   * independent Preview channel, never the Program/Live output channel.
   */
  private previewBrowserUrl(): string {
    if (this.config?.previewUrl) return this.config.previewUrl;
    const base = this.config?.outputUrl ?? '';
    if (!base) return base;
    if (base.includes('#/output')) {
      if (/[?&]view=preview(?:&|$)/.test(base)) return base;
      const [beforeHash, afterHash] = base.split('#');
      const [path, query = ''] = afterHash.split('?');
      const params = query ? `${query}&view=preview` : 'view=preview';
      return `${beforeHash}#${path}?${params}`;
    }
    return base;
  }

  /** The Browser Source name that feeds OBS Studio's actual Preview. */
  previewSourceName(): string {
    const base = this.config?.sourceName || 'ORIENS Presentation';
    return `${base}${PREVIEW_SOURCE_SUFFIX}`;
  }

  /** Source name for a 1-based Preview slot (slot 1 keeps the original name). */
  previewSourceNameForSlot(slot: number): string {
    const base = this.previewSourceName();
    return slot <= 1 ? base : `${base} ${slot}`;
  }

  private channelForSlot(slot: number): string {
    return slot <= 1 ? 'preview' : `preview:${slot}`;
  }

  /** Build the Preview browser URL for a 1-based slot. */
  private previewBrowserUrlForSlot(slot: number): string {
    const base = this.previewBrowserUrl();
    if (slot <= 1) return base;
    if (base.includes('#/output')) {
      const [beforeHash, hash] = base.split('#');
      const [path, query = ''] = hash.split('?');
      const params = new URLSearchParams(query);
      params.set('view', 'preview');
      params.set('channel', this.channelForSlot(slot));
      return `${beforeHash}#${path}?${params.toString()}`;
    }
    return base;
  }

  /** The base name of the dedicated OBS Preview scene. */
  private previewSceneBaseName(): string {
    return this.config?.previewSceneName || 'ORIENS Preview';
  }

  /**
   * Parse a GetSceneItemList / GetGroupSceneItemList response. Membership
   * information must be complete; malformed items fail closed.
   */
  private parseSceneItems(response: unknown, context: string): SceneItemEntry[] {
    if (!response || typeof response !== 'object') {
      throw new Error(`Could not read the sources in OBS ${context}.`);
    }
    const items = (response as { sceneItems?: unknown }).sceneItems;
    if (!Array.isArray(items)) {
      throw new Error(`Could not read the sources in OBS ${context}.`);
    }
    return items.map((raw) => {
      if (!raw || typeof raw !== 'object') {
        throw new Error(`Malformed source entry in OBS ${context}.`);
      }
      const item = raw as { sourceName?: unknown; isGroup?: unknown };
      const sourceName = typeof item.sourceName === 'string' ? item.sourceName : '';
      if (!sourceName) {
        throw new Error(`Missing source name in OBS ${context}.`);
      }
      if (typeof item.isGroup !== 'boolean') {
        throw new Error(
          `Missing group membership information for OBS source "${sourceName}" in ${context}.`,
        );
      }
      return { sourceName, isGroup: item.isGroup };
    });
  }

  /**
   * Recursively expand an OBS group, including groups nested inside groups.
   * Results are cached for repeated references; cycles throw so the caller
   * fails closed instead of looping or assuming an empty group.
   */
  private async expandGroup(
    groupName: string,
    groupCache: Map<string, string[]>,
    groupStack: Set<string>,
  ): Promise<string[]> {
    const cached = groupCache.get(groupName);
    if (cached) return cached;
    if (groupStack.has(groupName)) {
      throw new Error(`Cyclic OBS group reference detected for group "${groupName}".`);
    }
    const socket = this.socket;
    if (!socket) throw new Error('Not connected to OBS.');
    groupStack.add(groupName);
    try {
      const response = await socket.call('GetGroupSceneItemList', { groupName });
      const children = this.parseSceneItems(response, `group "${groupName}"`);
      const names: string[] = [];
      for (const child of children) {
        names.push(child.sourceName);
        if (child.isGroup) {
          const nested = await this.expandGroup(child.sourceName, groupCache, groupStack);
          names.push(...nested);
        }
      }
      groupCache.set(groupName, names);
      return names;
    } finally {
      groupStack.delete(groupName);
    }
  }

  /**
   * Read and verify OBS scene assignments. Studio Mode must be enabled and
   * readable, and every scene/group tree must be readable and well-formed;
   * otherwise this throws so callers refuse unsafe mutations instead of
   * guessing.
   */
  private async readSafeObsState(): Promise<SafeObsState> {
    const socket = this.socket;
    if (!socket) throw new Error('Not connected to OBS.');
    try {
      const programScene = await this.readProgramSceneName();
      const studioMode = await this.readStudioModeEnabled();
      if (!studioMode) {
        throw new Error(STUDIO_MODE_REQUIRED_MESSAGE);
      }
      const preview = (await socket.call('GetCurrentPreviewScene')) as {
        currentPreviewSceneName?: string;
        sceneName?: string;
      };
      const previewScene = preview?.currentPreviewSceneName ?? preview?.sceneName ?? null;
      if (!previewScene) throw new Error('Could not determine the current OBS Preview scene.');
      const list = (await socket.call('GetSceneList')) as {
        scenes?: { sceneName?: string }[];
      };
      if (!Array.isArray(list?.scenes)) throw new Error('Could not read the OBS scene list.');
      // Treat the scene inventory as a complete safety boundary. Never discard
      // malformed entries or tolerate duplicate identities, because doing so
      // could hide a scene (and its sources) that belongs to Program.
      if (list.scenes.length === 0) throw new Error('Could not read the OBS scene list.');
      const scenes: string[] = [];
      const seenSceneNames = new Set<string>();
      for (const item of list.scenes) {
        if (!item || typeof item !== 'object') {
          throw new Error('OBS scene list contains a malformed scene entry.');
        }
        const sceneName = (item as { sceneName?: unknown }).sceneName;
        if (typeof sceneName !== 'string' || sceneName.trim().length === 0) {
          throw new Error('OBS scene list contains a missing or invalid scene name.');
        }
        if (seenSceneNames.has(sceneName)) {
          throw new Error(`OBS scene list contains duplicate scene name "${sceneName}".`);
        }
        seenSceneNames.add(sceneName);
        scenes.push(sceneName);
      }
      if (!scenes.includes(programScene)) {
        throw new Error(`OBS scene list does not include Program scene "${programScene}".`);
      }
      if (!scenes.includes(previewScene)) {
        throw new Error(`OBS scene list does not include Preview scene "${previewScene}".`);
      }
      const sceneItems = new Map<string, string[]>();
      const groupCache = new Map<string, string[]>();
      for (const sceneName of scenes) {
        const response = await socket.call('GetSceneItemList', { sceneName });
        const items = this.parseSceneItems(response, `scene "${sceneName}"`);
        const names: string[] = [];
        for (const item of items) {
          names.push(item.sourceName);
          if (item.isGroup) {
            const groupStack = new Set<string>();
            const nested = await this.expandGroup(item.sourceName, groupCache, groupStack);
            names.push(...nested);
          }
        }
        sceneItems.set(sceneName, names);
      }
      return { studioMode: true, programScene, previewScene, scenes, sceneItems };
    } catch (err) {
      const message = errorMessage(err);
      if (message.startsWith('Refusing') || message === STUDIO_MODE_REQUIRED_MESSAGE) throw err;
      throw new Error(`${UNSAFE_PREVIEW_ERROR} (${message})`);
    }
  }

  /**
   * Everything that is part of OBS Program: the Program scene itself and every
   * source item in the Program scene tree (including items inside nested
   * scenes or groups). ORIENS must never modify any scene or source in this
   * scope. Detection is deliberately conservative: an item is treated as part
   * of Program even if a scene happens to share its name.
   */
  private programScope(state: SafeObsState): { scenes: Set<string>; sources: Set<string> } {
    const scenes = new Set<string>([state.programScene]);
    const sources = new Set<string>();
    const visited = new Set<string>();
    const visit = (sceneName: string) => {
      if (visited.has(sceneName)) return;
      visited.add(sceneName);
      if (sceneName !== state.programScene && state.scenes.includes(sceneName)) {
        scenes.add(sceneName);
      }
      for (const item of state.sceneItems.get(sceneName) ?? []) {
        sources.add(item);
        // A nested scene item (referenced from this scope) is also part of Program.
        if (state.scenes.includes(item) && state.sceneItems.has(item)) visit(item);
      }
    };
    visit(state.programScene);
    return { scenes, sources };
  }

  /** True when the target scene or source belongs to (or is nested inside) Program. */
  private isProgramScopeUnsafe(
    scope: { scenes: Set<string>; sources: Set<string> },
    sceneName: string,
    sourceName: string,
  ): boolean {
    return scope.scenes.has(sceneName) || scope.sources.has(sourceName);
  }

  /**
   * Pick a scene/source pair that is verified to be outside Program. Candidates
   * are ORIENS's dedicated Preview scenes; a scene currently assigned to
   * Program (directly or nested) is skipped and the next free dedicated scene
   * is chosen instead. This handles OBS Studio Mode swapping Preview and
   * Program on transition without ever modifying Program or its sources.
   */
  private lastUnavailablePreviewSlots: number[] = [];

  private async findPreviewTarget(
    state: SafeObsState,
    programInfo: { programOutputChannel: string | null; programChannelVerified: boolean },
  ): Promise<PreviewTarget | null> {
    this.lastUnavailablePreviewSlots = [];
    if (!programInfo.programChannelVerified) return null;
    const scope = this.programScope(state);
    const safeBySlot = new Map<number, PreviewTarget>();
    const unavailableSlots = new Set<number>();
    for (const candidate of this.previewCandidates()) {
      if (this.isProgramScopeUnsafe(scope, candidate.sceneName, candidate.sourceName)) {
        unavailableSlots.add(candidate.slot);
        continue;
      }
      const sceneExists = state.scenes.includes(candidate.sceneName);
      const input = await this.inputKindOf(candidate.sourceName);
      if (input.status === 'error') return null;
      if (input.status === 'ok' && input.kind !== BROWSER_SOURCE_KIND) {
        unavailableSlots.add(candidate.slot);
        continue;
      }
      if (input.status === 'ok') {
        // An existing input may be shared across scenes. Only use it when it
        // belongs to this safe Preview scene or to no scene at all; never
        // touch an input owned by another scene.
        const owners = state.scenes.filter((sceneName) =>
          (state.sceneItems.get(sceneName) ?? []).includes(candidate.sourceName),
        );
        if (owners.length > 0 && !owners.includes(candidate.sceneName)) {
          unavailableSlots.add(candidate.slot);
          continue;
        }
        // A reused slot source must render this slot's Preview channel (or
        // have no URL yet); never repurpose a source rendering Program/live.
        const details = await this.inputSettingsOf(candidate.sourceName);
        if (details.status === 'ok') {
          const renderedChannel = this.channelFromOpiensOutputUrl(details.url);
          const expectedChannel = this.channelForSlot(candidate.slot);
          if (renderedChannel && renderedChannel !== expectedChannel) {
            unavailableSlots.add(candidate.slot);
            continue;
          }
        }
      }
      safeBySlot.set(candidate.slot, {
        sceneName: candidate.sceneName,
        sourceName: candidate.sourceName,
        sceneExists,
        inputKind: input.status === 'ok' ? 'browser' : 'missing',
        slot: candidate.slot,
      });
    }
    this.lastUnavailablePreviewSlots = [...unavailableSlots].sort((a, b) => a - b);
    try {
      const selectedSlot = selectPreviewSlot({
        programChannel: programInfo.programOutputChannel,
        unavailableSlots,
        maxSlots: MAX_PREVIEW_CANDIDATES,
      });
      return safeBySlot.get(selectedSlot) ?? null;
    } catch {
      return null;
    }
  }

  /** Deterministic dedicated Preview scenes/sources, in preference order. */
  private previewCandidates(): { sceneName: string; sourceName: string; slot: number }[] {
    const sceneBase = this.previewSceneBaseName();
    const sourceBase = this.previewSourceName();
    return Array.from({ length: MAX_PREVIEW_CANDIDATES }, (_, index) => {
      const n = index + 1;
      return {
        sceneName: n === 1 ? sceneBase : `${sceneBase} ${n}`,
        sourceName: n === 1 ? sourceBase : `${sourceBase} ${n}`,
        slot: n,
      };
    });
  }

  /** Query an input's kind, distinguishing "does not exist" from lookup failures. */
  private async inputKindOf(sourceName: string): Promise<InputKindResult> {
    const socket = this.socket;
    if (!socket) return { status: 'error' };
    try {
      const settings = (await socket.call('GetInputSettings', { inputName: sourceName })) as {
        inputKind?: string;
      };
      if (!settings?.inputKind) return { status: 'error' };
      return { status: 'ok', kind: settings.inputKind };
    } catch (err) {
      // OBS RequestError code 600 = resource not found (input does not exist yet).
      const code = (err as { code?: unknown } | null)?.code;
      if (code === 600 || /no source|not found|does not exist/i.test(errorMessage(err))) {
        return { status: 'missing' };
      }
      return { status: 'error' };
    }
  }

  /**
   * Build a safety-checked plan for updating or refreshing the Preview source.
   * Refuses (throws) when scene assignments cannot be verified or when the
   * requested source cannot be proven to live outside the Program scene.
   */
  private async planPreviewOperation(options: { createIfMissing?: boolean }): Promise<{
    state: SafeObsState;
    target: PreviewTarget;
    kind: 'missing' | 'browser';
    settings: Record<string, unknown>;
  }> {
    const socket = this.socket;
    if (!socket || this.snapshot.status !== 'connected' || !this.config) {
      throw new Error('Connect to OBS first.');
    }
    const state = await this.readSafeObsState();
    const programInfo = await this.readProgramOutputInfo(state);
    if (!programInfo.programChannelVerified) throw new Error(UNSAFE_PREVIEW_ERROR);
    const target = await this.findPreviewTarget(state, programInfo);
    if (!target) throw new Error(UNSAFE_PREVIEW_ERROR);
    // Each slot renders its own Preview channel so a source that becomes OBS
    // Program after a Studio Mode transition can continue receiving Program
    // updates while a new Preview slot prepares the next presentation.
    const previewUrl = this.previewBrowserUrlForSlot(target.slot);
    const settings = this.browserSourceSettings(previewUrl);
    // Re-verify immediately before any mutation that could touch Program.
    if (this.isTargetUnsafe(state, target)) throw new Error(UNSAFE_PREVIEW_ERROR);
    const kind = target.inputKind;
    if (kind === 'missing' && options.createIfMissing === false) {
      throw new Error(UNSAFE_PREVIEW_ERROR);
    }
    return { state, target, kind, settings };
  }

  private isTargetUnsafe(
    state: SafeObsState,
    target: Pick<PreviewTarget, 'sceneName' | 'sourceName'>,
  ): boolean {
    const scope = this.programScope(state);
    return this.isProgramScopeUnsafe(scope, target.sceneName, target.sourceName);
  }

  /** Assign the verified safe Preview scene as OBS's current Preview scene (Studio Mode required). */
  private async assignPreviewScene(state: SafeObsState, sceneName: string): Promise<void> {
    const socket = this.socket;
    if (!socket) return;
    if (!state.studioMode) throw new Error(STUDIO_MODE_REQUIRED_MESSAGE);
    if (this.isTargetUnsafe(state, { sceneName, sourceName: '' })) {
      throw new Error(UNSAFE_PREVIEW_ERROR);
    }
    if (state.previewScene === sceneName) return;
    await socket.call('SetCurrentPreviewScene', { sceneName });
    this.update({ previewSceneName: sceneName });
    const after = await this.readSafeObsState();
    if (this.isTargetUnsafe(after, { sceneName, sourceName: '' })) {
      throw new Error(UNSAFE_PREVIEW_ERROR);
    }
  }

  /** Re-verify the verified target is still outside Program right before a mutation. */
  private async assertTargetSafe(target: PreviewTarget): Promise<void> {
    const state = await this.readSafeObsState();
    if (this.isTargetUnsafe(state, target)) {
      throw new Error(UNSAFE_PREVIEW_ERROR);
    }
  }

  /** Ensure the dedicated Preview scene and Browser Source exist safely and refresh Preview. */
  async ensurePreviewSource(): Promise<boolean> {
    try {
      const plan = await this.planPreviewOperation({ createIfMissing: true });
      const socket = this.socket;
      if (!socket) throw new Error('Connect to OBS first.');
      const { state, target, kind, settings } = plan;
      if (!target.sceneExists) {
        await socket.call('CreateScene', { sceneName: target.sceneName });
      }
      await this.assertTargetSafe(target);
      if (kind === 'missing') {
        await socket.call('CreateInput', {
          sceneName: target.sceneName,
          inputName: target.sourceName,
          inputKind: BROWSER_SOURCE_KIND,
          inputSettings: settings,
          sceneItemEnabled: true,
        });
      } else {
        await this.assertTargetSafe(target);
        const existing = (await socket.call('GetInputSettings', {
          inputName: target.sourceName,
        })) as { inputSettings?: { url?: unknown } };
        const existingChannel = this.channelFromOpiensOutputUrl(
          typeof existing?.inputSettings?.url === 'string' ? existing.inputSettings.url : '',
        );
        const desiredChannel = this.channelForSlot(target.slot);
        // Never rewrite a source that currently renders a non-Preview (Program) channel.
        if (existingChannel && existingChannel !== desiredChannel && existingChannel === 'live') {
          throw new Error(UNSAFE_PREVIEW_ERROR);
        }
        await socket.call('SetInputSettings', {
          inputName: target.sourceName,
          inputSettings: settings,
          overlay: true,
        });
        await this.assertTargetSafe(target);
        const found = await this.sceneItemId(target.sceneName, target.sourceName);
        if (found === null) {
          await socket.call('CreateSceneItem', {
            sceneName: target.sceneName,
            sourceName: target.sourceName,
            sceneItemEnabled: true,
          });
        } else {
          await this.assertTargetSafe(target);
          await socket.call('SetSceneItemEnabled', {
            sceneName: target.sceneName,
            sceneItemId: found,
            sceneItemEnabled: true,
          });
        }
      }
      await this.assertTargetSafe(target);
      await this.assignPreviewScene(state, target.sceneName);
      const programInfo = await this.readProgramOutputInfo(state);
      this.update({
        sceneName: state.programScene,
        studioModeEnabled: true,
        previewSceneName: target.sceneName,
        previewSourceReady: true,
        previewChannels: Array.from(
          new Set([...this.snapshot.previewChannels, this.channelForSlot(target.slot)]),
        ),
        previewTargetSlot: target.slot,
        previewUnavailableSlots: this.lastUnavailablePreviewSlots,
        programOutputChannel: programInfo.programOutputChannel,
        programChannelVerified: programInfo.programChannelVerified,
        error: null,
        lastMessage: `OBS Preview source "${target.sourceName}" ready in Preview scene "${target.sceneName}". ORIENS never changes Program.`,
      });
      return true;
    } catch (err) {
      this.update({
        error: errorMessage(err),
        previewSourceReady: false,
        programOutputChannel: null,
        programChannelVerified: false,
        previewTargetSlot: 0,
        previewUnavailableSlots: this.lastUnavailablePreviewSlots,
      });
      return false;
    }
  }

  private async sceneItemId(sceneName: string, sourceName: string): Promise<number | null> {
    const socket = this.socket;
    if (!socket) return null;
    try {
      const found = (await socket.call('GetSceneItemId', { sceneName, sourceName })) as {
        sceneItemId?: number;
      };
      return typeof found?.sceneItemId === 'number' ? found.sceneItemId : null;
    } catch {
      return null;
    }
  }

  /** Reload the Preview browser source contents without touching Program. */
  async refreshPreviewSource(): Promise<boolean> {
    try {
      const plan = await this.planPreviewOperation({ createIfMissing: false });
      const socket = this.socket;
      if (!socket) throw new Error('Connect to OBS first.');
      const { target } = plan;
      if (plan.kind !== 'browser') throw new Error(UNSAFE_PREVIEW_ERROR);
      await this.assertTargetSafe(target);
      try {
        await socket.call('PressInputPropertiesButton', {
          inputName: target.sourceName,
          propertyName: 'refreshnocache',
        });
      } catch {
        // Older OBS versions may lack the refresh button; fall back to re-applying settings.
        await this.assertTargetSafe(target);
        await socket.call('SetInputSettings', {
          inputName: target.sourceName,
          inputSettings: plan.settings,
          overlay: true,
        });
      }
      const after = await this.readSafeObsState();
      if (this.isTargetUnsafe(after, target)) throw new Error(UNSAFE_PREVIEW_ERROR);
      const programInfo = await this.readProgramOutputInfo(after);
      this.update({
        previewSourceReady: true,
        previewSceneName: target.sceneName,
        previewTargetSlot: target.slot,
        previewUnavailableSlots: this.lastUnavailablePreviewSlots,
        programOutputChannel: programInfo.programOutputChannel,
        programChannelVerified: programInfo.programChannelVerified,
        error: null,
        lastMessage: `OBS Preview source "${target.sourceName}" refreshed in Preview scene "${target.sceneName}".`,
      });
      return true;
    } catch (err) {
      this.update({
        error: errorMessage(err),
        previewSourceReady: false,
        programOutputChannel: null,
        programChannelVerified: false,
        previewTargetSlot: 0,
        previewUnavailableSlots: this.lastUnavailablePreviewSlots,
      });
      return false;
    }
  }
}
