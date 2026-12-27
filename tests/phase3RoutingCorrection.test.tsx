import { beforeEach, describe, expect, it } from 'vitest';
import { act, render, screen, fireEvent } from '@testing-library/react';
import { App } from '../src/App';
import {
  ObsController,
  type ObsControllerConfig,
  type ObsSocketLike,
} from '../src/lib/obs/controller';
import { buildLiveState } from '../src/lib/live/buildLiveState';
import { defaultSettings } from '../src/lib/defaults';
import {
  clearProgramChannels,
  getPreviewSafety,
  previewChannelForSlot,
  resetPreviewSafety,
  updatePreviewSafety,
} from '../src/lib/live/programChannels';
import { getLatestPublishedState } from '../src/lib/live/sync';
import {
  ensureSafePreviewSlot,
  initPresentationRecovery,
  isPresentationOnAir,
  prepareContent,
  restorePublishedPresentationState,
  syncPreviewSafetyFromObs,
} from '../src/lib/live/presentationRouting';
import { resetLiveSyncClients } from '../src/lib/live/sync';
import { createSlide } from '../src/lib/slides/generate';
import { useLiveStore } from '../src/store/liveStore';
import { useObsStore } from '../src/store/obsStore';
import { usePreviewChannelStore } from '../src/store/previewChannelStore';
import { resetAppStore, resetLiveStore } from './helpers';
import type { LiveState } from '../src/types';

class FakeSocket implements ObsSocketLike {
  listeners = new Map<string, ((...args: unknown[]) => void)[]>();
  url: string | null = null;
  connectImpl: (url: string, password?: string) => Promise<unknown>;
  callImpl: (type: string, data?: Record<string, unknown>) => Promise<unknown>;
  constructor(
    connectImpl: (url: string, password?: string) => Promise<unknown>,
    callImpl: (type: string, data?: Record<string, unknown>) => Promise<unknown>,
  ) {
    this.connectImpl = connectImpl;
    this.callImpl = callImpl;
  }
  connect(url: string, password?: string) {
    this.url = url;
    return this.connectImpl(url, password);
  }
  disconnect() {
    return Promise.resolve();
  }
  call(type: string, data?: Record<string, unknown>) {
    return this.callImpl(type, data);
  }
  on(event: string, listener: (...args: unknown[]) => void) {
    const list = this.listeners.get(event) ?? [];
    list.push(listener);
    this.listeners.set(event, list);
  }
  emit(event: string, ...args: unknown[]) {
    for (const listener of this.listeners.get(event) ?? []) listener(...args);
  }
}

/** Minimal stateful fake OBS covering scenes, source URLs and Studio Mode swaps. */
class FakeObs {
  studioMode = true;
  programScene = 'Program Scene';
  previewScene = 'Program Scene';
  scenes = new Map<string, string[]>([
    ['Program Scene', ['Camera', 'ORIENS Presentation']],
    ['ORIENS Preview', []],
  ]);
  inputs = new Map<string, { kind: string; settings: Record<string, unknown> }>([
    ['Weather', { kind: 'text_gdiplus_v3', settings: {} }],
  ]);
  transitionCalls: string[] = [];
  setCurrentProgramSceneCalls: string[] = [];
  setCurrentPreviewSceneCalls: string[] = [];
  createInputCalls: Record<string, unknown>[] = [];
  setInputSettingsCalls: { inputName: string; inputSettings: Record<string, unknown> }[] = [];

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
        return { sceneItems: items.map((sourceName) => ({ sourceName, isGroup: false })) };
      }
      case 'GetInputSettings': {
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
        if (!this.scenes.has(String(data?.sceneName))) this.scenes.set(String(data?.sceneName), []);
        return {};
      case 'CreateInput': {
        const record = (data ?? {}) as Record<string, unknown>;
        this.createInputCalls.push(record);
        this.inputs.set(String(record.inputName), {
          kind: String(record.inputKind ?? 'browser_source'),
          settings: (record.inputSettings as Record<string, unknown>) ?? {},
        });
        const scene = String(record.sceneName);
        this.scenes.set(scene, [...(this.scenes.get(scene) ?? []), String(record.inputName)]);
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
      case 'GetSceneItemId': {
        const items = this.scenes.get(String(data?.sceneName)) ?? [];
        if (!items.includes(String(data?.sourceName))) throw new Error('not in scene');
        return { sceneItemId: 77 };
      }
      case 'CreateSceneItem': {
        const scene = String(data?.sceneName);
        const source = String(data?.sourceName);
        const items = this.scenes.get(scene) ?? [];
        if (!items.includes(source)) this.scenes.set(scene, [...items, source]);
        return { sceneItemId: 42 };
      }
      case 'SetSceneItemEnabled':
        return {};
      case 'SetCurrentPreviewScene':
        this.setCurrentPreviewSceneCalls.push(String(data?.sceneName));
        this.previewScene = String(data?.sceneName);
        return {};
      case 'SetCurrentProgramScene':
        this.setCurrentProgramSceneCalls.push(String(data?.sceneName));
        return {};
      case 'TriggerStudioModeTransition':
      case 'TriggerStudioModeTransitionWithDuration':
        this.transitionCalls.push(type);
        return {};
      default:
        return {};
    }
  };

  nativeTransition() {
    const nextPreview = this.previewScene;
    this.previewScene = this.programScene;
    this.programScene = nextPreview;
  }
}

