import { CATALOG_INDEX, defaultParams } from './catalog.js';
import { autoFurnish, collisions, defaultLift, defaultSize, overlaps, placeItem, WALL_TYPES } from './placement.js';
import { bounds, dot, nearestWall, openingFrame, pointInPolygon, roomAt, sub, wallAxes } from './plan.js';

// Bridges the whole-home model (wall graph + rooms) to the room-scale placement rules.
export const levelHeight = doc => doc.level?.height ?? 3;
export const roomHeight = (doc, room) => room?.ceiling?.height || levelHeight(doc);
const PASSAGES = new Set(['door', 'double', 'slider', 'opening']);
const round = (value, step = .01) => Math.round(value / step) * step;

/** The room's bounding rectangle as a local placement frame (exact for rectangular rooms). */
export function roomFrame(doc, room) {
  const outer = bounds(room.polygon);
  const inset = (horizontal, coord) => {
    const wall = doc.walls.find(w => (horizontal ? Math.abs(w.a[1] - coord) < .01 && Math.abs(w.b[1] - coord) < .01 : Math.abs(w.a[0] - coord) < .01 && Math.abs(w.b[0] - coord) < .01));
    return (wall?.thickness ?? .16) / 2;
  };
  const b = { minX: outer.minX + inset(false, outer.minX), maxX: outer.maxX - inset(false, outer.maxX), minZ: outer.minZ + inset(true, outer.minZ), maxZ: outer.maxZ - inset(true, outer.maxZ) };
  const center = [(b.minX + b.maxX) / 2, (b.minZ + b.maxZ) / 2];
  const width = b.maxX - b.minX, depth = b.maxZ - b.minZ, tolerance = .3;
  const openings = doc.openings.flatMap(opening => {
    const wall = doc.walls.find(entry => entry.id === opening.wallId);
    if (!wall) return [];
    const [x, z] = openingFrame(opening, wall).centre;
    const inX = x > b.minX - .01 && x < b.maxX + .01, inZ = z > b.minZ - .01 && z < b.maxZ + .01;
    const side = Math.abs(z - b.minZ) < tolerance && inX ? 'north' : Math.abs(z - b.maxZ) < tolerance && inX ? 'south'
      : Math.abs(x - b.minX) < tolerance && inZ ? 'west' : Math.abs(x - b.maxX) < tolerance && inZ ? 'east' : null;
    if (!side) return [];
    const offset = { north: x - center[0], south: -(x - center[0]), west: -(z - center[1]), east: z - center[1] }[side];
    return [{ id: opening.id, kind: opening.kind, wall: side, offset, width: opening.width, height: opening.height, sill: opening.sill }];
  });
  const items = doc.items.filter(item => pointInPolygon([item.x, item.z], room.polygon)).map(item => ({ ...item, x: item.x - center[0], z: item.z - center[1] }));
  return { center, doc: { room: { width, depth, height: roomHeight(doc, room), thickness: .16 }, openings, items } };
}

const toWorld = (item, center) => ({ ...item, x: round(item.x + center[0], .001), z: round(item.z + center[1], .001) });

export function targetRoom(doc, point) {
  return (point && roomAt(doc.rooms, point)) || [...doc.rooms].sort((a, b) => b.area - a.area)[0] || null;
}

export function newItem(type, makeId, extra = {}) {
  return { id: makeId(), type, x: 0, z: 0, y: 0, rotation: 0, size: defaultSize(type), params: defaultParams(type), finish: {}, locked: false, hidden: false, ...extra };
}

/** Place a new piece thoughtfully inside a room. */
export function placeInRoom(doc, item, room) {
  if (!room) return { ...item, y: defaultLift(item.type, levelHeight(doc), item.size) };
  const { center, doc: local } = roomFrame(doc, room);
  const placed = placeItem(local, { ...item, y: undefined });
  return placed && toWorld(placed, center);
}

/** Furnish a room from a list of pieces; pieces that cannot fit are left out rather than forced. */
export function furnishRoom(doc, room, specs, makeId) {
  const { center, doc: local } = roomFrame(doc, room);
  const before = new Set(local.items.map(item => item.id));
  const placed = autoFurnish(local, specs, makeId);
  const fresh = [];
  for (const item of placed) {
    if (before.has(item.id) || !item) continue;
    const others = { ...local, items: placed.filter(entry => entry.id !== item.id && (before.has(entry.id) || fresh.some(kept => kept.id === entry.id))) };
    if (collisions(others, item).length === 0) fresh.push(item);
  }
  return fresh.map(item => toWorld(item, center));
}

function wallObstacles(doc) {
  return doc.walls.map(wall => {
    const { dir, length } = wallAxes(wall);
    return { id: wall.id, type: 'wall', x: (wall.a[0] + wall.b[0]) / 2, z: (wall.a[1] + wall.b[1]) / 2, y: 0, rotation: Math.atan2(dir[0], dir[1]) * 180 / Math.PI + 90, size: { width: length, depth: wall.thickness ?? .16, height: wall.height || levelHeight(doc) } };
  });
}
function doorZones(doc) {
  return doc.openings.filter(opening => PASSAGES.has(opening.kind)).flatMap(opening => {
    const wall = doc.walls.find(entry => entry.id === opening.wallId);
    if (!wall) return [];
    const { centre, dir, normal } = openingFrame(opening, wall), rotation = Math.atan2(dir[0], dir[1]) * 180 / Math.PI + 90;
    return [1, -1].map(side => ({ id: `${opening.id}-${side}`, type: 'doorway', x: centre[0] + normal[0] * side * .5, z: centre[1] + normal[1] * side * .5, y: 0, rotation, size: { width: opening.width, depth: .8, height: 2 } }));
  });
}

/** Everything a piece would run into: other pieces, walls and door swings. */
export function blockers(doc, item) {
  const hits = collisions({ room: { width: 1e4, depth: 1e4, height: 10 }, openings: [], items: doc.items }, item, .02);
  if (['rug', 'curtains', 'art'].includes(item.type)) return hits;
  const [bottom] = [item.y || 0];
  for (const wall of wallObstacles(doc)) if (bottom < wall.size.height && overlaps(item, wall, -.004)) hits.push(wall);
  if (bottom < 2) for (const zone of doorZones(doc)) if (overlaps(item, zone)) hits.push(zone);
  return hits;
}

/** Drag a piece: grid snap and, for wall pieces, back it onto the nearest wall facing into the room. */
export function moveItem(doc, item, x, z, { snap = true } = {}) {
  let next = { ...item, x: snap ? round(x, .05) : x, z: snap ? round(z, .05) : z };
  if (WALL_TYPES.has(item.type)) {
    const hit = nearestWall(doc.walls, [next.x, next.z], item.size.depth / 2 + .5);
    if (hit) {
      const thickness = hit.wall.thickness ?? .16, { normal } = wallAxes(hit.wall);
      const side = Math.sign(dot(sub([next.x, next.z], hit.point), normal)) || 1, inward = [normal[0] * side, normal[1] * side];
      const back = thickness / 2 + item.size.depth / 2 + .01;
      if (Math.abs(hit.distance - back) < .4) {
        next = { ...next, x: round(hit.point[0] + inward[0] * back, .005), z: round(hit.point[1] + inward[1] * back, .005), rotation: Math.round(Math.atan2(inward[0], inward[1]) * 180 / Math.PI) || 0 };
      }
    }
  }
  return { ...next, collides: blockers(doc, next).length > 0 };
}

export const catalogEntry = type => CATALOG_INDEX[type];
