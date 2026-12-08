import { CATALOG_INDEX, ROOM_TEMPLATES, defaultParams } from './catalog.js';
import { furnishRoom } from './layout.js';
import { defaultSize } from './placement.js';
import { defaultRoom, normalizeWalls, pointInPolygon, rectWalls, syncRooms } from './plan.js';

export const newId = (prefix = 'item') => `${prefix}-${crypto.randomUUID().slice(0, 8)}`;
export const DOC_VERSION = 4;

// Room programmes: what a designer would put in each kind of room, in the order it should be placed.
export const PROGRAMMES = {
  living: ['sofa', 'rug', 'table', 'chair', 'chair', 'tvUnit', 'tv', 'sideTable', 'lamp', 'curtains', 'art', 'plant', 'ac'],
  kitchen: ['kitchenBase', 'hood', 'kitchenWall', 'kitchenWall', 'fridge', 'kitchenTall', 'island', 'stool', 'stool', 'pendant', 'pendant'],
  dining: ['diningTable', 'rug', 'diningChair', 'diningChair', 'diningChair', 'diningChair', 'diningChair', 'diningChair', 'crockery', 'pendant', 'curtains', 'art', 'plant'],
  bedroom: ['bed', 'nightstand', 'nightstand', 'tableLamp', 'tableLamp', 'wardrobe', 'rug', 'curtains', 'dresser', 'art', 'ceilingFan', 'ac', 'plant'],
  bath: ['vanity', 'mirror', 'wc', 'shower', 'bathtub'],
  study: ['desk', 'diningChair', 'bookcase', 'tableLamp', 'chair', 'rug', 'curtains', 'plant'],
  foyer: ['shoeRack', 'console', 'mirror', 'plant'],
  utility: ['washer', 'shoeRack'],
  other: [],
};

const SINGLE = {
  living: { type: 'living', openings: [['window', 'west', 0, 2.6, 2.1, .5], ['door', 'east', 2, .95, 2.2]], programme: PROGRAMMES.living, finish: { walls: 'limewash', floor: 'oak' }, accent: ['north', 'sage'] },
  kitchen: { type: 'kitchen', openings: [['window', 'north', 0, 1.6, 1.2, 1.05], ['door', 'south', 1.6, .95, 2.2]], programme: ['kitchenBase', 'hood', 'kitchenWall', 'kitchenWall', 'fridge', 'kitchenTall', 'island', 'stool', 'stool', 'stool', 'pendant', 'pendant', 'plant'], finish: { walls: 'limewash', floor: 'terrazzo' } },
  bedroom: { type: 'bedroom', openings: [['window', 'west', .3, 2, 1.9, .7], ['door', 'south', -1.9, .9, 2.15]], programme: PROGRAMMES.bedroom, finish: { walls: 'mist', floor: 'ash' }, accent: ['north', 'clay'] },
  bath: { type: 'bath', openings: [['window', 'east', 0, .9, .6, 1.6], ['door', 'south', -.8, .8, 2.1]], programme: PROGRAMMES.bath, finish: { walls: 'marble', floor: 'terrazzo' } },
  dining: { type: 'dining', openings: [['window', 'north', 0, 3, 2, .6], ['door', 'east', 1.6, .95, 2.2]], programme: PROGRAMMES.dining, finish: { walls: 'limewash', floor: 'walnut' }, accent: ['west', 'clay'] },
  office: { type: 'study', openings: [['window', 'north', 0, 2.2, 1.8, .9], ['door', 'south', 1.8, .9, 2.15]], programme: PROGRAMMES.study, finish: { walls: 'sage', floor: 'oak' } },
  empty: { type: 'other', openings: [['window', 'west', 0, 2.4, 2, .6], ['door', 'east', 1.8, .95, 2.2]], programme: [], finish: { walls: 'limewash', floor: 'oak' } },
};
const SIDE_INDEX = { north: 0, east: 1, south: 2, west: 3 };

function opening(kind, wall, at, width, height, sill = 0) {
  return { id: newId('opening'), kind, wallId: wall.id, t: at, width, height, sill, swing: 'left', flip: false };
}

function furnish(doc, room, programme) {
  const pieces = furnishRoom(doc, room, programme.map(type => (CATALOG_INDEX[type] ? type : null)).filter(Boolean), () => newId());
  doc.items.push(...pieces);
}

