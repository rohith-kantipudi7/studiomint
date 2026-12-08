/** Authenticated service adapter. Portable project files remain compatible with v2. */
export function createTeamProjectRepository({ fetchImpl = globalThis.fetch, onSessionExpired } = {}) {
  const seenRevisions = new Map();
  const checkId = id => {
    if (typeof id !== 'string' || !/^[a-zA-Z0-9_-]{1,150}$/.test(id)) throw new Error('Choose a valid team project.');
    return encodeURIComponent(id);
  };

  async function request(path, options = {}) {
    const response = await fetchImpl(path, {
      credentials: 'same-origin', cache: 'no-store',
      ...options,
      headers: { Accept: 'application/json', ...(options.body ? { 'Content-Type': 'application/json' } : {}), ...options.headers },
    });
    let data;
    try { data = response.status === 204 ? null : await response.json(); }
    catch { throw new Error('The workspace service returned an unreadable response. Your open design has not been replaced.'); }
    if (!response.ok) {
      const error = new Error(response.status === 409
        ? 'Another team member saved a newer version. Download your open design as a project backup, then reopen the team version to reconcile the changes.'
        : response.status === 401
          ? 'Your session has expired. Sign in again, then retry saving. You can download your open project as a backup.'
          : data?.error || `Workspace request failed (${response.status}).`);
      error.status = response.status; error.code = data?.code;
      if (response.status === 401) onSessionExpired?.();
      throw error;
    }
    return data;
  }

  function remember(project) {
    if (project?.id && Number.isInteger(project.revision)) seenRevisions.set(project.id, project.revision);
    return project;
  }

  async function listProjects() {
    const data = await request('/api/projects');
    const projects = Array.isArray(data) ? data : data?.projects;
    if (!Array.isArray(projects)) throw new Error('The team project list could not be read.');
    projects.forEach(remember);
    return projects;
  }

  async function getProject(id) {
    const data = await request(`/api/projects/${checkId(id)}`);
    return remember(data?.project || data);
  }

  async function saveProject(document = {}) {
    const { id, name, scene, thumbnail, meta, revision } = document;
    if (id && (!Number.isInteger(revision) || revision < 1)) {
      throw new Error('Reopen this team project before saving so its revision can be checked. Download your open design as a backup first.');
    }
    const data = await request(id ? `/api/projects/${checkId(id)}` : '/api/projects', {
      method: id ? 'PUT' : 'POST',
      body: JSON.stringify({ name, scene, thumbnail, meta, ...(id ? { revision } : {}) }),
    });
    return remember(data?.project || data);
  }

  async function deleteProject(id) {
    const revision = seenRevisions.get(id);
    if (!Number.isInteger(revision)) throw new Error('Refresh the project list before deleting this project.');
    await request(`/api/projects/${checkId(id)}`, { method: 'DELETE', headers: { 'If-Match': String(revision) } });
    seenRevisions.delete(id);
  }

  async function duplicateProject(id) {
    const source = await getProject(id);
    return saveProject({ name: `${source.name} — copy`, scene: source.scene, thumbnail: source.thumbnail, meta: source.meta });
  }

  return { mode: 'team', listProjects, getProject, saveProject, deleteProject, duplicateProject, request };
}
