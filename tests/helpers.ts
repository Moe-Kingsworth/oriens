import { defaultData } from '../src/lib/defaults';
import { MemoryRepository, setRepository } from '../src/lib/storage/repository';
import { useAppStore } from '../src/store/appStore';
import { useLiveStore } from '../src/store/liveStore';
import { usePreviewStore } from '../src/store/previewStore';

export async function resetAppStore(repo = new MemoryRepository()): Promise<MemoryRepository> {
  setRepository(repo);
  useAppStore.setState({ data: defaultData(), hydrated: false, storageError: null });
  await useAppStore.getState().hydrate();
  return repo;
}

export function resetLiveStore(): void {
  useLiveStore.setState({
    mode: 'hidden',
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
    contentKey: '',
  });
}