function singleRoom(template) {
  const spec = SINGLE[template.id] || SINGLE.empty, { width, depth, height } = template;
  const walls = rectWalls(-width / 2, -depth / 2, width / 2, depth / 2, newId);
  if (spec.accent) walls[SIDE_INDEX[spec.accent[0]]].finish = { left: spec.accent[1] };
  const doc = { version: DOC_VERSION, name: template.name, template: template.id, level: { height }, lighting: 'day', walls, openings: [], rooms: [], items: [], underlay: null };
  doc.openings = spec.openings.map(([kind, side, offset, w, h, sill]) => {
    const wall = walls[SIDE_INDEX[side]], length = side === 'north' || side === 'south' ? width : depth;
    return opening(kind, wall, .5 + offset / length, w, h, sill);
  });
  doc.rooms = syncRooms(doc, newId).map(room => ({ ...room, ...defaultRoom(spec.type), ...spec.finish, name: template.shortName }));
  furnish(doc, doc.rooms[0], spec.programme);
  return doc;
}

/** A furnished two-bedroom home: living, open kitchen-dining, two bedrooms and a bath. */
function apartment(template) {
  const W = 11, D = 8, x0 = -W / 2, z0 = -D / 2, S = .4, wall = (a, b, thickness = .12) => ({ id: newId('wall'), a, b, thickness, height: null, finish: {} });
  const raw = [
    ...rectWalls(x0, z0, x0 + W, z0 + D, newId, { thickness: .23 }),
    wall([x0, S], [x0 + W, S]), wall([1, z0], [1, z0 + D]), wall([-1.5, S], [-1.5, z0 + D]),
  ];
  const walls = normalizeWalls(raw, newId);
  const doc = { version: DOC_VERSION, name: template.name, template: template.id, level: { height: template.height }, lighting: 'day', walls, openings: [], rooms: [], items: [], underlay: null };
  const host = (a, b) => walls.find(w => (Math.abs(w.a[0] - a[0]) < 1e-6 && Math.abs(w.a[1] - a[1]) < 1e-6 && Math.abs(w.b[0] - b[0]) < 1e-6 && Math.abs(w.b[1] - b[1]) < 1e-6));
  const at = (a, b, point, kind, width, height, sill = 0) => {
    const w = host(a, b), length = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (!w) return null;
    const t = Math.hypot(point[0] - a[0], point[1] - a[1]) / length;
    return opening(kind, w, t, width, height, sill);
  };
  doc.openings = [
    at([x0, z0], [1, z0], [-2.2, z0], 'door', 1.05, 2.2),
    at([x0, S], [x0, z0], [x0, -1.6], 'window', 2.6, 2.1, .45),
    at([x0 + W, z0], [x0 + W, S], [x0 + W, -1.8], 'slider', 2.2, 2.3),
    at([1, z0], [1, S], [1, -1.8], 'opening', 2.2, 2.4),
    at([x0, S], [-1.5, S], [-2.05, S], 'door', .9, 2.15),
    at([-1.5, S], [1, S], [-.6, S], 'door', .8, 2.1),
    at([1, S], [x0 + W, S], [1.55, S], 'door', .9, 2.15),
    at([x0, z0 + D], [x0, S], [x0, 2.3], 'window', 1.8, 1.6, .8),
    at([x0 + W, S], [x0 + W, z0 + D], [x0 + W, 2.3], 'window', 1.8, 1.6, .8),
    at([1, z0 + D], [-1.5, z0 + D], [0, z0 + D], 'window', .7, .6, 1.6),
  ].filter(Boolean);
  const programmes = [
    { seed: [-2, -1.5], type: 'living', name: 'Living room', floor: 'oak', ceiling: { type: 'cove', height: null, lights: 'downlights' } },
    { seed: [3, -1.5], type: 'kitchen', name: 'Kitchen & dining', floor: 'terrazzo', ceiling: { type: 'flat', height: null, lights: 'downlights' }, programme: ['kitchenBase', 'hood', 'kitchenWall', 'kitchenWall', 'fridge', 'diningTable', 'diningChair', 'diningChair', 'diningChair', 'diningChair', 'pendant'] },
    { seed: [-3.5, 2.5], type: 'bedroom', name: 'Bedroom', floor: 'ash', ceiling: { type: 'flat', height: null, lights: 'none' }, programme: ['bed', 'nightstand', 'nightstand', 'tableLamp', 'wardrobe', 'rug', 'curtains', 'ceilingFan', 'ac'] },
    { seed: [-.25, 2.5], type: 'bath', name: 'Bathroom', floor: 'terrazzo', walls: 'marble', ceiling: { type: 'flat', height: 2.6, lights: 'downlights' }, programme: ['vanity', 'mirror', 'wc', 'shower'] },
    { seed: [3.25, 2.5], type: 'bedroom', name: 'Main bedroom', floor: 'oak', ceiling: { type: 'tray', height: null, lights: 'downlights' }, programme: ['bed', 'nightstand', 'nightstand', 'tableLamp', 'tableLamp', 'wardrobe', 'rug', 'curtains', 'art', 'ac'] },
  ];
  doc.rooms = syncRooms(doc, newId).map(room => {
    const spec = programmes.find(entry => pointInPolygon(entry.seed, room.polygon));
    if (!spec) return room;
    const { seed, programme, ...meta } = spec;
    return { ...room, ...defaultRoom(spec.type), ...meta };
  });
  for (const room of doc.rooms) {
    const spec = programmes.find(entry => pointInPolygon(entry.seed, room.polygon));
    if (spec) furnish(doc, room, spec.programme || PROGRAMMES[spec.type]);
  }
  return doc;
}

