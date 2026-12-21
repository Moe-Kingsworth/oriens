import { create } from 'zustand';
import type {
  Announcement,
  AppData,
  AppSettings,
  BibleTranslation,
  DisplaySettings,
  Hymn,
  LowerThirdAppearance,
  LowerThirdOptions,
  ManualPassage,
  MediaAsset,
  ObsSettings,
  PrayerCategory,
  PrayerPoint,
  Presentation,
  PresentationTheme,
  Programme,
  ProgrammeItem,
  Sermon,
  ServiceType,
  Speaker,
  Testimony,
  TickerAppearance,
  TickerSettings,
} from '../types';
import { isBundledTranslationId } from '../lib/bible/bundled';
import { defaultData, makeTheme, THEME_PRESETS } from '../lib/defaults';
import { newId, nowIso } from '../lib/id';
import { invalidateMediaUrl } from '../lib/media';
import { normalizeAppData } from '../lib/storage/normalize';
import { getRepository, MemoryRepository, setRepository } from '../lib/storage/repository';

export interface AppStore {
  data: AppData;
  hydrated: boolean;
  storageError: string | null;

  hydrate: () => Promise<void>;
  replaceData: (data: AppData) => void;

  updateSettings: (patch: Partial<AppSettings>) => void;
  updateTheme: (patch: Partial<PresentationTheme>) => void;
  applyThemePreset: (presetId: string) => void;
  updateLowerThirdAppearance: (patch: Partial<LowerThirdAppearance>) => void;
  updateTickerAppearance: (patch: Partial<TickerAppearance>) => void;
  updateLowerThirdOptions: (patch: Partial<LowerThirdOptions>) => void;
  updateObsSettings: (patch: Partial<ObsSettings>) => void;
  updateTickerSettings: (patch: Partial<TickerSettings>) => void;
  updateDisplay: (patch: Partial<DisplaySettings>) => void;

  addHymn: (input: Partial<Hymn> & { title: string }) => Hymn;
  updateHymn: (id: string, patch: Partial<Hymn>) => void;
  deleteHymn: (id: string) => void;

  addPrayerCategory: (name: string) => PrayerCategory;
  renamePrayerCategory: (id: string, name: string) => void;
  deletePrayerCategory: (id: string) => void;
  addPrayerPoint: (categoryId: string, input: Partial<PrayerPoint>) => PrayerPoint | null;
  updatePrayerPoint: (categoryId: string, pointId: string, patch: Partial<PrayerPoint>) => void;
  deletePrayerPoint: (categoryId: string, pointId: string) => void;

  addAnnouncement: (input: Partial<Announcement> & { title: string }) => Announcement;
  updateAnnouncement: (id: string, patch: Partial<Announcement>) => void;
  deleteAnnouncement: (id: string) => void;

  addSpeaker: (input: Partial<Speaker> & { name: string }) => Speaker;
  updateSpeaker: (id: string, patch: Partial<Speaker>) => void;
  deleteSpeaker: (id: string) => void;

  addSermon: (input: Partial<Sermon> & { title: string }) => Sermon;
  updateSermon: (id: string, patch: Partial<Sermon>) => void;
  deleteSermon: (id: string) => void;

  addTestimony: (input: Partial<Testimony> & { testifierName: string }) => Testimony;
  updateTestimony: (id: string, patch: Partial<Testimony>) => void;
  deleteTestimony: (id: string) => void;

  addMediaAsset: (input: Omit<MediaAsset, 'id' | 'createdAt'> & { id?: string }) => MediaAsset;
  updateMediaAsset: (id: string, patch: Partial<MediaAsset>) => void;
  deleteMediaAsset: (id: string) => void;

  addProgramme: (input: Partial<Programme> & { title: string; type: ServiceType }) => Programme;
  updateProgramme: (id: string, patch: Partial<Programme>) => void;
  deleteProgramme: (id: string) => void;
  setActiveProgramme: (id: string | null) => void;
  addProgrammeItem: (
    programmeId: string,
    item: Omit<ProgrammeItem, 'id'> & { id?: string },
  ) => ProgrammeItem | null;
  updateProgrammeItem: (programmeId: string, itemId: string, patch: Partial<ProgrammeItem>) => void;
  removeProgrammeItem: (programmeId: string, itemId: string) => void;
  moveProgrammeItem: (programmeId: string, from: number, to: number) => void;

