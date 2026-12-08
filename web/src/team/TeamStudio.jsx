import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import Editor from '../studio/Editor.jsx';
import { useEditor } from '../studio/store.js';
import { api, download, slug } from '../lib/api.js';
import { createDoc, migrateDoc, toProjectFile } from '../lib/doc.js';
import ErrorBoundary from '../site/ErrorBoundary.jsx';

/** The design studio bound to a shared team project, with revision-safe saves. */
export default function TeamStudio({ id }) {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const doc = useEditor(state => state.doc);
  const version = useEditor(state => state.version);
  const [revision, setRevision] = useState(null);
  const [savedVersion, setSavedVersion] = useState(0);
  const [problem, setProblem] = useState(null); // { kind: 'conflict' | 'session' | 'error' | 'missing', message }
  const [busy, setBusy] = useState(false);
  const [workspace, setWorkspace] = useState(null);
  const loadedId = useRef(null);
  const dirty = Boolean(doc) && version !== savedVersion;
  const workspaceId = workspace?.id || params.get('workspace') || 'studio';

  useEffect(() => {
    api('/workspaces').then(list => setWorkspace(current => list.find(entry => entry.id === (current?.id || params.get('workspace') || 'studio')) || list[0])).catch(() => {});
  }, [params]);

  useEffect(() => {
    const key = id === 'new' ? `new:${params.get('template')}` : id;
    if (key === loadedId.current) return;
    loadedId.current = key;
    setProblem(null);
    if (id === 'new') {
      useEditor.getState().load(createDoc(params.get('template') || 'living'));
      setRevision(null); setSavedVersion(-1);
      return;
    }
    useEditor.getState().load(null);
    api(`/projects/${encodeURIComponent(id)}`).then(project => {
      useEditor.getState().load(migrateDoc({ ...project.scene, name: project.name }));
      setRevision(project.revision); setSavedVersion(0);
      setWorkspace(current => (current?.id === project.workspaceId ? current : { id: project.workspaceId, name: current?.name }));
      api('/workspaces').then(list => setWorkspace(list.find(entry => entry.id === project.workspaceId) || null)).catch(() => {});
    }).catch(error => setProblem({ kind: error.status === 401 ? 'session' : 'missing', message: error.message }));
  }, [id, params]);

  useEffect(() => () => { useEditor.getState().load(null); loadedId.current = null; }, []);
  useEffect(() => {
    if (!dirty) return undefined;
    const warn = event => { event.preventDefault(); event.returnValue = ''; };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  const save = useCallback(async (asNew = false) => {
    const state = useEditor.getState();
    if (!state.doc || busy) return;
    setBusy(true);
    const body = toProjectFile(state.doc, state.api.thumbnail?.() || '');
    const current = state.version;
    try {
      if (id === 'new' || asNew) {
        const created = await api('/projects', { method: 'POST', body: { ...body, workspaceId } });
        loadedId.current = created.id;
        setRevision(created.revision); setSavedVersion(current); setProblem(null);
        navigate(`/team/studio/${created.id}`, { replace: true });
      } else {
        const updated = await api(`/projects/${encodeURIComponent(id)}`, { method: 'PUT', body: { ...body, revision } });
        setRevision(updated.revision); setSavedVersion(current); setProblem(null);
      }
      state.notify('Saved to the studio.');
    } catch (error) {
      setProblem({ kind: error.status === 409 ? 'conflict' : error.status === 401 ? 'session' : 'error', message: error.message });
    } finally { setBusy(false); }
  }, [id, revision, busy, navigate, workspaceId]);

  const reload = async () => {
    try {
      const project = await api(`/projects/${encodeURIComponent(id)}`);
      useEditor.getState().load(migrateDoc({ ...project.scene, name: project.name }));
      setRevision(project.revision); setSavedVersion(0); setProblem(null);
    } catch (error) { setProblem({ kind: 'error', message: error.message }); }
  };
  const backup = () => { const { doc: current } = useEditor.getState(); download(`${slug(current.name)}.mint.json`, JSON.stringify(toProjectFile(current)), 'application/json'); };

  if (problem?.kind === 'missing') return <div className="studio-start"><p className="panel-empty">{problem.message}</p><Link className="btn" to="/team">Back to workspaces</Link></div>;
  if (!doc) return <div className="route-loading" role="status"><span className="brand-mark" aria-hidden="true" /> Opening the project…</div>;

  const saveState = busy ? { label: 'Saving…', tone: 'pending' }
    : problem ? { label: problem.kind === 'conflict' ? 'Saved elsewhere' : 'Not saved', tone: 'conflict' }
      : id === 'new' ? { label: 'Not saved yet', tone: 'pending' }
        : dirty ? { label: 'Unsaved changes', tone: 'pending' } : { label: `Revision ${revision}`, tone: 'saved' };

  const banner = problem && (
    <div className="editor-banner" role="alert">
      <span>{problem.message}</span>
      <button className="btn ghost" onClick={backup}>Download a backup</button>
      {problem.kind === 'conflict' && <><button className="btn ghost" onClick={() => save(true)}>Save as a new project</button><button className="btn ghost" onClick={reload}>Load the latest</button></>}
      {problem.kind === 'session' && <a className="btn ghost" href="/team" target="_blank" rel="noopener">Sign in again</a>}
    </div>
  );

  return (
    <ErrorBoundary fallback={<div className="studio-start"><p className="panel-empty">The 3D view stopped unexpectedly. Reload to continue.</p></div>}>
      <Editor
        mode="team"
        badge={workspace?.name ? `Workspace · ${workspace.name}` : 'Team workspace'}
        backTo={`/team?workspace=${encodeURIComponent(workspaceId)}`}
        saveState={saveState}
        onSave={() => save(false)}
        onImport={value => { loadedId.current = 'new:null'; useEditor.getState().load(value); navigate('/team/studio/new', { replace: true }); setSavedVersion(-1); }}
        onTemplate={template => { if (!dirty || confirm('Start a new design? Unsaved changes here will be lost.')) navigate(`/team/studio/new?template=${template}&workspace=${encodeURIComponent(workspaceId)}`); }}
        banner={banner}
      />
    </ErrorBoundary>
  );
}
