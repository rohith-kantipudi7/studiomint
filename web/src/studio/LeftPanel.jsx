import { useMemo, useRef, useState } from 'react';
import { BrickWall, DoorOpen, Eye, EyeOff, FileUp, Frame, LayoutPanelTop, MousePointer2, PanelTop, Paintbrush, Plus, Ruler, ScanLine, Search, Sofa, Square, SunMedium, Trash2, Wand2, Columns2, ArrowLeftRight } from 'lucide-react';
import { CATEGORIES, FURNITURE_CATALOG, ROOM_TEMPLATES } from '../lib/catalog.js';
import { FABRIC_FINISHES, FLOOR_FINISHES, WALL_FINISHES } from '../three/surfaces.js';
import { LIGHTING_MODES } from '../three/Lighting.jsx';
import { useEditor } from './store.js';
import { useThumbnail } from './thumbnails.js';
import { detectWalls, importPlan, parseDxf, pixelToPlan } from './importers.js';
import { clampOpeningOnWall } from '../lib/plan.js';
import { newId } from '../lib/doc.js';
import { track } from '../lib/analytics.js';
import { assetUrl } from '../lib/assets.js';
import { STATIC_HOST } from '../lib/hosting.js';

const TABS = [
  { id: 'build', label: 'Build', icon: BrickWall },
  { id: 'furnish', label: 'Furnish', icon: Sofa },
  { id: 'finishes', label: 'Finishes', icon: Paintbrush },
  { id: 'light', label: 'Light', icon: SunMedium },
];
const TOOLS = [
  { id: 'select', label: 'Select', icon: MousePointer2 },
  { id: 'wall', label: 'Wall', icon: BrickWall },
  { id: 'room', label: 'Room', icon: Square },
  { id: 'door', label: 'Door', icon: DoorOpen },
  { id: 'double', label: 'Double door', icon: Columns2 },
  { id: 'slider', label: 'Sliding door', icon: ArrowLeftRight },
  { id: 'opening', label: 'Passage', icon: Frame },
  { id: 'window', label: 'Window', icon: PanelTop },
];

export function NumberField({ label, value, onChange, min, max, step = .05, unit = 'm', keyName, placeholder }) {
  const [draft, setDraft] = useState(null);
  const commit = raw => {
    setDraft(null);
    if (raw === '' && placeholder) { onChange(null, keyName); return; }
    const number = Number(raw);
    if (Number.isFinite(number)) onChange(Math.min(max ?? Infinity, Math.max(min ?? -Infinity, number)), keyName);
  };
  const shown = value === null || value === undefined ? '' : Number(Number(value).toFixed(3));
  return (
    <label className="field">
      <span>{label}</span>
      <span className="field-input">
        <input type="number" inputMode="decimal" step={step} min={min} max={max} placeholder={placeholder} value={draft ?? shown} onChange={event => setDraft(event.target.value)} onBlur={event => commit(event.target.value)} onKeyDown={event => { if (event.key === 'Enter') commit(event.currentTarget.value); if (event.key === 'Escape') setDraft(null); }} />
        <i>{unit}</i>
      </span>
    </label>
  );
}

export function Swatches({ items, value, onChange, label, allowNone, noneLabel = 'Original' }) {
  return (
    <div className="swatches" role="radiogroup" aria-label={label}>
      {allowNone && <button role="radio" aria-checked={!value} className={`swatch is-none${!value ? ' is-on' : ''}`} onClick={() => onChange(null)} title={noneLabel}><span /></button>}
      {items.map(item => (
        <button key={item.id} role="radio" aria-checked={value === item.id} className={`swatch${value === item.id ? ' is-on' : ''}`} onClick={() => onChange(item.id)} title={item.name}>
          <span style={{ background: item.set && item.set !== 'plaster' ? `url(${assetUrl(`textures/${item.set}-color.jpg`)}) center / 220%, ${item.color}` : item.color, backgroundBlendMode: 'multiply' }} />
        </button>
      ))}
    </div>
  );
}

export function Segmented({ options, value, onChange, label }) {
  return (
    <div className="segmented" role="radiogroup" aria-label={label}>
      {options.map(([id, name]) => <button key={String(id)} role="radio" aria-checked={value === id} className={value === id ? 'is-on' : ''} onClick={() => onChange(id)}>{name}</button>)}
    </div>
  );
}

