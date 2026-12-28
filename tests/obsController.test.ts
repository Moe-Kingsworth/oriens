import { describe, expect, it } from 'vitest';
import {
  ObsController,
  buildObsUrl,
  isLoopbackObsAddress,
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
}

const baseConfig: ObsControllerConfig = {
  address: '127.0.0.1',
  port: 4455,
  password: 'secret',
  autoReconnect: true,
  sourceName: 'ORIENS Presentation',
  outputUrl: 'http://127.0.0.1:4173/#/output',
  width: 1920,
  height: 1080,
};

/** Read-only fake OBS WebSocket server for optional diagnostics. */
class FakeObs {
  studioMode: boolean;
  programScene: string;
  previewScene: string;
  scenes: Map<string, string[]>;
  inputs: Map<string, { kind: string; settings: Record<string, unknown> }>;

  constructor(options: { studioMode?: boolean } = {}) {
    this.studioMode = options.studioMode ?? true;
    this.programScene = 'Program Scene';
    this.previewScene = 'Program Scene';
    this.scenes = new Map([
      ['Program Scene', ['Camera', 'ORIENS Audience Output']],
      ['Second Scene', []],
    ]);
    this.inputs = new Map([
      [
        'ORIENS Audience Output',
        { kind: 'browser_source', settings: { url: baseConfig.outputUrl } },
      ],
    ]);
  }

  call = async (type: string, data?: Record<string, unknown>): Promise<unknown> => {
    switch (type) {
      case 'GetVersion':
        return { obsVersion: '30.2.0', obsWebSocketVersion: '5.4.0', rpcVersion: 1 };
      case 'GetCurrentProgramScene':
        return { currentProgramSceneName: this.programScene };
      case 'GetStudioModeEnabled':
        return { studioModeEnabled: this.studioMode };
      case 'GetCurrentPreviewScene':
        return { currentPreviewSceneName: this.previewScene };
      case 'GetSceneList':
        return { scenes: [...this.scenes.keys()].map((sceneName) => ({ sceneName })) };
      case 'GetSceneItemList': {
        const items = this.scenes.get(String(data?.sceneName)) ?? [];
        return {
          sceneItems: items.map((sourceName) => ({
            sourceName,
            isGroup: false,
          })),
        };
      }
      case 'GetInputSettings': {
        const input = this.inputs.get(String(data?.inputName));
        if (!input) throw new Error('No source was found');
        return { inputKind: input.kind, inputSettings: input.settings };
      }
      default:
        throw new Error(`Unexpected OBS call: ${type}`);
    }
  };
}

function createController(
  obs: FakeObs,
  options: {
    connect?: boolean;
    onChange?: (snapshot: ReturnType<ObsController['getSnapshot']>) => void;
  } = {},
) {
  const sockets: FakeSocket[] = [];
  const controller = new ObsController({
    createSocket: () => {
      const socket = new FakeSocket(async () => undefined, obs.call);
      sockets.push(socket);
      return socket;
    },
    onChange: options.onChange,
    connectTimeoutMs: 100,
    reconnectBaseMs: 5,
    reconnectMaxMs: 20,
  });
  const connect = async () => {
    await controller.connect(baseConfig);
    return controller;
  };
  return { controller, connect, sockets };
}

describe('buildObsUrl', () => {
  it('builds ws URLs from address and port', () => {
    expect(buildObsUrl('127.0.0.1', 4455)).toBe('ws://127.0.0.1:4455');
    expect(buildObsUrl('ws://localhost:4455', 4455)).toBe('ws://localhost:4455');
  });

  it('rejects invalid settings', () => {
    expect(() => buildObsUrl('   ', 4455)).toThrow();
    expect(() => buildObsUrl('127.0.0.1', 0)).toThrow();
    expect(() => buildObsUrl('127.0.0.1', 70000)).toThrow();
  });

  it('recognises loopback addresses', () => {
    expect(isLoopbackObsAddress('127.0.0.1')).toBe(true);
    expect(isLoopbackObsAddress('localhost')).toBe(true);
    expect(isLoopbackObsAddress('::1')).toBe(true);
    expect(isLoopbackObsAddress('192.168.1.20')).toBe(false);
  });
});