  addPresentation: (input: Partial<Presentation> & { title: string }) => Presentation;
  updatePresentation: (id: string, patch: Partial<Presentation>) => void;
  deletePresentation: (id: string) => void;

  addManualPassage: (input: Omit<ManualPassage, 'id' | 'createdAt'>) => ManualPassage;
  deleteManualPassage: (id: string) => void;

  addTranslation: (translation: BibleTranslation) => Promise<void>;
  removeTranslation: (id: string) => Promise<void>;
}

const MAX_PERSIST_DELAY = 250;
let persistTimer: ReturnType<typeof setTimeout> | null = null;
let persistChain: Promise<void> = Promise.resolve();

function schedulePersist(): void {
  if (typeof window === 'undefined') return;
  if (!useAppStore.getState().hydrated) return;
  if (persistTimer) clearTimeout(persistTimer);
  persistTimer = setTimeout(() => {
    persistTimer = null;
    void flushPersist();
  }, MAX_PERSIST_DELAY);
}

/** Write pending changes to storage immediately. */
export async function flushPersist(): Promise<void> {
  if (persistTimer) {
    clearTimeout(persistTimer);
    persistTimer = null;
  }
  if (!useAppStore.getState().hydrated) return;
  const snapshot = useAppStore.getState().data;
  persistChain = persistChain
    .then(() => getRepository().saveData(snapshot))
    .catch((err: unknown) => {
      useAppStore.setState({
        storageError:
          err instanceof Error ? `Could not save data: ${err.message}` : 'Could not save data.',
      });
    });
  await persistChain;
}

function mutate(fn: (data: AppData) => AppData): void {
  useAppStore.setState((state) => ({ data: fn(state.data) }));
  schedulePersist();
}

function stamp<T extends { createdAt?: string; updatedAt?: string }>(
  input: T,
): T & { createdAt: string; updatedAt: string } {
  const ts = nowIso();
  return { ...input, createdAt: input.createdAt ?? ts, updatedAt: ts };
}

