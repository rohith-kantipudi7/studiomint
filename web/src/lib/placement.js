import { FURNITURE_CATALOG, defaultParams } from './catalog.js';
import { clampOpening, openingCenter } from './room.js';

// Furniture placement for a rectangular room. Item rotation is in degrees about +Y; each piece faces its local +Z.
const DEG = Math.PI / 180;
const CATALOG = Object.fromEntries(FURNITURE_CATALOG.map(item => [item.type, item]));
export const WALL_TYPES = new Set(FURNITURE_CATALOG.filter(item => item.against).map(item => item.type));
const GAP = .06;
const WALL_GAP = .03;
const PASSAGES = new Set(['door', 'double', 'slider', 'opening']);
// Pieces that never block circulation or other furniture.
// Pieces that only make sense next to their host; they are left out rather than put somewhere arbitrary.
const ANCHORED = new Set(['hood', 'curtains', 'tableLamp', 'nightstand']);
const SOFT = new Set(['rug', 'curtains', 'art']);
const WALLS = {
  north: { inward: [0, 1], rot: 0, along: [1, 0] },
  south: { inward: [0, -1], rot: 180, along: [1, 0] },
  west: { inward: [1, 0], rot: 90, along: [0, 1] },
  east: { inward: [-1, 0], rot: -90, along: [0, 1] },
};
const OPPOSITE = { north: 'south', south: 'north', east: 'west', west: 'east' };
// Pieces that are meant to tuck under or touch one another.
const TUCKS = { diningChair: ['diningTable', 'desk', 'island'], stool: ['table', 'desk', 'island'], chair: [], tableLamp: ['nightstand', 'sideTable', 'console', 'dresser', 'desk'] };

export const isCatalogType = type => Object.hasOwn(CATALOG, type);
export const defaultSize = type => {
  const base = CATALOG[type];
  return base ? { width: base.width, depth: base.depth, height: base.height } : { width: 1, depth: 1, height: 1 };
};
const round = (value, step = .01) => Math.round(value / step) * step;
const norm = angle => ((angle % 360) + 540) % 360 - 180;

export function frame(item) {
  const a = (item.rotation || 0) * DEG, c = Math.cos(a), s = Math.sin(a);
  return { right: [c, -s], front: [s, c], hw: item.size.width / 2, hd: item.size.depth / 2, cx: item.x, cz: item.z };
}
export function corners(item) {
  const f = frame(item);
  return [[1, 1], [1, -1], [-1, -1], [-1, 1]].map(([i, j]) => [f.cx + f.right[0] * f.hw * i + f.front[0] * f.hd * j, f.cz + f.right[1] * f.hw * i + f.front[1] * f.hd * j]);
}
function project(item, axis) {
  const f = frame(item), center = f.cx * axis[0] + f.cz * axis[1];
  const radius = f.hw * Math.abs(f.right[0] * axis[0] + f.right[1] * axis[1]) + f.hd * Math.abs(f.front[0] * axis[0] + f.front[1] * axis[1]);
  return [center - radius, center + radius];
}
/** Oriented rectangle overlap (separating axis test) with an optional clearance. */
export function overlaps(a, b, clearance = 0) {
  const fa = frame(a), fb = frame(b);
  for (const axis of [fa.right, fa.front, fb.right, fb.front]) {
    const [a0, a1] = project(a, axis), [b0, b1] = project(b, axis);
    if (a1 + clearance <= b0 || b1 + clearance <= a0) return false;
  }
  return true;
}
export function extents(item) {
  const a = (item.rotation || 0) * DEG, c = Math.abs(Math.cos(a)), s = Math.abs(Math.sin(a));
  return [c * item.size.width / 2 + s * item.size.depth / 2, s * item.size.width / 2 + c * item.size.depth / 2];
}
function inside(item, room, margin = .005) {
  const [hx, hz] = extents(item);
  return Math.abs(item.x) + hx <= room.width / 2 - margin + 1e-6 && Math.abs(item.z) + hz <= room.depth / 2 - margin + 1e-6;
}

