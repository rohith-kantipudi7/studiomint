import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { APPLIANCE_FINISHES, FABRIC_FINISHES, FRONT_FINISHES, METAL_FINISHES, TOP_FINISHES, WOOD_FINISHES, loadSet } from '../three/surfaces.js';

// Parametric interiors built to their exact size. Local origin: centre of the footprint on the floor; the front faces +Z.
const TILE = .8;
const cache = new Map();
const glowMaterials = new Set();

function material(key, make) {
  if (!cache.has(key)) cache.set(key, make());
  return cache.get(key);
}
function finishMaterial(list, id, fallback, extra = {}) {
  const finish = list.find(entry => entry.id === id) || list.find(entry => entry.id === fallback) || list[0];
  return material(`${list === FRONT_FINISHES ? 'front' : list === TOP_FINISHES ? 'top' : list === METAL_FINISHES ? 'metal' : list === APPLIANCE_FINISHES ? 'appliance' : list === WOOD_FINISHES ? 'wood' : 'fabric'}:${finish.id}`, () => {
    const result = new THREE.MeshStandardMaterial({ color: finish.color, roughness: finish.roughness ?? .6, metalness: finish.metalness ?? 0, ...extra });
    if (finish.set) loadSet(finish.set).then(set => { if (!set) return; result.map = set.map; result.normalMap = set.normalMap; result.normalScale.set(.4, .4); result.needsUpdate = true; });
    return result;
  });
}
const fixed = {
  shadow: () => material('shadow', () => new THREE.MeshStandardMaterial({ color: '#2a2724', roughness: .9 })),
  ceramic: () => material('ceramic', () => new THREE.MeshPhysicalMaterial({ color: '#f6f4ef', roughness: .12, clearcoat: .6 })),
  plaster: () => material('plaster', () => new THREE.MeshStandardMaterial({ color: '#efebe2', roughness: .92 })),
  glass: () => material('glass', () => new THREE.MeshPhysicalMaterial({ color: '#dfe9e6', roughness: .04, transmission: .9, thickness: .01, transparent: true, opacity: .28, ior: 1.5 })),
  tinted: () => material('tinted', () => new THREE.MeshPhysicalMaterial({ color: '#b9c3bf', roughness: .08, transparent: true, opacity: .45 })),
  mirror: () => material('mirror', () => new THREE.MeshStandardMaterial({ color: '#dfe5e6', roughness: .03, metalness: 1, envMapIntensity: 1.4 })),
  blackGlass: () => material('blackGlass', () => new THREE.MeshStandardMaterial({ color: '#111213', roughness: .1, metalness: .4 })),
  screen: () => material('screen', () => new THREE.MeshStandardMaterial({ color: '#0d0f10', roughness: .15, emissive: '#1c2a33', emissiveIntensity: .25 })),
  glow: () => material('glow', () => { const m = new THREE.MeshStandardMaterial({ color: '#fff1d6', emissive: '#ffcf8a', emissiveIntensity: .4, roughness: .8, side: THREE.DoubleSide }); glowMaterials.add(m); return m; }),
  shade: () => material('shade', () => { const m = new THREE.MeshStandardMaterial({ color: '#f3ead8', emissive: '#ffcf8f', emissiveIntensity: .2, roughness: .95, side: THREE.DoubleSide }); glowMaterials.add(m); return m; }),
  white: () => material('white', () => new THREE.MeshStandardMaterial({ color: '#f1f0ec', roughness: .35 })),
};

/** Warm emissive parts brighten as the evening draws in (0 day → 1 evening). */
export function setGlow(amount) {
  for (const m of glowMaterials) m.emissiveIntensity = .25 + amount * 2.2;
}

function boxGeometry(w, h, d) {
  const geometry = new THREE.BoxGeometry(w, h, d), uv = geometry.attributes.uv;
  const faces = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]];
  for (let face = 0; face < 6; face++) for (let v = 0; v < 4; v++) {
    const i = face * 4 + v;
    uv.setXY(i, uv.getX(i) * faces[face][0] / TILE, uv.getY(i) * faces[face][1] / TILE);
  }
  return geometry;
}

