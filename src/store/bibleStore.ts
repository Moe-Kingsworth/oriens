import { create } from 'zustand';
import type { BibleTranslation } from '../types';
import {
  DEFAULT_TRANSLATION_ID,
  isBundledTranslationId,
  loadBundledTranslation,
} from '../lib/bible/bundled';
import { getRepository } from '../lib/storage/repository';
import { useAppStore } from './appStore';

const STORAGE_KEY = 'oriens-active-translation';
/** Previous key kept as a read fallback so the saved translation choice survives the rebrand. */
const LEGACY_STORAGE_KEY = 'shiloh-active-translation';
const SECONDARY_STORAGE_KEY = 'oriens-secondary-translation';
const cache = new Map<string, BibleTranslation>();

export async function loadTranslationCached(id: string): Promise<BibleTranslation | null> {
  if (cache.has(id)) return cache.get(id) ?? null;
  const loaded = isBundledTranslationId(id)
    ? await loadBundledTranslation(id)
    : await getRepository().loadTranslation(id);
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
  /** Optional secondary translation for side-by-side comparison. */
  secondaryTranslationId: string | null;
  secondaryTranslation: BibleTranslation | null;
  secondaryLoading: boolean;
  secondaryError: string | null;
  init: () => Promise<void>;
  setTranslationId: (id: string | null) => Promise<void>;
  setSecondaryTranslationId: (id: string | null) => Promise<void>;
}

export const useBibleStore = create<BibleStore>((set, get) => ({
  translationId: null,
  translation: null,
  loading: false,
  error: null,
  secondaryTranslationId: null,
  secondaryTranslation: null,
  secondaryLoading: false,
  secondaryError: null,

  init: async () => {
    const metas = useAppStore.getState().data.translations;
    let stored: string | null = null;
    let storedSecondary: string | null = null;
    try {
      stored = localStorage.getItem(STORAGE_KEY) ?? localStorage.getItem(LEGACY_STORAGE_KEY);
      storedSecondary = localStorage.getItem(SECONDARY_STORAGE_KEY);
    } catch {
      stored = null;
      storedSecondary = null;
    }
    // KJV is the default when no valid previous choice exists.
    const preferred =
      (stored && metas.some((m) => m.id === stored) ? stored : null) ??
      (metas.some((m) => m.id === DEFAULT_TRANSLATION_ID) ? DEFAULT_TRANSLATION_ID : null) ??
      metas[0]?.id ??
      null;
    if (preferred) {
      await get().setTranslationId(preferred);
    } else {
      set({ translationId: null, translation: null });
    }
    if (storedSecondary && metas.some((m) => m.id === storedSecondary)) {
      await get().setSecondaryTranslationId(storedSecondary);
    }
  },

  setTranslationId: async (id) => {
    if (!id) {
      set({ translationId: DEFAULT_TRANSLATION_ID, loading: true, error: null });
      try {
        const loaded = await loadTranslationCached(DEFAULT_TRANSLATION_ID);
        if (get().translationId !== DEFAULT_TRANSLATION_ID) return;
        if (!loaded) {
          set({
            translation: null,
            loading: false,
            error: 'Default translation data could not be loaded.',
          });
          return;
        }
        try {
          localStorage.setItem(STORAGE_KEY, DEFAULT_TRANSLATION_ID);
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

  setSecondaryTranslationId: async (id) => {
    if (!id) {
      try {
        localStorage.removeItem(SECONDARY_STORAGE_KEY);
      } catch {
        /* ignore */
      }
      set({
        secondaryTranslationId: null,
        secondaryTranslation: null,
        secondaryLoading: false,
        secondaryError: null,
      });
      return;
    }
    set({ secondaryTranslationId: id, secondaryLoading: true, secondaryError: null });
    try {
      const loaded = await loadTranslationCached(id);
      if (get().secondaryTranslationId !== id) return;
      if (!loaded) {
        set({
          secondaryTranslation: null,
          secondaryLoading: false,
          secondaryError: 'Secondary translation data could not be loaded.',
        });
        return;
      }
      try {
        localStorage.setItem(SECONDARY_STORAGE_KEY, id);
      } catch {
        /* ignore */
      }
      set({ secondaryTranslation: loaded, secondaryLoading: false, secondaryError: null });
    } catch (err) {
      set({
        secondaryTranslation: null,
        secondaryLoading: false,
        secondaryError:
          err instanceof Error ? err.message : 'Could not load secondary translation.',
      });
    }
  },
}));

/** Keep the active Bible translation consistent with the stored library. */
export function initBibleStore(): () => void {
  void useBibleStore.getState().init();
  return useAppStore.subscribe((state, prev) => {
    if (state.data.translations === prev.data.translations) return;
    const { translationId, secondaryTranslationId } = useBibleStore.getState();
    const metas = state.data.translations;
    const fallback = metas.some((m) => m.id === DEFAULT_TRANSLATION_ID)
      ? DEFAULT_TRANSLATION_ID
      : (metas[0]?.id ?? null);
    if (translationId && !metas.some((m) => m.id === translationId)) {
      void useBibleStore.getState().setTranslationId(fallback);
    } else if (!translationId && fallback) {
      void useBibleStore.getState().setTranslationId(fallback);
    }
    if (secondaryTranslationId && !metas.some((m) => m.id === secondaryTranslationId)) {
      void useBibleStore.getState().setSecondaryTranslationId(null);
    }
  });
}
