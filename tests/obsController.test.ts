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

function defaultCalls(existingSource = false) {
  return async (type: string): Promise<unknown> => {
    switch (type) {
      case 'GetVersion':
        return { obsVersion: '30.2.0', obsWebSocketVersion: '5.4.0', rpcVersion: 1 };
      case 'GetCurrentProgramScene':
        return { currentProgramSceneName: 'Main Scene', sceneName: 'Main Scene', sceneUuid: 'u1' };
      case 'GetStudioModeEnabled':
        return { studioModeEnabled: false };
      case 'GetSceneList':
        return { scenes: [{ sceneName: 'Main Scene' }] };
      case 'TriggerStudioModeTransition':
      case 'SetCurrentPreviewScene':
      case 'CreateScene':
        return {};
      case 'GetInputSettings':
        if (existingSource) return { inputKind: 'browser_source', inputSettings: {} };
        throw new Error('No source');
      case 'CreateInput':
      case 'SetInputSettings':
      case 'CreateSceneItem':
      case 'SetSceneItemEnabled':
      case 'PressInputPropertiesButton':
        return {};
      case 'GetSceneItemId':
        return { sceneItemId: 7 };
      default:
        return {};
    }
  };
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

describe('ObsController', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  function setup(
    options: {
      connect?: (url: string, password?: string) => Promise<unknown>;
      call?: (type: string, data?: Record<string, unknown>) => Promise<unknown>;
    } = {},
  ) {
    const sockets: FakeSocket[] = [];
    const snapshots: ReturnType<ObsController['getSnapshot']>[] = [];
    const controller = new ObsController({
      createSocket: () => {
        const socket = new FakeSocket(
          options.connect ?? (async () => ({})),
          options.call ?? defaultCalls(),
        );
        sockets.push(socket);
        return socket;
      },
      onChange: (snapshot) => snapshots.push(snapshot),
    });
    return { controller, sockets, snapshots };
  }

  it('connects, reports status, scene and version', async () => {
    const { controller, sockets } = setup();
    await controller.connect(baseConfig);
    expect(sockets[0].url).toBe('ws://127.0.0.1:4455');
    expect(sockets[0].password).toBe('secret');
    const snapshot = controller.getSnapshot();
    expect(snapshot.status).toBe('connected');
    expect(snapshot.error).toBeNull();
    expect(snapshot.obsVersion).toBe('30.2.0');
    expect(snapshot.sceneName).toBe('Main Scene');
    expect(snapshot.sourceReady).toBe(false);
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

  it('creates a browser source when missing', async () => {
    const { controller } = setup();
    await controller.connect(baseConfig);
    const ok = await controller.ensureSource(true);
    expect(ok).toBe(true);
    const snapshot = controller.getSnapshot();
    expect(snapshot.sourceReady).toBe(true);
    expect(snapshot.sourceVisible).toBe(true);
    expect(snapshot.sceneName).toBe('Main Scene');
    expect(snapshot.lastMessage).toContain('created');
  });

  it('updates an existing browser source and enables its scene item', async () => {
    const sockets: FakeSocket[] = [];
    const controller = new ObsController({
      createSocket: () => {
        const socket = new FakeSocket(async () => ({}), defaultCalls(true));
        sockets.push(socket);
        return socket;
      },
    });
    await controller.connect(baseConfig);
    const ok = await controller.ensureSource(true);
    expect(ok).toBe(true);
    const socket = sockets[0];
    const setInput = socket.called('SetInputSettings');
    expect(setInput?.data?.inputName).toBe('ORIENS Presentation');
    expect(setInput?.data?.inputSettings).toMatchObject({
      url: baseConfig.outputUrl,
      width: 1920,
      height: 1080,
    });
    expect(socket.called('CreateInput')).toBeUndefined();
    const setEnabled = socket.called('SetSceneItemEnabled');
    expect(setEnabled?.data).toMatchObject({
      sceneName: 'Main Scene',
      sceneItemId: 7,
      sceneItemEnabled: true,
    });
    expect(controller.getSnapshot().lastMessage).toContain('updated');
  });

  it('adds an existing input to the scene when it is not yet a scene item', async () => {
    const sockets: FakeSocket[] = [];
    const controller = new ObsController({
      createSocket: () => {
        const socket = new FakeSocket(
          async () => ({}),
          async (type) => {
            if (type === 'GetInputSettings') return { inputKind: 'browser_source' };
            if (type === 'GetSceneItemId') throw new Error('not in scene');
            if (type === 'GetCurrentProgramScene') return { sceneName: 'Program' };
            if (type === 'CreateSceneItem') return { sceneItemId: 91 };
            if (type === 'GetVersion') return { obsVersion: '30' };
            return {};
          },
        );
        sockets.push(socket);
        return socket;
      },
    });
    await controller.connect(baseConfig);
    await controller.ensureSource(false);
    expect(sockets[0].called('CreateSceneItem')?.data).toMatchObject({
      sceneName: 'Program',
      sourceName: 'ORIENS Presentation',
      sceneItemEnabled: false,
    });
  });

  it('shows and hides the source and refreshes it', async () => {
    const sockets: FakeSocket[] = [];
    const controller = new ObsController({
      createSocket: () => {
        const socket = new FakeSocket(async () => ({}), defaultCalls(true));
        sockets.push(socket);
        return socket;
      },
    });
    await controller.connect(baseConfig);
    expect(await controller.setSourceVisible(false)).toBe(true);
    expect(controller.getSnapshot().sourceVisible).toBe(false);
    expect(
      sockets[0].calls.filter((c) => c.type === 'SetSceneItemEnabled').pop()?.data,
    ).toMatchObject({
      sceneItemEnabled: false,
    });

    expect(await controller.refreshSource()).toBe(true);
    expect(sockets[0].called('PressInputPropertiesButton')?.data).toMatchObject({
      inputName: 'ORIENS Presentation',
      propertyName: 'refreshnocache',
    });
  });

  it('falls back to re-applying settings when refresh button is unsupported', async () => {
    const sockets: FakeSocket[] = [];
    const controller = new ObsController({
      createSocket: () => {
        const socket = new FakeSocket(
          async () => ({}),
          async (type) => {
            if (type === 'PressInputPropertiesButton') throw new Error('unsupported');
            return defaultCalls(true)(type);
          },
        );
        sockets.push(socket);
        return socket;
      },
    });
    await controller.connect(baseConfig);
    const ok = await controller.refreshSource();
    expect(ok).toBe(true);
    expect(sockets[0].called('SetInputSettings')).toBeDefined();
    expect(controller.getSnapshot().lastMessage).toBe('Browser source settings re-applied.');
  });

  it('reports an error when actions are requested while disconnected', async () => {
    const { controller } = setup();
    expect(await controller.ensureSource()).toBe(false);
    expect(controller.getSnapshot().error).toBe('Connect to OBS first.');
    expect(await controller.setSourceVisible(true)).toBe(false);
    expect(await controller.refreshSource()).toBe(false);
  });
});

describe('OBS Studio Mode Preview source', () => {
  function studioSetup(studioMode: boolean) {
    const sockets: FakeSocket[] = [];
    const controller = new ObsController({
      createSocket: () => {
        const socket = new FakeSocket(
          async () => ({}),
          async (type) => {
            if (type === 'GetCurrentProgramScene') return { currentProgramSceneName: 'Main Scene' };
            if (type === 'GetStudioModeEnabled') return { studioModeEnabled: studioMode };
            if (type === 'GetCurrentPreviewScene')
              return { currentPreviewSceneName: 'ORIENS Preview' };
            if (type === 'GetInputSettings') {
              throw new Error('No source');
            }
            if (type === 'GetSceneItemId') return { sceneItemId: 11 };
            if (type === 'GetSceneList') return { scenes: [{ sceneName: 'Main Scene' }] };
            if (type === 'GetVersion') return { obsVersion: '30.2.0' };
            return {};
          },
        );
        sockets.push(socket);
        return socket;
      },
      onChange: () => undefined,
    });
    return { controller, sockets };
  }

  it('detects Studio Mode and preview source readiness', async () => {
    const { controller } = studioSetup(true);
    await controller.connect({
      ...baseConfig,
      previewUrl: 'http://127.0.0.1:4173/#/output?view=preview',
    });
    expect(controller.getSnapshot().studioModeEnabled).toBe(true);
  });

  it('creates the preview browser source in a dedicated scene and sets it as OBS Preview when Studio Mode is on', async () => {
    const { controller, sockets } = studioSetup(true);
    await controller.connect({
      ...baseConfig,
      previewUrl: 'http://127.0.0.1:4173/#/output?view=preview',
    });
    const ok = await controller.ensurePreviewSource();
    expect(ok).toBe(true);
    const socket = sockets[0];
    const created = socket.called('CreateInput');
    expect(created?.data).toMatchObject({
      sceneName: 'ORIENS Preview',
      inputName: 'ORIENS Presentation Preview',
      inputKind: 'browser_source',
    });
    expect((created?.data?.inputSettings as Record<string, unknown>).url).toBe(
      'http://127.0.0.1:4173/#/output?view=preview',
    );
    expect(socket.called('SetCurrentPreviewScene')?.data).toMatchObject({
      sceneName: 'ORIENS Preview',
    });
    expect(controller.getSnapshot().previewSourceReady).toBe(true);
  });

  it('triggers a Studio Mode transition only when Studio Mode is enabled', async () => {
    const { controller, sockets } = studioSetup(true);
    await controller.connect(baseConfig);
    expect(await controller.triggerStudioTransition()).toBe(true);
    expect(sockets[0].called('TriggerStudioModeTransition')).toBeDefined();
  });

  it('does not trigger a transition when Studio Mode is disabled', async () => {
    const { controller, sockets } = studioSetup(false);
    await controller.connect(baseConfig);
    await controller.triggerStudioTransition();
    expect(sockets[0].called('TriggerStudioModeTransition')).toBeUndefined();
  });
});