class Kit {
  constructor(finish = {}) {
    this.group = new THREE.Group();
    this.m = {
      front: finishMaterial(FRONT_FINISHES, finish.front, 'white'),
      body: finishMaterial(FRONT_FINISHES, finish.front, 'white'),
      top: finishMaterial(TOP_FINISHES, finish.top, 'quartz'),
      metal: finishMaterial(METAL_FINISHES, finish.metal, 'black'),
      appliance: finishMaterial(APPLIANCE_FINISHES, finish.appliance, 'steel'),
      fabric: finishMaterial(FABRIC_FINISHES, finish.fabric, 'linen', { roughness: .96 }),
      wood: finishMaterial(WOOD_FINISHES, finish.wood, 'oak', { roughness: .55 }),
      ...Object.fromEntries(Object.entries(fixed).map(([key, make]) => [key, make()])),
    };
  }
  add(mesh, shadows = true) { mesh.castShadow = shadows; mesh.receiveShadow = true; this.group.add(mesh); return mesh; }
  box(w, h, d, x, y, z, m, rotation) {
    const mesh = new THREE.Mesh(boxGeometry(Math.max(w, .001), Math.max(h, .001), Math.max(d, .001)), m);
    mesh.position.set(x, y, z); if (rotation) mesh.rotation.set(...rotation);
    return this.add(mesh);
  }
  rounded(w, h, d, x, y, z, m, radius = .04) {
    const mesh = new THREE.Mesh(new RoundedBoxGeometry(w, h, d, 3, Math.min(radius, w / 2.2, h / 2.2, d / 2.2)), m);
    mesh.position.set(x, y, z); return this.add(mesh);
  }
  cyl(rt, rb, h, x, y, z, m, segments = 28, rotation) {
    const mesh = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, segments), m);
    mesh.position.set(x, y, z); if (rotation) mesh.rotation.set(...rotation);
    return this.add(mesh);
  }
  mesh(geometry, m, position = [0, 0, 0], rotation) {
    const mesh = new THREE.Mesh(geometry, m); mesh.position.set(...position); if (rotation) mesh.rotation.set(...rotation);
    return this.add(mesh);
  }
  /** A door or drawer front with its handle. `side` is the hinge side for doors. */
  front(x, y, w, h, z, { kind = 'door', handle = 'bar', side = 'left', at = 'top', m = this.m.front, facing = 1 } = {}) {
    this.box(w - .004, h - .004, .018, x, y + h / 2, z + facing * .009, m);
    const hz = z + facing * .026;
    if (handle === 'groove') { this.box(w - .004, .012, .01, x, y + h - .006, z + facing * .004, this.m.shadow); return; }
    if (kind === 'drawer') {
      if (handle === 'knob') this.cyl(.013, .013, .025, x, y + h - .07, hz, this.m.metal, 16, [Math.PI / 2, 0, 0]);
      else this.box(Math.min(.32, w * .5), .012, .016, x, y + h - .06, hz, this.m.metal);
      return;
    }
    const hx = x + (side === 'left' ? w / 2 - .045 : -w / 2 + .045);
    const hy = at === 'bottom' ? y + .14 : at === 'middle' ? y + h / 2 : y + h - .22;
    if (handle === 'knob') this.cyl(.013, .013, .025, hx, hy, hz, this.m.metal, 16, [Math.PI / 2, 0, 0]);
    else this.box(.012, Math.min(.3, h * .45), .016, hx, hy, hz, this.m.metal);
  }
}

const rng = seed => () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };

function doorsAcross(k, x0, width, y, h, z, count, options) {
  const w = width / count;
  for (let i = 0; i < count; i++) k.front(x0 + w * (i + .5), y, w, h, z, { ...options, side: count === 1 ? 'right' : i % 2 ? 'right' : 'left' });
}

