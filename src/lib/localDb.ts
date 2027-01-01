import { CustomListRecord, ExperienceRecord, GameRecord, IpRecord } from '../types';

/**
 * @file src/lib/localDb.ts
 * Sole persistence layer for Game Archive using browser IndexedDB (100% offline/local-first).
 *
 * Notes for developers & AI assistants:
 * - Backward-compatible upgrade of `game-archive` IndexedDB (v2 -> v3 adds `customLists` store).
 *   Never drop existing object stores or bump `DB_VERSION` without preserving v2/v3 data.
 * - Cascade deletes (`deleteGameCascade`, `bulkDeleteGamesCascade`) remove linked experiences and
 *   list references inside one atomic readwrite transaction; deleting an IP detaches `game.ipId`.
 * - `compressImageFile()` downscales user images locally (480x720 cover, 1280x720 banner JPEG)
 *   to keep offline backups compact and fast on Windows desktops.
 */
const DB_NAME = 'game-archive';
const DB_VERSION = 3;

let dbInstance: IDBDatabase | null = null;

function openDB(): Promise<IDBDatabase> {
  if (dbInstance) return Promise.resolve(dbInstance);
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = (e) => {
      const d = (e.target as IDBOpenDBRequest).result;
      if (!d.objectStoreNames.contains('games')) {
        d.createObjectStore('games', { keyPath: 'id' });
      }
      if (!d.objectStoreNames.contains('experiences')) {
        const s = d.createObjectStore('experiences', { keyPath: 'id' });
        s.createIndex('gameId', 'gameId', { unique: false });
      }
      if (!d.objectStoreNames.contains('ips')) {
        d.createObjectStore('ips', { keyPath: 'id' });
      }
      if (!d.objectStoreNames.contains('customLists')) {
        d.createObjectStore('customLists', { keyPath: 'id' });
      }
    };
    req.onsuccess = (e) => {
      dbInstance = (e.target as IDBOpenDBRequest).result;
      resolve(dbInstance);
    };
    req.onerror = (e) => reject((e.target as IDBOpenDBRequest).error);
  });
}

function txDone(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error || new Error('Database transaction error'));
    tx.onabort = () => reject(tx.error || new Error('Transaction aborted'));
  });
}

function reqPromise<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function loadAllArchiveData(): Promise<{
  games: GameRecord[];
  experiences: ExperienceRecord[];
  ips: IpRecord[];
  customLists: CustomListRecord[];
}> {
  const db = await openDB();
  const tx = db.transaction(['games', 'experiences', 'ips', 'customLists'], 'readonly');
  const [games, experiences, ips, customLists] = await Promise.all([
    reqPromise<GameRecord[]>(tx.objectStore('games').getAll()),
    reqPromise<ExperienceRecord[]>(tx.objectStore('experiences').getAll()),
    reqPromise<IpRecord[]>(tx.objectStore('ips').getAll()),
    reqPromise<CustomListRecord[]>(tx.objectStore('customLists').getAll()),
  ]);
  await txDone(tx);
  return {
    games: games || [],
    experiences: experiences || [],
    ips: ips || [],
    customLists: customLists || [],
  };
}

export async function saveGame(game: GameRecord): Promise<void> {
  const db = await openDB();
  const tx = db.transaction('games', 'readwrite');
  tx.objectStore('games').put(game);
  await txDone(tx);
}

export async function bulkSaveGames(gamesList: GameRecord[]): Promise<void> {
  const db = await openDB();
  const tx = db.transaction('games', 'readwrite');
  const store = tx.objectStore('games');
  for (const g of gamesList) store.put(g);
  await txDone(tx);
}

