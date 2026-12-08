import { create } from 'zustand';
import { newId, PROGRAMMES } from '../lib/doc.js';
import { furnishRoom, moveItem, newItem, placeInRoom, roomHeight, targetRoom } from '../lib/layout.js';
import { defaultLift } from '../lib/placement.js';
import { clampOpeningOnWall, dist, lerp, moveVertex, nearestWall, normalizeWalls, pointInPolygon, remapOpenings, roomAt, syncRooms, wallAxes, wallLength } from '../lib/plan.js';

const LIMIT = 120;
const MERGE_MS = 700;

const DEFAULT_OPENINGS = {
  door: { width: .9, height: 2.15, sill: 0 },
  double: { width: 1.5, height: 2.2, sill: 0 },
  slider: { width: 2.2, height: 2.3, sill: 0 },
  opening: { width: 1.2, height: 2.3, sill: 0 },
  window: { width: 1.5, height: 1.5, sill: .85 },
};

/** Rebuild walls into a clean planar graph, then re-host openings and re-derive rooms. */
export function withWalls(doc, walls) {
  const normalized = normalizeWalls(walls, newId);
  const openings = remapOpenings(doc.openings, doc.walls, normalized).map(o => clampOpeningOnWall(o, normalized.find(w => w.id === o.wallId), doc.level.height));
  const next = { ...doc, walls: normalized, openings };
  return { ...next, rooms: syncRooms(next, newId) };
}

