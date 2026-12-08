import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { AnimatePresence, motion } from 'motion/react';
import { ArrowLeft, ChevronDown, Plus, Trash2 } from 'lucide-react';
import Editor from './Editor.jsx';
import { useEditor } from './store.js';
import { deleteLocal, getLocal, listLocal, putLocal } from './localProjects.js';
import { createDoc, migrateDoc, newId } from '../lib/doc.js';
import { ROOM_TEMPLATES } from '../lib/catalog.js';
import ErrorBoundary, { supportsWebGL } from '../site/ErrorBoundary.jsx';
import { track } from '../lib/analytics.js';
import '../styles/studio.css';

const when = iso => new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }).format(new Date(iso));

/** Switch between the designs kept in this browser, or start a new one. */
function DesignSwitcher({ currentId, onDiscard }) {
  const [open, setOpen] = useState(false);
  const [designs, setDesigns] = useState([]);
  const ref = useRef(null);
  useEffect(() => {
    if (!open) return undefined;
    listLocal().then(setDesigns).catch(() => setDesigns([]));
    const close = event => { if (!ref.current?.contains(event.target)) setOpen(false); };
    window.addEventListener('pointerdown', close);
    return () => window.removeEventListener('pointerdown', close);
  }, [open]);
  return (
    <div className="menu" ref={ref}>
      <button className="switcher" aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen(!open)}>Designs <ChevronDown aria-hidden="true" /></button>
      <AnimatePresence>
        {open && (
          <motion.div className="menu-list switcher-list" role="menu" initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }} transition={{ duration: .18 }}>
            <p className="menu-label">Your designs</p>
            {designs.map(design => (
              <div key={design.id} className={`switcher-row${design.id === currentId ? ' is-on' : ''}`}>
                <Link role="menuitem" to={`/studio?project=${design.id}`} onClick={() => setOpen(false)}>
                  {design.thumbnail ? <img src={design.thumbnail} alt="" /> : <span className="start-thumb" />}
                  <span><b>{design.name}</b><small>{when(design.updatedAt)}</small></span>
                </Link>
                {design.id !== currentId && <button className="icon-btn small" aria-label={`Delete ${design.name}`} onClick={async () => { if (confirm(`Delete “${design.name}”?`)) { await deleteLocal(design.id); setDesigns(list => list.filter(entry => entry.id !== design.id)); } }}><Trash2 /></button>}
              </div>
            ))}
            <p className="menu-label">Start something new</p>
            <div className="switcher-templates">
              {ROOM_TEMPLATES.map(template => <Link key={template.id} role="menuitem" to={`/studio?template=${template.id}`} onClick={() => setOpen(false)}><Plus aria-hidden="true" />{template.shortName}</Link>)}
            </div>
            <button className="switcher-discard" role="menuitem" onClick={() => { setOpen(false); onDiscard(); }}><Trash2 aria-hidden="true" /> Discard this design</button>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

/** A small first step: continue a design or pick a starting point. */
function Chooser({ recent }) {
  return (
    <div className="chooser">
      <motion.div className="chooser-card" initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: .45, ease: [.16, 1, .3, 1] }}>
        <header className="chooser-head">
          <Link className="icon-btn" to="/" aria-label="Back to Studio Mint"><ArrowLeft /></Link>
          <div><h1>Start a design</h1><p>Pick a starting point — everything stays editable.</p></div>
        </header>
        {recent.length > 0 && (
          <section>
            <p className="menu-label">Continue</p>
            <div className="chooser-recent">
              {recent.slice(0, 4).map(design => (
                <Link key={design.id} to={`/studio?project=${design.id}`}>
                  {design.thumbnail ? <img src={design.thumbnail} alt="" /> : <span className="start-thumb" />}
                  <span><b>{design.name}</b><small>{when(design.updatedAt)}</small></span>
                </Link>
              ))}
            </div>
          </section>
        )}
        <section>
          <p className="menu-label">New design</p>
          <div className="chooser-templates">
            {ROOM_TEMPLATES.map(template => (
              <Link key={template.id} to={`/studio?template=${template.id}`}>
                <img src={template.image} alt="" loading="lazy" />
                <b>{template.shortName}</b>
                <small>{template.width} × {template.depth} m</small>
              </Link>
            ))}
          </div>
        </section>
      </motion.div>
    </div>
  );
}

