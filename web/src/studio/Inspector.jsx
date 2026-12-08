import { Copy, Eye, EyeOff, Lock, LockOpen, RotateCcw, RotateCw, Trash2, MousePointerClick, Scissors, Wand2, Eraser } from 'lucide-react';
import { CATALOG_INDEX, defaultParams, getSchedule } from '../lib/catalog.js';
import { defaultSize } from '../lib/placement.js';
import { ROOM_TYPES, pointInPolygon, wallAxes } from '../lib/plan.js';
import { FINISH_SLOTS, FLOOR_FINISHES, WALL_FINISHES } from '../three/surfaces.js';
import { NumberField, Segmented, Swatches } from './LeftPanel.jsx';
import { selectedItem, selectedOpening, selectedRoomOf, selectedWall, useEditor } from './store.js';

function Params({ item, set }) {
  const schema = CATALOG_INDEX[item.type]?.params || [];
  if (!schema.length) return null;
  const params = { ...defaultParams(item.type), ...item.params };
  const change = (key, value) => set({ params: { ...params, [key]: value } }, `param-${item.id}-${key}`);
  return (
    <>
      <h3 className="panel-title">Configure</h3>
      <div className="param-list">
        {schema.map(param => (
          param.type === 'toggle' ? (
            <label key={param.key} className="toggle"><input type="checkbox" checked={Boolean(params[param.key])} onChange={event => change(param.key, event.target.checked)} /> {param.label}</label>
          ) : param.type === 'select' ? (
            <label key={param.key} className="field"><span>{param.label}</span><Segmented label={param.label} value={params[param.key]} onChange={value => change(param.key, value)} options={param.options} /></label>
          ) : (
            <NumberField key={param.key} label={param.label} value={params[param.key]} min={param.min} max={param.max} step={param.step} unit="" onChange={value => change(param.key, value)} />
          )
        ))}
      </div>
    </>
  );
}

function ItemInspector({ item }) {
  const { updateItem, rotateSelected, duplicateSelected, removeSelected } = useEditor.getState();
  const base = CATALOG_INDEX[item.type];
  const set = (patch, key) => updateItem(item.id, patch, key);
  return (
    <div className="inspector-body">
      <p className="eyebrow">{base.category}</p>
      <h2>{item.name || base.name}</h2>
      <p className="inspector-desc">{base.description}</p>
      <h3 className="panel-title">Position</h3>
      <div className="field-grid">
        <NumberField label="Across" value={item.x} min={-500} max={500} onChange={x => set({ x }, `x-${item.id}`)} />
        <NumberField label="Depth" value={item.z} min={-500} max={500} onChange={z => set({ z }, `z-${item.id}`)} />
        <NumberField label="Lift" value={item.y || 0} min={0} max={8} onChange={y => set({ y }, `y-${item.id}`)} />
        <div className="field"><span>Turn</span>
          <div className="turn">
            <button onClick={() => rotateSelected(-15)} aria-label="Turn left 15°"><RotateCcw /></button>
            <b>{Math.round(item.rotation)}°</b>
            <button onClick={() => rotateSelected(15)} aria-label="Turn right 15°"><RotateCw /></button>
          </div>
        </div>
      </div>
      <input className="range" type="range" min={-180} max={180} step={1} value={item.rotation} onChange={event => set({ rotation: Number(event.target.value) }, `rot-${item.id}`)} aria-label="Rotation" />
      <h3 className="panel-title">Size <button className="text-btn" onClick={() => set({ size: defaultSize(item.type) })}>Reset</button></h3>
      <div className="field-grid is-three">
        <NumberField label="Width" value={item.size.width} min={.1} max={30} onChange={width => set({ size: { ...item.size, width } }, `w-${item.id}`)} />
        <NumberField label="Depth" value={item.size.depth} min={.02} max={30} onChange={depth => set({ size: { ...item.size, depth } }, `d-${item.id}`)} />
        <NumberField label="Height" value={item.size.height} min={.02} max={8} onChange={height => set({ size: { ...item.size, height } }, `h-${item.id}`)} />
      </div>
      {base.kind === 'parametric' && <p className="panel-tip">Built to size: doors, drawers and shelves re-divide instead of stretching.</p>}
      <Params item={item} set={set} />
      {(base.finishes || []).map(slot => (
        <div key={slot}>
          <h3 className="panel-title">{FINISH_SLOTS[slot].label}</h3>
          <Swatches label={FINISH_SLOTS[slot].label} items={FINISH_SLOTS[slot].list} value={item.finish?.[slot]} allowNone onChange={value => set({ finish: { ...item.finish, [slot]: value } })} />
        </div>
      ))}
      <div className="inspector-actions">
        <button onClick={() => set({ locked: !item.locked })} aria-pressed={item.locked}>{item.locked ? <Lock /> : <LockOpen />}{item.locked ? 'Locked' : 'Lock'}</button>
        <button onClick={() => set({ hidden: !item.hidden })} aria-pressed={item.hidden}>{item.hidden ? <EyeOff /> : <Eye />}{item.hidden ? 'Hidden' : 'Hide'}</button>
        <button onClick={duplicateSelected}><Copy />Duplicate</button>
        <button className="is-danger" onClick={removeSelected}><Trash2 />Remove</button>
      </div>
    </div>
  );
}