const builders = {
  kitchenBase(k, { width: w, depth: d, height: h }, p) {
    const plinth = .1, top = .04, ch = h - plinth - top, zf = d / 2 - .03;
    k.box(w - .02, plinth, d - .1, 0, plinth / 2, -.03, k.m.shadow);
    k.box(w, ch, d - .03, 0, plinth + ch / 2, -.015, k.m.body);
    k.box(w, top, d + .02, 0, h - top / 2, .01, k.m.top);
    const n = Math.max(1, Math.round(w / .6)), mw = w / n;
    const sink = p.sink ? Math.min(n - 1, n > 2 ? 1 : 0) : -1;
    let hob = p.hob ? n - 2 : -1;
    if (hob === sink) hob = n - 1 === sink ? -1 : n - 1;
    if (hob < 0 && p.hob && n > 1) hob = sink === 0 ? 1 : 0;
    for (let i = 0; i < n; i++) {
      const cx = -w / 2 + mw * (i + .5);
      const drawers = p.fronts === 'drawers' || (p.fronts === 'mix' && i !== sink && (i === hob || i % 2 === 0));
      if (drawers) {
        let y = plinth + ch;
        for (const share of [.24, .32, .44]) { const fh = ch * share; y -= fh; k.front(cx, y, mw, fh, zf, { kind: 'drawer', handle: p.handle }); }
      } else doorsAcross(k, cx - mw / 2, mw, plinth, ch, zf, mw > .7 ? 2 : 1, { handle: p.handle });
      if (i === sink) {
        k.box(.54, .004, .44, cx, h + .002, .02, k.m.appliance);
        k.box(.46, .006, .36, cx, h + .004, .03, k.m.shadow);
        k.cyl(.014, .018, .26, cx, h + .13, -d / 2 + .1, k.m.metal, 16);
        k.box(.022, .022, .2, cx, h + .25, -d / 2 + .19, k.m.metal);
      }
      if (i === hob) {
        k.box(Math.min(.58, mw - .04), .006, .5, cx, h + .003, .02, k.m.blackGlass);
        for (const [ox, oz, r] of [[-.13, -.1, .085], [.13, -.1, .07], [-.13, .13, .065], [.13, .13, .09]]) k.mesh(new THREE.TorusGeometry(r, .003, 6, 40), k.m.shadow, [cx + ox, h + .007, .02 + oz], [Math.PI / 2, 0, 0]);
      }
    }
  },
  kitchenWall(k, { width: w, depth: d, height: h }, p) {
    k.box(w, h, d - .02, 0, h / 2, -.01, k.m.body);
    const n = Math.max(1, Math.round(w / .6)), mw = w / n;
    if (p.glass) for (let i = 1; i < 3; i++) k.box(w - .04, .015, d - .06, 0, h * i / 3, -.02, k.m.white);
    for (let i = 0; i < n; i++) doorsAcross(k, -w / 2 + mw * i, mw, 0, h, d / 2 - .02, mw > .7 ? 2 : 1, { handle: p.handle, at: 'bottom', m: p.glass ? k.m.tinted : k.m.front });
    k.box(w - .06, .008, .03, 0, -.004, d / 2 - .07, k.m.glow);
  },
  kitchenTall(k, { width: w, depth: d, height: h }, p) {
    const plinth = .1, zf = d / 2 - .02;
    k.box(w - .02, plinth, d - .1, 0, plinth / 2, -.03, k.m.shadow);
    k.box(w, h - plinth, d - .02, 0, plinth + (h - plinth) / 2, -.01, k.m.body);
    if (p.oven) {
      k.front(0, plinth, w, .72, zf, { kind: 'drawer', handle: p.handle });
      k.box(w - .02, .6, .02, 0, plinth + .74 + .3, zf + .01, k.m.blackGlass);
      k.box(w - .1, .02, .03, 0, plinth + .74 + .52, zf + .035, k.m.appliance);
      k.front(0, plinth + 1.36, w, h - plinth - 1.36, zf, { handle: p.handle, at: 'bottom' });
    } else {
      k.front(0, plinth, w, (h - plinth) * .55, zf, { handle: p.handle, at: 'top' });
      k.front(0, plinth + (h - plinth) * .55, w, (h - plinth) * .45, zf, { handle: p.handle, at: 'bottom' });
    }
  },
  island(k, { width: w, depth: d, height: h }, p) {
    const over = p.seating ? Math.min(.32, d * .35) : 0, cd = d - over, plinth = .1, top = .04, ch = h - plinth - top;
    k.box(w - .06, plinth, cd - .1, 0, plinth / 2, over / 2, k.m.shadow);
    k.box(w, ch, cd, 0, plinth + ch / 2, over / 2, k.m.body);
    k.box(w + .02, top, d + .02, 0, h - top / 2, 0, k.m.top);
    const n = Math.max(1, Math.round(w / .6)), mw = w / n;
    for (let i = 0; i < n; i++) {
      const cx = -w / 2 + mw * (i + .5);
      if (i % 2 === 0) { let y = plinth + ch; for (const share of [.3, .7]) { const fh = ch * share; y -= fh; k.front(cx, y, mw, fh, d / 2, { kind: 'drawer', handle: p.handle }); } }
      else doorsAcross(k, cx - mw / 2, mw, plinth, ch, d / 2, 1, { handle: p.handle });
    }
  },
  fridge(k, { width: w, depth: d, height: h }, p) {
    k.rounded(w, h, d, 0, h / 2, 0, k.m.appliance, .02);
    const z = d / 2 + .002;
    if (p.doors === 'french') {
      k.box(.004, h - .72, .004, 0, .72 + (h - .72) / 2, z, k.m.shadow);
      k.box(w - .02, .004, .004, 0, .7, z, k.m.shadow);
      for (const s of [-1, 1]) k.box(.018, .5, .03, s * .05, 1.2, z + .02, k.m.metal);
      k.box(w * .5, .018, .03, 0, .6, z + .02, k.m.metal);
    } else {
      k.box(w - .02, .004, .004, 0, .62, z, k.m.shadow);
      k.box(.018, .5, .03, w / 2 - .06, 1.1, z + .02, k.m.metal);
      k.box(.018, .25, .03, w / 2 - .06, .4, z + .02, k.m.metal);
    }
  },
  hood(k, { width: w, depth: d, height: h }) {
    k.box(w, .08, d, 0, .04, 0, k.m.metal);
    k.box(w - .04, .004, d - .04, 0, -.001, 0, k.m.glow);
    k.box(.3, h - .08, .26, 0, .08 + (h - .08) / 2, -d / 2 + .13, k.m.metal);
  },
  wardrobe(k, { width: w, depth: d, height: h }, p) {
    const plinth = .08, loft = p.loft ? Math.min(.55, h * .22) : 0, main = h - plinth - loft, zf = d / 2 - .02;
    k.box(w - .02, plinth, d - .08, 0, plinth / 2, -.02, k.m.shadow);
    k.box(w, h - plinth, d - .02, 0, plinth + (h - plinth) / 2, -.01, k.m.body);
    const n = Math.max(2, Math.round(w / .5));
    if (p.open) {
      k.box(w - .04, main - .02, .01, 0, plinth + main / 2, -d / 2 + .02, k.m.white);
      const bays = Math.max(1, Math.round(w / .9)), bw = w / bays, random = rng(7);
      for (let b = 0; b < bays; b++) {
        const x0 = -w / 2 + bw * b;
        if (b) k.box(.018, main, d - .06, x0, plinth + main / 2, -.01, k.m.body);
        if (b % 2 === 0) {
          k.cyl(.012, .012, bw - .06, x0 + bw / 2, plinth + main - .12, -.02, k.m.metal, 12, [0, 0, Math.PI / 2]);
          const count = Math.floor((bw - .08) / .07);
          for (let g = 0; g < count; g++) {
            const tone = ['#e7e1d6', '#9eab92', '#2f3d4c', '#c08e72', '#f4f1ea', '#5d5a56'][Math.floor(random() * 6)];
            k.box(.03, .75 + random() * .35, .44, x0 + .06 + g * .07, plinth + main - .14 - .45, -.02, material(`garment${tone}`, () => new THREE.MeshStandardMaterial({ color: tone, roughness: .95 })));
          }
          k.front(x0 + bw / 2, plinth, bw, .45, zf, { kind: 'drawer', handle: p.handle });
        } else for (let s = 1; s < 6; s++) {
          k.box(bw - .04, .018, d - .08, x0 + bw / 2, plinth + main * s / 6, -.02, k.m.body);
          k.box(bw * .6, .1, d * .55, x0 + bw / 2, plinth + main * s / 6 + .06, -.02, material('folded', () => new THREE.MeshStandardMaterial({ color: '#d9d2c3', roughness: 1 })));
        }
      }
    } else if (p.style === 'sliding') {
      const pw = w / 2 + .03;
      [-1, 1].forEach((side, i) => {
        const x = side * (w / 4 - .015), z = zf + (i ? .028 : 0);
        k.box(pw, main - .01, .018, x, plinth + main / 2, z + .009, p.mirror && i === 0 ? k.m.mirror : k.m.front);
        for (const edge of [-1, 1]) k.box(.022, main - .01, .026, x + edge * (pw / 2 - .011), plinth + main / 2, z + .013, k.m.metal);
      });
      k.box(w, .04, .07, 0, plinth + main - .02, zf + .02, k.m.metal);
    } else {
      const dw = w / n;
      for (let i = 0; i < n; i++) k.front(-w / 2 + dw * (i + .5), plinth, dw, main, zf, { handle: p.handle, side: i % 2 ? 'right' : 'left', at: 'middle', m: p.mirror && i === 1 ? k.m.mirror : k.m.front });
    }
    if (loft) doorsAcross(k, -w / 2, w, plinth + main, loft, zf, n, { handle: p.handle, at: 'bottom' });
  },
  dresser(k, { width: w, depth: d, height: h }, p) {
    const legs = .12, bh = h - legs;
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) k.box(.03, legs, .03, sx * (w / 2 - .05), legs / 2, sz * (d / 2 - .05), k.m.metal);
    k.box(w, bh, d, 0, legs + bh / 2, 0, k.m.body);
    for (let r = 0; r < 3; r++) for (let c = 0; c < 2; c++) k.front(-w / 4 + c * w / 2, legs + r * bh / 3, w / 2, bh / 3, d / 2, { kind: 'drawer', handle: p.handle });
    if (p.mirror) { k.box(.72, .95, .02, 0, h + .6, -d / 2 + .02, k.m.metal); k.box(.68, .91, .006, 0, h + .6, -d / 2 + .033, k.m.mirror); }
  },
  nightstand(k, { width: w, depth: d, height: h }, p) {
    const legs = .14, bh = h - legs;
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) k.cyl(.012, .01, legs, sx * (w / 2 - .04), legs / 2, sz * (d / 2 - .04), k.m.wood, 12);
    k.box(w, bh, d, 0, legs + bh / 2, 0, k.m.body);
    for (let r = 0; r < 2; r++) k.front(0, legs + r * bh / 2, w, bh / 2, d / 2, { kind: 'drawer', handle: p.handle });
  },
  tvUnit(k, { width: w, depth: d, height: h }, p) {
    const lift = .16, bh = h - lift, back = p.panel ? .03 : 0;
    if (p.panel) {
      const pw = Math.min(w + .9, 3.2), ph = 2.4, count = Math.floor(pw / .045);
      for (let i = 0; i < count; i++) k.box(.03, ph, .022, -pw / 2 + .0225 + i * .045, ph / 2, -d / 2 + .011, k.m.wood);
    }
    k.box(w, bh, d - back, 0, lift + bh / 2, back / 2, k.m.body);
    const n = Math.max(2, Math.round(w / .6));
    for (let i = 0; i < n; i++) k.front(-w / 2 + w / n * (i + .5), lift, w / n, bh, d / 2, { kind: 'drawer', handle: p.handle === 'bar' ? 'groove' : p.handle });
    k.box(w - .1, .006, .04, 0, lift - .003, d / 2 - .1, k.m.glow);
  },
  tv(k, { width: w, height: h }) {
    k.box(w, h, .03, 0, h / 2, 0, k.m.shadow);
    k.box(w - .016, h - .016, .002, 0, h / 2, .016, k.m.screen);
  },
  sectional(k, { width: w, depth: d, height: h }, p) {
    const seat = .95, base = .2, side = p.chaise === 'left' ? -1 : 1, legs = .06;
    for (const [x, z] of [[-w / 2 + .1, -d / 2 + .1], [w / 2 - .1, -d / 2 + .1], [side * (w / 2 - .1), d / 2 - .1], [-side * (w / 2 - .1), -d / 2 + seat - .1]]) k.cyl(.02, .016, legs, x, legs / 2, z, k.m.wood, 12);
    k.rounded(w, base, seat, 0, legs + base / 2, -d / 2 + seat / 2, k.m.fabric, .03);
    k.rounded(seat, base, d - seat + .02, side * (w / 2 - seat / 2), legs + base / 2, -d / 2 + seat + (d - seat) / 2 - .01, k.m.fabric, .03);
    k.rounded(w, h - legs - base, .24, 0, legs + base + (h - legs - base) / 2, -d / 2 + .12, k.m.fabric, .06);
    k.rounded(.22, .24, seat - .24, -side * (w / 2 - .11), legs + base + .12, -d / 2 + .24 + (seat - .24) / 2, k.m.fabric, .06);
    const span = w - .22 - seat, count = Math.max(1, Math.round(span / .8)), cw = span / count;
    for (let i = 0; i < count; i++) k.rounded(cw - .02, .16, seat - .26, -side * (w / 2 - .22) + side * (cw * (i + .5)), legs + base + .08, -d / 2 + .25 + (seat - .26) / 2, k.m.fabric, .05);
    k.rounded(seat - .04, .16, d - .3, side * (w / 2 - seat / 2), legs + base + .08, -d / 2 + .26 + (d - .3) / 2, k.m.fabric, .05);
    for (let i = 0; i < 3; i++) k.rounded(.44, .4, .14, -side * (w / 2 - .5) + side * i * .55, legs + base + .36, -d / 2 + .32, i === 1 ? k.m.wood : k.m.fabric, .06).rotation.x = -.18;
  },
  sideTable(k, { width: w, height: h }) {
    k.cyl(w / 2, w / 2, .03, 0, h - .015, 0, k.m.wood, 48);
    k.cyl(.035, .045, h - .05, 0, (h - .05) / 2 + .02, 0, k.m.wood, 20);
    k.cyl(w * .32, w * .34, .02, 0, .01, 0, k.m.wood, 40);
  },
  console(k, { width: w, depth: d, height: h }) {
    k.box(w, .03, d, 0, h - .015, 0, k.m.wood);
    k.box(w - .1, .02, d - .06, 0, .18, 0, k.m.wood);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) k.box(.025, h - .03, .025, sx * (w / 2 - .04), (h - .03) / 2, sz * (d / 2 - .03), k.m.wood);
  },
  crockery(k, { width: w, depth: d, height: h }, p) {
    const base = .85;
    k.box(w, base - .08, d, 0, .08 + (base - .08) / 2, 0, k.m.body);
    k.box(w - .02, .08, d - .06, 0, .04, -.02, k.m.shadow);
    doorsAcross(k, -w / 2, w, .08, base - .08, d / 2, Math.max(2, Math.round(w / .5)), { handle: p.handle });
    const ud = d * .7, uy = base + .1;
    k.box(w, .03, d + .01, 0, base + .015, 0, k.m.body);
    k.box(w, h - uy, .02, 0, uy + (h - uy) / 2, -d / 2 + .01, k.m.body);
    for (const sx of [-1, 1]) k.box(.02, h - uy, ud, sx * (w / 2 - .01), uy + (h - uy) / 2, -d / 2 + ud / 2, k.m.body);
    k.box(w, .02, ud, 0, h - .01, -d / 2 + ud / 2, k.m.body);
    for (let s = 1; s < 3; s++) {
      const y = uy + (h - uy) * s / 3;
      k.box(w - .04, .012, ud - .04, 0, y, -d / 2 + ud / 2, k.m.white);
      for (let i = 0; i < Math.floor(w / .2); i++) k.cyl(.09, .07, .02, -w / 2 + .15 + i * .2, y + .02, -d / 2 + ud / 2, k.m.ceramic, 24);
    }
    k.box(w - .02, h - uy - .02, .006, 0, uy + (h - uy) / 2, -d / 2 + ud, k.m.glass);
    k.box(w - .06, .004, ud - .1, 0, h - .025, -d / 2 + ud / 2, k.m.glow);
  },
  bookcase(k, { width: w, depth: d, height: h }, p) {
    const shelves = Math.max(2, Math.min(9, Math.round(p.shelves ?? 5))), random = rng(Math.round(w * 100) + shelves);
    for (const sx of [-1, 1]) k.box(.025, h, d, sx * (w / 2 - .0125), h / 2, 0, k.m.front);
    k.box(w, .02, d, 0, h - .01, 0, k.m.front); k.box(w, .06, d, 0, .03, 0, k.m.front);
    k.box(w - .05, h - .08, .01, 0, h / 2, -d / 2 + .005, k.m.body);
    const tones = ['#6d775f', '#c5b394', '#a28166', '#e0d6c0', '#637470', '#9b947d', '#b5653d', '#2f3d4c'];
    for (let s = 0; s < shelves; s++) {
      const y = .06 + (h - .08) * s / shelves;
      if (s) k.box(w - .05, .02, d - .02, 0, y, .005, k.m.front);
      let x = -w / 2 + .04;
      while (x < w / 2 - .12) {
        const bw = .025 + random() * .03, bh = Math.min(.32, (h - .08) / shelves - .06) * (.7 + random() * .3);
        if (random() > .86) { x += .1; continue; }
        const tone = tones[Math.floor(random() * tones.length)];
        k.box(bw, bh, d * .7, x + bw / 2, y + .01 + bh / 2, 0, material(`book${tone}`, () => new THREE.MeshStandardMaterial({ color: tone, roughness: .8 })));
        x += bw + .002;
      }
    }
  },
  shoeRack(k, { width: w, depth: d, height: h }, p) {
    k.box(w, h - .1, d, 0, .1 + (h - .1) / 2, 0, k.m.body);
    k.box(w - .02, .1, d - .06, 0, .05, -.02, k.m.shadow);
    for (let r = 0; r < 3; r++) k.front(0, .1 + r * (h - .1) / 3, w, (h - .1) / 3, d / 2, { kind: 'drawer', handle: p.handle });
  },
  prayer(k, { width: w, depth: d, height: h }) {
    const base = .6;
    k.box(w, base, d, 0, base / 2, 0, k.m.body);
    for (let c = 0; c < 2; c++) k.front(-w / 4 + c * w / 2, .05, w / 2, base - .05, d / 2, { kind: 'drawer', handle: 'knob' });
    const nh = h - base, frame = new THREE.Shape();
    frame.moveTo(-w / 2, 0); frame.lineTo(w / 2, 0); frame.lineTo(w / 2, nh); frame.lineTo(-w / 2, nh); frame.closePath();
    const r = w / 2 - .08, hole = new THREE.Path();
    hole.moveTo(-r, .03); hole.lineTo(r, .03); hole.lineTo(r, nh - r - .06); hole.absarc(0, nh - r - .06, r, 0, Math.PI, false); hole.lineTo(-r, .03);
    frame.holes.push(hole);
    k.mesh(new THREE.ExtrudeGeometry(frame, { depth: d * .9, bevelEnabled: false }), k.m.wood, [0, base, -d / 2]);
    k.box(w - .1, nh - .04, .01, 0, base + nh / 2, -d / 2 + .02, k.m.shade);
    k.box(w - .14, .025, d * .6, 0, base + .35, -d / 2 + d * .3, k.m.wood);
    k.cyl(.03, .02, .03, 0, base + .38, -d / 2 + .2, k.m.metal, 16);
  },
  vanity(k, { width: w, depth: d, height: h }, p) {
    const bh = .4, y0 = h - .02 - bh;
    k.box(w, bh, d, 0, y0 + bh / 2, 0, k.m.body);
    k.front(0, y0, w, bh, d / 2, { kind: 'drawer', handle: p.handle });
    k.box(w + .02, .02, d + .01, 0, h - .01, 0, k.m.top);
    k.rounded(Math.min(.5, w - .1), .14, Math.min(.38, d - .08), 0, h + .07, .02, k.m.ceramic, .05);
    k.box(Math.min(.42, w - .18), .005, Math.min(.3, d - .16), 0, h + .14, .02, k.m.shadow);
    k.cyl(.013, .015, .26, 0, h + .13, -d / 2 + .07, k.m.metal, 16);
    k.box(.02, .02, .13, 0, h + .25, -d / 2 + .13, k.m.metal);
  },
  wc(k, { width: w, depth: d, height: h }) {
    k.box(w * .9, .5, .12, 0, .65, -d / 2 + .06, k.m.white);
    k.box(.22, .14, .008, 0, 1.0, -d / 2 + .004, k.m.metal);
    const bowl = k.cyl(w / 2, w * .38, .34, 0, .25, .04, k.m.ceramic, 32); bowl.scale.z = 1.45;
    const seat = k.cyl(w / 2 + .005, w / 2 + .005, .03, 0, .435, .05, k.m.ceramic, 32); seat.scale.z = 1.42;
  },
  shower(k, { width: w, depth: d, height: h }) {
    k.box(w, .04, d, 0, .02, 0, k.m.ceramic);
    k.box(.12, .004, .12, 0, .041, 0, k.m.metal);
    const gw = w * .62;
    k.box(gw, h - .06, .008, -w / 2 + gw / 2, .04 + (h - .06) / 2, d / 2 - .004, k.m.glass);
    k.box(.008, h - .06, d, w / 2 - .004, .04 + (h - .06) / 2, 0, k.m.glass);
    k.box(gw, .02, .02, -w / 2 + gw / 2, h, d / 2 - .004, k.m.metal);
    k.box(.02, .02, d, w / 2 - .004, h, 0, k.m.metal);
    k.cyl(.11, .11, .01, 0, h - .12, -d / 2 + .3, k.m.metal, 32);
    k.box(.02, .02, .28, 0, h - .1, -d / 2 + .14, k.m.metal);
    k.box(.1, .12, .03, 0, 1.1, -d / 2 + .015, k.m.metal);
  },
  bathtub(k, { width: w, depth: d, height: h }) {
    const t = .08;
    k.box(w, .12, d, 0, .06, 0, k.m.ceramic);
    k.box(w, h - .12, t, 0, .12 + (h - .12) / 2, d / 2 - t / 2, k.m.ceramic);
    k.box(w, h - .12, t, 0, .12 + (h - .12) / 2, -d / 2 + t / 2, k.m.ceramic);
    for (const sx of [-1, 1]) k.box(t, h - .12, d - t * 2, sx * (w / 2 - t / 2), .12 + (h - .12) / 2, 0, k.m.ceramic);
    k.box(w - t * 2, .01, d - t * 2, 0, .125, 0, material('water', () => new THREE.MeshPhysicalMaterial({ color: '#cfe0df', roughness: .05, transparent: true, opacity: .5 })));
    k.cyl(.015, .015, .2, w / 2 - .25, h + .1, -d / 2 + .05, k.m.metal, 16);
    k.box(.02, .02, .14, w / 2 - .25, h + .19, -d / 2 + .11, k.m.metal);
  },
  mirror(k, { width: w, depth: d, height: h }, p) {
    if (p.shape === 'round') {
      const r = Math.min(w, h) / 2;
      k.cyl(r, r, .02, 0, h / 2, 0, k.m.metal, 64, [Math.PI / 2, 0, 0]);
      k.cyl(r - .015, r - .015, .006, 0, h / 2, .009, k.m.mirror, 64, [Math.PI / 2, 0, 0]);
      return;
    }
    const shape = new THREE.Shape(), inner = new THREE.Shape(), arch = p.shape === 'arch', r = w / 2, i = .015;
    shape.moveTo(-r, 0); shape.lineTo(r, 0);
    if (arch) { shape.lineTo(r, h - r); shape.absarc(0, h - r, r, 0, Math.PI, false); } else { shape.lineTo(r, h); shape.lineTo(-r, h); }
    shape.closePath();
    inner.moveTo(-r + i, i); inner.lineTo(r - i, i);
    if (arch) { inner.lineTo(r - i, h - r); inner.absarc(0, h - r, r - i, 0, Math.PI, false); } else { inner.lineTo(r - i, h - i); inner.lineTo(-r + i, h - i); }
    inner.closePath();
    k.mesh(new THREE.ExtrudeGeometry(shape, { depth: .02, bevelEnabled: false }), k.m.metal, [0, 0, -d / 2]);
    k.mesh(new THREE.ShapeGeometry(inner, 32), k.m.mirror, [0, 0, -d / 2 + .021]);
  },
  pendant(k, { width: w, height: h }, p) {
    const size = Math.min(w, .6), shadeH = p.style === 'dome' ? size * .45 : size * .82;
    k.cyl(.003, .003, h - shadeH, 0, shadeH + (h - shadeH) / 2, 0, k.m.metal, 6);
    k.cyl(.05, .05, .02, 0, h - .01, 0, k.m.metal, 24);
    if (p.style === 'dome') {
      k.mesh(new THREE.SphereGeometry(size / 2, 40, 16, 0, Math.PI * 2, 0, Math.PI / 2), material(`dome:${k.m.metal.uuid}`, () => { const m = k.m.metal.clone(); m.side = THREE.DoubleSide; return m; }), [0, 0, 0]);
      k.mesh(new THREE.SphereGeometry(.04, 16, 12), k.m.glow, [0, .03, 0]);
    } else {
      const shade = k.mesh(new THREE.SphereGeometry(size / 2, 40, 24), p.style === 'globe' ? k.m.glow : k.m.shade, [0, shadeH / 2, 0]);
      if (p.style !== 'globe') shade.scale.y = .82;
    }
  },
  sconce(k, { width: w, depth: d, height: h }) {
    k.cyl(.05, .05, .015, 0, h * .45, -d / 2 + .008, k.m.metal, 24, [Math.PI / 2, 0, 0]);
    k.box(.015, .015, d * .6, 0, h * .45, -d / 2 + d * .3, k.m.metal);
    k.mesh(new THREE.CylinderGeometry(w / 2 * .7, w / 2, h * .55, 32, 1, true), k.m.shade, [0, h * .55, d / 2 - w / 2]);
  },
  tableLamp(k, { width: w, height: h }) {
    const profile = [[0, 0], [.07, 0], [.1, .05], [.11, .16], [.08, .26], [.02, .3], [0, .3]].map(([x, y]) => new THREE.Vector2(x * w / .32, y * h / .52));
    k.mesh(new THREE.LatheGeometry(profile, 32), k.m.ceramic);
    k.mesh(new THREE.CylinderGeometry(w * .36, w / 2, h * .4, 32, 1, true), k.m.shade, [0, h * .78, 0]);
  },
  ceilingFan(k, { width: w, height: h }) {
    k.cyl(.012, .012, h - .14, 0, .14 + (h - .14) / 2, 0, k.m.metal, 10);
    k.cyl(.04, .04, .03, 0, h - .015, 0, k.m.metal, 20);
    k.cyl(.09, .1, .09, 0, .1, 0, k.m.metal, 32);
    k.cyl(.07, .07, .02, 0, .045, 0, k.m.glow, 32);
    const blades = new THREE.Group(); blades.name = 'spin'; blades.position.y = .1;
    for (let i = 0; i < 3; i++) {
      const blade = new THREE.Mesh(boxGeometry(w / 2 - .08, .012, .13), k.m.wood);
      blade.position.set(Math.cos(i * 2.094) * (w / 4 + .04), 0, Math.sin(i * 2.094) * (w / 4 + .04)); blade.rotation.y = -i * 2.094;
      blade.castShadow = true; blades.add(blade);
    }
    k.group.add(blades);
  },
  curtains(k, { width: w, depth: d, height: h }, p) {
    const open = Math.min(1, Math.max(0, p.open ?? .6)), panel = (w / 2) * (1 - open * .62) + .1;
    const fabric = p.weight === 'sheer'
      ? material('sheer', () => new THREE.MeshPhysicalMaterial({ color: '#f6f1e6', roughness: .95, transmission: .35, transparent: true, opacity: .72, side: THREE.DoubleSide }))
      : material(`curtain:${k.m.fabric.uuid}:${p.weight}`, () => { const m = k.m.fabric.clone(); m.side = THREE.DoubleSide; if (p.weight === 'blackout') m.color.multiplyScalar(.82); return m; });
    k.cyl(.012, .012, w + .1, 0, h - .04, d / 2 - .03, k.m.metal, 16, [0, 0, Math.PI / 2]);
    for (const side of [-1, 1]) {
      const geometry = new THREE.PlaneGeometry(panel, h - .08, 48, 1), pos = geometry.attributes.position;
      for (let i = 0; i < pos.count; i++) pos.setZ(i, Math.sin(pos.getX(i) * Math.PI * 2 / Math.max(.06, panel / 9)) * .03);
      geometry.computeVertexNormals();
      k.mesh(geometry, fabric, [side * (w / 2 - panel / 2), (h - .08) / 2, d / 2 - .06]);
    }
  },
  art(k, { width: w, depth: d, height: h }, p) {
    k.box(w, h, d, 0, h / 2, 0, material('frame', () => new THREE.MeshStandardMaterial({ color: '#2b2420', roughness: .5 })));
    k.mesh(new THREE.PlaneGeometry(w - .06, h - .06), artMaterial(p.print || 'sun'), [0, h / 2, d / 2 + .001]);
  },
  partition(k, { width: w, depth: d, height: h }) {
    k.box(w, .04, d + .04, 0, .02, 0, k.m.wood);
    const count = Math.floor(w / .05);
    for (let i = 0; i < count; i++) k.box(.035, h - .04, d, -w / 2 + .025 + i * .05, .04 + (h - .04) / 2, 0, k.m.wood);
  },
  ac(k, { width: w, depth: d, height: h }) {
    k.rounded(w, h, d, 0, h / 2, 0, k.m.white, .04);
    k.box(w - .1, .02, .01, 0, .05, d / 2, k.m.shadow);
    k.box(.02, .01, .005, w / 2 - .12, h * .6, d / 2 + .002, material('led', () => new THREE.MeshStandardMaterial({ color: '#8fd1ff', emissive: '#4fb6ff', emissiveIntensity: .8 })));
  },
  washer(k, { width: w, depth: d, height: h }) {
    k.rounded(w, h, d, 0, h / 2, 0, k.m.white, .015);
    k.box(w - .02, .1, .005, 0, h - .07, d / 2 + .002, k.m.shadow);
    k.mesh(new THREE.TorusGeometry(.18, .025, 12, 48), k.m.appliance, [0, h * .45, d / 2 + .01]);
    k.cyl(.16, .16, .01, 0, h * .45, d / 2 + .005, k.m.blackGlass, 48, [Math.PI / 2, 0, 0]);
  },
  stairs(k, { width: w, depth: d, height: h }, p) {
    const steps = Math.max(3, Math.round(h / .175)), rise = h / steps, run = d / steps;
    for (let i = 0; i < steps; i++) k.box(w, .04, run + .03, 0, (i + 1) * rise - .02, d / 2 - run * (i + .5), k.m.wood);
    const length = Math.hypot(d, h), angle = Math.atan2(h, d);
    for (const sx of [-1, 1]) k.box(.012, .26, length, sx * (w / 2 + .006), h / 2 - .1, 0, k.m.metal, [angle, 0, 0]);
    if (p.railing) {
      k.box(.012, .9, length, w / 2 + .03, h / 2 + .4, 0, k.m.glass, [angle, 0, 0]);
      k.cyl(.02, .02, length, w / 2 + .03, h / 2 + .88, 0, k.m.metal, 12, [-Math.atan2(d, h), 0, 0]);
    }
  },
  column(k, { width: w, depth: d, height: h }, p) {
    if (p.shape === 'round') k.cyl(w / 2, w / 2, h, 0, h / 2, 0, k.m.plaster, 40);
    else k.box(w, h, d, 0, h / 2, 0, k.m.plaster);
  },
  beam(k, { width: w, depth: d, height: h }, p) {
    k.box(w, h, d, 0, h / 2, 0, p.timber ? k.m.wood : k.m.plaster);
  },
};

