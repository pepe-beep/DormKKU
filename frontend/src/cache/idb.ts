// IndexedDB helper — รายการโปรด + ผลค้นหาล่าสุด (ออฟไลน์ยังเห็น)
// ถ้า indexedDB ไม่พร้อม (โหมดทดสอบ/เบราว์เซอร์เก่า) → ทุกฟังก์ชันยัง resolve แต่ไม่จำ
const DB_NAME = "dormkku";
const DB_VERSION = 1;
const FAV_STORE = "favorites";
const SEARCH_STORE = "lastSearch";

export interface Favorite {
  id: string;
  name: string;
  zone: string;
  phone: string;
  savedAt: string;
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(FAV_STORE)) db.createObjectStore(FAV_STORE, { keyPath: "id" });
      if (!db.objectStoreNames.contains(SEARCH_STORE)) db.createObjectStore(SEARCH_STORE);
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function idbAvailable(): boolean {
  return typeof indexedDB !== "undefined";
}

async function tx<T>(store: string, mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T | null> {
  if (!idbAvailable()) return null;
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const t = db.transaction(store, mode);
    const req = fn(t.objectStore(store));
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function listFavorites(): Promise<Favorite[]> {
  const rows = await tx<Favorite[]>(FAV_STORE, "readonly", (s) => s.getAll());
  return (rows ?? []).sort((a, b) => b.savedAt.localeCompare(a.savedAt));
}

export async function isFavorite(id: string): Promise<boolean> {
  const row = await tx<Favorite | undefined>(FAV_STORE, "readonly", (s) => s.get(id));
  return !!row;
}

export async function toggleFavorite(f: Omit<Favorite, "savedAt">): Promise<boolean> {
  const now = await isFavorite(f.id);
  if (now) {
    await tx(FAV_STORE, "readwrite", (s) => s.delete(f.id) as unknown as IDBRequest<undefined>);
    return false;
  }
  await tx(FAV_STORE, "readwrite", (s) => s.put({ ...f, savedAt: new Date().toISOString() }) as unknown as IDBRequest<IDBValidKey>);
  return true;
}

export async function saveLastSearch(payload: unknown): Promise<void> {
  await tx(SEARCH_STORE, "readwrite", (s) => s.put(payload, "latest") as unknown as IDBRequest<IDBValidKey>);
}

export async function loadLastSearch<T>(): Promise<T | null> {
  const row = await tx<T | undefined>(SEARCH_STORE, "readonly", (s) => s.get("latest"));
  return row ?? null;
}