const OPENING_KINDS = [['door', 'Door'], ['double', 'Double'], ['slider', 'Sliding'], ['opening', 'Passage'], ['window', 'Window']];

function OpeningInspector({ opening }) {
  const { updateOpening, removeSelected, doc } = useEditor.getState();
  const wall = doc.walls.find(entry => entry.id === opening.wallId);
  const length = wall ? wallAxes(wall).length : 1, height = wall?.height || doc.level.height;
  const set = (patch, key) => updateOpening(opening.id, patch, key);
  return (
    <div className="inspector-body">
      <p className="eyebrow">Opening</p>
      <h2>{OPENING_KINDS.find(([id]) => id === opening.kind)?.[1]}{opening.kind === 'window' || opening.kind === 'opening' ? '' : ' door'}</h2>
      <h3 className="panel-title">Type</h3>
      <Segmented label="Opening type" value={opening.kind} onChange={kind => set({ kind })} options={OPENING_KINDS} />
      <h3 className="panel-title">Along the wall · {(opening.t * length - opening.width / 2).toFixed(2)} m from the corner</h3>
      <input className="range" type="range" min={0} max={1} step={.001} value={opening.t} onChange={event => set({ t: Number(event.target.value) }, `t-${opening.id}`)} aria-label="Position along the wall" />
      <div className="field-grid">
        <NumberField label="Width" value={opening.width} min={.4} max={length} onChange={width => set({ width })} />
        <NumberField label="Height" value={opening.height} min={.4} max={height} onChange={value => set({ height: value })} />
        {opening.kind === 'window' && <NumberField label="Sill" value={opening.sill} min={0} max={height} onChange={sill => set({ sill })} />}
      </div>
      {['door', 'double'].includes(opening.kind) && (
        <>
          <h3 className="panel-title">Swing</h3>
          <div className="opening-actions">
            {opening.kind === 'door' && <button className="btn ghost small" onClick={() => set({ swing: opening.swing === 'left' ? 'right' : 'left' })}>Hinge {opening.swing === 'left' ? 'left' : 'right'}</button>}
            <button className="btn ghost small" onClick={() => set({ flip: !opening.flip })}>Opens {opening.flip ? 'out' : 'in'}</button>
          </div>
        </>
      )}
      <div className="inspector-actions"><button className="is-danger" onClick={removeSelected}><Trash2 />Remove</button></div>
    </div>
  );
}

function WallInspector({ wall }) {
  const { updateWall, splitWall, removeSelected, doc } = useEditor.getState();
  const length = wallAxes(wall).length;
  const set = (patch, key) => updateWall(wall.id, patch, key);
  return (
    <div className="inspector-body">
      <p className="eyebrow">Architecture</p>
      <h2>Wall</h2>
      <div className="field-grid is-three">
        <NumberField label="Length" value={length} min={.2} max={100} step={.01} onChange={value => set({ length: value })} />
        <NumberField label="Thickness" value={wall.thickness ?? .16} min={.05} max={1} step={.01} onChange={thickness => set({ thickness })} />
        <NumberField label="Height" value={wall.height} placeholder={String(doc.level.height)} min={1} max={12} onChange={height => set({ height })} />
      </div>
      <p className="panel-tip">In Plan, drag the wall to move it or drag its ends — joined walls follow.</p>
      {['left', 'right'].map(side => (
        <div key={side}>
          <h3 className="panel-title">{side === 'left' ? 'Face one' : 'Face two'}</h3>
          <Swatches label={`Wall face ${side}`} items={WALL_FINISHES} value={wall.finish?.[side]} allowNone noneLabel="Room finish" onChange={value => set({ finish: { ...wall.finish, [side]: value || undefined } })} />
        </div>
      ))}
      <div className="inspector-actions">
        <button onClick={() => splitWall(wall.id)}><Scissors />Split</button>
        <button className="is-danger" onClick={removeSelected}><Trash2 />Remove</button>
      </div>
    </div>
  );
}