const artCache = new Map();
function artMaterial(print) {
  if (artCache.has(print)) return artCache.get(print);
  const canvas = document.createElement('canvas'); canvas.width = 384; canvas.height = 512;
  const c = canvas.getContext('2d');
  c.fillStyle = '#efe8da'; c.fillRect(0, 0, 384, 512);
  if (print === 'sun') { c.fillStyle = '#b5653d'; c.beginPath(); c.arc(230, 190, 100, 0, Math.PI * 2); c.fill(); c.fillStyle = '#63785a'; c.fillRect(50, 250, 190, 200); }
  if (print === 'arches') { ['#a8b59b', '#d99a74', '#20352a'].forEach((tone, i) => { c.fillStyle = tone; c.beginPath(); c.moveTo(60 + i * 90, 460); c.lineTo(60 + i * 90, 260 - i * 30); c.arc(100 + i * 90, 260 - i * 30, 40, Math.PI, 0); c.lineTo(140 + i * 90, 460); c.fill(); }); }
  if (print === 'lines') { c.strokeStyle = '#20352a'; c.lineWidth = 3; for (let i = 0; i < 14; i++) { c.beginPath(); c.moveTo(40, 60 + i * 30); c.bezierCurveTo(140, 20 + i * 34, 240, 120 + i * 26, 344, 70 + i * 30); c.stroke(); } }
  if (print === 'botanic') { c.strokeStyle = '#63785a'; c.fillStyle = '#7f9470'; c.lineWidth = 4; c.beginPath(); c.moveTo(192, 470); c.quadraticCurveTo(180, 260, 200, 60); c.stroke(); for (let i = 0; i < 9; i++) { const y = 420 - i * 40, s = i % 2 ? 1 : -1; c.beginPath(); c.ellipse(192 + s * 50, y, 50, 16, s * -.5, 0, Math.PI * 2); c.fill(); } }
  const texture = new THREE.CanvasTexture(canvas); texture.colorSpace = THREE.SRGBColorSpace;
  const result = new THREE.MeshStandardMaterial({ map: texture, roughness: .85 });
  artCache.set(print, result);
  return result;
}

export const isParametric = type => Object.hasOwn(builders, type);

/** Build a parametric piece. Materials are shared and must not be disposed with the object. */
export function buildParametric(type, size, params = {}, finish = {}) {
  const kit = new Kit(finish);
  builders[type]?.(kit, size, params);
  kit.group.userData.parametric = type;
  return kit.group;
}
