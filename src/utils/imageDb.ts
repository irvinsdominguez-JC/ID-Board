import { ImageRunRecord } from '../types/storyboard';

const DB_NAME = 'storyboard-image-runs-v1';
const DB_VERSION = 1;
const STORE_NAME = 'imageRuns';

function openImageDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof window === 'undefined' || !window.indexedDB) {
      reject(new Error('IndexedDB is unavailable in this browser.'));
      return;
    }

    const request = window.indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        const store = db.createObjectStore(STORE_NAME, {
          keyPath: ['projectId', 'cardId', 'id'],
        });
        store.createIndex('byProject', 'projectId', { unique: false });
        store.createIndex('byProjectCard', ['projectId', 'cardId'], { unique: false });
      }
    };

    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('Failed to open image storage.'));
  });
}

export async function saveImageRun(record: ImageRunRecord): Promise<void> {
  const db = await openImageDb();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const req = store.put(record);

      req.onerror = () => reject(req.error ?? new Error('Failed to write image run.'));
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error('Image storage transaction failed.'));
      tx.onabort = () => reject(tx.error ?? new Error('Image storage transaction aborted.'));
    });
  } finally {
    db.close();
  }
}

export async function getProjectImageRuns(projectId: string): Promise<ImageRunRecord[]> {
  const db = await openImageDb();
  try {
    return await new Promise<ImageRunRecord[]>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const index = store.index('byProject');
      const req = index.getAll(IDBKeyRange.only(projectId));

      req.onsuccess = () => {
        const results = Array.isArray(req.result) ? (req.result as ImageRunRecord[]) : [];
        results.sort((a, b) => b.createdAt - a.createdAt);
        resolve(results);
      };
      req.onerror = () => reject(req.error ?? new Error('Failed to read image runs.'));
    });
  } finally {
    db.close();
  }
}

export async function getImageRunRecord(
  projectId: string,
  cardId: string,
  runId: string
): Promise<ImageRunRecord | null> {
  const db = await openImageDb();
  try {
    return await new Promise<ImageRunRecord | null>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.get([projectId, cardId, runId]);

      req.onsuccess = () => {
        resolve((req.result as ImageRunRecord | undefined) ?? null);
      };
      req.onerror = () => reject(req.error ?? new Error('Failed to read saved reference image.'));
    });
  } finally {
    db.close();
  }
}
