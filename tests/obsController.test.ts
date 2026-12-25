import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  ObsController,
  buildObsUrl,
  type ObsControllerConfig,
  type ObsSocketLike,
} from '../src/lib/obs/controller';

class FakeSocket implements ObsSocketLike {
  listeners = new Map<string, ((...args: unknown[]) => void)[]>();
  calls: { type: string; data?: Record<string, unknown> }[] = [];
  url: string | null = null;
  password: string | undefined;
  disconnected = false;
  connectImpl: (url: string, password?: string) => Promise<unknown>;
  callImpl: (type: string, data?: Record<string, unknown>) => Promise<unknown>;

  constructor(
    connectImpl: (url: string, password?: string) => Promise<unknown>,
    callImpl: (type: string, data?: Record<string, unknown>) => Promise<unknown>,
  ) {
    this.connectImpl = connectImpl;
    this.callImpl = callImpl;
  }

  connect(url: string, password?: string): Promise<unknown> {
    this.url = url;
    this.password = password;
    return this.connectImpl(url, password);
  }
  disconnect(): Promise<void> {
    this.disconnected = true;
    return Promise.resolve();
  }
  call(type: string, data?: Record<string, unknown>): Promise<unknown> {
    this.calls.push({ type, data });
    return this.callImpl(type, data);
  }
  on(event: string, listener: (...args: unknown[]) => void): void {
    const list = this.listeners.get(event) ?? [];
    list.push(listener);
    this.listeners.set(event, list);
  }
  emit(event: string, ...args: unknown[]): void {
    for (const listener of this.listeners.get(event) ?? []) listener(...args);
  }
  called(type: string): { type: string; data?: Record<string, unknown> } | undefined {
    return this.calls.find((c) => c.type === type);
  }
  allCalled(type: string): { type: string; data?: Record<string, unknown> }[] {
    return this.calls.filter((c) => c.type === type);
  }
}

const baseConfig: ObsControllerConfig = {
  address: '127.0.0.1',
  port: 4455,
  password: 'secret',
  autoReconnect: true,
  sourceName: 'ORIENS Presentation',
  outputUrl: 'http://127.0.0.1:4173/#/output',
  previewUrl: 'http://127.0.0.1:4173/#/output?view=preview',
  width: 1920,
  height: 1080,
};

/** Small stateful fake OBS modelling scenes, sources and Studio Mode assignments. */
class FakeObs {
  studioMode: boolean;
  programScene: string;
  previewScene: string;
  scenes: Map<string, string[]>;
  inputs: Map<string, { kind: string; settings: Record<string, unknown> }>;
  failGetProgramScene = false;
  failGetPreviewScene = false;
  failSceneList = false;
  failSceneItemList = false;
  failGetInputSettings = false;
  programSceneMutations: string[] = [];
  createSceneCalls: { sceneName: string }[] = [];
  createInputCalls: Record<string, unknown>[] = [];
  setInputSettingsCalls: { inputName: string; inputSettings: Record<string, unknown> }[] = [];
  createSceneItemCalls: Record<string, unknown>[] = [];
  setSceneItemEnabledCalls: Record<string, unknown>[] = [];
  pressButtonCalls: Record<string, unknown>[] = [];
  setCurrentPreviewSceneCalls: string[] = [];
  transitionCalls: string[] = [];
  setCurrentProgramSceneCalls: string[] = [];

  constructor(options: { studioMode?: boolean } = {}) {
    this.studioMode = options.studioMode ?? true;
    this.programScene = 'Program Scene';
    this.previewScene = 'Program Scene';
    this.scenes = new Map([
      ['Program Scene', ['Camera', 'ORIENS Presentation']],
      ['ORIENS Preview', []],
    ]);
    this.inputs = new Map([['Weather', { kind: 'text_gdiplus_v3', settings: {} }]]);
  }

  addPreviewInput(sourceName = 'ORIENS Presentation Preview', settings = {}) {
    this.inputs.set(sourceName, { kind: 'browser_source', settings });
  }

