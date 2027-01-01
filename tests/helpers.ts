import { defaultData } from '../src/lib/defaults';
import { MemoryRepository, setRepository } from '../src/lib/storage/repository';
import { useAppStore } from '../src/store/appStore';
import { useLiveStore } from '../src/store/liveStore';
import { usePreviewStore } from '../src/store/previewStore';
import {
  initialBibleWorkspaceState,
  useBibleWorkspaceStore,
} from '../src/store/bibleWorkspaceStore';
import { resetLiveSyncClients } from '../src/lib/live/sync';
import { useAudienceOutputStore, resetAudienceOutputStore } from '../src/store/audienceOutputStore';
import { clearPresentationDecks } from '../src/lib/live/presentationDecks';
import {
  resetPersistedAudienceOutput,
  resetOutputDbHandleForTests,
} from '../src/lib/live/outputState';
import { resetControlPanelRestore } from '../src/lib/live/presentationRouting';

export async function resetAppStore(repo = new MemoryRepository()): Promise<MemoryRepository> {
  setRepository(repo);
  useAppStore.setState({ data: defaultData(), hydrated: false, storageError: null });
  await useAppStore.getState().hydrate();
  return repo;
}

export function resetLiveStore(): void {
  useLiveStore.setState({
    mode: 'hidden',
    presentationMode: 'fullscreen',
    queue: [],
    index: 0,
    sourceTitle: '',
    contentKey: '',
    presentationId: null,
    lowerThird: { visible: false, name: '', title: '', description: '', photoMediaId: undefined },
  });
  useLiveStore.getState().refresh();
  usePreviewStore.setState({
    slides: [],
    index: 0,
    title: '',
    feature: null,
    format: 'fullscreen',
    bibleLowerThird: null,
    speakerCard: null,
    sourceId: null,
    contentKey: '',
  });
  resetAudienceOutputStore();
  useBibleWorkspaceStore.setState({ ...initialBibleWorkspaceState });
  // Clear live/preview channel snapshots and persisted decks so tests do not
  // leak recovery state into each other. Tests that exercise recovery seed
  // localStorage explicitly.
  try {
    localStorage.removeItem('oriens-live-state');
    localStorage.removeItem('shiloh-live-state');
    localStorage.removeItem('oriens-output');
    for (let i = localStorage.length - 1; i >= 0; i -= 1) {
      const key = localStorage.key(i);
      if (key && key.startsWith('oriens-control-seq:')) localStorage.removeItem(key);
    }
  } catch {
    /* ignore */
  }
  clearPresentationDecks();
  resetLiveSyncClients();
  void resetPersistedAudienceOutput();
  resetOutputDbHandleForTests();
  resetControlPanelRestore();
  void useAudienceOutputStore.getState();
}

/** Access the open shadow root of an integrated LFC presentation template. */
export function lfcTemplateRoot(container: ParentNode): ShadowRoot | null {
  const host = container.querySelector('.feature-template-host') as HTMLElement | null;
  return host?.shadowRoot ?? null;
}

/** Part/counter indicator rendered by an integrated LFC template. */
export function lfcCounterText(container: ParentNode): string | undefined {
  return lfcTemplateRoot(container)?.querySelector('.cnt')?.textContent?.trim() ?? undefined;
}
