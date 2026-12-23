import type { AppData, BibleTranslation } from '../../types';

/**
 * Persistence boundary. The app talks only to this interface so the storage
 * engine can be swapped (IndexedDB in the browser, in-memory in tests).
 */
export interface OriensRepository {
  loadData(): Promise<AppData | null>;
  saveData(data: AppData): Promise<void>;
  saveMediaBlob(id: string, blob: Blob): Promise<void>;
  loadMediaBlob(id: string): Promise<Blob | null>;
  deleteMediaBlob(id: string): Promise<void>;
  saveTranslation(translation: BibleTranslation): Promise<void>;
  loadTranslation(id: string): Promise<BibleTranslation | null>;
  deleteTranslation(id: string): Promise<void>;
}

/**
 * IndexedDB database name. Oriens keeps the existing database so all local
 * user data (libraries, settings, media, translations, saved content) is
 * preserved across the rebrand from SHILOH.
 */
export const DB_NAME = 'shiloh-db';
export const LEGACY_DB_NAME = 'shiloh-db';
const DB_VERSION = 1;
const STORE_KV = 'kv';
const STORE_TRANSLATIONS = 'translations';
const STORE_MEDIA = 'media';
const DATA_KEY = 'app-data';

function requestToPromise<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('IndexedDB request failed'));
  });
}

function transactionDone(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('IndexedDB transaction failed'));
    tx.onabort = () => reject(tx.error ?? new Error('IndexedDB transaction aborted'));
  });
}

export class IndexedDbRepository implements OriensRepository {
  private dbPromise: Promise<IDBDatabase> | null = null;

  private open(): Promise<IDBDatabase> {
    if (!this.dbPromise) {
      this.dbPromise = new Promise((resolve, reject) => {
        if (typeof indexedDB === 'undefined') {
          reject(new Error('IndexedDB is not available in this browser.'));
          return;
        }
        const request = indexedDB.open(DB_NAME, DB_VERSION);
        request.onupgradeneeded = () => {
          const db = request.result;
          if (!db.objectStoreNames.contains(STORE_KV)) db.createObjectStore(STORE_KV);
          if (!db.objectStoreNames.contains(STORE_TRANSLATIONS))
            db.createObjectStore(STORE_TRANSLATIONS);
          if (!db.objectStoreNames.contains(STORE_MEDIA)) db.createObjectStore(STORE_MEDIA);
        };
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error ?? new Error('Could not open IndexedDB'));
      });
      this.dbPromise.catch(() => {
        this.dbPromise = null;
      });
    }
    return this.dbPromise;
  }

  async loadData(): Promise<AppData | null> {
    const db = await this.open();
    const tx = db.transaction(STORE_KV, 'readonly');
    const result = await requestToPromise(tx.objectStore(STORE_KV).get(DATA_KEY));
    return (result as AppData | undefined) ?? null;
  }

  async saveData(data: AppData): Promise<void> {
    const db = await this.open();
    const tx = db.transaction(STORE_KV, 'readwrite');
    tx.objectStore(STORE_KV).put(data, DATA_KEY);
    await transactionDone(tx);
  }

  async saveMediaBlob(id: string, blob: Blob): Promise<void> {
    const db = await this.open();
    const tx = db.transaction(STORE_MEDIA, 'readwrite');
    tx.objectStore(STORE_MEDIA).put(blob, id);
    await transactionDone(tx);
  }

  async loadMediaBlob(id: string): Promise<Blob | null> {
    const db = await this.open();
    const tx = db.transaction(STORE_MEDIA, 'readonly');
    const result = await requestToPromise(tx.objectStore(STORE_MEDIA).get(id));
    return (result as Blob | undefined) ?? null;
  }

  async deleteMediaBlob(id: string): Promise<void> {
    const db = await this.open();
    const tx = db.transaction(STORE_MEDIA, 'readwrite');
    tx.objectStore(STORE_MEDIA).delete(id);
    await transactionDone(tx);
  }

  async saveTranslation(translation: BibleTranslation): Promise<void> {
    const db = await this.open();
    const tx = db.transaction(STORE_TRANSLATIONS, 'readwrite');
    tx.objectStore(STORE_TRANSLATIONS).put(translation, translation.meta.id);
    await transactionDone(tx);
  }

  async loadTranslation(id: string): Promise<BibleTranslation | null> {
    const db = await this.open();
    const tx = db.transaction(STORE_TRANSLATIONS, 'readonly');
    const result = await requestToPromise(tx.objectStore(STORE_TRANSLATIONS).get(id));
    return (result as BibleTranslation | undefined) ?? null;
  }

  async deleteTranslation(id: string): Promise<void> {
    const db = await this.open();
    const tx = db.transaction(STORE_TRANSLATIONS, 'readwrite');
    tx.objectStore(STORE_TRANSLATIONS).delete(id);
    await transactionDone(tx);
  }
}

/** @deprecated use OriensRepository */
export type ShilohRepository = OriensRepository;

/** In-memory repository used by tests and as a fallback if IndexedDB fails. */
export class MemoryRepository implements OriensRepository {
  private data: AppData | null = null;
  private blobs = new Map<string, Blob>();
  private translations = new Map<string, BibleTranslation>();

  async loadData(): Promise<AppData | null> {
    return this.data ? (structuredClone(this.data) as AppData) : null;
  }

  async saveData(data: AppData): Promise<void> {
    this.data = structuredClone(data) as AppData;
  }

  async saveMediaBlob(id: string, blob: Blob): Promise<void> {
    this.blobs.set(id, blob);
  }

  async loadMediaBlob(id: string): Promise<Blob | null> {
    return this.blobs.get(id) ?? null;
  }

  async deleteMediaBlob(id: string): Promise<void> {
    this.blobs.delete(id);
  }

  async saveTranslation(translation: BibleTranslation): Promise<void> {
    this.translations.set(translation.meta.id, structuredClone(translation) as BibleTranslation);
  }

  async loadTranslation(id: string): Promise<BibleTranslation | null> {
    const t = this.translations.get(id);
    return t ? (structuredClone(t) as BibleTranslation) : null;
  }

  async deleteTranslation(id: string): Promise<void> {
    this.translations.delete(id);
  }
}

let activeRepository: OriensRepository | null = null;

export function getRepository(): OriensRepository {
  if (!activeRepository) activeRepository = new IndexedDbRepository();
  return activeRepository;
}

/** Used by tests (or to switch to memory storage when IndexedDB is blocked). */
export function setRepository(repository: OriensRepository | null): void {
  activeRepository = repository;
}