export default function StudioRoute() {
  const [params, setParams] = useSearchParams();
  const doc = useEditor(state => state.doc);
  const version = useEditor(state => state.version);
  const [localId, setLocalId] = useState(null);
  const [saveState, setSaveState] = useState({ label: '', tone: 'idle' });
  const [choices, setChoices] = useState(null);
  const [webgl] = useState(supportsWebGL);
  const opened = useRef(null);
  const created = useRef(new Map());
  const location = useLocation();
  const navigate = useNavigate();

  const persist = useCallback(async (id, value, quiet = true) => {
    try {
      const thumbnail = useEditor.getState().api.thumbnail?.();
      await putLocal({ id, name: value.name, doc: value, thumbnail });
      setSaveState({ label: '', tone: 'saved' });
      if (!quiet) useEditor.getState().notify('Saved.');
    } catch {
      setSaveState({ label: 'Not saved — download a backup', tone: 'error' });
    }
  }, []);

  useEffect(() => {
    const template = params.get('template'), project = params.get('project');
    if (template) {
      // One design per navigation, even if this effect runs twice.
      let entry = created.current.get(location.key);
      if (!entry) {
        entry = { id: newId('room'), doc: createDoc(template) };
        created.current.set(location.key, entry);
        putLocal({ id: entry.id, name: entry.doc.name, doc: entry.doc }).catch(() => {});
        track('design_created', { template });
      }
      opened.current = entry.id; setLocalId(entry.id); useEditor.getState().load(entry.doc);
      setParams({ project: entry.id }, { replace: true });
    } else if (project && project !== opened.current) {
      getLocal(project).then(record => {
        if (!record) { setParams({}, { replace: true }); return; }
        opened.current = project; setLocalId(project); useEditor.getState().load(migrateDoc(record.doc));
        setSaveState({ label: '', tone: 'saved' });
      }).catch(() => setParams({}, { replace: true }));
    } else if (!project) {
      opened.current = null; setLocalId(null); useEditor.getState().load(null);
      listLocal().then(setChoices).catch(() => setChoices([]));
    }
  }, [params, setParams, location.key]);

  useEffect(() => {
    if (!doc || !localId || version === 0) return undefined;
    setSaveState({ label: 'Saving…', tone: 'pending' });
    const timer = setTimeout(() => persist(localId, doc), 900);
    return () => clearTimeout(timer);
  }, [doc, version, localId, persist]);

  useEffect(() => () => { useEditor.getState().load(null); opened.current = null; }, []);
  useEffect(() => { track('studio_open'); }, []);

  const onImport = value => {
    const id = newId('room');
    putLocal({ id, name: value.name, doc: value }).then(() => setParams({ project: id }));
  };
  const onTemplate = id => { if (confirm('Start a new design? This one stays in Designs.')) setParams({ template: id }); };
  const onDiscard = async () => {
    if (!localId || !confirm(`Discard “${useEditor.getState().doc.name}”? This cannot be undone.`)) return;
    await deleteLocal(localId).catch(() => {});
    track('design_discarded');
    opened.current = null; setLocalId(null);
    // Back to wherever the visitor came from; the public site if they arrived directly.
    if (window.history.state?.idx > 0) navigate(-1);
    else navigate('/', { replace: true });
  };

  if (!webgl) return <div className="studio-start"><p className="panel-empty">The design studio needs WebGL 2. Try a current version of Chrome, Edge, Firefox or Safari.</p><Link className="btn" to="/">Back to Studio Mint</Link></div>;
  if (!doc && !params.get('project') && !params.get('template') && choices) return <Chooser recent={choices} />;
  if (!doc) return <div className="route-loading" role="status"><span className="brand-mark" aria-hidden="true" /> Opening the studio…</div>;
  return (
    <ErrorBoundary fallback={<div className="studio-start"><p className="panel-empty">The 3D view stopped unexpectedly. Your design is kept — reload to continue.</p></div>}>
      <Editor mode="guest" backTo="/" saveState={saveState} onSave={() => persist(localId, useEditor.getState().doc, false)} onImport={onImport} onTemplate={onTemplate} onDiscard={onDiscard} projects={<DesignSwitcher currentId={localId} onDiscard={onDiscard} />} />
    </ErrorBoundary>
  );
}