  call = async (type: string, data?: Record<string, unknown>): Promise<unknown> => {
    switch (type) {
      case 'GetVersion':
        return { obsVersion: '30.2.0', obsWebSocketVersion: '5.4.0', rpcVersion: 1 };
      case 'GetCurrentProgramScene':
        if (this.failGetProgramScene) throw new Error('Cannot read program scene');
        return { currentProgramSceneName: this.programScene };
      case 'GetStudioModeEnabled':
        return { studioModeEnabled: this.studioMode };
      case 'GetCurrentPreviewScene':
        if (this.failGetPreviewScene) throw new Error('Cannot read preview scene');
        return { currentPreviewSceneName: this.previewScene };
      case 'GetSceneList':
        if (this.failSceneList) throw new Error('Cannot list scenes');
        return { scenes: [...this.scenes.keys()].map((sceneName) => ({ sceneName })) };
      case 'GetSceneItemList': {
        if (this.failSceneItemList)
          throw new Error(`Cannot list items for ${String(data?.sceneName)}`);
        const items = this.scenes.get(String(data?.sceneName)) ?? [];
        return { sceneItems: items.map((sourceName) => ({ sourceName })) };
      }
      case 'GetInputSettings': {
        if (this.failGetInputSettings) throw new Error('Input lookup unavailable');
        const name = String(data?.inputName);
        const input = this.inputs.get(name);
        if (!input) {
          const err = new Error(`No source was found by the name of ${name}.`) as Error & {
            code?: number;
          };
          err.code = 600;
          throw err;
        }
        return { inputKind: input.kind, inputSettings: input.settings };
      }
      case 'CreateScene':
        this.createSceneCalls.push({ sceneName: String(data?.sceneName) });
        if (!this.scenes.has(String(data?.sceneName))) {
          this.scenes.set(String(data?.sceneName), []);
        }
        return {};
      case 'CreateInput': {
        const record = (data ?? {}) as Record<string, unknown>;
        this.createInputCalls.push(record);
        const sceneName = String(record.sceneName);
        const inputName = String(record.inputName);
        this.inputs.set(inputName, {
          kind: String(record.inputKind ?? 'browser_source'),
          settings: (record.inputSettings as Record<string, unknown>) ?? {},
        });
        const items = this.scenes.get(sceneName) ?? [];
        this.scenes.set(sceneName, [...items, inputName]);
        return {};
      }
      case 'SetInputSettings': {
        this.setInputSettingsCalls.push({
          inputName: String(data?.inputName),
          inputSettings: (data?.inputSettings as Record<string, unknown>) ?? {},
        });
        const input = this.inputs.get(String(data?.inputName));
        if (input) input.settings = (data?.inputSettings as Record<string, unknown>) ?? {};
        return {};
      }
      case 'CreateSceneItem': {
        const record = (data ?? {}) as Record<string, unknown>;
        this.createSceneItemCalls.push(record);
        const items = this.scenes.get(String(record.sceneName)) ?? [];
        if (!items.includes(String(record.sourceName))) {
          this.scenes.set(String(record.sceneName), [...items, String(record.sourceName)]);
        }
        return { sceneItemId: 42 };
      }
      case 'GetSceneItemId': {
        const items = this.scenes.get(String(data?.sceneName)) ?? [];
        if (!items.includes(String(data?.sourceName))) throw new Error('not in scene');
        return { sceneItemId: 77 };
      }
      case 'SetSceneItemEnabled': {
        this.setSceneItemEnabledCalls.push((data ?? {}) as Record<string, unknown>);
        return {};
      }
      case 'PressInputPropertiesButton': {
        this.pressButtonCalls.push((data ?? {}) as Record<string, unknown>);
        return {};
      }
      case 'SetCurrentPreviewScene': {
        const sceneName = String(data?.sceneName);
        if (sceneName === this.programScene) this.programSceneMutations.push('preview=program');
        this.setCurrentPreviewSceneCalls.push(sceneName);
        this.previewScene = sceneName;
        return {};
      }
      case 'SetCurrentProgramScene': {
        this.setCurrentProgramSceneCalls.push(String(data?.sceneName));
        return {};
      }
      case 'TriggerStudioModeTransition':
      case 'TriggerStudioModeTransitionWithDuration': {
        this.transitionCalls.push(type);
        return {};
      }
      default:
        return {};
    }
  };

  /** Simulate an OBS native Studio Mode transition: Preview and Program swap. */
  nativeTransition() {
    const nextPreview = this.previewScene;
    this.previewScene = this.programScene;
    this.programScene = nextPreview;
  }
}