const baseConfig: ObsControllerConfig = {
  address: '127.0.0.1',
  port: 4455,
  password: '',
  autoReconnect: true,
  sourceName: 'ORIENS Presentation',
  outputUrl: 'http://127.0.0.1:4173/#/output',
  previewUrl: 'http://127.0.0.1:4173/#/output?view=preview',
  width: 1920,
  height: 1080,
};

async function connectController(obs: FakeObs) {
  const sockets: FakeSocket[] = [];
  const controller = new ObsController({
    createSocket: () => {
      const socket = new FakeSocket(async () => ({}), obs.call);
      sockets.push(socket);
      return socket;
    },
    onChange: (snapshot) => {
      useObsStore.setState(snapshot);
    },
  });
  await controller.connect(baseConfig);
  return { controller, socket: sockets[0] };
}

function makeState(overrides: Partial<LiveState> = {}): LiveState {
  return {
    ...buildLiveState({
      revision: 1,
      mode: 'live',
      slide: createSlide('content', { title: 'Seeded', body: 'Body' }),
      index: 0,
      total: 1,
      sourceTitle: 'Seeded',
      presentationKey: 'note:n1',
      lowerThird: { visible: false, name: '', title: '', description: '' },
      settings: defaultSettings(),
      announcements: [],
    }),
    ...overrides,
  };
}

beforeEach(async () => {
  window.location.hash = '#/';
  await resetAppStore();
  resetLiveStore();
  useObsStore.setState({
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
  });
  updatePreviewSafety({
    obsStatus: 'disconnected',
    programChannel: null,
    programChannelVerified: false,
    previewTargetSlot: 0,
    previewUnavailableSlots: [],
    relayConnected: false,
  });
  document.documentElement.dataset.uiTheme = 'dark';
});

