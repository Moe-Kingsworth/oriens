import { create } from 'zustand';
import type { ObsSettings } from '../types';
import { ObsController, type ObsSnapshot } from '../lib/obs/controller';
import { createObsSocket } from '../lib/obs/obsSocket';
import { getOutputUrl } from '../lib/output';
import { useAppStore } from './appStore';

export { getOutputUrl };

interface ObsStore extends ObsSnapshot {
  connect: (settings?: ObsSettings) => Promise<void>;
  disconnect: () => Promise<void>;
  /** Refresh optional read-only OBS diagnostics. */
  refreshProgramState: () => Promise<string | null>;
  clearMessage: () => void;
}

let controller: ObsController | null = null;

function getController(): ObsController {
  if (!controller) {
    controller = new ObsController({
      createSocket: createObsSocket,
      onChange: (snapshot) => {
        useObsStore.setState(snapshot);
      },
    });
  }
  return controller;
}

function applyOutputInfo(): void {
  const { data } = useAppStore.getState();
  getController().setOutputInfo({
    outputUrl: getOutputUrl(data.settings.relayUrl),
    width: data.settings.display.width,
    height: data.settings.display.height,
  });
}

export const useObsStore = create<ObsStore>((set) => ({
  status: 'disconnected',
  error: null,
  sceneName: null,
  obsVersion: null,
  previewSceneName: null,
  studioModeEnabled: null,
  outputSourceFound: false,
  outputSourceNames: [],
  lastMessage: null,

  connect: async (settings) => {
    const { data } = useAppStore.getState();
    const obs = settings ?? data.settings.obs;
    const { display } = data.settings;
    applyOutputInfo();
    await getController().connect({
      ...obs,
      outputUrl: getOutputUrl(data.settings.relayUrl),
      width: display.width,
      height: display.height,
    });
  },

  disconnect: async () => {
    await getController().disconnect();
  },

  refreshProgramState: async () => getController().refreshProgramState(),

  clearMessage: () => set({ error: null, lastMessage: null }),
}));

/** Used by tests to inject a controller. */
export function setObsControllerForTests(next: ObsController | null): void {
  controller = next;
}
