import { create } from 'zustand';
import type { ObsSettings } from '../types';
import { ObsController, type ObsSnapshot } from '../lib/obs/controller';
import { createObsSocket } from '../lib/obs/obsSocket';
import { getOutputUrl, getPreviewOutputUrl } from '../lib/output';
import { useAppStore } from './appStore';

export { getOutputUrl };

interface ObsStore extends ObsSnapshot {
  connect: (settings?: ObsSettings) => Promise<void>;
  disconnect: () => Promise<void>;
  ensureSource: (visible?: boolean) => Promise<boolean>;
  ensurePreviewSource: () => Promise<boolean>;
  triggerStudioTransition: () => Promise<boolean>;
  setSourceVisible: (visible: boolean) => Promise<boolean>;
  refreshSource: () => Promise<boolean>;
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

export const useObsStore = create<ObsStore>((set) => ({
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

  connect: async (settings) => {
    const { data } = useAppStore.getState();
    const obs = settings ?? data.settings.obs;
    const { display } = data.settings;
    await getController().connect({
      ...obs,
      outputUrl: getOutputUrl(data.settings.relayUrl),
      previewUrl: getPreviewOutputUrl(data.settings.relayUrl),
      width: display.width,
      height: display.height,
    });
  },

  disconnect: async () => {
    await getController().disconnect();
  },

  ensureSource: async (visible = true) => {
    const { data } = useAppStore.getState();
    getController().setOutputInfo({
      outputUrl: getOutputUrl(data.settings.relayUrl),
      previewUrl: getPreviewOutputUrl(data.settings.relayUrl),
      width: data.settings.display.width,
      height: data.settings.display.height,
    });
    return getController().ensureSource(visible);
  },

  ensurePreviewSource: async () => {
    const { data } = useAppStore.getState();
    getController().setOutputInfo({
      outputUrl: getOutputUrl(data.settings.relayUrl),
      previewUrl: getPreviewOutputUrl(data.settings.relayUrl),
      width: data.settings.display.width,
      height: data.settings.display.height,
    });
    return getController().ensurePreviewSource();
  },

  triggerStudioTransition: async () => getController().triggerStudioTransition(),

  setSourceVisible: async (visible) => {
    return getController().setSourceVisible(visible);
  },

  refreshSource: async () => getController().refreshSource(),

  clearMessage: () => set({ error: null, lastMessage: null }),
}));

/** Used by tests to inject a controller. */
export function setObsControllerForTests(next: ObsController | null): void {
  controller = next;
}