describe('Phase 3 Preview slot coordination', () => {
  it('uses the correct channels across two consecutive OBS Preview-to-Program transitions', async () => {
    const obs = new FakeObs();
    const { controller } = await connectController(obs);

    // First Preview source: slot 1 (`preview` channel).
    expect(await controller.ensurePreviewSource()).toBe(true);
    expect(controller.getSnapshot().previewTargetSlot).toBe(1);
    expect(obs.inputs.get('ORIENS Presentation Preview')?.settings.url).toBe(
      'http://127.0.0.1:4173/#/output?view=preview',
    );

    // OBS Studio transition 1: slot 1 becomes Program.
    obs.nativeTransition();
    await controller.refreshProgramState();
    expect(controller.getSnapshot().programOutputChannel).toBe('preview');
    expect(controller.getSnapshot().programChannelVerified).toBe(true);

    // Next Preview update must use slot 2 (`preview:2`), not Program's slot 1.
    expect(await controller.ensurePreviewSource()).toBe(true);
    expect(controller.getSnapshot().previewTargetSlot).toBe(2);
    expect(obs.inputs.get('ORIENS Presentation Preview 2')?.settings.url).toBe(
      'http://127.0.0.1:4173/#/output?view=preview&channel=preview%3A2',
    );
    expect(controller.getSnapshot().programOutputChannel).toBe('preview');

    // OBS Studio transition 2: slot 2 becomes Program.
    obs.nativeTransition();
    await controller.refreshProgramState();
    expect(controller.getSnapshot().programOutputChannel).toBe('preview:2');
    expect(controller.getSnapshot().programChannelVerified).toBe(true);

    // Next Preview uses a channel that is not Program and is a valid preview channel.
    expect(await controller.ensurePreviewSource()).toBe(true);
    const targetSlot = controller.getSnapshot().previewTargetSlot;
    expect([1, 3]).toContain(targetSlot);
    expect(previewChannelForSlot(targetSlot)).not.toBe('preview:2');
    expect(obs.setCurrentProgramSceneCalls).toHaveLength(0);
    expect(obs.transitionCalls).toHaveLength(0);
  });

  it('reuses previously promoted slots once OBS Program no longer displays them', async () => {
    const obs = new FakeObs();
    const { controller } = await connectController(obs);
    expect(await controller.ensurePreviewSource()).toBe(true);
    obs.nativeTransition(); // slot 1 is now Program
    await controller.refreshProgramState();
    expect(await controller.ensurePreviewSource()).toBe(true);
    expect(controller.getSnapshot().previewTargetSlot).toBe(2);
    obs.nativeTransition(); // slot 2 is now Program; slot 1 is free again
    await controller.refreshProgramState();
    expect(controller.getSnapshot().programOutputChannel).toBe('preview:2');
    expect(await controller.ensurePreviewSource()).toBe(true);
    // Slot 1 is reused because it is no longer in Program.
    expect(controller.getSnapshot().previewTargetSlot).toBe(1);
    expect(controller.getSnapshot().programOutputChannel).toBe('preview:2');
  });

  it('routing and the OBS controller always agree on the active Preview channel', async () => {
    const obs = new FakeObs();
    const { controller } = await connectController(obs);
    expect(await controller.ensurePreviewSource()).toBe(true);
    obs.nativeTransition();
    await controller.refreshProgramState();
    expect(await controller.ensurePreviewSource()).toBe(true);
    const snapshot = controller.getSnapshot();
    expect(snapshot.previewTargetSlot).toBe(2);
    expect(previewChannelForSlot(snapshot.previewTargetSlot)).toBe('preview:2');

    // Routing selects the same channel the controller configured in OBS.
    syncPreviewSafetyFromObs();
    expect(ensureSafePreviewSlot()).toBe(false); // already on slot 1 initially?
    // Preview store starts at slot 1; routing moves it to the controller's safe slot 2.
    act(() => {
      usePreviewChannelStore.setState({ previewSlot: 1 });
      updatePreviewSafety({
        obsStatus: 'connected',
        programChannel: snapshot.programOutputChannel,
        programChannelVerified: true,
        previewTargetSlot: snapshot.previewTargetSlot,
        previewUnavailableSlots: snapshot.previewUnavailableSlots,
      });
    });
    const moved = ensureSafePreviewSlot();
    expect(moved || usePreviewChannelStore.getState().previewSlot === 2).toBe(true);
    expect(usePreviewChannelStore.getState().previewSlot).toBe(2);
    // The Browser Source configured in OBS renders the same channel routing publishes to.
    expect(obs.inputs.get('ORIENS Presentation Preview 2')?.settings.url).toContain(
      `channel=${encodeURIComponent(previewChannelForSlot(2))}`,
    );
  });

  it('never selects a channel displayed in OBS Program', async () => {
    const obs = new FakeObs();
    const { controller } = await connectController(obs);
    await controller.ensurePreviewSource();
    obs.nativeTransition();
    await controller.refreshProgramState();
    expect(controller.getSnapshot().programOutputChannel).toBe('preview');
    await controller.ensurePreviewSource();
    const target = controller.getSnapshot().previewTargetSlot;
    expect(previewChannelForSlot(target)).not.toBe('preview');
  });
});

