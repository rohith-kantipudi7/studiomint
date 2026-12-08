// Wall-graph geometry for a whole home: walls are centre-line segments in plan (x, z) metres.
export const EPS = 1e-3;
export const sub = (a, b) => [a[0] - b[0], a[1] - b[1]];
export const add = (a, b) => [a[0] + b[0], a[1] + b[1]];
export const scale = (a, s) => [a[0] * s, a[1] * s];
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1];
export const cross = (a, b) => a[0] * b[1] - a[1] * b[0];
export const len = a => Math.hypot(a[0], a[1]);
export const dist = (a, b) => len(sub(a, b));
export const same = (a, b, tolerance = EPS) => dist(a, b) <= tolerance;
const round = value => Math.round(value * 1000) / 1000;
export const roundPoint = p => [round(p[0]), round(p[1])];
const key = p => `${Math.round(p[0] * 1000)},${Math.round(p[1] * 1000)}`;

export const wallLength = wall => dist(wall.a, wall.b);
export function wallAxes(wall) {
  const d = sub(wall.b, wall.a), l = len(d) || 1, dir = [d[0] / l, d[1] / l];
  return { dir, normal: [-dir[1], dir[0]], length: l };
}
export const lerp = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];

export function projectOnSegment(p, a, b) {
  const d = sub(b, a), l2 = dot(d, d) || 1, t = Math.max(0, Math.min(1, dot(sub(p, a), d) / l2));
  const point = lerp(a, b, t);
  return { t, point, distance: dist(p, point) };
}

/** Intersection of two segments as parameters (t on a1-a2, u on b1-b2), or null. */
function intersect(a1, a2, b1, b2) {
  const r = sub(a2, a1), s = sub(b2, b1), denom = cross(r, s);
  if (Math.abs(denom) < 1e-9) return null;
  const qp = sub(b1, a1), t = cross(qp, s) / denom, u = cross(qp, r) / denom;
  return t > -1e-6 && t < 1 + 1e-6 && u > -1e-6 && u < 1 + 1e-6 ? { t, u } : null;
}

/**
 * Make the graph planar: split walls wherever another wall crosses or touches them, drop
 * zero-length and duplicate walls. The first piece of a split wall keeps its id.
 */
export function normalizeWalls(walls, makeId) {
  let list = walls.map(wall => ({ ...wall, a: roundPoint(wall.a), b: roundPoint(wall.b) })).filter(wall => wallLength(wall) > .02);
  const cuts = new Map(list.map(wall => [wall.id, [0, 1]]));
  for (let i = 0; i < list.length; i++) {
    for (let j = i + 1; j < list.length; j++) {
      const a = list[i], b = list[j], hit = intersect(a.a, a.b, b.a, b.b);
      if (!hit) continue;
      cuts.get(a.id).push(hit.t); cuts.get(b.id).push(hit.u);
    }
  }
  const result = [];
  for (const wall of list) {
    const length = wallLength(wall);
    const ts = [...new Set(cuts.get(wall.id).map(t => Math.max(0, Math.min(1, t))).sort((x, y) => x - y).map(t => Math.round(t * length * 1000)))].map(mm => mm / 1000 / length);
    for (let k = 0; k < ts.length - 1; k++) {
      if ((ts[k + 1] - ts[k]) * length < .02) continue;
      result.push({ ...wall, id: k === 0 ? wall.id : makeId('wall'), a: roundPoint(lerp(wall.a, wall.b, ts[k])), b: roundPoint(lerp(wall.a, wall.b, ts[k + 1])) });
    }
  }
  const seen = new Set();
  return result.filter(wall => {
    const id = [key(wall.a), key(wall.b)].sort().join('|');
    if (seen.has(id)) return false;
    seen.add(id); return true;
  });
}

/** Re-attach openings after walls changed, by keeping each opening's world position. */
export function remapOpenings(openings, before, after) {
  const byId = new Map(before.map(wall => [wall.id, wall]));
  return openings.flatMap(opening => {
    const old = byId.get(opening.wallId);
    if (!old) return [];
    const centre = lerp(old.a, old.b, opening.t), { dir } = wallAxes(old);
    const host = after.find(wall => {
      const { dir: d } = wallAxes(wall);
      return Math.abs(cross(d, dir)) < 1e-3 && projectOnSegment(centre, wall.a, wall.b).distance < .01;
    });
    if (!host) return [];
    const t = projectOnSegment(centre, host.a, host.b).t, flipped = dot(wallAxes(host).dir, dir) < 0;
    return [{ ...opening, wallId: host.id, t, swing: flipped ? (opening.swing === 'left' ? 'right' : 'left') : opening.swing, flip: flipped ? !opening.flip : opening.flip }];
  });
}