function doorZones(doc) {
  return doc.openings.filter(o => PASSAGES.has(o.kind)).map(raw => {
    const o = clampOpening(raw, doc.room), [x, z] = openingCenter(o, doc.room), wall = WALLS[o.wall];
    return { id: o.id, type: 'doorway', x: x + wall.inward[0] * .45, z: z + wall.inward[1] * .45, rotation: wall.rot, y: 0, size: { width: o.width + .1, depth: .9, height: 2 } };
  });
}

const span = item => [item.y || 0, (item.y || 0) + item.size.height];
const stacked = (a, b) => { const [a0, a1] = span(a), [b0, b1] = span(b); return a1 <= b0 + .005 || b1 <= a0 + .005; };
const ignores = (a, b) => SOFT.has(a.type) || SOFT.has(b.type) || stacked(a, b) || TUCKS[a.type]?.includes(b.type) || TUCKS[b.type]?.includes(a.type);

/** Items (and door swing zones) that `item` would collide with. */
export function collisions(doc, item, clearance = GAP * .5) {
  const others = doc.items.filter(other => other.id !== item.id && !other.hidden && !ignores(item, other));
  const hits = others.filter(other => overlaps(item, other, clearance));
  if (!SOFT.has(item.type) && (item.y || 0) < 2) hits.push(...doorZones(doc).filter(zone => overlaps(item, zone)));
  return hits;
}

function windowConflict(doc, item, wallName) {
  if (item.type === 'curtains') return false;
  return doc.openings.some(raw => {
    if (raw.kind !== 'window' || raw.wall !== wallName) return false;
    const o = clampOpening(raw, doc.room), [x, z] = openingCenter(o, doc.room), along = WALLS[wallName].along;
    const centre = x * along[0] + z * along[1], s = item.x * along[0] + item.z * along[1];
    const [bottom, top] = span(item);
    return Math.abs(centre - s) < (o.width + item.size.width) / 2 && top > o.sill - .03 && bottom < o.sill + o.height;
  });
}

function valid(doc, item, wallName) {
  return inside(item, doc.room) && collisions(doc, item).length === 0 && !(wallName && windowConflict(doc, item, wallName));
}

function* wallSlots(doc, item, order, step = .1) {
  const { width, depth } = doc.room;
  for (const name of order) {
    const wall = WALLS[name], length = name === 'north' || name === 'south' ? width : depth;
    const reach = name === 'north' || name === 'south' ? depth : width;
    const limit = length / 2 - item.size.width / 2 - .02;
    if (limit < 0) continue;
    for (let i = 0; i <= Math.ceil(limit / step) * 2; i++) {
      const s = Math.min(limit, Math.ceil(i / 2) * step) * (i % 2 ? 1 : -1);
      const back = reach / 2 - item.size.depth / 2 - WALL_GAP;
      yield { x: wall.inward[0] * -back + wall.along[0] * s, z: wall.inward[1] * -back + wall.along[1] * s, rotation: wall.rot, wall: name };
    }
  }
}

function wallsWithout(doc, kinds) {
  const blocked = new Set(doc.openings.filter(o => kinds.includes(o.kind) || (kinds.includes('door') && PASSAGES.has(o.kind))).map(o => o.wall));
  return Object.keys(WALLS).sort((a, b) => Number(blocked.has(a)) - Number(blocked.has(b)));
}
const preferred = (first, rest) => [...new Set([...first, ...rest])];
const find = (doc, ...types) => types.map(type => doc.items.find(item => item.type === type && !item.hidden)).find(Boolean);
const all = (doc, type) => doc.items.filter(item => item.type === type && !item.hidden);
const wallOf = item => Object.entries(WALLS).find(([, wall]) => norm(wall.rot - item.rotation) === 0)?.[0];
const windowWalls = doc => doc.openings.filter(o => o.kind === 'window').map(o => o.wall);

