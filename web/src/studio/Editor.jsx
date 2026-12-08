import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { AnimatePresence, motion } from 'motion/react';
import { ArrowLeft, Box, Download, FileJson, FileSpreadsheet, Footprints, ImageDown, LayoutGrid, Redo2, Save, Trash2, Undo2, Upload, Ellipsis } from 'lucide-react';
import LeftPanel from './LeftPanel.jsx';
import Inspector from './Inspector.jsx';
import Viewport from './Viewport.jsx';
import { useEditor } from './store.js';
import { downloadSchedule } from '../lib/catalog.js';
import { migrateDoc, toProjectFile } from '../lib/doc.js';
import { download, slug } from '../lib/api.js';
import { dist } from '../lib/plan.js';
import '../styles/studio.css';

const VIEWS = [
  { id: '3d', label: '3D', icon: Box },
  { id: 'plan', label: 'Plan', icon: LayoutGrid },
  { id: 'walk', label: 'Walk', icon: Footprints },
];
const typing = target => target instanceof HTMLElement && (target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName));

function useShortcuts(onSave) {
  useEffect(() => {
    const handler = event => {
      const s = useEditor.getState(), mod = event.ctrlKey || event.metaKey, key = event.key.toLowerCase();
      if (mod && key === 's') { event.preventDefault(); onSave?.(); return; }
      if (typing(event.target) || document.querySelector('[role="dialog"]')) return;
      if (mod && key === 'z') { event.preventDefault(); if (event.shiftKey) s.redo(); else s.undo(); return; }
      if (mod && key === 'y') { event.preventDefault(); s.redo(); return; }
      if (mod && key === 'd') { event.preventDefault(); s.duplicateSelected(); return; }
      if (s.view === 'walk' && ['w', 'a', 's', 'd', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'].includes(key)) return;
      if (key === 'delete' || key === 'backspace') { if (s.selection) { event.preventDefault(); s.removeSelected(); } return; }
      if (key === 'escape') { if (s.tool !== 'select') s.setTool('select'); else s.select(null); return; }
      if (key === 'r' && !mod) { s.rotateSelected(event.shiftKey ? -15 : 15); return; }
      if (['1', '2', '3'].includes(key) && !mod) { s.setView(VIEWS[Number(key) - 1].id); return; }
      const step = event.shiftKey ? .5 : .05;
      const nudge = { arrowleft: [-step, 0], arrowright: [step, 0], arrowup: [0, -step], arrowdown: [0, step] }[key];
      if (nudge && ['item', 'wall'].includes(s.selection?.kind)) { event.preventDefault(); s.nudgeSelected(...nudge); }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [onSave]);
}

function Menu({ onImport, onDiscard }) {
  const [open, setOpen] = useState(false);
  const file = useRef(null);
  const ref = useRef(null);
  useEffect(() => {
    if (!open) return undefined;
    const close = event => { if (!ref.current?.contains(event.target)) setOpen(false); };
    window.addEventListener('pointerdown', close);
    return () => window.removeEventListener('pointerdown', close);
  }, [open]);
  const run = action => () => { setOpen(false); action(); };
  const { doc, api } = useEditor.getState();
  return (
    <div className="menu" ref={ref}>
      <button className="icon-btn" aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen(!open)} aria-label="Export and import"><Ellipsis /></button>
      <AnimatePresence>
        {open && (
          <motion.div className="menu-list" role="menu" initial={{ opacity: 0, y: -6, scale: .98 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: -6 }} transition={{ duration: .18 }}>
            <button role="menuitem" onClick={run(() => download(`${slug(doc.name)}.png`, api.capture()))}><ImageDown /> Save this view as an image</button>
            <button role="menuitem" onClick={run(() => download(`${slug(doc.name)}.mint.json`, JSON.stringify(toProjectFile(doc, api.thumbnail?.())), 'application/json'))}><FileJson /> Download project backup</button>
            <button role="menuitem" onClick={run(() => downloadSchedule(doc.items.filter(item => !item.hidden), doc.name))}><FileSpreadsheet /> Furniture & fittings schedule (CSV)</button>
            <button role="menuitem" onClick={run(() => file.current.click())}><Upload /> Open a project file…</button>
            {onDiscard && <button role="menuitem" className="is-danger" onClick={run(onDiscard)}><Trash2 /> Discard this design</button>}
          </motion.div>
        )}
      </AnimatePresence>
      <input ref={file} type="file" accept=".json,.mint.json,application/json" hidden onChange={async event => {
        const chosen = event.target.files?.[0]; event.target.value = '';
        if (!chosen) return;
        try {
          if (chosen.size > 120 * 1024 * 1024) throw new Error('This file is too large.');
          onImport(migrateDoc(JSON.parse(await chosen.text())));
        } catch (error) { useEditor.getState().notify(error.message || 'This file could not be opened.', 'error'); }
      }} />
    </div>
  );
}

function Notice() {
  const notice = useEditor(state => state.notice);
  const [visible, setVisible] = useState(null);
  useEffect(() => {
    if (!notice) return undefined;
    setVisible(notice);
    const timer = setTimeout(() => setVisible(null), 4200);
    return () => clearTimeout(timer);
  }, [notice]);
  return (
    <div className="notice-region" role="status" aria-live="polite">
      <AnimatePresence>{visible && <motion.p key={visible.at} className={`notice is-${visible.tone}`} initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 8 }}>{visible.message}</motion.p>}</AnimatePresence>
    </div>
  );
}

export default function Editor({ mode, backTo, saveState, onSave, onImport, onTemplate, onDiscard, banner, badge, projects }) {
  const doc = useEditor(state => state.doc);
  const view = useEditor(state => state.view);
  const canUndo = useEditor(state => state.past.length > 0);
  const canRedo = useEditor(state => state.future.length > 0);
  const { undo, redo, setView, rename } = useEditor.getState();
  useShortcuts(onSave);
  useEffect(() => { document.title = `${doc.name} — Studio Mint design studio`; }, [doc.name]);
  const [calibration, setCalibration] = useState(null);
  const area = doc.rooms.reduce((sum, room) => sum + room.area, 0);
  const applyCalibration = event => {
    event.preventDefault();
    const real = Number(new FormData(event.currentTarget).get('distance'));
    const { doc: current, updateUnderlay, setTool, notify } = useEditor.getState();
    const [p, q] = calibration, measured = dist(p, q);
    setCalibration(null); setTool('select');
    if (!current.underlay || !(real > 0) || measured < .01) return;
    const k = real / measured;
    updateUnderlay({ width: current.underlay.width * k, x: p[0] + (current.underlay.x - p[0]) * k, z: p[1] + (current.underlay.z - p[1]) * k });
    notify('Plan scaled. Trace its walls with the Wall tool, or try Trace walls.');
  };

  return (
    <div className="editor">
      <header className="topbar">
        <Link className="icon-btn" to={backTo} aria-label="Leave the design studio"><ArrowLeft /></Link>
        <span className="topbar-brand">studio mint<span>.</span></span>
        {projects}
        <input className="project-name" value={doc.name} onChange={event => rename(event.target.value)} aria-label="Project name" maxLength={80} />
        {(badge || mode !== 'guest') && <span className={`mode-badge is-${mode}`}>{badge || 'Team project'}</span>}
        <div className="topbar-group">
          <button className="icon-btn" onClick={undo} disabled={!canUndo} aria-label="Undo" title="Undo (Ctrl+Z)"><Undo2 /></button>
          <button className="icon-btn" onClick={redo} disabled={!canRedo} aria-label="Redo" title="Redo (Ctrl+Shift+Z)"><Redo2 /></button>
        </div>
        <div className="view-switch" role="radiogroup" aria-label="View">
          {VIEWS.map(({ id, label, icon: Icon }, index) => (
            <button key={id} role="radio" aria-checked={view === id} className={view === id ? 'is-on' : ''} onClick={() => setView(id)} title={`${label} (${index + 1})`}>
              <Icon aria-hidden="true" />{label}
              {view === id && <motion.span layoutId="view-pill" className="view-pill" />}
            </button>
          ))}
        </div>
        <span className={`save-state is-${saveState.tone}`}>{saveState.label}</span>
        <button className="btn small" onClick={onSave}>{mode === 'guest' ? <Download /> : <Save />}{mode === 'guest' ? 'Save' : 'Save to studio'}</button>
        <Menu onImport={onImport} onDiscard={onDiscard} />
      </header>
      {banner}
      <div className="editor-body">
        <LeftPanel onTemplate={onTemplate} />
        <Viewport onCalibrate={setCalibration} />
        <Inspector />
      </div>
      {calibration && (
        <div className="calibrate-dialog" role="dialog" aria-label="Set the plan scale">
          <form onSubmit={applyCalibration}>
            <p className="eyebrow">Set the scale</p>
            <label className="field"><span>Real distance between the two points</span>
              <span className="field-input"><input name="distance" type="number" step=".01" min=".1" autoFocus required defaultValue={dist(...calibration).toFixed(2)} /><i>m</i></span>
            </label>
            <div className="opening-actions"><button className="btn small" type="submit">Apply</button><button className="btn ghost small" type="button" onClick={() => setCalibration(null)}>Cancel</button></div>
          </form>
        </div>
      )}
      <footer className="statusbar">
        <span>{doc.rooms.length} rooms · {area.toFixed(1)} m²</span>
        <span>{doc.walls.length} walls · {doc.openings.length} openings</span>
        <span>{doc.items.length} pieces</span>
        <span className="statusbar-keys">R rotate · Del remove · Ctrl+D duplicate · Arrows nudge · 1 2 3 views · Esc cancel</span>
      </footer>
      <Notice />
    </div>
  );
}
