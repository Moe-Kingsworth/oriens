import { defaultData } from '../src/lib/defaults';
import { MemoryRepository, setRepository } from '../src/lib/storage/repository';
import { useAppStore } from '../src/store/appStore';
import { useLiveStore } from '../src/store/liveStore';
import { usePreviewStore } from '../src/store/previewStore';
import { usePreviewChannelStore } from '../src/store/previewChannelStore';
import {
  initialBibleWorkspaceState,
  useBibleWorkspaceStore,
} from '../src/store/bibleWorkspaceStore';
import { resetLiveSyncClients } from '../src/lib/live/sync';
import { clearProgramChannels } from '../src/lib/live/programChannels';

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
  usePreviewChannelStore.setState({
    mode: 'hidden',
    state: usePreviewChannelStore.getState().state,
    active: false,
    previewSlot: 1,
    channels: {},
  });
  useBibleWorkspaceStore.setState({ ...initialBibleWorkspaceState });
  resetLiveSyncClients();
  clearProgramChannels();
}
