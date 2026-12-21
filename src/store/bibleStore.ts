import { create } from 'zustand';
import type { BibleTranslation } from '../types';
import { getRepository } from '../lib/storage/repository';
import { useAppStore } from './appStore';

const STORAGE_KEY = 'shiloh-active-translation';
const cache = new Map<string, BibleTranslation>();

export async function loadTranslationCached(id: string): Promise<BibleTranslation | null> {
  if (cache.has(id)) return cache.get(id) ?? null;
  const loaded = await getRepository().loadTranslation(id);
  if (loaded) cache.set(id, loaded);
  return loaded;
}

export function clearTranslationCache(id?: string): void {
  if (id) cache.delete(id);
  else cache.clear();
}

interface BibleStore {
  translationId: string | null;
  translation: BibleTranslation | null;
  loading: boolean;
  error: string | null;
  init: () => Promise<void>;
  setTranslationId: (id: string | null) => Promise<void>;
}

export const useBibleStore = create<BibleStore>((set, get) => ({
  translationId: null,
  translation: null,
  loading: false,
  error: null,

  init: async () => {
    const metas = useAppStore.getState().data.translations;
    let stored: string | null = null;
    try {
      stored = localStorage.getItem(STORAGE_KEY);
    } catch {
      stored = null;
    }
    const preferred =
      (stored && metas.some((m) => m.id === stored) ? stored : null) ?? metas[0]?.id ?? null;
    if (preferred) {
      await get().setTranslationId(preferred);
    } else {
      set({ translationId: null, translation: null });
    }
  },

  setTranslationId: async (id) => {
    if (!id) {
      try {
        localStorage.removeItem(STORAGE_KEY);
      } catch {
        /* ignore */
      }
      set({ translationId: null, translation: null, error: null, loading: false });
      return;
    }
    set({ translationId: id, loading: true, error: null });
    try {
      const loaded = await loadTranslationCached(id);
      if (get().translationId !== id) return;
      if (!loaded) {
        set({ translation: null, loading: false, error: 'Translation data could not be loaded.' });
        return;
      }
      try {
        localStorage.setItem(STORAGE_KEY, id);
      } catch {
        /* ignore */
      }
      set({ translation: loaded, loading: false, error: null });
    } catch (err) {
      set({
        translation: null,
        loading: false,
        error: err instanceof Error ? err.message : 'Could not load translation.',
      });
    }
  },
}));

/** Keep the active Bible translation consistent with the stored library. */
export function initBibleStore(): () => void {
  void useBibleStore.getState().init();
  return useAppStore.subscribe((state, prev) => {
    if (state.data.translations === prev.data.translations) return;
    const { translationId } = useBibleStore.getState();
    const metas = state.data.translations;
    if (translationId && !metas.some((m) => m.id === translationId)) {
      void useBibleStore.getState().setTranslationId(metas[0]?.id ?? null);
    } else if (!translationId && metas.length > 0) {
      void useBibleStore.getState().setTranslationId(metas[0].id);
    }
  });
}
