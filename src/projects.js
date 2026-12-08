/** Local, durable project storage. Full scenes and compact dashboard metadata are stored separately. */
const DATABASE = 'studio-mint-projects';
const DATABASE_VERSION = 1;
export const PROJECT_FORMAT = 'studio-mint-project';
export const PROJECT_VERSION = 2;
const MAX_PROJECT_BYTES = 120 * 1024 * 1024;
let databasePromise;

function database() {
  if (!globalThis.indexedDB) return Promise.reject(new Error('This browser cannot save projects locally. Download a project file to keep your work.'));
  if (!databasePromise) databasePromise = new Promise((resolve, reject) => {
    const request = indexedDB.open(DATABASE, DATABASE_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains('projects')) db.createObjectStore('projects', { keyPath: 'id' });
      if (!db.objectStoreNames.contains('summaries')) {
        const summaries = db.createObjectStore('summaries', { keyPath: 'id' });
        summaries.createIndex('updatedAt', 'updatedAt');
      }
    };
    request.onsuccess = () => {
      const db = request.result;
      db.onversionchange = () => { db.close(); databasePromise = undefined; };
      resolve(db);
    };
    request.onerror = () => { databasePromise = undefined; reject(new Error('Local project storage could not be opened. Download your project to keep a copy.')); };
    request.onblocked = () => { databasePromise = undefined; reject(new Error('Another Studio Mint tab is updating local storage. Close that tab and try again.')); };
  });
  return databasePromise;
}

function transactionDone(transaction) {
  return new Promise((resolve, reject) => {
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(storageError(transaction.error));
    transaction.onabort = () => reject(storageError(transaction.error));
  });
}

function storageError(error) {
  return new Error(error?.name === 'QuotaExceededError'
    ? 'Your browser storage is full. Download your project, or remove an older saved project and try again.'
    : 'The project could not be saved in this browser. Download a project file to keep your work.');
}

function requestValue(request) {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error('The project could not be read.'));
  });
}

function safeName(value) {
  return typeof value === 'string' && value.trim() ? value.trim().slice(0, 80) : 'Untitled space';
}

function safeMeta(meta) {
  if (!meta || typeof meta !== 'object' || Array.isArray(meta)) return {};
  // JSON round-tripping drops methods and prevents saved live DOM/Three objects.
  const result = JSON.parse(JSON.stringify(meta));
  if (JSON.stringify(result).length > 1_000_000) throw new Error('Project metadata is too large.');
  return result;
}

function validateScene(scene) {
  if (!scene || typeof scene !== 'object' || Array.isArray(scene)) throw new Error('This project does not contain a valid 3D scene.');
  const serialized = JSON.stringify(scene);
  if (serialized.length > MAX_PROJECT_BYTES) throw new Error('This project is too large to save. Use a smaller model export.');
  return scene;
}

async function compactThumbnail(value) {
  if (typeof value !== 'string' || !/^data:image\/(png|jpeg|webp);base64,/i.test(value)) return '';
  try {
    const source = new Image();
    const loaded = new Promise((resolve, reject) => { source.onload = resolve; source.onerror = reject; });
    source.src = value;
    await loaded;
    const canvas = document.createElement('canvas');
    canvas.width = 480; canvas.height = 320;
    const context = canvas.getContext('2d');
    context.fillStyle = '#eae7df'; context.fillRect(0, 0, 480, 320);
    const ratio = Math.min(480 / source.naturalWidth, 320 / source.naturalHeight);
    const width = source.naturalWidth * ratio, height = source.naturalHeight * ratio;
    context.drawImage(source, (480 - width) / 2, (320 - height) / 2, width, height);
    return canvas.toDataURL('image/jpeg', .78);
  } catch { return ''; }
}