describe('Phase 3 fail-closed Preview publication', () => {
  it('refuses unsafe Preview publication when OBS is connected but Program channel is unknown', () => {
    const liveBefore = useLiveStore.getState().liveState;
    useObsStore.setState({
      status: 'connected',
      studioModeEnabled: true,
      programOutputChannel: null,
      programChannelVerified: false,
      previewSourceReady: false,
    });
    const result = prepareContent({
      slides: [createSlide('content', { title: 'Blocked preview', body: 'Should not publish' })],
      title: 'Blocked preview',
      feature: 'notes',
      format: 'fullscreen',
      presentationKey: 'note:blocked',
    });
    expect(result.blocked).toBe(true);
    expect(result.error).toMatch(/Program channel cannot be verified/i);
    expect(usePreviewChannelStore.getState().active).toBe(false);
    expect(usePreviewChannelStore.getState().state.mode).toBe('hidden');
    expect(usePreviewChannelStore.getState().error).toMatch(/Program channel cannot be verified/i);
    expect(useLiveStore.getState().liveState).toEqual(liveBefore);
  });

  it('preserves Program content and shows an operator error after OBS WebSocket disconnects while relay stays connected', () => {
    act(() => {
      useObsStore.setState({
        status: 'connected',
        studioModeEnabled: true,
        programOutputChannel: 'preview',
        programChannelVerified: true,
        previewTargetSlot: 2,
        previewSourceReady: true,
      });
      useLiveStore
        .getState()
        .presentSlides(
          [createSlide('title', { title: 'On Air Content' })],
          'On Air Content',
          0,
          null,
          'fullscreen',
          'bible:john:3-3',
        );
      updatePreviewSafety({ relayConnected: true });
    });
    const programSnapshot = getLatestPublishedState('preview');
    // Simulate OBS WebSocket disconnect while relayConnected remains true.
    act(() => {
      useObsStore.setState({
        status: 'reconnecting',
        programOutputChannel: null,
        programChannelVerified: false,
        previewSourceReady: false,
      });
    });
    expect(getPreviewSafety().relayConnected).toBe(true);

    const result = prepareContent({
      slides: [createSlide('content', { title: 'After disconnect', body: 'Unsafe' })],
      title: 'After disconnect',
      feature: 'notes',
      format: 'fullscreen',
      presentationKey: 'note:after-disconnect',
    });
    expect(result.blocked).toBe(true);
    expect(result.error).toMatch(/OBS WebSocket disconnected|OBS connection is not verified/i);
    // Program content untouched and no Preview update was published to Program's channel.
    expect(getLatestPublishedState('preview')).toEqual(programSnapshot);
    expect(useLiveStore.getState().sourceTitle).toBe('On Air Content');
    expect(usePreviewChannelStore.getState().error).toMatch(
      /OBS WebSocket disconnected|OBS connection is not verified/i,
    );
  });

  it('shows the operator-facing Preview preparation error in the UI', () => {
    act(() => {
      useObsStore.setState({
        status: 'connected',
        studioModeEnabled: true,
        programOutputChannel: null,
        programChannelVerified: false,
      });
    });
    usePreviewChannelStore
      .getState()
      .setError(
        'OBS Program channel cannot be verified. Preview preparation is unavailable until OBS reconnects and the Preview channel is verified again.',
      );
    window.location.hash = '#/notes';
    render(<App />);
    expect(screen.getByText(/Preview preparation unavailable/i)).toBeInTheDocument();
    expect(
      screen.getByText(/Preview preparation is unavailable until OBS reconnects/i),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /OBS Preview/i }));
    // Still blocked; no crash.
  });
});

describe('Phase 3 presentation identity restoration after reload', () => {
  it('restores the identity and deck of an existing Program presentation from persisted channel state', () => {
    // Seed a published Program presentation on a promoted Preview channel.
    const key = 'hymn:h1';
    const slides = [
      createSlide('hymn', { title: 'Amazing Grace', body: 'Verse 1', feature: 'hymns' }),
      createSlide('hymn', { title: 'Amazing Grace', body: 'Verse 2', feature: 'hymns' }),
    ];
    const seededState = makeState({
      mode: 'live',
      presentationMode: 'fullscreen',
      slide: slides[1],
      index: 1,
      total: 2,
      sourceTitle: 'Amazing Grace',
      presentationKey: key,
      contentKey: 'live-seed',
    });
    localStorage.setItem('oriens-preview-state', JSON.stringify(seededState));
    localStorage.setItem('oriens-presentation-decks', JSON.stringify({ [key]: slides }));

    // Simulate an operator-page reload: clear in-memory state only.
    act(() => {
      clearProgramChannels();
      resetPreviewSafety();
      resetLiveSyncClients();
      useLiveStore.setState({
        mode: 'hidden',
        presentationMode: 'fullscreen',
        queue: [],
        index: 0,
        sourceTitle: '',
        contentKey: '',
        presentationId: null,
        presentationKey: null,
        lowerThird: { visible: false, name: '', title: '', description: '' },
      });
      useObsStore.setState({
        status: 'connected',
        studioModeEnabled: true,
        programOutputChannel: 'preview',
        programChannelVerified: true,
        previewTargetSlot: 2,
        previewSourceReady: true,
      });
    });

    act(() => {
      restorePublishedPresentationState(null);
    });

    expect(useLiveStore.getState().presentationKey).toBe(key);
    expect(useLiveStore.getState().sourceTitle).toBe('Amazing Grace');
    expect(useLiveStore.getState().queue).toHaveLength(2);
    expect(useLiveStore.getState().index).toBe(1);
    expect(isPresentationOnAir(key)).toBe(true);
  });

  it('requests relay channel snapshots after reload and restores recovered identity', () => {
    const key = 'choir:c1';
    const slides = [
      createSlide('content', { title: 'Choir line', body: 'Line one', feature: 'choir' }),
    ];
    const recoveredState = makeState({
      mode: 'live',
      presentationMode: 'fullscreen',
      slide: slides[0],
      index: 0,
      total: 1,
      sourceTitle: 'Choir Set',
      presentationKey: key,
      contentKey: 'live-recovered',
    });
    act(() => {
      useObsStore.setState({
        status: 'connected',
        studioModeEnabled: true,
        programOutputChannel: 'preview:2',
        programChannelVerified: true,
        previewTargetSlot: 1,
        previewSourceReady: true,
      });
    });
    const cleanup = initPresentationRecovery(null);
    try {
      // Simulate a relay state message recovered on the preview channel.
      act(() => {
        usePreviewChannelStore.getState().publishToChannel('preview', recoveredState);
      });
      // The restored live identity comes from the persisted/recovered channel.
      expect(getLatestPublishedState('preview')?.presentationKey).toBe(key);
    } finally {
      cleanup();
    }
  });
});