const CEILINGS = [['none', 'Open'], ['flat', 'Flat'], ['cove', 'Cove'], ['tray', 'Tray'], ['beams', 'Beams']];

function RoomInspector({ room }) {
  const { updateRoom, furnish, removeSelected, doc } = useEditor.getState();
  const set = (patch, key) => updateRoom(room.id, patch, key);
  const pieces = doc.items.filter(item => !item.hidden && pointInPolygon([item.x, item.z], room.polygon)).length;
  return (
    <div className="inspector-body">
      <p className="eyebrow">Room · {room.area.toFixed(1)} m²</p>
      <label className="field"><span>Name</span><input className="text-input" value={room.name} maxLength={60} onChange={event => set({ name: event.target.value }, `name-${room.id}`)} /></label>
      <h3 className="panel-title">Used as</h3>
      <div className="chips">{ROOM_TYPES.map(type => <button key={type.id} className={room.type === type.id ? 'is-on' : ''} onClick={() => set({ type: type.id, ...(room.name === ROOM_TYPES.find(entry => entry.id === room.type)?.name || /^Room( \d+)?$/.test(room.name) ? { name: type.name } : {}) })}>{type.name}</button>)}</div>
      <div className="opening-actions">
        <button className="btn small" onClick={() => furnish(room.id)}><Wand2 aria-hidden="true" /> Furnish this room</button>
        <button className="btn ghost small" onClick={removeSelected}><Eraser aria-hidden="true" /> Clear furniture</button>
      </div>
      <h3 className="panel-title">Floor</h3>
      <Swatches label="Floor finish" items={FLOOR_FINISHES} value={room.floor} onChange={floor => set({ floor })} />
      <h3 className="panel-title">Walls</h3>
      <Swatches label="Wall finish" items={WALL_FINISHES} value={room.walls} onChange={walls => set({ walls })} />
      <h3 className="panel-title">Ceiling</h3>
      <Segmented label="Ceiling type" value={room.ceiling?.type || 'flat'} onChange={type => set({ ceiling: { type } })} options={CEILINGS} />
      <div className="field-grid">
        <NumberField label="Ceiling height" value={room.ceiling?.height} placeholder={String(doc.level.height)} min={2.1} max={8} onChange={height => set({ ceiling: { height } }, `ceil-${room.id}`)} />
        <label className="field"><span>Ceiling lights</span><Segmented label="Ceiling lights" value={room.ceiling?.lights || 'none'} onChange={lights => set({ ceiling: { lights } })} options={[['none', 'None'], ['downlights', 'Downlights']]} /></label>
      </div>
      {pieces > 0 && <p className="panel-tip">{pieces} pieces in this room.</p>}
    </div>
  );
}

function HomeSummary() {
  const doc = useEditor(state => state.doc);
  const schedule = getSchedule(doc.items.filter(item => !item.hidden));
  const area = doc.rooms.reduce((sum, room) => sum + room.area, 0);
  return (
    <div className="inspector-body">
      <p className="eyebrow">This home</p>
      <h2>{doc.name}</h2>
      <dl className="summary">
        <div><dt>Rooms</dt><dd>{doc.rooms.length}</dd></div>
        <div><dt>Floor area</dt><dd>{area.toFixed(1)} m²</dd></div>
        <div><dt>Storey</dt><dd>{doc.level.height.toFixed(2)} m</dd></div>
        <div><dt>Pieces</dt><dd>{doc.items.length}</dd></div>
      </dl>
      <h3 className="panel-title">Furniture & fittings</h3>
      <ul className="schedule">
        {schedule.map(entry => <li key={`${entry.type}-${entry.width}-${entry.depth}`}><span>{entry.name}</span><b>{entry.quantity} × {entry.width.toFixed(2)} m</b></li>)}
        {!schedule.length && <li className="panel-empty">Add a piece from Furnish, or furnish a room from Build.</li>}
      </ul>
      <p className="panel-tip"><MousePointerClick aria-hidden="true" /> Select a piece, wall, door or floor to edit it.</p>
    </div>
  );
}

export default function Inspector() {
  const item = useEditor(selectedItem);
  const opening = useEditor(selectedOpening);
  const wall = useEditor(selectedWall);
  const room = useEditor(selectedRoomOf);
  return (
    <aside className="inspector" aria-label="Inspector">
      {item ? <ItemInspector key={item.id} item={item} />
        : opening ? <OpeningInspector key={opening.id} opening={opening} />
          : wall ? <WallInspector key={wall.id} wall={wall} />
            : room ? <RoomInspector key={room.id} room={room} /> : <HomeSummary />}
    </aside>
  );
}