describe('buildObsUrl', () => {
  it('builds ws URLs from address and port', () => {
    expect(buildObsUrl('127.0.0.1', 4455)).toBe('ws://127.0.0.1:4455');
    expect(buildObsUrl('localhost', 4455)).toBe('ws://localhost:4455');
    expect(buildObsUrl('ws://192.168.1.5:4455/', 4455)).toBe('ws://192.168.1.5:4455');
    expect(buildObsUrl('wss://obs.example.com', 443)).toBe('wss://obs.example.com');
    expect(buildObsUrl('wss://obs.example.com', 8443)).toBe('wss://obs.example.com:8443');
  });

  it('rejects invalid settings', () => {
    expect(() => buildObsUrl('', 4455)).toThrow(/address/);
    expect(() => buildObsUrl('127.0.0.1', 0)).toThrow(/port/);
    expect(() => buildObsUrl('127.0.0.1', 70000)).toThrow(/port/);
  });
});

describe('ObsController connection lifecycle', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  function setup(
    options: {
      connect?: (url: string, password?: string) => Promise<unknown>;
      obs?: FakeObs;
    } = {},
  ) {
    const obs = options.obs ?? new FakeObs({ studioMode: false });
    const sockets: FakeSocket[] = [];
    const snapshots: ReturnType<ObsController['getSnapshot']>[] = [];
    const controller = new ObsController({
      createSocket: () => {
        const socket = new FakeSocket(options.connect ?? (async () => ({})), obs.call);
        sockets.push(socket);
        return socket;
      },
      onChange: (snapshot) => snapshots.push(snapshot),
    });
    return { controller, sockets, snapshots, obs };
  }

  it('connects, reports status, Program scene and version without modifying Program', async () => {
    const { controller, sockets, obs } = setup();
    await controller.connect(baseConfig);
    expect(sockets[0].url).toBe('ws://127.0.0.1:4455');
    expect(sockets[0].password).toBe('secret');
    const snapshot = controller.getSnapshot();
    expect(snapshot.status).toBe('connected');
    expect(snapshot.error).toBeNull();
    expect(snapshot.obsVersion).toBe('30.2.0');
    expect(snapshot.sceneName).toBe('Program Scene');
    expect(snapshot.previewSourceReady).toBe(false);
    expect(obs.setCurrentProgramSceneCalls).toHaveLength(0);
    expect(obs.transitionCalls).toHaveLength(0);
  });

  it('reports a helpful error and stays disconnected when autoReconnect is off', async () => {
    const { controller, sockets } = setup({
      connect: async () => {
        throw new Error('Connection refused');
      },
    });
    await controller.connect({ ...baseConfig, autoReconnect: false });
    const snapshot = controller.getSnapshot();
    expect(snapshot.status).toBe('disconnected');
    expect(snapshot.error).toContain('Connection refused');
    await vi.advanceTimersByTimeAsync(60000);
    expect(sockets).toHaveLength(1);
  });

  it('schedules reconnection with backoff when autoReconnect is on', async () => {
    let attempts = 0;
    const { controller, sockets } = setup({
      connect: async () => {
        attempts++;
        if (attempts === 1) throw new Error('OBS not ready');
        return {};
      },
    });
    await controller.connect(baseConfig);
    expect(controller.getSnapshot().status).toBe('reconnecting');
    expect(sockets).toHaveLength(1);

    await vi.advanceTimersByTimeAsync(1999);
    expect(sockets).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(sockets).toHaveLength(2);
    await vi.advanceTimersByTimeAsync(10);
    expect(controller.getSnapshot().status).toBe('connected');
    expect(controller.getSnapshot().error).toBeNull();
  });

  it('reconnects after an unexpected connection drop', async () => {
    const { controller, sockets } = setup();
    await controller.connect(baseConfig);
    expect(controller.getSnapshot().status).toBe('connected');
    sockets[0].emit('ConnectionClosed', { message: 'closed' });
    expect(controller.getSnapshot().status).toBe('reconnecting');
    await vi.advanceTimersByTimeAsync(2100);
    expect(sockets.length).toBeGreaterThanOrEqual(2);
    await vi.advanceTimersByTimeAsync(10);
    expect(controller.getSnapshot().status).toBe('connected');
  });

  it('does not reconnect after a manual disconnect', async () => {
    const { controller, sockets } = setup();
    await controller.connect(baseConfig);
    sockets[0].emit('ConnectionError', { message: 'drop' });
    await controller.disconnect();
    expect(controller.getSnapshot().status).toBe('disconnected');
    await vi.advanceTimersByTimeAsync(60000);
    expect(sockets).toHaveLength(1);
  });

  it('reports an error when Preview actions are requested while disconnected', async () => {
    const { controller } = setup();
    expect(await controller.ensurePreviewSource()).toBe(false);
    expect(controller.getSnapshot().error).toBe('Connect to OBS first.');
    expect(await controller.refreshPreviewSource()).toBe(false);
  });

  it('does not expose legacy Program-scene or transition operations', () => {
    const { controller } = setup();
    expect('ensureSource' in controller).toBe(false);
    expect('setSourceVisible' in controller).toBe(false);
    expect('refreshSource' in controller).toBe(false);
    expect('triggerStudioTransition' in controller).toBe(false);
  });
});