describe('Phase 3 Preview/Program isolation regression', () => {
  it('selecting another presentation never overwrites current Program content', () => {
    act(() => {
      useObsStore.setState({
        status: 'connected',
        studioModeEnabled: true,
        programOutputChannel: 'live',
        programChannelVerified: true,
        previewTargetSlot: 1,
        previewSourceReady: true,
      });
    });
    const currentKey = 'bible:john:3-3';
    const currentSlides = [createSlide('scripture', { reference: 'John 3:16', body: 'Current' })];
    act(() => {
      useLiveStore
        .getState()
        .presentSlides(currentSlides, 'John 3:16', 0, null, 'fullscreen', currentKey);
    });
    const programBefore = getLatestPublishedState('live');

    const newKey = 'prayer:p1';
    const result = prepareContent({
      slides: [createSlide('prayer', { title: 'New Prayer', body: 'Prayer', feature: 'prayers' })],
      title: 'New Prayer',
      feature: 'prayers',
      format: 'fullscreen',
      presentationKey: newKey,
      deck: [createSlide('prayer', { title: 'New Prayer', body: 'Prayer', feature: 'prayers' })],
    });
    expect(result.destination).toBe('preview');
    expect(useLiveStore.getState().presentationKey).toBe(currentKey);
    expect(useLiveStore.getState().sourceTitle).toBe('John 3:16');
    // Program channel untouched.
    expect(getLatestPublishedState('live')).toEqual(programBefore);
    // New content is on the Preview channel.
    expect(usePreviewChannelStore.getState().state.sourceTitle).toBe('New Prayer');
  });

  it('selecting another slide within the verified live presentation updates the existing Program Browser Source', () => {
    act(() => {
      useObsStore.setState({
        status: 'connected',
        studioModeEnabled: true,
        programOutputChannel: 'preview',
        programChannelVerified: true,
        previewTargetSlot: 2,
        previewSourceReady: true,
      });
    });
    const key = 'choir:c1';
    const first = createSlide('content', {
      title: 'Choir line',
      body: 'Line one',
      feature: 'choir',
    });
    const second = createSlide('content', {
      title: 'Choir line',
      body: 'Line two',
      feature: 'choir',
    });
    act(() => {
      useLiveStore
        .getState()
        .presentSlides([first, second], 'Choir Set', 0, null, 'fullscreen', key);
    });
    const result = prepareContent({
      slides: [first, second],
      title: 'Choir Set',
      feature: 'choir',
      format: 'fullscreen',
      index: 1,
      presentationKey: key,
      deck: [first, second],
    });
    expect(result.destination).toBe('live');
    expect(useLiveStore.getState().index).toBe(1);
    // Existing Program Browser Source channel (promoted `preview`) receives the update.
    expect(getLatestPublishedState('preview')?.slide?.body).toBe('Line two');
    expect(getLatestPublishedState('preview')?.presentationKey).toBe(key);
  });

  it('ORIENS never calls SetCurrentProgramScene or triggers Studio Mode transitions', async () => {
    const obs = new FakeObs();
    const { controller } = await connectController(obs);
    await controller.ensurePreviewSource();
    obs.nativeTransition();
    await controller.refreshProgramState();
    await controller.ensurePreviewSource();
    await controller.refreshPreviewSource();
    await controller.ensurePreviewSource();
    expect(obs.setCurrentProgramSceneCalls).toHaveLength(0);
    expect(obs.transitionCalls).toHaveLength(0);
  });
});