export async function deleteGameCascade(gameId: string): Promise<void> {
  const db = await openDB();
  const tx = db.transaction(['games', 'experiences', 'customLists'], 'readwrite');
  tx.objectStore('games').delete(gameId);
  const expStore = tx.objectStore('experiences');
  const allExps = await reqPromise<ExperienceRecord[]>(expStore.getAll());
  for (const e of allExps) {
    if (e.gameId === gameId) expStore.delete(e.id);
  }
  const listStore = tx.objectStore('customLists');
  const allLists = await reqPromise<CustomListRecord[]>(listStore.getAll());
  for (const lst of allLists) {
    if (lst.gameIds.includes(gameId)) {
      listStore.put({
        ...lst,
        gameIds: lst.gameIds.filter((id) => id !== gameId),
      });
    }
  }
  await txDone(tx);
}

export async function bulkDeleteGamesCascade(gameIds: string[]): Promise<void> {
  const idSet = new Set(gameIds);
  const db = await openDB();
  const tx = db.transaction(['games', 'experiences', 'customLists'], 'readwrite');
  const gStore = tx.objectStore('games');
  for (const id of idSet) gStore.delete(id);
  const expStore = tx.objectStore('experiences');
  const allExps = await reqPromise<ExperienceRecord[]>(expStore.getAll());
  for (const e of allExps) {
    if (idSet.has(e.gameId)) expStore.delete(e.id);
  }
  const listStore = tx.objectStore('customLists');
  const allLists = await reqPromise<CustomListRecord[]>(listStore.getAll());
  for (const lst of allLists) {
    if (lst.gameIds.some((id) => idSet.has(id))) {
      listStore.put({
        ...lst,
        gameIds: lst.gameIds.filter((id) => !idSet.has(id)),
      });
    }
  }
  await txDone(tx);
}

export async function saveExperience(exp: ExperienceRecord): Promise<void> {
  const db = await openDB();
  const tx = db.transaction('experiences', 'readwrite');
  tx.objectStore('experiences').put(exp);
  await txDone(tx);
}

export async function deleteExperience(id: string): Promise<void> {
  const db = await openDB();
  const tx = db.transaction('experiences', 'readwrite');
  tx.objectStore('experiences').delete(id);
  await txDone(tx);
}

export async function saveIp(ip: IpRecord): Promise<void> {
  const db = await openDB();
  const tx = db.transaction('ips', 'readwrite');
  tx.objectStore('ips').put(ip);
  await txDone(tx);
}

export async function deleteIpDetach(ipId: string): Promise<void> {
  const db = await openDB();
  const tx = db.transaction(['ips', 'games'], 'readwrite');
  tx.objectStore('ips').delete(ipId);
  const gamesStore = tx.objectStore('games');
  const allGames = await reqPromise<GameRecord[]>(gamesStore.getAll());
  for (const g of allGames) {
    if (g.ipId === ipId) {
      gamesStore.put({ ...g, ipId: null });
    }
  }
  await txDone(tx);
}

export async function saveCustomList(list: CustomListRecord): Promise<void> {
  const db = await openDB();
  const tx = db.transaction('customLists', 'readwrite');
  tx.objectStore('customLists').put(list);
  await txDone(tx);
}

export async function deleteCustomList(listId: string): Promise<void> {
  const db = await openDB();
  const tx = db.transaction('customLists', 'readwrite');
  tx.objectStore('customLists').delete(listId);
  await txDone(tx);
}

export async function replaceAllArchiveData(data: {
  games: GameRecord[];
  experiences: ExperienceRecord[];
  ips: IpRecord[];
  customLists?: CustomListRecord[];
}): Promise<void> {
  const db = await openDB();
  const tx = db.transaction(['games', 'experiences', 'ips', 'customLists'], 'readwrite');
  const gStore = tx.objectStore('games');
  const eStore = tx.objectStore('experiences');
  const iStore = tx.objectStore('ips');
  const lStore = tx.objectStore('customLists');
  gStore.clear();
  eStore.clear();
  iStore.clear();
  lStore.clear();
  for (const ip of data.ips) iStore.put(ip);
  for (const g of data.games) gStore.put(g);
  for (const e of data.experiences) eStore.put(e);
  for (const l of data.customLists || []) lStore.put(l);
  await txDone(tx);
}