export async function listProjects() {
  const db = await database();
  const tx = db.transaction('summaries', 'readonly');
  const values = await requestValue(tx.objectStore('summaries').getAll());
  return values.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

export async function getProject(id) {
  if (typeof id !== 'string' || id.length > 150) throw new Error('Choose a valid saved project.');
  const db = await database();
  const tx = db.transaction('projects', 'readonly');
  const project = await requestValue(tx.objectStore('projects').get(id));
  if (!project) throw new Error('This project is no longer in this browser. It may have been removed in another tab.');
  return project;
}

export async function saveProject({ id, name, scene, thumbnail, meta } = {}) {
  validateScene(scene);
  const safeId = typeof id === 'string' && /^[a-zA-Z0-9_-]{1,150}$/.test(id) ? id : crypto.randomUUID();
  const cleanMeta = safeMeta(meta);
  const preview = await compactThumbnail(thumbnail);
  const db = await database();
  const old = await requestValue(db.transaction('projects', 'readonly').objectStore('projects').get(safeId));
  const now = new Date().toISOString();
  const project = { format: PROJECT_FORMAT, version: PROJECT_VERSION, id: safeId, name: safeName(name), createdAt: old?.createdAt || now, updatedAt: now, scene, thumbnail: preview || old?.thumbnail || '', meta: cleanMeta };
  const summary = { id: project.id, name: project.name, createdAt: project.createdAt, updatedAt: project.updatedAt, thumbnail: project.thumbnail, meta: cleanMeta };
  const tx = db.transaction(['projects', 'summaries'], 'readwrite');
  const done = transactionDone(tx);
  tx.objectStore('projects').put(project);
  tx.objectStore('summaries').put(summary);
  await done;
  return project;
}

export async function deleteProject(id) {
  if (typeof id !== 'string' || id.length > 150) throw new Error('Choose a valid saved project.');
  const db = await database();
  const tx = db.transaction(['projects', 'summaries'], 'readwrite');
  const done = transactionDone(tx);
  tx.objectStore('projects').delete(id);
  tx.objectStore('summaries').delete(id);
  await done;
}

export async function duplicateProject(id) {
  const source = await getProject(id);
  return saveProject({ name: `${source.name} — copy`, scene: source.scene, thumbnail: source.thumbnail, meta: source.meta });
}

export function downloadProject(project) {
  validateScene(project?.scene);
  const document = { format: PROJECT_FORMAT, version: PROJECT_VERSION, name: safeName(project.name), createdAt: project.createdAt || new Date().toISOString(), updatedAt: new Date().toISOString(), scene: project.scene, meta: safeMeta(project.meta) };
  const blob = new Blob([JSON.stringify(document)], { type: 'application/json' });
  if (blob.size > MAX_PROJECT_BYTES) throw new Error('This project is too large to export. Use a smaller source model.');
  const filename = `${document.name.replace(/[^a-z0-9_-]+/gi, '-').toLowerCase() || 'studio-mint'}.mint.json`;
  const url = URL.createObjectURL(blob);
  const link = globalThis.document.createElement('a');
  link.href = url; link.download = filename; link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return { filename, bytes: blob.size };
}

export async function parseProject(file) {
  if (!file || typeof file.text !== 'function') throw new Error('Choose a Studio Mint project file.');
  if (file.size > MAX_PROJECT_BYTES) throw new Error('This project file is over 120 MB. Choose a smaller project.');
  let project;
  try { project = JSON.parse(await file.text()); }
  catch { throw new Error('This file is not valid JSON. Choose a downloaded .mint.json project.'); }
  if (project?.format !== PROJECT_FORMAT || project.version !== PROJECT_VERSION) throw new Error('Choose a Studio Mint version 2 .mint.json project file.');
  validateScene(project.scene);
  return { format: PROJECT_FORMAT, version: PROJECT_VERSION, name: safeName(project.name), createdAt: typeof project.createdAt === 'string' ? project.createdAt : new Date().toISOString(), updatedAt: new Date().toISOString(), scene: project.scene, meta: safeMeta(project.meta) };
}