export function createDoc(templateId = 'living') {
  const template = ROOM_TEMPLATES.find(entry => entry.id === templateId) || ROOM_TEMPLATES[1];
  return template.id === 'apartment' ? apartment(template) : singleRoom(template);
}

const num = (value, fallback) => (Number.isFinite(Number(value)) ? Number(value) : fallback);
const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
const point = (p, fallback = [0, 0]) => (Array.isArray(p) && p.length === 2 ? [clamp(num(p[0], fallback[0]), -500, 500), clamp(num(p[1], fallback[1]), -500, 500)] : fallback);

function sanitiseItem(item) {
  const type = item.type, base = defaultSize(type);
  return {
    id: String(item.id || newId()).slice(0, 40), type, name: item.name ? String(item.name).slice(0, 80) : undefined,
    x: num(item.x, 0), z: num(item.z, 0), y: clamp(num(item.y, 0), 0, 20), rotation: num(item.rotation, 0),
    size: { width: clamp(num(item.size?.width, base.width), .02, 30), depth: clamp(num(item.size?.depth, base.depth), .01, 30), height: clamp(num(item.size?.height, base.height), .01, 12) },
    params: { ...defaultParams(type), ...(item.params && typeof item.params === 'object' ? item.params : {}) },
    finish: { ...(item.finish && typeof item.finish === 'object' ? item.finish : {}), ...(item.fabric ? { fabric: item.fabric } : {}), ...(item.wood ? { wood: item.wood } : {}) },
    locked: Boolean(item.locked), hidden: Boolean(item.hidden),
  };
}

function sanitise(doc, name) {
  const walls = (doc.walls || []).map(wall => ({ id: String(wall.id || newId('wall')).slice(0, 40), a: point(wall.a), b: point(wall.b), thickness: clamp(num(wall.thickness, .16), .05, 1), height: wall.height ? clamp(num(wall.height, 3), 1, 12) : null, finish: wall.finish && typeof wall.finish === 'object' ? { left: wall.finish.left || undefined, right: wall.finish.right || undefined } : {} }));
  const ids = new Set(walls.map(wall => wall.id));
  const result = {
    version: DOC_VERSION,
    name: String(name || doc.name || 'Untitled space').slice(0, 80),
    template: doc.template || 'empty',
    level: { height: clamp(num(doc.level?.height, 3), 2.2, 8) },
    lighting: ['day', 'golden', 'evening'].includes(doc.lighting) ? doc.lighting : 'day',
    walls,
    openings: (doc.openings || []).filter(o => ids.has(o.wallId) && ['door', 'double', 'slider', 'opening', 'window'].includes(o.kind)).map(o => ({
      id: String(o.id || newId('opening')).slice(0, 40), kind: o.kind, wallId: o.wallId, t: clamp(num(o.t, .5), 0, 1), width: clamp(num(o.width, .9), .3, 12), height: clamp(num(o.height, 2.1), .3, 8), sill: clamp(num(o.sill, 0), 0, 6), swing: o.swing === 'right' ? 'right' : 'left', flip: Boolean(o.flip),
    })),
    rooms: (doc.rooms || []).map(room => ({ ...defaultRoom(room.type), ...room, id: String(room.id || newId('room')).slice(0, 40), name: String(room.name || 'Room').slice(0, 60), seed: point(room.seed), ceiling: { ...defaultRoom(room.type).ceiling, ...(room.ceiling || {}) } })),
    items: (doc.items || []).filter(item => CATALOG_INDEX[item.type]).map(sanitiseItem),
    underlay: doc.underlay && typeof doc.underlay.src === 'string' && /^data:image\/(png|jpeg|webp);base64,/.test(doc.underlay.src) ? {
      src: doc.underlay.src, width: clamp(num(doc.underlay.width, 12), .5, 500), x: num(doc.underlay.x, 0), z: num(doc.underlay.z, 0), rotation: num(doc.underlay.rotation, 0), opacity: clamp(num(doc.underlay.opacity, .6), .05, 1), visible: doc.underlay.visible !== false, aspect: clamp(num(doc.underlay.aspect, 1), .05, 20), name: String(doc.underlay.name || 'Plan').slice(0, 80),
    } : null,
  };
  result.rooms = syncRooms(result, newId);
  return result;
}

