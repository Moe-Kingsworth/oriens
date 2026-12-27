import { create } from 'zustand';
import type { ObsSettings } from '../types';
import { ObsController, type ObsSnapshot } from '../lib/obs/controller';
import { createObsSocket } from '../lib/obs/obsSocket';
import { getOutputUrl, getPreviewOutputUrl, getPreviewOutputUrlForSlot } from '../lib/output';
import { useAppStore } from './appStore';
import { reconcileProgramPresentation } from '../lib/live/presentationRouting';

export { getOutputUrl, getPreviewOutputUrl, getPreviewOutputUrlForSlot };

interface ObsStore extends ObsSnapshot {
  connect: (settings?: ObsSettings) => Promise<void>;
  disconnect: () => Promise<void>;
  /** Create/update the Preview browser source in a verified Preview-only scene. */
  ensurePreviewSource: () => Promise<boolean>;
  /** Reload the Preview browser source contents (never touches Program). */
  refreshPreviewSource: () => Promise<boolean>;
  /** Refresh read-only Program/Preview identity information from OBS. */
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
        // Adopt the OBS Program presentation identity after external scene
        // changes/transitions (read-only; never triggers a transition).
        reconcileProgramPresentation();
      },
    });
  }
  return controller;
}

function applyOutputInfo(): void {
  const { data } = useAppStore.getState();
  getController().setOutputInfo({
    outputUrl: getOutputUrl(data.settings.relayUrl),
    previewUrl: getPreviewOutputUrl(data.settings.relayUrl),
    width: data.settings.display.width,
    height: data.settings.display.height,
  });
}

export const useObsStore = create<ObsStore>((set) => ({
  status: 'disconnected',
  error: null,
  sceneName: null,
  obsVersion: null,
  studioModeEnabled: null,
  previewSceneName: null,
  previewSourceReady: false,
  programOutputChannel: null,
  previewChannels: [],
  previewTargetSlot: 1,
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

  ensurePreviewSource: async () => {
    applyOutputInfo();
    return getController().ensurePreviewSource();
  },

  refreshPreviewSource: async () => {
    applyOutputInfo();
    return getController().refreshPreviewSource();
  },

  refreshProgramState: async () => {
    return getController().refreshProgramState();
  },

  clearMessage: () => set({ error: null, lastMessage: null }),
}));

/** Used by tests to inject a controller. */
export function setObsControllerForTests(next: ObsController | null): void {
  controller = next;
}