/** Editor state. The design document is immutable; every edit produces a new `doc`. */
export const useEditor = create((set, get) => ({
  doc: null,
  selection: null, // { kind: 'item' | 'opening' | 'wall' | 'room', id }
  view: '3d',
  tab: 'build',
  tool: 'select', // select | wall | room | door | double | slider | opening | window | calibrate
  walls: 'auto', // auto | up | low
  ceilings: true,
  wallThickness: .16,
  setWallThickness: wallThickness => set({ wallThickness }),
  quality: 'high',
  past: [],
  future: [],
  version: 0,
  gesture: null,
  lastKey: null,
  lastAt: 0,
  api: {},
  notice: null,

  load(doc) { set({ doc, selection: null, past: [], future: [], version: 0, gesture: null, tool: 'select' }); },
  setView: view => set(state => ({ view, tool: view === 'plan' ? state.tool : 'select' })),
  setTab: tab => set({ tab }),
  setTool: tool => set(state => ({ tool, view: tool !== 'select' && state.view !== 'plan' ? 'plan' : state.view, selection: tool === 'select' ? state.selection : null })),
  setWalls: walls => set({ walls }),
  setCeilings: ceilings => set({ ceilings }),
  setQuality: quality => set({ quality }),
  select: selection => set({ selection }),
  notify(message, tone = 'info') { set({ notice: { message, tone, at: Date.now() } }); },
  register: patch => set(state => ({ api: { ...state.api, ...patch } })),

  /** Record `next` as one undoable step. Edits sharing `key` within a moment merge (e.g. slider drags). */
  apply(next, key = null) {
    const { doc, past, lastKey, lastAt, version } = get();
    if (!doc || next === doc) return;
    const now = performance.now();
    const merge = key && key === lastKey && now - lastAt < MERGE_MS;
    set({ doc: next, past: merge ? past : [...past.slice(-LIMIT), doc], future: [], lastKey: key, lastAt: now, version: version + 1 });
  },
  beginGesture() { set({ gesture: get().doc }); },
  preview(next) { set({ doc: next }); },
  endGesture() {
    const { gesture, doc, past, version } = get();
    if (gesture && gesture !== doc) set({ past: [...past.slice(-LIMIT), gesture], future: [], version: version + 1, lastKey: null });
    set({ gesture: null });
  },
  undo() {
    const { past, doc, future, version } = get();
    if (!past.length) return;
    set({ doc: past.at(-1), past: past.slice(0, -1), future: [doc, ...future], version: version + 1, lastKey: null, selection: validSelection(get().selection, past.at(-1)) });
  },
  redo() {
    const { past, doc, future, version } = get();
    if (!future.length) return;
    set({ doc: future[0], past: [...past, doc], future: future.slice(1), version: version + 1, lastKey: null, selection: validSelection(get().selection, future[0]) });
  },

  // Pieces
  addItem(type, at, roomId) {
    const { doc } = get();
    const room = (roomId && doc.rooms.find(entry => entry.id === roomId)) || (at ? roomAt(doc.rooms, at) : null) || selectedRoom(get()) || targetRoom(doc, get().api.viewCentre?.());
    let item = newItem(type, () => newId());
    if (at) {
      item = { ...item, y: defaultLift(type, roomHeight(doc, room), item.size) };
      item = moveItem(doc, item, at[0], at[1]);
      delete item.collides;
    } else {
      const placed = placeInRoom(doc, item, room);
      if (!placed) { get().notify('This piece needs its partner first — for example a bed, a hob or a window.', 'error'); return null; }
      item = placed;
    }
    get().apply({ ...doc, items: [...doc.items, item] });
    set({ selection: { kind: 'item', id: item.id } });
    return item;
  },
  updateItem(id, patch, key) {
    const { doc } = get();
    get().apply({ ...doc, items: doc.items.map(item => (item.id === id ? { ...item, ...patch } : item)) }, key);
  },
  updateSelected(patch, key) {
    const { selection } = get();
    if (selection?.kind === 'item') get().updateItem(selection.id, patch, key);
  },
  removeSelected() {
    const { doc, selection } = get();
    if (!selection) return;
    if (selection.kind === 'item') get().apply({ ...doc, items: doc.items.filter(item => item.id !== selection.id) });
    else if (selection.kind === 'opening') get().apply({ ...doc, openings: doc.openings.filter(item => item.id !== selection.id) });
    else if (selection.kind === 'wall') get().apply(withWalls(doc, doc.walls.filter(wall => wall.id !== selection.id)));
    else if (selection.kind === 'room') {
      const room = doc.rooms.find(entry => entry.id === selection.id);
      get().apply({ ...doc, items: doc.items.filter(item => !pointInPolygon([item.x, item.z], room.polygon)) });
      get().notify(`Cleared the furniture from ${room.name}.`);
      return;
    }
    set({ selection: null });
  },
  duplicateSelected() {
    const { doc, selection } = get();
    const source = selection?.kind === 'item' && doc.items.find(item => item.id === selection.id);
    if (!source) return;
    const copy = moveItem(doc, { ...source, id: newId(), locked: false }, source.x + .4, source.z + .4);
    delete copy.collides;
    get().apply({ ...doc, items: [...doc.items, copy] });
    set({ selection: { kind: 'item', id: copy.id } });
  },
  rotateSelected(delta) {
    const { doc, selection } = get();
    const item = selection?.kind === 'item' && doc.items.find(entry => entry.id === selection.id);
    if (!item || item.locked) return;
    const rotation = ((((item.rotation + delta) % 360) + 540) % 360) - 180;
    get().updateItem(item.id, { rotation }, `rotate-${item.id}`);
  },
  nudgeSelected(dx, dz) {
    const { doc, selection } = get();
    if (selection?.kind === 'item') {
      const item = doc.items.find(entry => entry.id === selection.id);
      if (!item || item.locked) return;
      get().updateItem(item.id, { x: item.x + dx, z: item.z + dz }, `nudge-${item.id}`);
    } else if (selection?.kind === 'wall') {
      const wall = doc.walls.find(entry => entry.id === selection.id);
      get().moveWall(wall.id, [dx, dz], `nudge-${wall.id}`);
    }
  },

  // Architecture
  addWalls(segments, thickness = get().wallThickness) {
    const { doc } = get();
    const fresh = segments.filter(([a, b]) => dist(a, b) > .05).map(([a, b, own]) => ({ id: newId('wall'), a, b, thickness: own || thickness, height: null, finish: {} }));
    if (!fresh.length) return;
    get().apply(withWalls(doc, [...doc.walls, ...fresh]));
  },
  updateWall(id, patch, key) {
    const { doc } = get();
    const wall = doc.walls.find(entry => entry.id === id);
    if (!wall) return;
    if (patch.length !== undefined) {
      const { dir } = wallAxes(wall), b = [wall.a[0] + dir[0] * patch.length, wall.a[1] + dir[1] * patch.length];
      get().apply(withWalls(doc, moveVertex(doc.walls, wall.b, b)), key);
      return;
    }
    const walls = doc.walls.map(entry => (entry.id === id ? { ...entry, ...patch } : entry));
    get().apply(patch.a || patch.b ? withWalls(doc, walls) : { ...doc, walls }, key);
  },
  moveWall(id, delta, key) {
    const { doc } = get();
    const wall = doc.walls.find(entry => entry.id === id);
    if (!wall) return;
    let walls = moveVertex(doc.walls, wall.a, [wall.a[0] + delta[0], wall.a[1] + delta[1]]);
    walls = moveVertex(walls, wall.b, [wall.b[0] + delta[0], wall.b[1] + delta[1]]);
    get().apply(withWalls(doc, walls), key);
  },
  splitWall(id) {
    const { doc } = get();
    const wall = doc.walls.find(entry => entry.id === id);
    if (!wall || wallLength(wall) < .4) return;
    const mid = lerp(wall.a, wall.b, .5);
    get().apply(withWalls(doc, [...doc.walls.filter(entry => entry.id !== id), { ...wall, b: mid }, { ...wall, id: newId('wall'), a: mid }]));
  },
  addOpening(kind, wallId, t) {
    const { doc } = get();
    const wall = doc.walls.find(entry => entry.id === wallId);
    if (!wall) return;
    const opening = clampOpeningOnWall({ id: newId('opening'), kind, wallId, t, swing: 'left', flip: false, ...DEFAULT_OPENINGS[kind] }, wall, wall.height || doc.level.height);
    get().apply({ ...doc, openings: [...doc.openings, opening] });
    set({ selection: { kind: 'opening', id: opening.id } });
  },
  updateOpening(id, patch, key) {
    const { doc } = get();
    get().apply({ ...doc, openings: doc.openings.map(opening => {
      if (opening.id !== id) return opening;
      const next = { ...opening, ...patch };
      if (patch.kind && patch.kind !== opening.kind) Object.assign(next, DEFAULT_OPENINGS[patch.kind], { t: opening.t });
      const wall = doc.walls.find(entry => entry.id === next.wallId);
      return clampOpeningOnWall(next, wall, wall.height || doc.level.height);
    }) }, key);
  },
  updateRoom(id, patch, key) {
    const { doc } = get();
    get().apply({ ...doc, rooms: doc.rooms.map(room => (room.id === id ? { ...room, ...patch, ceiling: { ...room.ceiling, ...(patch.ceiling || {}) } } : room)) }, key);
  },
  furnish(roomId) {
    const { doc } = get();
    const room = doc.rooms.find(entry => entry.id === roomId);
    if (!room) return;
    const programme = PROGRAMMES[room.type] || [];
    if (!programme.length) { get().notify('Choose what this room is for, then furnish it.', 'error'); return; }
    const pieces = furnishRoom(doc, room, programme, () => newId());
    get().apply({ ...doc, items: [...doc.items, ...pieces] });
    get().notify(pieces.length ? `Arranged ${pieces.length} pieces in ${room.name}.` : `${room.name} has no free space left for its essentials.`);
  },
  setLevelHeight(height, key = 'level') {
    const { doc } = get();
    get().apply({ ...doc, level: { ...doc.level, height } }, key);
  },
  setLighting(lighting) { const { doc } = get(); get().apply({ ...doc, lighting }); },
  rename(name) { const { doc } = get(); get().apply({ ...doc, name: name.slice(0, 80) || 'Untitled space' }, 'rename'); },
  setUnderlay(underlay, key) { const { doc } = get(); get().apply({ ...doc, underlay }, key); },
  updateUnderlay(patch, key) { const { doc } = get(); if (doc.underlay) get().apply({ ...doc, underlay: { ...doc.underlay, ...patch } }, key); },
  wallAt(point, reach = .3) { return nearestWall(get().doc.walls, point, reach); },
}));

function validSelection(selection, doc) {
  if (!selection) return null;
  const list = { item: doc.items, opening: doc.openings, wall: doc.walls, room: doc.rooms }[selection.kind] || [];
  return list.some(entry => entry.id === selection.id) ? selection : null;
}
function selectedRoom(state) {
  const { selection, doc } = state;
  if (selection?.kind === 'room') return doc.rooms.find(room => room.id === selection.id);
  if (selection?.kind === 'item') { const item = doc.items.find(entry => entry.id === selection.id); return item && roomAt(doc.rooms, [item.x, item.z]); }
  return null;
}

export const selectedItem = state => (state.selection?.kind === 'item' ? state.doc?.items.find(item => item.id === state.selection.id) : null);
export const selectedOpening = state => (state.selection?.kind === 'opening' ? state.doc?.openings.find(item => item.id === state.selection.id) : null);
export const selectedWall = state => (state.selection?.kind === 'wall' ? state.doc?.walls.find(item => item.id === state.selection.id) : null);
export const selectedRoomOf = state => (state.selection?.kind === 'room' ? state.doc?.rooms.find(item => item.id === state.selection.id) : null);