export function polygonArea(polygon) {
  let sum = 0;
  for (let i = 0; i < polygon.length; i++) { const p = polygon[i], q = polygon[(i + 1) % polygon.length]; sum += p[0] * q[1] - q[0] * p[1]; }
  return sum / 2;
}
export function centroid(polygon) {
  let x = 0, z = 0, a = 0;
  for (let i = 0; i < polygon.length; i++) {
    const p = polygon[i], q = polygon[(i + 1) % polygon.length], c = p[0] * q[1] - q[0] * p[1];
    x += (p[0] + q[0]) * c; z += (p[1] + q[1]) * c; a += c;
  }
  return a ? [x / (3 * a), z / (3 * a)] : polygon[0];
}
export function pointInPolygon(p, polygon) {
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const [xi, zi] = polygon[i], [xj, zj] = polygon[j];
    if ((zi > p[1]) !== (zj > p[1]) && p[0] < ((xj - xi) * (p[1] - zi)) / (zj - zi) + xi) inside = !inside;
  }
  return inside;
}
export function bounds(points) {
  const xs = points.map(p => p[0]), zs = points.map(p => p[1]);
  return { minX: Math.min(...xs), maxX: Math.max(...xs), minZ: Math.min(...zs), maxZ: Math.max(...zs) };
}
/** A point guaranteed to sit inside the polygon (the centroid when that works). */
export function interiorPoint(polygon) {
  const c = centroid(polygon);
  if (pointInPolygon(c, polygon)) return c;
  const b = bounds(polygon);
  let best = null;
  for (let i = 1; i < 12; i++) for (let j = 1; j < 12; j++) {
    const p = [b.minX + (b.maxX - b.minX) * i / 12, b.minZ + (b.maxZ - b.minZ) * j / 12];
    if (!pointInPolygon(p, polygon)) continue;
    const clearance = Math.min(...polygon.map((q, k) => projectOnSegment(p, q, polygon[(k + 1) % polygon.length]).distance));
    if (!best || clearance > best.clearance) best = { p, clearance };
  }
  return best ? best.p : c;
}

/** Closed rooms are the bounded faces of the planar wall graph. */
export function detectFaces(walls) {
  const vertices = new Map();
  const vertex = p => { const k = key(p); if (!vertices.has(k)) vertices.set(k, { p, out: [] }); return vertices.get(k); };
  const edges = [];
  for (const wall of walls) {
    const u = vertex(wall.a), v = vertex(wall.b);
    const e1 = { from: u, to: v, wall }, e2 = { from: v, to: u, wall };
    e1.twin = e2; e2.twin = e1; u.out.push(e1); v.out.push(e2); edges.push(e1, e2);
  }
  for (const v of vertices.values()) {
    for (const e of v.out) e.angle = Math.atan2(e.to.p[1] - v.p[1], e.to.p[0] - v.p[0]);
    v.out.sort((a, b) => a.angle - b.angle);
  }
  const used = new Set(), faces = [];
  for (const start of edges) {
    if (used.has(start)) continue;
    const loop = [];
    let e = start, guard = 0;
    while (e && !used.has(e) && guard++ < 10000) {
      used.add(e); loop.push(e);
      const out = e.to.out, index = out.indexOf(e.twin);
      e = out[(index - 1 + out.length) % out.length];
    }
    const polygon = loop.map(edge => edge.from.p);
    const area = polygonArea(polygon);
    if (area > .3) faces.push({ polygon, area, walls: [...new Set(loop.map(edge => edge.wall.id))] });
  }
  return faces;
}

export const ROOM_TYPES = [
  { id: 'living', name: 'Living room' }, { id: 'dining', name: 'Dining' }, { id: 'kitchen', name: 'Kitchen' },
  { id: 'bedroom', name: 'Bedroom' }, { id: 'bath', name: 'Bathroom' }, { id: 'study', name: 'Study' },
  { id: 'utility', name: 'Utility' }, { id: 'foyer', name: 'Foyer' }, { id: 'balcony', name: 'Balcony' }, { id: 'other', name: 'Room' },
];
const DEFAULT_FLOORS = { kitchen: 'terrazzo', bath: 'marble', balcony: 'concrete', utility: 'concrete' };
export function defaultRoom(type = 'other') {
  return {
    type, name: ROOM_TYPES.find(entry => entry.id === type)?.name || 'Room',
    floor: DEFAULT_FLOORS[type] || 'oak', walls: type === 'bath' ? 'marble' : 'limewash',
    ceiling: { type: type === 'living' ? 'cove' : type === 'balcony' ? 'none' : 'flat', height: null, lights: ['bath', 'kitchen', 'living', 'dining'].includes(type) ? 'downlights' : 'none' },
  };
}

