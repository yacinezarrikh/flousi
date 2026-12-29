/* Photos live in IndexedDB: localStorage's 5 MB budget fills after ~22 photos. */
const DB_NAME = 'flousi';
const STORE = 'photos';
const DB_VERSION = 1;

function openDb() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE);
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function putPhoto(key, dataUrl) {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, 'readwrite');
    tx.objectStore(STORE).put(dataUrl, key);
    tx.oncomplete = () => resolve(true);
    tx.onerror = () => reject(tx.error);
  });
}

export async function getPhoto(key) {
  const db = await openDb();
  return new Promise((resolve) => {
    const tx = db.transaction(STORE, 'readonly');
    const req = tx.objectStore(STORE).get(key);
    req.onsuccess = () => resolve(req.result || '');
    req.onerror = () => resolve('');
  });
}

export async function delPhoto(key) {
  const db = await openDb();
  return new Promise((resolve) => {
    const tx = db.transaction(STORE, 'readwrite');
    tx.objectStore(STORE).delete(key);
    tx.oncomplete = () => resolve(true);
    tx.onerror = () => resolve(false);
  });
}

/* Move any inline data: photos out of the jobs array into IndexedDB. */
export async function migratePhotos(jobs) {
  let changed = false;
  for (const job of jobs) {
    if (typeof job.photo === 'string' && job.photo.startsWith('data:')) {
      try {
        await putPhoto(job.id, job.photo);
        job.hasPhoto = true;
        job.photo = '';
        changed = true;
      } catch {
        /* leave it inline if IndexedDB is unavailable */
      }
    }
  }
  return changed;
}

/* Every photo key in the store, so a restore can drop the ones no job uses any more. */
export async function allPhotoKeys() {
  try {
    const db = await openDb();
    return await new Promise((resolve) => {
      const tx = db.transaction(STORE, 'readonly');
      const req = tx.objectStore(STORE).getAllKeys();
      req.onsuccess = () => resolve((req.result || []).map(String));
      req.onerror = () => resolve([]);
    });
  } catch {
    return [];
  }
}

/* Every photo in the store, keyed by job id, for the backup export. */
export async function allPhotos() {
  try {
    const db = await openDb();
    return await new Promise((resolve) => {
      const out = {};
      const tx = db.transaction(STORE, 'readonly');
      const req = tx.objectStore(STORE).openCursor();
      req.onsuccess = () => {
        const cur = req.result;
        if (!cur) { resolve(out); return; }
        if (typeof cur.value === 'string') out[String(cur.key)] = cur.value;
        cur.continue();
      };
      req.onerror = () => resolve(out);
    });
  } catch {
    return {};
  }
}