export async function mergeArchiveData(data: {
  games: GameRecord[];
  experiences: ExperienceRecord[];
  ips: IpRecord[];
  customLists?: CustomListRecord[];
}): Promise<void> {
  const db = await openDB();
  const tx = db.transaction(['games', 'experiences', 'ips', 'customLists'], 'readwrite');
  const gStore = tx.objectStore('games');
  const eStore = tx.objectStore('experiences');
  const iStore = tx.objectStore('ips');
  const lStore = tx.objectStore('customLists');
  for (const ip of data.ips) iStore.put(ip);
  for (const g of data.games) gStore.put(g);
  for (const e of data.experiences) eStore.put(e);
  for (const l of data.customLists || []) lStore.put(l);
  await txDone(tx);
}

export async function clearAllArchiveData(): Promise<void> {
  const db = await openDB();
  const tx = db.transaction(['games', 'experiences', 'ips', 'customLists'], 'readwrite');
  tx.objectStore('games').clear();
  tx.objectStore('experiences').clear();
  tx.objectStore('ips').clear();
  tx.objectStore('customLists').clear();
  await txDone(tx);
}

/**
 * Compresses locally chosen image into either 2:3 cover or 16:9 background JPEG data URL
 * so local Windows archives stay crisp and lightweight offline.
 */
export async function compressImageFile(
  file: File,
  mode: 'cover' | 'background'
): Promise<string> {
  if (!file.type.startsWith('image/')) {
    throw new Error('Selected file must be an image (JPG, PNG, or WebP).');
  }
  if (file.size > 15 * 1024 * 1024) {
    throw new Error('Image size exceeds the 15 MB limit.');
  }

  const blobUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Failed to read the image file.'));
      el.src = blobUrl;
    });

    const targetW = mode === 'cover' ? 480 : 1280;
    const targetH = mode === 'cover' ? 720 : 720;
    const canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Image processing is not supported in this browser.');

    const srcRatio = img.width / img.height;
    const dstRatio = targetW / targetH;
    let sx = 0;
    let sy = 0;
    let sw = img.width;
    let sh = img.height;
    if (srcRatio > dstRatio) {
      sw = img.height * dstRatio;
      sx = (img.width - sw) / 2;
    } else {
      sh = img.width / dstRatio;
      sy = (img.height - sh) / 2;
    }

    ctx.fillStyle = '#090B0E';
    ctx.fillRect(0, 0, targetW, targetH);
    ctx.drawImage(img, sx, sy, sw, sh, 0, 0, targetW, targetH);
    return canvas.toDataURL('image/jpeg', mode === 'cover' ? 0.85 : 0.8);
  } finally {
    URL.revokeObjectURL(blobUrl);
  }
}

export async function saveTextFileLocally(
  filename: string,
  content: string,
  mimeType: string,
  extension: string,
  description: string
): Promise<boolean> {
  const win = window as unknown as {
    showSaveFilePicker?: (opts: unknown) => Promise<{
      createWritable: () => Promise<{
        write: (data: string) => Promise<void>;
        close: () => Promise<void>;
      }>;
    }>;
  };

  if (typeof win.showSaveFilePicker === 'function') {
    try {
      const handle = await win.showSaveFilePicker({
        suggestedName: filename,
        types: [{ description, accept: { [mimeType.split(';')[0]]: [extension] } }],
      });
      const writable = await handle.createWritable();
      await writable.write(content);
      await writable.close();
      return true;
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return false;
    }
  }

  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
  return true;
}

export async function estimateStorageMb(): Promise<string | null> {
  if (!navigator.storage || !navigator.storage.estimate) return null;
  try {
    const est = await navigator.storage.estimate();
    return ((est.usage ?? 0) / (1024 * 1024)).toFixed(2);
  } catch {
    return null;
  }
}
