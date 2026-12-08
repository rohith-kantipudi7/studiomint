// Guest projects live in this browser's IndexedDB; nothing leaves the device.
const DB = 'studio-mint';
const STORE = 'projects';

function open() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB, 3);
    request.onupgradeneeded = () => { if (!request.result.objectStoreNames.contains(STORE)) request.result.createObjectStore(STORE, { keyPath: 'id' }); };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function run(mode, action) {
  const db = await open();
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, mode), request = action(tx.objectStore(STORE));
      tx.oncomplete = () => resolve(request?.result);
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
  } finally { db.close(); }
}

export const listLocal = async () => ((await run('readonly', store => store.getAll())) || []).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
export const getLocal = id => run('readonly', store => store.get(id));
export const putLocal = record => run('readwrite', store => store.put({ ...record, updatedAt: new Date().toISOString() }));
export const deleteLocal = id => run('readwrite', store => store.delete(id));
