import { mkdir, readFile, readdir, rename, unlink, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { randomUUID } from 'node:crypto';

export class ServiceError extends Error {
  constructor(status, message, code = 'request_failed') { super(message); this.status = status; this.code = code; }
}

const isRecord = value => value && typeof value === 'object' && !Array.isArray(value);
export const safeUser = user => user ? { id: user.id, name: user.name, email: user.email, role: user.role, disabled: Boolean(user.disabled), createdAt: user.createdAt } : null;
export const safeSummary = project => Object.fromEntries(['id', 'name', 'createdAt', 'updatedAt', 'thumbnail', 'meta', 'revision', 'updatedBy'].map(key => [key, project[key]]));

async function readJson(file, fallback) {
  try { return JSON.parse(await readFile(file, 'utf8')); }
  catch (error) { if (error.code === 'ENOENT' && arguments.length > 1) return fallback; throw error; }
}

async function atomicJson(file, value) {
  const temporary = `${file}.${randomUUID()}.tmp`;
  try { await writeFile(temporary, JSON.stringify(value), { mode: 0o600, flag: 'wx' }); await rename(temporary, file); }
  catch (error) { await unlink(temporary).catch(() => {}); throw error; }
}

export function validateProjectInput(body) {
  if (!isRecord(body) || !isRecord(body.scene)) throw new ServiceError(400, 'Choose a valid Studio Mint scene.', 'invalid_project');
  if (body.format !== undefined && body.format !== 'studio-mint-project') throw new ServiceError(400, 'This is not a Studio Mint project.', 'invalid_project');
  if (body.version !== undefined && body.version !== 2) throw new ServiceError(400, 'Only Studio Mint version 2 projects are supported.', 'invalid_project');
  const meta = isRecord(body.meta) ? body.meta : {};
  if (Buffer.byteLength(JSON.stringify(meta)) > 1_000_000) throw new ServiceError(413, 'Project metadata is too large.', 'project_too_large');
  const thumbnail = typeof body.thumbnail === 'string' && /^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/=\r\n]+$/i.test(body.thumbnail) ? body.thumbnail : '';
  if (thumbnail.length > 5_000_000) throw new ServiceError(413, 'Use a smaller project thumbnail.', 'project_too_large');
  return { name: typeof body.name === 'string' && body.name.trim() ? body.name.trim().slice(0, 80) : 'Untitled space', scene: body.scene, meta, thumbnail };
}

/** One writer process. Immutable scene snapshots are published by an atomic manifest replacement. */
export async function createStore(dataDir, { maxRevisions = 3 } = {}) {
  const root = path.resolve(dataDir), projectRoot = path.join(root, 'projects'), authFile = path.join(root, 'auth.json');
  await mkdir(projectRoot, { recursive: true, mode: 0o700 });
  const auth = await readJson(authFile, { version: 1, users: [], sessions: [], invites: [] });
  if (auth.version !== 1 || !Array.isArray(auth.users) || !Array.isArray(auth.sessions) || !Array.isArray(auth.invites)) throw new Error('Workspace authentication storage is invalid. Restore its backup before starting.');
  let queue = Promise.resolve();
  const exclusive = operation => {
    const task = queue.then(operation); queue = task.catch(() => {}); return task;
  };
  const authChange = operation => exclusive(async () => {
    const original = structuredClone(auth);
    try { const value = await operation(auth); await atomicJson(authFile, auth); return value; }
    catch (error) { Object.assign(auth, original); throw error; }
  });
  const directory = id => {
    if (typeof id !== 'string' || !/^[a-zA-Z0-9_-]{1,100}$/.test(id)) throw new ServiceError(400, 'Choose a valid project.', 'invalid_project_id');
    return path.join(projectRoot, id);
  };
  const manifest = async id => {
    const value = await readJson(path.join(directory(id), 'current.json'), null);
    if (!value || value.deletedAt) throw new ServiceError(404, 'This team project could not be found.', 'project_not_found');
    return value;
  };
  const currentProject = async id => {
    const entry = await manifest(id);
    const filename = `revision-${entry.revision}.json`;
    return readJson(path.join(directory(id), filename));
  };
  async function publish(id, project) {
    const projectDir = directory(id); await mkdir(projectDir, { recursive: true, mode: 0o700 });
    await atomicJson(path.join(projectDir, `revision-${project.revision}.json`), project);
    await atomicJson(path.join(projectDir, 'current.json'), { ...safeSummary(project), version: 1 });
    // Only old revisions inside this validated project's directory can be removed.
    const oldest = project.revision - Math.max(1, maxRevisions) + 1;
    for (const entry of await readdir(projectDir)) {
      const match = /^revision-(\d+)\.json$/.exec(entry);
      if (match && Number(match[1]) < oldest) await unlink(path.join(projectDir, entry)).catch(() => {});
    }
  }
  return {
    auth, authChange, exclusive,
    async listProjects() {
      const directories = await readdir(projectRoot, { withFileTypes: true }), result = [];
      for (const entry of directories) {
        if (!entry.isDirectory() || !/^[a-zA-Z0-9_-]{1,100}$/.test(entry.name)) continue;
        const value = await readJson(path.join(projectRoot, entry.name, 'current.json'), null);
        if (value && !value.deletedAt) result.push(safeSummary(value));
      }
      return result.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    },
    getProject: currentProject,
    createProject(input, actor) { return exclusive(async () => {
      const clean = validateProjectInput(input), timestamp = new Date().toISOString();
      const project = { format: 'studio-mint-project', version: 2, id: randomUUID(), ...clean, createdAt: timestamp, updatedAt: timestamp, revision: 1, updatedBy: { id: actor.id, name: actor.name } };
      await publish(project.id, project); return project;
    }); },
    updateProject(id, input, actor) { return exclusive(async () => {
      const entry = await manifest(id);
      if (!Number.isInteger(input?.revision)) throw new ServiceError(428, 'Reload the current project revision before saving.', 'revision_required');
      if (input.revision !== entry.revision) throw new ServiceError(409, 'Another team member saved this project. Your scene is still open; download a backup, then reload or save it as a new project.', 'revision_conflict');
      const previous = await currentProject(id), clean = validateProjectInput(input);
      const project = { ...previous, ...clean, thumbnail: clean.thumbnail || previous.thumbnail, updatedAt: new Date().toISOString(), revision: entry.revision + 1, updatedBy: { id: actor.id, name: actor.name } };
      await publish(id, project); return project;
    }); },
    deleteProject(id, revision) { return exclusive(async () => {
      const entry = await manifest(id);
      if (!Number.isInteger(revision)) throw new ServiceError(428, 'Provide the current project revision before deleting.', 'revision_required');
      if (revision !== entry.revision) throw new ServiceError(409, 'This project changed. Refresh the project list before deleting it.', 'revision_conflict');
      await atomicJson(path.join(directory(id), 'current.json'), { ...entry, deletedAt: new Date().toISOString() });
    }); },
  };
}