describe('ObsController optional read-only diagnostics', () => {
  it('connects and reports read-only OBS version and scene names', async () => {
    const obs = new FakeObs();
    const { controller } = createController(obs);
    await controller.connect(baseConfig);
    const snapshot = controller.getSnapshot();
    expect(snapshot.status).toBe('connected');
    expect(snapshot.obsVersion).toBe('30.2.0');
    expect(snapshot.sceneName).toBe('Program Scene');
    expect(snapshot.studioModeEnabled).toBe(true);
    expect(snapshot.previewSceneName).toBe('Program Scene');
    await controller.disconnect();
    expect(controller.getSnapshot().status).toBe('disconnected');
  });

  it('detects a Browser Source pointing at the audience output URL', async () => {
    const obs = new FakeObs();
    const { controller } = createController(obs);
    await controller.connect(baseConfig);
    const snapshot = controller.getSnapshot();
    expect(snapshot.outputSourceFound).toBe(true);
    expect(snapshot.outputSourceNames).toEqual(['ORIENS Audience Output']);
    await controller.disconnect();
  });

  it('reports no Browser Source when none matches the audience output', async () => {
    const obs = new FakeObs();
    obs.inputs.set('Weather', { kind: 'text_gdiplus_v3', settings: {} });
    obs.inputs.set('ORIENS Audience Output', {
      kind: 'browser_source',
      settings: { url: 'http://127.0.0.1:4173/#/output?view=preview' },
    });
    const { controller } = createController(obs);
    await controller.connect(baseConfig);
    expect(controller.getSnapshot().outputSourceFound).toBe(false);
    expect(controller.getSnapshot().outputSourceNames).toEqual([]);
    await controller.disconnect();
  });

  it('works when Studio Mode is disabled and never requires it', async () => {
    const obs = new FakeObs({ studioMode: false });
    const { controller } = createController(obs);
    await controller.connect(baseConfig);
    const snapshot = controller.getSnapshot();
    expect(snapshot.status).toBe('connected');
    expect(snapshot.studioModeEnabled).toBe(false);
    expect(snapshot.previewSceneName).toBeNull();
    expect(snapshot.outputSourceFound).toBe(true);
    await controller.disconnect();
  });

  it('reports a helpful error when connection fails and respects autoReconnect', async () => {
    const controller = new ObsController({
      createSocket: () =>
        new FakeSocket(
          async () => {
            throw new Error('Connection refused');
          },
          async () => ({}),
        ),
      connectTimeoutMs: 50,
      reconnectBaseMs: 1000,
    });
    await controller.connect({ ...baseConfig, autoReconnect: false });
    expect(controller.getSnapshot().status).toBe('disconnected');
    expect(controller.getSnapshot().error).toMatch(/Connection refused/);
  });

  it('does not expose Preview allocation, Program-control or transition methods', () => {
    const controller = new ObsController({
      createSocket: () =>
        new FakeSocket(
          async () => undefined,
          async () => ({}),
        ),
    });
    for (const method of [
      'ensurePreviewSource',
      'refreshPreviewSource',
      'ensureSource',
      'setSourceVisible',
      'refreshSource',
      'triggerStudioTransition',
      'setProgramScene',
      'setPreviewScene',
      'assignPreviewScene',
    ]) {
      expect(method in controller).toBe(false);
    }
  });

  it('never calls Program/Preview mutation or transition methods during diagnostics', async () => {
    const obs = new FakeObs();
    const { controller, sockets } = createController(obs);
    await controller.connect(baseConfig);
    await controller.refreshProgramState();
    const calls = sockets.flatMap((socket) => socket.calls.map((call) => call.type));
    for (const forbidden of [
      'SetCurrentProgramScene',
      'TriggerStudioModeTransition',
      'TriggerStudioModeTransitionWithDuration',
      'SetCurrentPreviewScene',
      'CreateScene',
      'CreateInput',
      'SetInputSettings',
      'SetSceneItemEnabled',
      'PressInputPropertiesButton',
    ]) {
      expect(calls).not.toContain(forbidden);
    }
    await controller.disconnect();
  });
});