export const useAppStore = create<AppStore>((set) => ({
  data: defaultData(),
  hydrated: false,
  storageError: null,

  hydrate: async () => {
    try {
      const repo = getRepository();
      const loaded = await repo.loadData();
      const data = loaded ? normalizeAppData(loaded) : defaultData();
      set({ data, hydrated: true, storageError: null });
      if (!loaded) schedulePersist();
    } catch {
      setRepository(new MemoryRepository());
      set({
        data: defaultData(),
        hydrated: true,
        storageError:
          'Local storage is unavailable in this browser. Changes will be lost when this tab is closed.',
      });
    }
  },

  replaceData: (data) => {
    set({ data: normalizeAppData(data), hydrated: true });
    schedulePersist();
  },

  updateSettings: (patch) => mutate((d) => ({ ...d, settings: { ...d.settings, ...patch } })),

  updateTheme: (patch) =>
    mutate((d) => ({
      ...d,
      settings: {
        ...d.settings,
        themeId: 'custom',
        theme: { ...d.settings.theme, ...patch },
      },
    })),

  applyThemePreset: (presetId) => {
    const preset = THEME_PRESETS.find((p) => p.id === presetId);
    if (!preset) return;
    const theme = {
      ...makeTheme(preset.theme),
      lowerThird: { ...preset.theme.lowerThird },
      ticker: { ...preset.theme.ticker },
    };
    mutate((d) => ({
      ...d,
      settings: { ...d.settings, themeId: preset.id, theme },
    }));
  },

  updateLowerThirdAppearance: (patch) =>
    mutate((d) => ({
      ...d,
      settings: {
        ...d.settings,
        themeId: 'custom',
        theme: {
          ...d.settings.theme,
          lowerThird: { ...d.settings.theme.lowerThird, ...patch },
        },
      },
    })),

  updateTickerAppearance: (patch) =>
    mutate((d) => ({
      ...d,
      settings: {
        ...d.settings,
        themeId: 'custom',
        theme: {
          ...d.settings.theme,
          ticker: { ...d.settings.theme.ticker, ...patch },
        },
      },
    })),

  updateLowerThirdOptions: (patch) =>
    mutate((d) => ({
      ...d,
      settings: { ...d.settings, lowerThird: { ...d.settings.lowerThird, ...patch } },
    })),

  updateObsSettings: (patch) =>
    mutate((d) => ({
      ...d,
      settings: { ...d.settings, obs: { ...d.settings.obs, ...patch } },
    })),

  updateTickerSettings: (patch) =>
    mutate((d) => ({
      ...d,
      settings: { ...d.settings, ticker: { ...d.settings.ticker, ...patch } },
    })),

  updateDisplay: (patch) =>
    mutate((d) => ({
      ...d,
      settings: { ...d.settings, display: { ...d.settings.display, ...patch } },
    })),

  addHymn: (input) => {
    const hymn: Hymn = stamp({
      id: newId('hymn'),
      title: input.title.trim() || 'Untitled Hymn',
      author: input.author ?? '',
      composer: input.composer ?? '',
      verses: input.verses ?? [],
      refrain: input.refrain ?? '',
      tags: input.tags ?? [],
      collection: input.collection ?? '',
      createdAt: input.createdAt,
      updatedAt: input.updatedAt,
    });
    mutate((d) => ({ ...d, hymns: [hymn, ...d.hymns] }));
    return hymn;
  },

  updateHymn: (id, patch) =>
    mutate((d) => ({
      ...d,
      hymns: d.hymns.map((h) => (h.id === id ? { ...h, ...patch, updatedAt: nowIso() } : h)),
    })),

  deleteHymn: (id) => mutate((d) => ({ ...d, hymns: d.hymns.filter((h) => h.id !== id) })),

  addPrayerCategory: (name) => {
    const category: PrayerCategory = {
      id: newId('prayer-cat'),
      name: name.trim() || 'New Category',
      points: [],
    };
    mutate((d) => ({ ...d, prayerCategories: [...d.prayerCategories, category] }));
    return category;
  },

  renamePrayerCategory: (id, name) =>
    mutate((d) => ({
      ...d,
      prayerCategories: d.prayerCategories.map((c) => (c.id === id ? { ...c, name } : c)),
    })),

  deletePrayerCategory: (id) =>
    mutate((d) => ({
      ...d,
      prayerCategories: d.prayerCategories.filter((c) => c.id !== id),
    })),

  addPrayerPoint: (categoryId, input) => {
    const point: PrayerPoint = {
      id: newId('prayer'),
      title: input.title ?? '',
      description: input.description ?? '',
      reference: input.reference ?? '',
      scriptureText: input.scriptureText ?? '',
    };
    let added = false;
    mutate((d) => ({
      ...d,
      prayerCategories: d.prayerCategories.map((c) => {
        if (c.id !== categoryId) return c;
        added = true;
        return { ...c, points: [...c.points, point] };
      }),
    }));
    return added ? point : null;
  },

  updatePrayerPoint: (categoryId, pointId, patch) =>
    mutate((d) => ({
      ...d,
      prayerCategories: d.prayerCategories.map((c) =>
        c.id === categoryId
          ? {
              ...c,
              points: c.points.map((p) => (p.id === pointId ? { ...p, ...patch } : p)),
            }
          : c,
      ),
    })),

  deletePrayerPoint: (categoryId, pointId) =>
    mutate((d) => ({
      ...d,
      prayerCategories: d.prayerCategories.map((c) =>
        c.id === categoryId ? { ...c, points: c.points.filter((p) => p.id !== pointId) } : c,
      ),
    })),

  addAnnouncement: (input) => {
    const ann: Announcement = stamp({
      id: newId('ann'),
      title: input.title.trim() || 'Untitled Announcement',
      description: input.description ?? '',
      date: input.date ?? '',
      expiryDate: input.expiryDate ?? '',
      imageMediaId: input.imageMediaId,
      urgent: input.urgent ?? false,
      createdAt: input.createdAt,
      updatedAt: input.updatedAt,
    });
    mutate((d) => ({ ...d, announcements: [ann, ...d.announcements] }));
    return ann;
  },

  updateAnnouncement: (id, patch) =>
    mutate((d) => ({
      ...d,
      announcements: d.announcements.map((a) =>
        a.id === id ? { ...a, ...patch, updatedAt: nowIso() } : a,
      ),
    })),

  deleteAnnouncement: (id) =>
    mutate((d) => ({ ...d, announcements: d.announcements.filter((a) => a.id !== id) })),

  addSpeaker: (input) => {
    const speaker: Speaker = stamp({
      id: newId('speaker'),
      name: input.name.trim() || 'Unnamed Speaker',
      title: input.title ?? '',
      description: input.description ?? '',
      photoMediaId: input.photoMediaId,
      createdAt: input.createdAt,
      updatedAt: input.updatedAt,
    });
    mutate((d) => ({ ...d, speakers: [speaker, ...d.speakers] }));
    return speaker;
  },

  updateSpeaker: (id, patch) =>
    mutate((d) => ({
      ...d,
      speakers: d.speakers.map((s) => (s.id === id ? { ...s, ...patch, updatedAt: nowIso() } : s)),
    })),

  deleteSpeaker: (id) => mutate((d) => ({ ...d, speakers: d.speakers.filter((s) => s.id !== id) })),

  addSermon: (input) => {
    const sermon: Sermon = stamp({
      id: newId('sermon'),
      title: input.title.trim() || 'Untitled Sermon',
      date: input.date ?? '',
      speaker: input.speaker ?? '',
      sections: input.sections ?? [],
      createdAt: input.createdAt,
      updatedAt: input.updatedAt,
    });
    mutate((d) => ({ ...d, sermons: [sermon, ...d.sermons] }));
    return sermon;
  },

  updateSermon: (id, patch) =>
    mutate((d) => ({
      ...d,
      sermons: d.sermons.map((s) => (s.id === id ? { ...s, ...patch, updatedAt: nowIso() } : s)),
    })),

  deleteSermon: (id) => mutate((d) => ({ ...d, sermons: d.sermons.filter((s) => s.id !== id) })),

  addTestimony: (input) => {
    const testimony: Testimony = stamp({
      id: newId('testimony'),
      kind: input.kind ?? 'ordinary',
      testifierName: input.testifierName.trim() || 'Testifier',
      details: input.details ?? '',
      documentMediaIds: input.documentMediaIds ?? [],
      imageMediaIds: input.imageMediaIds ?? [],
      slides: input.slides ?? [],
      createdAt: input.createdAt,
      updatedAt: input.updatedAt,
    });
    mutate((d) => ({ ...d, testimonies: [testimony, ...d.testimonies] }));
    return testimony;
  },

  updateTestimony: (id, patch) =>
    mutate((d) => ({
      ...d,
      testimonies: d.testimonies.map((t) =>
        t.id === id ? { ...t, ...patch, updatedAt: nowIso() } : t,
      ),
    })),

  deleteTestimony: (id) =>
    mutate((d) => ({ ...d, testimonies: d.testimonies.filter((t) => t.id !== id) })),

  addMediaAsset: (input) => {
    const asset: MediaAsset = { ...input, id: input.id ?? newId('media'), createdAt: nowIso() };
    mutate((d) => ({ ...d, media: [asset, ...d.media] }));
    return asset;
  },

  updateMediaAsset: (id, patch) =>
    mutate((d) => ({ ...d, media: d.media.map((m) => (m.id === id ? { ...m, ...patch } : m)) })),

  deleteMediaAsset: (id) => {
    invalidateMediaUrl(id);
    mutate((d) => ({ ...d, media: d.media.filter((m) => m.id !== id) }));
    void getRepository()
      .deleteMediaBlob(id)
      .catch(() => undefined);
  },

  addProgramme: (input) => {
    const programme: Programme = stamp({
      id: newId('prog'),
      title: input.title.trim() || 'Untitled Service',
      type: input.type,
      date: input.date ?? '',
      startTime: input.startTime ?? '',
      items: input.items ?? [],
      createdAt: input.createdAt,
      updatedAt: input.updatedAt,
    });
    mutate((d) => ({
      ...d,
      programmes: [programme, ...d.programmes],
      activeProgrammeId: d.activeProgrammeId ?? programme.id,
    }));
    return programme;
  },

  updateProgramme: (id, patch) =>
    mutate((d) => ({
      ...d,
      programmes: d.programmes.map((p) =>
        p.id === id ? { ...p, ...patch, updatedAt: nowIso() } : p,
      ),
    })),

  deleteProgramme: (id) =>
    mutate((d) => ({
      ...d,
      programmes: d.programmes.filter((p) => p.id !== id),
      activeProgrammeId: d.activeProgrammeId === id ? null : d.activeProgrammeId,
    })),

  setActiveProgramme: (id) =>
    mutate((d) => ({
      ...d,
      activeProgrammeId: id && d.programmes.some((p) => p.id === id) ? id : null,
    })),

  addProgrammeItem: (programmeId, item) => {
    const newItem: ProgrammeItem = { ...item, id: item.id ?? newId('item') };
    let added = false;
    mutate((d) => ({
      ...d,
      programmes: d.programmes.map((p) => {
        if (p.id !== programmeId) return p;
        added = true;
        return { ...p, items: [...p.items, newItem], updatedAt: nowIso() };
      }),
    }));
    return added ? newItem : null;
  },

  updateProgrammeItem: (programmeId, itemId, patch) =>
    mutate((d) => ({
      ...d,
      programmes: d.programmes.map((p) =>
        p.id === programmeId
          ? {
              ...p,
              items: p.items.map((it) => (it.id === itemId ? { ...it, ...patch } : it)),
              updatedAt: nowIso(),
            }
          : p,
      ),
    })),

  removeProgrammeItem: (programmeId, itemId) =>
    mutate((d) => ({
      ...d,
      programmes: d.programmes.map((p) =>
        p.id === programmeId
          ? { ...p, items: p.items.filter((it) => it.id !== itemId), updatedAt: nowIso() }
          : p,
      ),
    })),

  moveProgrammeItem: (programmeId, from, to) =>
    mutate((d) => ({
      ...d,
      programmes: d.programmes.map((p) => {
        if (p.id !== programmeId) return p;
        if (from < 0 || from >= p.items.length || to < 0 || to >= p.items.length || from === to) {
          return p;
        }
        const items = [...p.items];
        const [moved] = items.splice(from, 1);
        items.splice(to, 0, moved);
        return { ...p, items, updatedAt: nowIso() };
      }),
    })),

  addPresentation: (input) => {
    const presentation: Presentation = stamp({
      id: newId('pres'),
      title: input.title.trim() || 'Untitled Presentation',
      description: input.description ?? '',
      slides: input.slides ?? [],
      createdAt: input.createdAt,
      updatedAt: input.updatedAt,
    });
    mutate((d) => ({ ...d, presentations: [presentation, ...d.presentations] }));
    return presentation;
  },

  updatePresentation: (id, patch) =>
    mutate((d) => ({
      ...d,
      presentations: d.presentations.map((p) =>
        p.id === id ? { ...p, ...patch, updatedAt: nowIso() } : p,
      ),
    })),

  deletePresentation: (id) =>
    mutate((d) => ({ ...d, presentations: d.presentations.filter((p) => p.id !== id) })),

  addManualPassage: (input) => {
    const passage: ManualPassage = {
      ...input,
      id: newId('passage'),
      createdAt: nowIso(),
    };
    mutate((d) => ({ ...d, manualPassages: [passage, ...d.manualPassages] }));
    return passage;
  },

  deleteManualPassage: (id) =>
    mutate((d) => ({ ...d, manualPassages: d.manualPassages.filter((p) => p.id !== id) })),

  addTranslation: async (translation) => {
    const imported: BibleTranslation = {
      ...translation,
      meta: { ...translation.meta, availability: 'imported' },
    };
    await getRepository().saveTranslation(imported);
    mutate((d) => ({
      ...d,
      translations: [imported.meta, ...d.translations.filter((t) => t.id !== imported.meta.id)],
    }));
  },

  removeTranslation: async (id) => {
    if (isBundledTranslationId(id)) return;
    await getRepository().deleteTranslation(id);
    mutate((d) => ({ ...d, translations: d.translations.filter((t) => t.id !== id) }));
  },
}));

/** Hydrate the store once at application start. */
export async function initApp(): Promise<void> {
  await useAppStore.getState().hydrate();
}