function relative(anchor, right, forward, turn = 0, extra = {}) {
  const f = frame(anchor);
  return { x: anchor.x + f.right[0] * right + f.front[0] * forward, z: anchor.z + f.right[1] * right + f.front[1] * forward, rotation: norm(anchor.rotation + turn), ...extra };
}
/** Same wall line as `anchor`, backs flush. */
const flush = (anchor, item, right = 0, extra = {}) => relative(anchor, right, -(anchor.size.depth / 2 - item.size.depth / 2), 0, { wall: wallOf(anchor), ...extra });
function hobOffset(base) {
  const n = Math.max(1, Math.round(base.size.width / .6)), mw = base.size.width / n, params = base.params || {};
  const sink = params.sink !== false ? Math.min(n - 1, n > 2 ? 1 : 0) : -1;
  let hob = n - 2; if (hob === sink) hob = n - 1 === sink ? -1 : n - 1; if (hob < 0) hob = sink === 0 ? Math.min(1, n - 1) : 0;
  return -base.size.width / 2 + mw * (hob + .5);
}

function corner(doc, item, nearWindows = false, turn = 0) {
  const { width, depth } = doc.room;
  let list = [[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([i, j]) => {
    // Angle corner pieces towards the middle of the room.
    const rotation = norm((j < 0 ? 0 : 180) + i * j * turn);
    const [hx, hz] = extents({ ...item, rotation });
    return { x: i * (width / 2 - hx - .08), z: j * (depth / 2 - hz - .08), rotation };
  });
  if (nearWindows) {
    const windows = doc.openings.filter(o => o.kind === 'window').map(o => openingCenter(clampOpening(o, doc.room), doc.room));
    const distance = point => Math.min(Infinity, ...windows.map(([x, z]) => Math.hypot(point.x - x, point.z - z)));
    list = list.sort((a, b) => distance(a) - distance(b));
  }
  return list;
}

/** Ordered candidate positions for a new piece, following how a designer would arrange the room. */
function* candidates(doc, item) {
  const sofa = find(doc, 'sofa'), bed = find(doc, 'bed'), table = find(doc, 'table'), dining = find(doc, 'diningTable'), desk = find(doc, 'desk');
  const lengthOrder = ['north', 'south', 'west', 'east'].sort((a, b) => (b === 'north' || b === 'south' ? doc.room.width : doc.room.depth) - (a === 'north' || a === 'south' ? doc.room.width : doc.room.depth));
  switch (item.type) {
    case 'sofa': yield* wallSlots(doc, item, preferred(['north'], wallsWithout(doc, ['door', 'window']))); break;
    case 'bed': {
      const order = preferred(['north'], wallsWithout(doc, ['window', 'door']));
      // Prefer spots that leave room for a bedside table on each side.
      const reserve = { ...item.size, width: item.size.width + 1.2 };
      for (const spot of wallSlots(doc, { ...item, size: reserve }, order)) yield { ...spot, reserve };
      yield* wallSlots(doc, item, order);
      break;
    }
    case 'desk': yield* wallSlots(doc, item, preferred(doc.openings.filter(o => o.kind === 'window').map(o => o.wall), ['north', ...lengthOrder])); break;
    case 'cabinet': {
      const anchor = sofa || bed, facing = anchor && OPPOSITE[wallOf(anchor)];
      yield* wallSlots(doc, item, preferred(facing ? [facing] : [], wallsWithout(doc, ['door', 'window'])));
      break;
    }
    case 'shelf': yield* wallSlots(doc, item, preferred(['east', 'west'], wallsWithout(doc, ['window', 'door']))); break;
    case 'rug':
      if (sofa) yield relative(sofa, 0, sofa.size.depth / 2 + item.size.depth / 2 - .38);
      if (bed) yield relative(bed, 0, .35);
      if (dining) yield { x: dining.x, z: dining.z, rotation: dining.rotation };
      yield { x: 0, z: 0, rotation: 0 }; yield { x: 0, z: 0, rotation: 90 };
      break;
    case 'table':
      if (sofa) yield relative(sofa, 0, sofa.size.depth / 2 + .45 + item.size.depth / 2);
      yield { x: 0, z: 0, rotation: 0 };
      break;
    case 'diningTable':
      yield { x: 0, z: 0, rotation: doc.room.width >= doc.room.depth ? 0 : 90 };
      yield { x: 0, z: .4, rotation: 0 }; yield { x: 0, z: -.4, rotation: 0 };
      break;
    case 'chair':
      if (sofa) {
        const reach = sofa.size.depth / 2 + .45 + (table ? table.size.depth : .6) + .5 + item.size.depth / 2;
        for (const side of [1, -1]) yield relative(sofa, side * .7, reach, 180 + side * 22);
        for (const side of [1, -1]) yield relative(sofa, side * (sofa.size.width / 2 + item.size.width / 2 + .45), sofa.size.depth / 2 + .5, side * -50);
      }
      if (bed) yield* corner(doc, item, true, 35);
      yield* corner(doc, item, true, 40);
      break;
    case 'diningChair':
      if (dining) {
        const per = Math.max(1, Math.floor(dining.size.width / .62)), push = dining.size.depth / 2 + item.size.depth / 2 - .14;
        for (let i = 0; i < per; i++) {
          const along = (i - (per - 1) / 2) * .62;
          yield relative(dining, along, push, 180); yield relative(dining, along, -push, 0);
        }
        const end = dining.size.width / 2 + item.size.depth / 2 - .1;
        yield relative(dining, end, 0, -90); yield relative(dining, -end, 0, 90);
      }
      if (desk) yield relative(desk, 0, desk.size.depth / 2 + item.size.depth / 2 - .12, 180);
      break;
    case 'stool': {
      const island = find(doc, 'island');
      if (island) for (const along of [0, -.55, .55, -1.1, 1.1]) yield relative(island, along, -(island.size.depth / 2 + item.size.depth / 2 - .22));
      if (bed) for (const side of [1, -1]) yield relative(bed, side * (bed.size.width / 2 + .1 + item.size.width / 2), -bed.size.depth / 2 + item.size.depth / 2 + .08);
      if (sofa) for (const side of [1, -1]) yield relative(sofa, side * (sofa.size.width / 2 + .1 + item.size.width / 2), 0);
      yield* corner(doc, item);
      break;
    }
    case 'bench':
      if (bed) yield relative(bed, 0, bed.size.depth / 2 + .12 + item.size.depth / 2);
      if (dining) yield relative(dining, 0, -(dining.size.depth / 2 + item.size.depth / 2 - .1));
      yield* wallSlots(doc, item, wallsWithout(doc, ['door']));
      break;
    case 'lamp':
      if (sofa) for (const side of [-1, 1]) yield relative(sofa, side * (sofa.size.width / 2 + .14 + item.size.width / 2), -sofa.size.depth / 2 + item.size.depth / 2 + .04);
      if (bed) for (const side of [-1, 1]) yield relative(bed, side * (bed.size.width / 2 + .14 + item.size.width / 2), -bed.size.depth / 2 + item.size.depth / 2 + .5);
      if (desk) for (const side of [-1, 1]) yield relative(desk, side * (desk.size.width / 2 + .12 + item.size.width / 2), 0);
      yield* corner(doc, item);
      break;
    case 'plant': yield* corner(doc, item, true); break;
    case 'sectional': yield* wallSlots(doc, item, preferred(['north'], wallsWithout(doc, ['door', 'window']))); break;
    case 'tvUnit': case 'tv': {
      const unit = item.type === 'tv' && find(doc, 'tvUnit');
      if (unit) { yield flush(unit, item, 0, { y: (unit.y || 0) + unit.size.height + .3 }); break; }
      const anchor = find(doc, 'sofa', 'sectional'), facing = anchor && OPPOSITE[wallOf(anchor)];
      yield* wallSlots(doc, item, preferred(facing ? [facing] : [], wallsWithout(doc, ['door', 'window'])));
      break;
    }
    case 'sideTable':
      for (const anchor of [find(doc, 'sofa', 'sectional'), ...all(doc, 'chair')].filter(Boolean)) for (const side of [1, -1]) yield relative(anchor, side * (anchor.size.width / 2 + .08 + item.size.width / 2), anchor.type === 'chair' ? 0 : .05);
      yield* corner(doc, item);
      break;
    case 'kitchenBase': yield* wallSlots(doc, item, wallsWithout(doc, ['door', 'window'])); break;
    case 'kitchenWall': case 'hood': {
      const base = find(doc, 'kitchenBase');
      if (base) {
        if (item.type === 'hood') yield flush(base, item, hobOffset(base), { y: CATALOG.hood.elevation });
        else {
          // Fill the base run's width, leaving room for the hood and any uppers already hung.
          let free = [[-base.size.width / 2, base.size.width / 2]];
          for (const other of doc.items.filter(entry => ['hood', 'kitchenWall'].includes(entry.type) && wallOf(entry) === wallOf(base))) {
            const f = frame(base), s = (other.x - base.x) * f.right[0] + (other.z - base.z) * f.right[1], half = other.size.width / 2 + .03;
            free = free.flatMap(([a, b]) => [[a, Math.min(b, s - half)], [Math.max(a, s + half), b]]).filter(([a, b]) => b - a >= .3);
          }
          for (const [a, b] of free.sort((p, q) => (q[1] - q[0]) - (p[1] - p[0]))) {
            const size = { ...item.size, width: Math.floor((b - a) * 20) / 20 };
            yield flush(base, { ...item, size }, (a + b) / 2, { y: CATALOG.kitchenWall.elevation, size });
          }
        }
      }
      yield* wallSlots(doc, item, wallsWithout(doc, ['door', 'window']));
      break;
    }
    case 'kitchenTall': case 'fridge': {
      const base = find(doc, 'kitchenBase');
      if (base) for (const side of item.type === 'fridge' ? [1, -1] : [-1, 1]) yield flush(base, item, side * (base.size.width / 2 + item.size.width / 2 + .02));
      yield* wallSlots(doc, item, wallsWithout(doc, ['door', 'window']));
      break;
    }
    case 'island': {
      const base = find(doc, 'kitchenBase');
      if (base) for (const gap of [1.1, 1.0, .95]) yield relative(base, 0, base.size.depth / 2 + gap + item.size.depth / 2, 180);
      yield { x: 0, z: 0, rotation: 0 };
      break;
    }
    case 'wardrobe': case 'dresser': case 'bookcase': case 'shoeRack': case 'prayer': case 'crockery': case 'console': case 'washer': case 'stairs': {
      const bedWall = bed && wallOf(bed);
      yield* wallSlots(doc, item, wallsWithout(doc, ['window', 'door']).filter(name => name !== bedWall).concat(bedWall ? [bedWall] : []));
      break;
    }
    case 'nightstand':
      if (bed) for (const side of [1, -1]) yield relative(bed, side * (bed.size.width / 2 + .06 + item.size.width / 2), -bed.size.depth / 2 + item.size.depth / 2 + .04);
      break;
    case 'tableLamp':
      for (const host of [...all(doc, 'nightstand'), find(doc, 'sideTable'), find(doc, 'console'), find(doc, 'desk')].filter(Boolean)) yield { x: host.x, z: host.z, rotation: host.rotation, y: host.size.height + (host.y || 0) };
      yield* corner(doc, item);
      break;
    case 'vanity': yield* wallSlots(doc, item, wallsWithout(doc, ['door', 'window'])); break;
    case 'mirror': {
      const host = find(doc, 'vanity', 'dresser', 'console');
      if (host) yield flush(host, item, 0, { y: (host.y || 0) + host.size.height + (host.type === 'dresser' ? .15 : .25) });
      yield* wallSlots(doc, { ...item, y: CATALOG.mirror.elevation }, wallsWithout(doc, ['door', 'window']));
      break;
    }
    case 'wc': case 'shower': case 'bathtub': {
      const order = wallsWithout(doc, ['door']);
      for (const name of order) {
        const slots = [...wallSlots(doc, item, [name], .05)];
        const extremes = slots.sort((a, b) => Math.abs(b.x * WALLS[name].along[0] + b.z * WALLS[name].along[1]) - Math.abs(a.x * WALLS[name].along[0] + a.z * WALLS[name].along[1]));
        yield* item.type === 'wc' ? slots : extremes;
      }
      break;
    }
    case 'pendant': case 'ceilingFan': {
      const anchor = item.type === 'pendant' ? find(doc, 'island', 'diningTable', 'table') : null;
      if (anchor) for (const along of anchor.size.width > 1.4 ? [-anchor.size.width / 4, anchor.size.width / 4, 0] : [0]) yield relative(anchor, along, 0);
      yield { x: 0, z: 0, rotation: 0 };
      break;
    }
    case 'sconce':
      if (bed) for (const side of [1, -1]) yield flush(bed, item, side * (bed.size.width / 2 + .32), { y: CATALOG.sconce.elevation });
      yield* wallSlots(doc, item, wallsWithout(doc, ['door']));
      break;
    case 'curtains':
      for (const raw of doc.openings.filter(o => o.kind === 'window')) {
        const o = clampOpening(raw, doc.room), [x, z] = openingCenter(o, doc.room), wall = WALLS[o.wall];
        const size = { ...item.size, width: o.width + .5, height: Math.min(doc.room.height - .1, Math.max(o.sill + o.height + .3, 2.2)) };
        const back = item.size.depth / 2 + .015;
        yield { x: x + wall.inward[0] * back, z: z + wall.inward[1] * back, rotation: wall.rot, size, y: 0 };
      }
      break;
    case 'art': {
      const host = find(doc, 'sofa', 'sectional', 'bed', 'cabinet', 'console', 'crockery');
      if (host) yield flush(host, item, 0, { y: Math.max((host.y || 0) + host.size.height + .25, 1.1) });
      yield* wallSlots(doc, { ...item, y: CATALOG.art.elevation }, wallsWithout(doc, ['door', 'window']));
      break;
    }
    case 'ac': yield* wallSlots(doc, { ...item, y: CATALOG.ac.elevation }, preferred(wallsWithout(doc, ['window']), [])); break;
    case 'column': yield* corner(doc, item); break;
    case 'beam': yield { x: 0, z: 0, rotation: 0, size: { ...item.size, width: doc.room.width } }; break;
    default:
      if (WALL_TYPES.has(item.type)) yield* wallSlots(doc, item, wallsWithout(doc, ['door']));
      yield { x: 0, z: 0, rotation: 0 };
  }
}

function search(doc, item) {
  const step = .1, { width, depth } = doc.room;
  let best = null;
  for (const rotation of [item.rotation || 0, 90, 0, 180, -90]) {
    for (let x = -width / 2; x <= width / 2; x += step) {
      for (let z = -depth / 2; z <= depth / 2; z += step) {
        const probe = { ...item, x: round(x), z: round(z), rotation };
        const cost = Math.hypot(x - item.x, z - item.z);
        if ((!best || cost < best.cost) && valid(doc, probe)) best = { probe, cost };
      }
    }
    if (best) return best.probe;
  }
  return null;
}

/** Slide (and if needed shrink) a soft piece such as a rug so it lies wholly inside the room. */
function fitInside(item, room) {
  const quarter = Math.abs(Math.sin((item.rotation || 0) * DEG)) > .7;
  const maxW = (quarter ? room.depth : room.width) - .3, maxD = (quarter ? room.width : room.depth) - .3;
  const size = { ...item.size, width: Math.min(item.size.width, maxW), depth: Math.min(item.size.depth, maxD) };
  const next = { ...item, size }, [hx, hz] = extents(next);
  return { ...next, x: round(Math.min(Math.max(next.x, -room.width / 2 + hx + .1), room.width / 2 - hx - .1)), z: round(Math.min(Math.max(next.z, -room.depth / 2 + hz + .1), room.depth / 2 - hz - .1)) };
}

/** Default lift for a piece: its catalog elevation, or the underside of the ceiling for ceiling pieces. */
export function defaultLift(type, roomHeight, size = defaultSize(type)) {
  const entry = CATALOG[type];
  if (entry?.mount === 'ceiling') return Math.max(0, roomHeight - size.height);
  return entry?.elevation ?? 0;
}

/** Choose a considered, collision-free position for `item` inside `doc` (null when an anchored piece has no home). */
export function placeItem(doc, item) {
  let firstInside = null;
  const base = { ...item, y: item.y ?? defaultLift(item.type, doc.room.height, item.size) };
  for (const spot of candidates(doc, base)) {
    const size = spot.size || base.size;
    const y = spot.y ?? (CATALOG[item.type]?.mount === 'ceiling' ? defaultLift(item.type, doc.room.height, size) : base.y);
    let probe = { ...base, size, y, x: round(spot.x), z: round(spot.z), rotation: norm(spot.rotation) };
    if (item.type === 'rug') probe = fitInside(probe, doc.room);
    if (spot.reserve && !valid(doc, { ...probe, size: spot.reserve }, spot.wall)) continue;
    if (valid(doc, probe, spot.wall)) return probe;
    if (!firstInside && inside(probe, doc.room)) firstInside = probe;
  }
  if (ANCHORED.has(item.type)) return null;
  return search(doc, firstInside || { ...base, x: 0, z: 0, rotation: 0 }) || firstInside || { ...base, x: 0, z: 0, rotation: 0 };
}

/**
 * Constrain a drag: grid snap, keep inside the walls and, for wall pieces, magnetise
 * their back to the nearest wall and face them into the room.
 */
export function resolveMove(doc, item, x, z, { snap = true } = {}) {
  let next = { ...item, x: snap ? round(x, .05) : x, z: snap ? round(z, .05) : z };
  if (WALL_TYPES.has(item.type)) {
    const { width, depth } = doc.room, threshold = .35;
    const distances = {
      north: next.z + depth / 2 - item.size.depth / 2, south: depth / 2 - next.z - item.size.depth / 2,
      west: next.x + width / 2 - item.size.depth / 2, east: width / 2 - next.x - item.size.depth / 2,
    };
    const [name, distance] = Object.entries(distances).sort((a, b) => a[1] - b[1])[0];
    if (distance < threshold) {
      const wall = WALLS[name], back = (name === 'north' || name === 'south' ? depth : width) / 2 - item.size.depth / 2 - WALL_GAP;
      next = { ...next, rotation: wall.rot };
      if (wall.inward[1]) next.z = -wall.inward[1] * back; else next.x = -wall.inward[0] * back;
    }
  }
  const [hx, hz] = extents(next), { width, depth } = doc.room;
  next.x = Math.min(Math.max(next.x, -width / 2 + hx), width / 2 - hx);
  next.z = Math.min(Math.max(next.z, -depth / 2 + hz), depth / 2 - hz);
  return { ...next, collides: collisions(doc, next).length > 0 };
}

/** Furnish a room in order, each piece aware of those placed before it. */
export function autoFurnish(doc, types, makeId) {
  const working = { ...doc, items: [...doc.items] };
  for (const entry of types) {
    const spec = typeof entry === 'string' ? { type: entry } : entry;
    const item = placeItem(working, { id: makeId(), type: spec.type, x: 0, z: 0, rotation: 0, size: spec.size || defaultSize(spec.type), params: { ...defaultParams(spec.type), ...(spec.params || {}) }, finish: { ...(spec.finish || {}) }, locked: false, hidden: false });
    if (item) working.items.push(item);
  }
  return working.items;
}