function CatalogCard({ item, onAdd }) {
  const src = useThumbnail(item.type);
  return (
    <button className="catalog-card" draggable onDragStart={event => { event.dataTransfer.setData('application/x-mint-furniture', item.type); event.dataTransfer.effectAllowed = 'copy'; }} onClick={() => onAdd(item.type)} title={item.description}>
      {src ? <img src={src} alt="" loading="lazy" /> : <span className="catalog-placeholder" />}
      <span className="catalog-name">{item.name}</span>
      <span className="catalog-meta">{item.width.toFixed(2)} × {item.depth.toFixed(2)} × {item.height.toFixed(2)} m</span>
      <Plus className="catalog-add" aria-hidden="true" />
    </button>
  );
}

function Furnish() {
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('All');
  const addItem = useEditor(state => state.addItem);
  const list = useMemo(() => FURNITURE_CATALOG.filter(item => (category === 'All' || item.category === category) && `${item.name} ${item.category} ${item.description}`.toLowerCase().includes(query.trim().toLowerCase())), [query, category]);
  return (
    <div className="panel-body">
      <label className="search"><Search aria-hidden="true" /><input type="search" placeholder="Wardrobe, kitchen, curtains…" value={query} onChange={event => setQuery(event.target.value)} aria-label="Search the interior library" /></label>
      <div className="chips">{['All', ...CATEGORIES].map(name => <button key={name} className={name === category ? 'is-on' : ''} onClick={() => setCategory(name)}>{name}</button>)}</div>
      <p className="panel-tip">Click to place it where a designer would, or drag it into a room. Cabinets, wardrobes and kitchens are built to the exact size you set.</p>
      <div className="catalog">
        {list.map(item => <CatalogCard key={item.id} item={item} onAdd={addItem} />)}
        {!list.length && <p className="panel-empty">Nothing matches yet. Try another word.</p>}
      </div>
    </div>
  );
}