describe('OBS Studio Mode Preview scene safety', () => {
  async function connect(obs: FakeObs, config: Partial<ObsControllerConfig> = {}) {
    const sockets: FakeSocket[] = [];
    const controller = new ObsController({
      createSocket: () => {
        const socket = new FakeSocket(async () => ({}), obs.call);
        sockets.push(socket);
        return socket;
      },
      onChange: () => undefined,
    });
    await controller.connect({ ...baseConfig, ...config });
    return { controller, socket: sockets[0] };
  }

  it('creates the Preview browser source in a dedicated scene and sets it as OBS Preview', async () => {
    const obs = new FakeObs({ studioMode: true });
    const { controller, socket } = await connect(obs);

    const ok = await controller.ensurePreviewSource();
    expect(ok).toBe(true);
    const created = socket.called('CreateInput');
    expect(created?.data).toMatchObject({
      sceneName: 'ORIENS Preview',
      inputName: 'ORIENS Presentation Preview',
      inputKind: 'browser_source',
    });
    expect((created?.data?.inputSettings as Record<string, unknown>).url).toBe(
      'http://127.0.0.1:4173/#/output?view=preview',
    );
    expect(obs.setCurrentPreviewSceneCalls).toEqual(['ORIENS Preview']);
    expect(controller.getSnapshot().previewSourceReady).toBe(true);
    expect(controller.getSnapshot().previewSceneName).toBe('ORIENS Preview');
    // Program untouched and no transition triggered.
    expect(obs.programScene).toBe('Program Scene');
    expect(obs.scenes.get('Program Scene')).toEqual(['Camera', 'ORIENS Presentation']);
    expect(obs.setCurrentProgramSceneCalls).toHaveLength(0);
    expect(obs.transitionCalls).toHaveLength(0);
  });

  it('keeps updating the same safe Preview scene while it is not Program', async () => {
    const obs = new FakeObs({ studioMode: true });
    const { controller } = await connect(obs);
    expect(await controller.ensurePreviewSource()).toBe(true);
    const before = obs.setInputSettingsCalls.length;
    expect(await controller.ensurePreviewSource()).toBe(true);
    expect(obs.setInputSettingsCalls.length).toBe(before + 1);
    expect(obs.createSceneCalls).toHaveLength(0);
    expect(obs.setCurrentPreviewSceneCalls).toEqual(['ORIENS Preview']);
    expect(obs.programSceneMutations).toHaveLength(0);
  });

  it('after OBS swaps Preview and Program, detects the old Preview scene is now Program and creates a new safe Preview scene', async () => {
    const obs = new FakeObs({ studioMode: true });
    const originalProgramSources = [...(obs.scenes.get('Program Scene') ?? [])];
    const { controller } = await connect(obs);
    expect(await controller.ensurePreviewSource()).toBe(true);
    expect(obs.previewScene).toBe('ORIENS Preview');

    // Native OBS Studio Mode transition: ORIENS Preview is now Program and
    // the old Program scene is now Preview.
    obs.nativeTransition();
    expect(obs.programScene).toBe('ORIENS Preview');
    expect(obs.previewScene).toBe('Program Scene');
    expect(obs.scenes.get('ORIENS Preview')).toEqual(['ORIENS Presentation Preview']);
    const programSourcesAfterSwap = [...(obs.scenes.get('ORIENS Preview') ?? [])];
    const programInputSettingsBefore = JSON.stringify(
      obs.inputs.get('ORIENS Presentation Preview')?.settings ?? {},
    );
    const setInputBefore = obs.setInputSettingsCalls.length;
    const setItemBefore = obs.setSceneItemEnabledCalls.length;

    // Publishing another slide after the transition refreshes Preview safely.
    const ok = await controller.ensurePreviewSource();
    expect(ok).toBe(true);

    // The former Preview scene (now Program) and its source were NOT modified.
    expect(obs.scenes.get('ORIENS Preview')).toEqual(programSourcesAfterSwap);
    expect(JSON.stringify(obs.inputs.get('ORIENS Presentation Preview')?.settings ?? {})).toBe(
      programInputSettingsBefore,
    );
    for (const call of obs.setInputSettingsCalls.slice(setInputBefore)) {
      expect(call.inputName).not.toBe('ORIENS Presentation Preview');
    }
    for (const call of obs.setSceneItemEnabledCalls.slice(setItemBefore)) {
      expect(call.sceneName).not.toBe('ORIENS Preview');
    }
    expect(obs.inputs.get('ORIENS Presentation Preview')?.settings).toEqual(
      JSON.parse(programInputSettingsBefore),
    );

    // A new safe Preview scene was created and assigned; only its own input was updated.
    expect(obs.createSceneCalls.map((c) => c.sceneName)).toContain('ORIENS Preview 2');
    expect(obs.setCurrentPreviewSceneCalls).toContain('ORIENS Preview 2');
    expect(obs.previewScene).toBe('ORIENS Preview 2');
    expect(obs.scenes.get('ORIENS Preview 2')).toEqual(['ORIENS Presentation Preview 2']);
    expect(obs.inputs.get('ORIENS Presentation Preview 2')?.kind).toBe('browser_source');
    expect(
      (obs.inputs.get('ORIENS Presentation Preview 2')?.settings as Record<string, unknown>)?.url,
    ).toBe('http://127.0.0.1:4173/#/output?view=preview');
    expect(controller.getSnapshot().previewSceneName).toBe('ORIENS Preview 2');
    expect(controller.getSnapshot().previewSourceReady).toBe(true);
    // The original Program sources were never touched or replaced.
    expect(originalProgramSources).toEqual(['Camera', 'ORIENS Presentation']);
    expect(obs.setCurrentProgramSceneCalls).toHaveLength(0);
    expect(obs.transitionCalls).toHaveLength(0);
    expect(obs.programSceneMutations).toHaveLength(0);
  });

  it('refuses Preview mutations when input lookup fails unexpectedly', async () => {
    const obs = new FakeObs({ studioMode: true });
    const { controller } = await connect(obs);
    obs.failGetInputSettings = true;
    expect(await controller.ensurePreviewSource()).toBe(false);
    expect(controller.getSnapshot().error).toMatch(/Refusing to modify OBS/i);
    expect(obs.setInputSettingsCalls).toHaveLength(0);
    expect(obs.createInputCalls).toHaveLength(0);
    expect(obs.setCurrentPreviewSceneCalls).toHaveLength(0);
  });

  it('reuses a free dedicated Preview scene if its source already exists after a swap', async () => {
    const obs = new FakeObs({ studioMode: true });
    const { controller } = await connect(obs);
    expect(await controller.ensurePreviewSource()).toBe(true);
    obs.scenes.set('ORIENS Preview 2', ['ORIENS Presentation Preview 2']);
    obs.inputs.set('ORIENS Presentation Preview 2', { kind: 'browser_source', settings: {} });
    obs.nativeTransition(); // ORIENS Preview becomes Program; Preview is Program Scene
    expect(await controller.ensurePreviewSource()).toBe(true);
    expect(obs.createSceneCalls).toHaveLength(0);
    expect(obs.setCurrentPreviewSceneCalls).toEqual(['ORIENS Preview', 'ORIENS Preview 2']);
    expect(obs.scenes.get('ORIENS Preview')).toEqual(['ORIENS Presentation Preview']);
  });

  it('refuses Preview mutations when the OBS Program scene cannot be identified', async () => {
    const obs = new FakeObs({ studioMode: true });
    const { controller } = await connect(obs);
    const inputCallsBefore = obs.setInputSettingsCalls.length;
    obs.failGetProgramScene = true;
    expect(await controller.ensurePreviewSource()).toBe(false);
    expect(controller.getSnapshot().error).toMatch(/Refusing to modify OBS/i);
    expect(obs.setInputSettingsCalls.length).toBe(inputCallsBefore);
    expect(obs.createInputCalls).toHaveLength(0);
    expect(obs.setSceneItemEnabledCalls).toHaveLength(0);
    expect(obs.setCurrentPreviewSceneCalls).toHaveLength(0);
  });

  it('refuses Preview mutations when scene inventory cannot be read', async () => {
    const obs = new FakeObs({ studioMode: true });
    const { controller } = await connect(obs);
    obs.failSceneList = true;
    expect(await controller.ensurePreviewSource()).toBe(false);
    expect(controller.getSnapshot().error).toMatch(/Refusing to modify OBS/i);
    expect(obs.setInputSettingsCalls).toHaveLength(0);
    expect(obs.createInputCalls).toHaveLength(0);
    expect(obs.setCurrentPreviewSceneCalls).toHaveLength(0);
  });

  it('refuses when scene item membership cannot be verified', async () => {
    const obs = new FakeObs({ studioMode: true });
    const { controller } = await connect(obs);
    obs.failSceneItemList = true;
    expect(await controller.ensurePreviewSource()).toBe(false);
    expect(controller.getSnapshot().error).toMatch(/Refusing to modify OBS/i);
    expect(obs.setInputSettingsCalls).toHaveLength(0);
    expect(obs.createInputCalls).toHaveLength(0);
  });

  it('refuses when the Preview scene cannot be read in Studio Mode', async () => {
    const obs = new FakeObs({ studioMode: true });
    const { controller } = await connect(obs);
    obs.failGetPreviewScene = true;
    expect(await controller.ensurePreviewSource()).toBe(false);
    expect(controller.getSnapshot().error).toMatch(/Refusing to modify OBS/i);
    expect(obs.setInputSettingsCalls).toHaveLength(0);
  });

  it('never modifies a shared input that belongs to the Program scene', async () => {
    const obs = new FakeObs({ studioMode: true });
    // The Preview source name is also used inside the Program scene.
    obs.scenes.get('Program Scene')?.push('ORIENS Presentation Preview');
    obs.inputs.set('ORIENS Presentation Preview', { kind: 'browser_source', settings: {} });
    const { controller } = await connect(obs);
    const before = obs.setInputSettingsCalls.length;
    expect(await controller.ensurePreviewSource()).toBe(true);
    // It picked a different safe scene/source instead of mutating the Program input.
    for (const call of obs.setInputSettingsCalls.slice(before)) {
      expect(call.inputName).not.toBe('ORIENS Presentation Preview');
    }
    expect(obs.setSceneItemEnabledCalls.every((c) => c.sceneName !== 'Program Scene')).toBe(true);
    expect(obs.setCurrentProgramSceneCalls).toHaveLength(0);
  });

  it('refreshes only the safe Preview source and re-verifies scene assignments', async () => {
    const obs = new FakeObs({ studioMode: true });
    const { controller } = await connect(obs);
    expect(await controller.ensurePreviewSource()).toBe(true);
    const ok = await controller.refreshPreviewSource();
    expect(ok).toBe(true);
    expect(obs.pressButtonCalls).toEqual([
      { inputName: 'ORIENS Presentation Preview', propertyName: 'refreshnocache' },
    ]);
    expect(obs.setSceneItemEnabledCalls.every((c) => c.sceneName !== 'Program Scene')).toBe(true);
    expect(obs.setCurrentProgramSceneCalls).toHaveLength(0);
    // After a swap the Program scene's source is no longer refreshed.
    obs.nativeTransition();
    obs.pressButtonCalls = [];
    obs.inputs.delete('ORIENS Presentation Preview 2');
    obs.scenes.set('ORIENS Preview 2', []);
    expect(await controller.refreshPreviewSource()).toBe(false);
    expect(obs.pressButtonCalls).toHaveLength(0);
  });

  it('never triggers a Studio Mode transition or replaces the Program scene', async () => {
    const obs = new FakeObs({ studioMode: true });
    const { controller } = await connect(obs);
    await controller.ensurePreviewSource();
    await controller.refreshPreviewSource();
    expect(obs.transitionCalls).toHaveLength(0);
    expect(obs.setCurrentProgramSceneCalls).toHaveLength(0);
    expect(obs.programSceneMutations).toHaveLength(0);
  });

  it('uses a Preview-channel URL at all times', async () => {
    const obs = new FakeObs({ studioMode: true });
    const { controller, socket } = await connect(obs, { previewUrl: undefined });
    await controller.ensurePreviewSource();
    const created = socket.called('CreateInput');
    expect((created?.data?.inputSettings as Record<string, unknown>).url).toBe(
      'http://127.0.0.1:4173/#/output?view=preview',
    );
  });
});