/** v3 single rectangular room → a v4 home with four walls and one room. */
function fromRoom(scene, name) {
  const room = scene.room || {}, width = clamp(num(room.width, 8), 2, 30), depth = clamp(num(room.depth, 6), 2, 30), height = clamp(num(room.height, 3), 2.2, 6);
  const walls = rectWalls(-width / 2, -depth / 2, width / 2, depth / 2, newId);
  const surfaces = scene.surfaces || {};
  if (surfaces.accentWall && SIDE_INDEX[surfaces.accentWall] !== undefined) walls[SIDE_INDEX[surfaces.accentWall]].finish = { left: surfaces.accent };
  const doc = {
    name: name || scene.name, template: scene.template, level: { height }, lighting: scene.lighting, walls,
    openings: (scene.openings || []).filter(o => SIDE_INDEX[o.wall] !== undefined).map(o => {
      const length = o.wall === 'north' || o.wall === 'south' ? width : depth;
      return { ...o, kind: o.kind === 'door' ? 'door' : 'window', wallId: walls[SIDE_INDEX[o.wall]].id, t: .5 + num(o.offset, 0) / length };
    }),
    rooms: [{ id: newId('room'), seed: [0, 0], ...defaultRoom('living'), name: 'Room', floor: surfaces.floor || 'oak', walls: surfaces.walls || 'limewash' }],
    items: scene.items || [],
  };
  return doc;
}

/** Normalise any saved project (v4, single-room v3, or v2 from the original studio) into the current model. */
export function migrateDoc(input) {
  const scene = input?.scene && typeof input.scene === 'object' ? input.scene : input;
  if (!scene || typeof scene !== 'object') throw new Error('This file is not a Studio Mint project.');
  if (scene.version === DOC_VERSION && Array.isArray(scene.walls)) return sanitise(scene, input.name);
  if (scene.version === 3 && scene.room) return sanitise(fromRoom(scene, input.name), input.name);
  const room = scene.room || {};
  const items = (scene.objects || []).filter(object => CATALOG_INDEX[object.type]).map(object => {
    const size = defaultSize(object.type), axis = object.axisScale || {}, scale = num(object.scale, 1);
    return { id: newId(), type: object.type, x: num(object.x, 0), z: num(object.z, 0), y: num(object.y, 0), rotation: num(object.rotation, 0), size: { width: size.width * scale * num(axis.x, 1), depth: size.depth * scale * num(axis.z, 1), height: size.height * scale * num(axis.y, 1) }, locked: Boolean(object.locked), hidden: object.visible === false };
  });
  return sanitise(fromRoom({ room, items, lighting: scene.environment === 'evening' ? 'evening' : 'day', template: scene.template }, input?.name || 'Imported space'), input?.name || 'Imported space');
}

export function toProjectFile(doc, thumbnail = '') {
  const area = doc.rooms.reduce((sum, room) => sum + room.area, 0);
  return { format: 'studio-mint-project', version: 3, name: doc.name, scene: doc, thumbnail, meta: { items: doc.items.length, rooms: doc.rooms.length, area: Math.round(area * 10) / 10, template: doc.template } };
}