function PlanImport() {
  const underlay = useEditor(state => state.doc.underlay);
  const { setUnderlay, updateUnderlay, setTool, notify, addWalls } = useEditor.getState();
  const [busy, setBusy] = useState(false);
  const planFile = useRef(null), dxfFile = useRef(null);
  const run = async task => { setBusy(true); try { await task(); } catch (error) { notify(error.message || 'That did not work.', 'error'); } finally { setBusy(false); } };
  const trace = () => run(async () => {
    const result = await detectWalls(underlay);
    if (!result.segments?.length) { notify('No clear walls were found. Trace them with the Wall tool instead.', 'error'); return; }
    const metres = underlay.width / result.width;
    const segments = result.segments.map(([x1, y1, x2, y2, px]) => [pixelToPlan(underlay, [x1, y1], [result.width, result.height]), pixelToPlan(underlay, [x2, y2], [result.width, result.height]), Math.min(.4, Math.max(.08, Math.round(px * metres * 100) / 100))]);
    addWalls(segments.map(([a, b, thickness]) => [a.map(v => Math.round(v * 100) / 100), b.map(v => Math.round(v * 100) / 100), thickness]));
    const state = useEditor.getState();
    const doors = (result.doors || []).flatMap(([x, y, gap]) => {
      const hit = state.wallAt(pixelToPlan(underlay, [x, y], [result.width, result.height]), .35);
      if (!hit) return [];
      const wall = hit.wall;
      return [clampOpeningOnWall({ id: newId('opening'), kind: 'door', wallId: wall.id, t: hit.t, width: Math.min(1.6, Math.max(.7, gap * metres)), height: 2.1, sill: 0, swing: 'left', flip: false }, wall, state.doc.level.height)];
    });
    if (doors.length) state.apply({ ...state.doc, openings: [...state.doc.openings, ...doors] });
    track('walls_traced', { walls: segments.length });
    notify(`Traced ${segments.length} walls${doors.length ? ` and ${doors.length} doorways` : ''}. Check them against the plan, then add windows.`);
  });
  return (
    <>
      <h3 className="panel-title">Your plan</h3>
      <p className="panel-tip">Bring in a floor plan (image or PDF) to trace over, or a DXF drawing to turn its lines into walls.</p>
      <div className="opening-actions">
        <button className="btn ghost small" disabled={busy} onClick={() => planFile.current.click()}><FileUp aria-hidden="true" /> Plan image / PDF</button>
        <button className="btn ghost small" disabled={busy} onClick={() => dxfFile.current.click()}><LayoutPanelTop aria-hidden="true" /> DXF drawing</button>
      </div>
      <input ref={planFile} type="file" hidden accept="image/png,image/jpeg,image/webp,application/pdf,.pdf" onChange={event => {
        const file = event.target.files?.[0]; event.target.value = '';
        if (file) run(async () => { setUnderlay(await importPlan(file)); setTool('calibrate'); track('plan_imported', { kind: /pdf$/i.test(file.name) ? 'pdf' : 'image' }); notify('Plan imported. Click two points whose real distance you know to set its scale.'); });
      }} />
      <input ref={dxfFile} type="file" hidden accept=".dxf" onChange={event => {
        const file = event.target.files?.[0]; event.target.value = '';
        if (file) run(async () => {
          if (file.size > 25 * 1024 * 1024) throw new Error('Choose a DXF smaller than 25 MB.');
          const { segments, layers } = parseDxf(await file.text());
          if (!segments.length) throw new Error('No lines were found in this DXF. Export it as ASCII DXF with lines or polylines.');
          const walled = layers.find(name => /wall/i.test(name));
          const chosen = walled ? parseDxf(await file.text(), { layer: walled }).segments : segments;
          if (chosen.length > 1500) throw new Error('This drawing has too many lines to convert. Export only the wall layer.');
          addWalls(chosen);
          useEditor.getState().setView('plan');
          notify(`Converted ${chosen.length} lines${walled ? ` from layer “${walled}”` : ''} into walls.`);
        });
      }} />
      {underlay && (
        <div className="underlay-card">
          <div className="underlay-head"><b>{underlay.name}</b>
            <button className="icon-btn small" onClick={() => updateUnderlay({ visible: !underlay.visible })} aria-label={underlay.visible ? 'Hide plan' : 'Show plan'}>{underlay.visible ? <Eye /> : <EyeOff />}</button>
            <button className="icon-btn small" onClick={() => setUnderlay(null)} aria-label="Remove plan"><Trash2 /></button>
          </div>
          <div className="field-grid">
            <NumberField label="Plan width" value={underlay.width} min={.5} max={500} step={.1} onChange={width => updateUnderlay({ width }, 'underlay-w')} />
            <NumberField label="Turn" value={underlay.rotation} min={-180} max={180} step={1} unit="°" onChange={rotation => updateUnderlay({ rotation }, 'underlay-r')} />
          </div>
          <label className="field"><span>Opacity</span><input className="range" type="range" min={.1} max={1} step={.05} value={underlay.opacity} onChange={event => updateUnderlay({ opacity: Number(event.target.value) }, 'underlay-o')} /></label>
          <div className="opening-actions">
            <button className="btn ghost small" onClick={() => setTool('calibrate')}><Ruler aria-hidden="true" /> Set scale</button>
            {!STATIC_HOST && <button className="btn ghost small" disabled={busy} onClick={trace}><ScanLine aria-hidden="true" /> {busy ? 'Tracing…' : 'Trace walls'}</button>}
          </div>
          {STATIC_HOST && <p className="panel-tip">Set your plan's scale, then use the Wall tool to trace its walls.</p>}
        </div>
      )}
    </>
  );
}

function Build({ onTemplate }) {
  const doc = useEditor(state => state.doc);
  const tool = useEditor(state => state.tool);
  const walls = useEditor(state => state.walls);
  const ceilings = useEditor(state => state.ceilings);
  const thickness = useEditor(state => state.wallThickness);
  const selection = useEditor(state => state.selection);
  const { setTool, setWalls, setCeilings, setWallThickness, setLevelHeight, select, furnish } = useEditor.getState();
  return (
    <div className="panel-body">
      <h3 className="panel-title">Draw</h3>
      <div className="tool-grid" role="radiogroup" aria-label="Drawing tools">
        {TOOLS.map(({ id, label, icon: Icon }) => (
          <button key={id} role="radio" aria-checked={tool === id} className={tool === id ? 'is-on' : ''} onClick={() => setTool(id)}><Icon aria-hidden="true" /><span>{label}</span></button>
        ))}
      </div>
      <div className="field-grid">
        <label className="field"><span>New walls</span>
          <Segmented label="Wall thickness" value={thickness} onChange={setWallThickness} options={[[.1, '10 cm'], [.16, '16 cm'], [.23, '23 cm']]} />
        </label>
        <NumberField label="Storey height" value={doc.level.height} min={2.2} max={8} onChange={value => setLevelHeight(value)} />
      </div>
      <h3 className="panel-title">See the home</h3>
      <Segmented label="Walls" value={walls} onChange={setWalls} options={[['auto', 'Cutaway'], ['up', 'Walls up'], ['low', 'Walls down']]} />
      <label className="toggle"><input type="checkbox" checked={ceilings} onChange={event => setCeilings(event.target.checked)} /> Show ceilings from inside</label>
      <PlanImport />
      <h3 className="panel-title">Rooms <small>{doc.rooms.length}</small></h3>
      <ul className="room-list">
        {doc.rooms.map(room => (
          <li key={room.id}>
            <button className={selection?.kind === 'room' && selection.id === room.id ? 'is-on' : ''} onClick={() => select({ kind: 'room', id: room.id })}>
              <span><b>{room.name}</b><small>{room.area.toFixed(1)} m²</small></span>
            </button>
            <button className="icon-btn small" title={`Furnish ${room.name}`} aria-label={`Furnish ${room.name}`} onClick={() => furnish(room.id)}><Wand2 /></button>
          </li>
        ))}
        {!doc.rooms.length && <li className="panel-empty">Draw walls that close a space and it becomes a room.</li>}
      </ul>
      <h3 className="panel-title">Start again from</h3>
      <div className="template-list">
        {ROOM_TEMPLATES.map(template => (
          <button key={template.id} onClick={() => onTemplate(template.id)}>
            <img src={template.image} alt="" loading="lazy" />
            <span><b>{template.shortName}</b><small>{template.width} × {template.depth} m</small></span>
          </button>
        ))}
      </div>
    </div>
  );
}

function Finishes() {
  const doc = useEditor(state => state.doc);
  const selection = useEditor(state => state.selection);
  const room = selection?.kind === 'room' ? doc.rooms.find(entry => entry.id === selection.id) : null;
  const { updateRoom, apply } = useEditor.getState();
  const setAll = patch => apply({ ...doc, rooms: doc.rooms.map(entry => ({ ...entry, ...patch })) });
  const furnishAll = fabric => apply({ ...doc, items: doc.items.map(item => ({ ...item, finish: { ...item.finish, fabric } })) });
  const set = patch => (room ? updateRoom(room.id, patch) : setAll(patch));
  const floor = room?.floor ?? doc.rooms[0]?.floor, walls = room?.walls ?? doc.rooms[0]?.walls;
  return (
    <div className="panel-body">
      <p className="panel-tip">{room ? <>Finishing <b>{room.name}</b>. Select nothing to finish every room at once.</> : 'Finishing every room. Click a floor (or choose a room in Build) to finish just that room.'}</p>
      <h3 className="panel-title">Floor</h3>
      <Swatches label="Floor finish" items={FLOOR_FINISHES} value={floor} onChange={value => set({ floor: value })} />
      <p className="swatch-name">{FLOOR_FINISHES.find(item => item.id === floor)?.name}</p>
      <h3 className="panel-title">Walls</h3>
      <Swatches label="Wall finish" items={WALL_FINISHES} value={walls} onChange={value => set({ walls: value })} />
      <p className="swatch-name">{WALL_FINISHES.find(item => item.id === walls)?.name}</p>
      <p className="panel-tip">For a feature wall, select the wall itself and give one side its own finish.</p>
      <h3 className="panel-title">Upholstery, everywhere</h3>
      <Swatches label="Upholstery for every piece" items={FABRIC_FINISHES} value={null} allowNone onChange={furnishAll} />
    </div>
  );
}

function Light() {
  const lighting = useEditor(state => state.doc.lighting);
  const quality = useEditor(state => state.quality);
  const { setLighting, setQuality } = useEditor.getState();
  return (
    <div className="panel-body">
      <h3 className="panel-title">Mood</h3>
      <div className="light-cards">
        {LIGHTING_MODES.map(mode => (
          <button key={mode.id} className={`light-card is-${mode.id}${lighting === mode.id ? ' is-on' : ''}`} onClick={() => setLighting(mode.id)}><span />{mode.name}</button>
        ))}
      </div>
      <p className="panel-tip">Lamps, pendants, cove strips and downlights glow as the evening draws in. Set each room’s ceiling and lights from its room settings.</p>
      <h3 className="panel-title">Render quality</h3>
      <Segmented label="Render quality" value={quality} onChange={setQuality} options={[['high', 'Realistic'], ['fast', 'Fast']]} />
    </div>
  );
}

export default function LeftPanel({ onTemplate }) {
  const tab = useEditor(state => state.tab);
  const setTab = useEditor(state => state.setTab);
  return (
    <aside className="left-panel" aria-label="Design tools">
      <div className="tabs" role="tablist">
        {TABS.map(({ id, label, icon: Icon }) => (
          <button key={id} role="tab" aria-selected={tab === id} className={tab === id ? 'is-on' : ''} onClick={() => setTab(id)}><Icon aria-hidden="true" /><span>{label}</span></button>
        ))}
      </div>
      {tab === 'build' && <Build onTemplate={onTemplate} />}
      {tab === 'furnish' && <Furnish />}
      {tab === 'finishes' && <Finishes />}
      {tab === 'light' && <Light />}
    </aside>
  );
}