/** Rebuild room polygons from walls, carrying each room's name/finishes by the seed point it contains. */
export function syncRooms(doc, makeId) {
  const faces = detectFaces(doc.walls);
  const pool = [...(doc.rooms || [])];
  const rooms = faces.map(face => {
    const index = pool.findIndex(room => room.seed && pointInPolygon(room.seed, face.polygon));
    const meta = index >= 0 ? pool.splice(index, 1)[0] : { id: makeId('room'), ...defaultRoom() };
    return { ...meta, seed: interiorPoint(face.polygon), polygon: face.polygon.map(roundPoint), area: Math.round(face.area * 100) / 100 };
  });
  return rooms;
}

export const roomAt = (rooms, p) => rooms.filter(room => pointInPolygon(p, room.polygon)).sort((a, b) => a.area - b.area)[0] || null;

export function rectWalls(x0, z0, x1, z1, makeId, props = {}) {
  const pts = [[x0, z0], [x1, z0], [x1, z1], [x0, z1]];
  return pts.map((p, i) => ({ id: makeId('wall'), a: p, b: pts[(i + 1) % 4], thickness: .16, height: null, finish: {}, ...props }));
}

/** World data for an opening on its host wall. */
export function openingFrame(opening, wall) {
  const { dir, normal, length } = wallAxes(wall);
  return { centre: lerp(wall.a, wall.b, opening.t), dir, normal, length, along: opening.t * length };
}

export function clampOpeningOnWall(opening, wall, height) {
  const length = wallLength(wall);
  const width = Math.min(Math.max(opening.width, .4), Math.max(.4, length - .1));
  const h = Math.min(Math.max(opening.height, .4), height - .1);
  const sill = ['window'].includes(opening.kind) ? Math.min(Math.max(opening.sill ?? .9, 0), height - h - .05) : 0;
  const margin = (width / 2 + .04) / length;
  return { ...opening, width, height: h, sill, t: Math.min(Math.max(opening.t, margin), 1 - margin) };
}

/** Snap a plan point to wall ends, wall lines, an angle from `from`, then the grid. */
export function snapPoint(walls, p, { from = null, radius = .25, grid = .05, angles = true } = {}) {
  let best = null;
  for (const wall of walls) for (const end of [wall.a, wall.b]) {
    const d = dist(p, end);
    if (d < radius && (!best || d < best.d)) best = { d, point: end, kind: 'end' };
  }
  if (best) return { point: best.point, kind: 'end' };
  if (from && angles) {
    const v = sub(p, from), length = len(v);
    if (length > .05) {
      const angle = Math.atan2(v[1], v[0]), snapped = Math.round(angle / (Math.PI / 12)) * (Math.PI / 12);
      if (Math.abs(snapped - angle) < .06) {
        const l = Math.round(length / grid) * grid;
        return { point: roundPoint([from[0] + Math.cos(snapped) * l, from[1] + Math.sin(snapped) * l]), kind: 'angle' };
      }
    }
  }
  for (const wall of walls) {
    const hit = projectOnSegment(p, wall.a, wall.b);
    if (hit.distance < radius * .6 && hit.t > 0 && hit.t < 1) return { point: roundPoint(hit.point), kind: 'wall', wall };
  }
  return { point: [Math.round(p[0] / grid) * grid, Math.round(p[1] / grid) * grid].map(v => round(v)), kind: 'grid' };
}

export function nearestWall(walls, p, maxDistance = Infinity) {
  let best = null;
  for (const wall of walls) {
    const hit = projectOnSegment(p, wall.a, wall.b);
    if (hit.distance <= maxDistance && (!best || hit.distance < best.distance)) best = { wall, ...hit };
  }
  return best;
}

/** Move every wall end that sits at `from` to `to`, so connected walls stay joined. */
export function moveVertex(walls, from, to) {
  return walls.map(wall => ({ ...wall, a: same(wall.a, from) ? to : wall.a, b: same(wall.b, from) ? to : wall.b }));
}

export function homeBounds(doc) {
  const points = doc.walls.flatMap(wall => [wall.a, wall.b]);
  return points.length ? bounds(points) : { minX: -4, maxX: 4, minZ: -3, maxZ: 3 };
}
