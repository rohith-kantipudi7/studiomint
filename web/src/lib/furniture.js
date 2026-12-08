import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { assetUrl } from './assets.js';

// Physical dimensions are metres. Geometry is kept separate from the scene's object registry.
let armchairPrototype;
let loadingArmchair;
let textileMap;
let grainMap;
let leafMap;
const scannedProfiles = new Map();

function texture(width, height, draw, repeat = 1) {
  const canvas = document.createElement('canvas'); canvas.width = width; canvas.height = height;
  draw(canvas.getContext('2d'), width, height);
  const result = new THREE.CanvasTexture(canvas); result.colorSpace = THREE.SRGBColorSpace;
  result.wrapS = result.wrapT = THREE.RepeatWrapping; result.repeat.set(repeat, repeat); result.anisotropy = 8;
  return result;
}
function textures() {
  textileMap ||= texture(256, 256, (ctx, w, h) => {
    ctx.fillStyle = '#f4f0e6'; ctx.fillRect(0, 0, w, h);
    for (let y = 0; y < h; y += 2) { ctx.fillStyle = y % 4 ? '#ded7c533' : '#fffdf6'; ctx.fillRect(0, y, w, .7); }
    for (let x = 0; x < w; x += 2) { ctx.fillStyle = '#7e705322'; ctx.fillRect(x, 0, .65, h); }
  }, 2);
  grainMap ||= texture(256, 512, (ctx, w, h) => {
    ctx.fillStyle = '#d4b78b'; ctx.fillRect(0, 0, w, h);
    for (let x = 0; x < w; x++) {
      ctx.strokeStyle = `rgba(77,48,24,${.03 + ((x * 47) % 31) / 310})`; ctx.lineWidth = .3 + (x % 4) * .3;
      ctx.beginPath(); ctx.moveTo(x, 0);
      for (let y = 0; y <= h; y += 8) ctx.lineTo(x + Math.sin(y * .013 + x * .07) * 2.7, y);
      ctx.stroke();
    }
  });
  leafMap ||= texture(128, 256, (ctx, w, h) => {
    const g = ctx.createLinearGradient(0, 0, w, 0); g.addColorStop(0, '#496a2d'); g.addColorStop(.48, '#78944b'); g.addColorStop(.52, '#62843a'); g.addColorStop(1, '#3e612a');
    ctx.fillStyle = g; ctx.fillRect(0, 0, w, h); ctx.strokeStyle = '#b6c57888'; ctx.lineWidth = 1;
    for (let y = 30; y < h; y += 23) { ctx.beginPath(); ctx.moveTo(w / 2, y); ctx.quadraticCurveTo(34, y - 8, 0, y - 38); ctx.moveTo(w / 2, y); ctx.quadraticCurveTo(94, y - 8, w, y - 38); ctx.stroke(); }
    ctx.strokeStyle = '#a7bc68'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(w / 2, 0); ctx.lineTo(w / 2, h); ctx.stroke();
  });
}

function role(material, value, hint) { material.userData.mintRole = value; material.userData.mintTexture = hint || value; return material; }
function palette(kit = {}) {
  textures();
  return {
    cloth: role(new THREE.MeshPhysicalMaterial({ color: '#ddd2bd', map: textileMap, roughness: .96, sheen: .72, sheenRoughness: .85, sheenColor: new THREE.Color('#f4e9d4') }), 'sofa', 'linen'),
    accent: role(new THREE.MeshPhysicalMaterial({ color: '#8a9279', map: textileMap, roughness: .98, sheen: .65, sheenRoughness: .86 }), 'accent', 'linen'),
    ivory: role(new THREE.MeshPhysicalMaterial({ color: '#eee7d9', map: textileMap, roughness: .98, sheen: .55 }), 'detail', 'linen'),
    wood: role(new THREE.MeshPhysicalMaterial({ color: '#b2956b', map: grainMap, roughness: .52, clearcoat: .12, clearcoatRoughness: .5 }), 'wood', 'oak'),
    walnut: role(new THREE.MeshPhysicalMaterial({ color: '#705039', map: grainMap, roughness: .43, clearcoat: .15, clearcoatRoughness: .45 }), 'wood', 'walnut'),
    metal: role(new THREE.MeshStandardMaterial({ color: '#3b3d36', roughness: .4, metalness: .75 }), 'detail', 'metal'),
    brass: role(new THREE.MeshStandardMaterial({ color: '#a58d59', roughness: .32, metalness: .88 }), 'detail', 'metal'),
    ceramic: role(new THREE.MeshPhysicalMaterial({ color: '#d3c9b5', roughness: .46, clearcoat: .18 }), 'detail', 'ceramic'),
    seam: role(new THREE.MeshStandardMaterial({ color: '#b6aa92', roughness: 1 }), 'detail', 'linen'),
    ...kit,
  };
}

function mesh(parent, geometry, material, position = [0, 0, 0], rotation) {
  const item = new THREE.Mesh(geometry, material); item.position.set(...position);
  if (rotation) item.rotation.set(...rotation); item.castShadow = true; item.receiveShadow = true; parent.add(item); return item;
}
function box(parent, dimensions, position, material, radius = .008, rotation) {
  return mesh(parent, radius ? new RoundedBoxGeometry(...dimensions, 4, Math.min(radius, ...dimensions.map(v => v * .45))) : new THREE.BoxGeometry(...dimensions), material, position, rotation);
}
function cylinder(parent, radius, height, position, material, bottom = radius, segments = 32) { return mesh(parent, new THREE.CylinderGeometry(radius, bottom, height, segments), material, position); }
function rod(parent, start, end, radius, material) {
  const a = new THREE.Vector3(...start), b = new THREE.Vector3(...end), direction = b.clone().sub(a);
  const result = cylinder(parent, radius, direction.length(), a.clone().add(b).multiplyScalar(.5).toArray(), material, radius, 12);
  result.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), direction.normalize()); return result;
}
function curveTube(parent, points, radius, material, closed = false, segments = 64) {
  return mesh(parent, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points.map(point => new THREE.Vector3(...point)), closed, 'centripetal'), segments, radius, 5, closed), material);
}
function piping(parent, width, depth, y, material, radius = .002) {
  const w = width / 2 - .016, d = depth / 2 - .016, corner = Math.min(.065, w * .35, d * .35), points = [];
  for (const [cx, cz, start] of [[w - corner, d - corner, 0], [-w + corner, d - corner, 90], [-w + corner, -d + corner, 180], [w - corner, -d + corner, 270]]) {
    for (let i = 0; i <= 6; i++) { const a = THREE.MathUtils.degToRad(start + i * 15); points.push([cx + Math.cos(a) * corner, y, cz + Math.sin(a) * corner]); }
  }
  curveTube(parent, points, radius, material, true, 72);
}
function cushion(parent, dimensions, position, material, seam, rotation) {
  const group = new THREE.Group(); group.position.set(...position); if (rotation) group.rotation.set(...rotation); parent.add(group);
  const geometry = new RoundedBoxGeometry(...dimensions, 6, Math.min(.072, dimensions[1] * .4));
  const p = geometry.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const edge = Math.min(Math.abs(x) / (dimensions[0] / 2), 1);
    p.setY(i, y + Math.sign(y) * .012 * Math.cos(x / dimensions[0] * Math.PI) * Math.cos(z / dimensions[2] * Math.PI) - .003 * Math.sin(z * 27 + x * 9) * edge);
  }
  geometry.computeVertexNormals(); mesh(group, geometry, material);
  piping(group, dimensions[0], dimensions[2], dimensions[1] * .19, seam);
  piping(group, dimensions[0], dimensions[2], -dimensions[1] * .19, seam, .0015);
  return group;
}
function throwBlanket(parent, m, x = -.9, z = .12) {
  const geometry = new THREE.PlaneGeometry(.68, 1.22, 26, 36), p = geometry.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const u = p.getX(i), v = p.getY(i) + .61, bend = Math.max(0, v - .61);
    p.setXYZ(i, u + Math.sin(v * 4) * .016, .59 - bend * .8 + Math.sin(u * 41 + v) * .006, .37 - Math.min(v, .64) + Math.sin(u * 43) * .009);
  }
  geometry.computeVertexNormals(); const cloth = m.ivory.clone(); cloth.side = THREE.DoubleSide;
  const blanket = mesh(parent, geometry, cloth, [x, 0, z]);
  for (let i = 0; i < 25; i++) rod(blanket, [-.32 + i * .027, .105, -.3], [-.32 + i * .027 + Math.sin(i) * .006, .066, -.306], .0013, m.ivory);
}
function book(parent, dimensions, position, color, rotation = 0) {
  const pages = new THREE.MeshStandardMaterial({ color: '#d4cbb8', roughness: .96 }), cover = new THREE.MeshStandardMaterial({ color, roughness: .7 });
  const group = new THREE.Group(); group.position.set(...position); group.rotation.y = rotation; parent.add(group);
  box(group, [dimensions[0] - .008, dimensions[1] * .74, dimensions[2] - .006], [0, 0, 0], pages, .001);
  for (const y of [-1, 1]) box(group, [dimensions[0], .003, dimensions[2]], [0, y * dimensions[1] * .42, 0], cover, .001);
  box(group, [.006, dimensions[1], dimensions[2]], [-dimensions[0] / 2, 0, 0], cover, .001);
  return group;
}
function vase(parent, position, m, height = .26, radius = .1) {
  const profile = [new THREE.Vector2(radius * .55, 0), new THREE.Vector2(radius, height * .12), new THREE.Vector2(radius * 1.08, height * .48), new THREE.Vector2(radius * .58, height * .74), new THREE.Vector2(radius * .45, height), new THREE.Vector2(radius * .32, height), new THREE.Vector2(radius * .43, height * .75), new THREE.Vector2(radius * .93, height * .45), new THREE.Vector2(radius * .79, height * .15)];
  return mesh(parent, new THREE.LatheGeometry(profile, 36), m, position);
}

export async function preloadDetailedFurniture() {
  if (armchairPrototype) return true;
  loadingArmchair ||= new GLTFLoader().loadAsync(assetUrl('models/modern-armchair/modern_arm_chair_01_1k.gltf')).then(gltf => {
    const model = gltf.scene; model.updateWorldMatrix(true, true);
    const bounds = new THREE.Box3().setFromObject(model), size = bounds.getSize(new THREE.Vector3()), center = bounds.getCenter(new THREE.Vector3());
    model.position.sub(center); model.position.y += size.y / 2;
    const wrapper = new THREE.Group(); wrapper.add(model); wrapper.scale.setScalar(.86 / size.x);
    wrapper.traverse(child => { if (!child.isMesh) return; child.castShadow = child.receiveShadow = true; const mats = Array.isArray(child.material) ? child.material : [child.material]; mats.forEach(material => { const part = /legs|wood/i.test(material.name) ? 'oak-frame' : 'leather-cushion'; material.userData.mintRole = part === 'oak-frame' ? 'wood' : 'accent'; material.userData.mintTexture = 'scanned'; material.userData.mintNativePart = part; material.envMapIntensity = .7; scannedProfiles.set(part, { map: material.map, normalMap: material.normalMap, roughnessMap: material.roughnessMap, metalnessMap: material.metalnessMap, aoMap: material.aoMap, roughness: material.roughness, metalness: material.metalness }); }); });
    armchairPrototype = wrapper; return true;
  }).catch(() => false);
  let timeout;
  return Promise.race([loadingArmchair, new Promise(resolve => { timeout = setTimeout(() => resolve(false), 6500); })]).finally(() => clearTimeout(timeout));
}

export function restoreNativeFurnitureMaterial(material) {
  const profile = scannedProfiles.get(material?.userData?.mintNativePart);
  if (!profile) return false;
  if (!material.userData.mintSurfaceOverride) Object.assign(material, profile);
  else if (!material.normalMap && profile.normalMap) material.normalMap = profile.normalMap;
  material.needsUpdate = true; return true;
}

function scannedChair() {
  if (!armchairPrototype) return null;
  const group = armchairPrototype.clone(true);
  group.traverse(child => { if (!child.isMesh) return; child.geometry = child.geometry.clone(); child.material = Array.isArray(child.material) ? child.material.map(m => m.clone()) : child.material.clone(); });
  const root = new THREE.Group(); root.add(group); root.userData.mintDetailed = true; root.userData.mintAsset = 'polyhaven-modern-arm-chair-01'; return root;
}

export function createDetailedFurniture(type, kit = {}) {
  if (type === 'chair' && armchairPrototype) { const chair = scannedChair(); chair.name = 'Oak & leather lounge chair'; chair.userData.furniture = type; return chair; }
  if (!['sofa', 'chair', 'table', 'plant', 'bed', 'diningTable', 'diningChair', 'desk', 'shelf', 'lamp', 'rug', 'stool', 'cabinet', 'bench'].includes(type)) return null;
  const g = new THREE.Group(), m = palette(kit);
  g.name = ({ sofa: 'Linen three-seat sofa', chair: 'Oak lounge chair', table: 'Solid oak coffee table', plant: 'Ficus in a ceramic planter', bed: 'Upholstered platform bed', diningTable: 'Solid oak dining table', diningChair: 'Woven oak dining chair', desk: 'Oak writing desk', shelf: 'Open oak bookcase', lamp: 'Linen floor lamp', rug: 'Handwoven wool rug', stool: 'Oak side stool', cabinet: 'Oak media sideboard', bench: 'Oak upholstered bench' })[type];
  g.userData.furniture = type; g.userData.mintDetailed = true;
  if (type === 'sofa') {
    box(g, [2.52, .23, .9], [0, .275, 0], m.cloth, .055);
    box(g, [2.49, .055, .84], [0, .17, .01], m.walnut, .014);
    for (let i = 0; i < 3; i++) {
      const x = -.82 + i * .82;
      cushion(g, [.8, .18, .82], [x, .46, .05], m.cloth, m.seam);
      cushion(g, [.8, .2, .62], [x, .745, -.335], m.cloth, m.seam, [1.36, 0, 0]);
    }
    for (const x of [-1.3, 1.3]) {
      box(g, [.18, .42, .94], [x, .49, -.005], m.cloth, .055);
      curveTube(g, [[x, .67, -.43], [x, .69, 0], [x, .67, .43]], .002, m.seam, false, 32);
    }
    for (const x of [-1.12, 1.12]) for (const z of [-.32, .32]) {
      cylinder(g, .022, .15, [x, .09, z], m.walnut, .028, 16);
      cylinder(g, .023, .018, [x, .023, z], m.brass, .023, 16);
    }
    cushion(g, [.42, .12, .42], [-.93, .705, -.14], m.accent, m.seam, [1.08, -.1, -.22]);
    cushion(g, [.39, .11, .39], [.91, .69, -.12], m.ivory, m.seam, [1.2, .15, .18]);
    throwBlanket(g, m, -.88, .24);
  } else if (type === 'chair') {
    cushion(g, [.66, .14, .67], [0, .44, .03], m.accent, m.seam);
    cushion(g, [.68, .17, .64], [0, .74, -.29], m.accent, m.seam, [1.38, 0, 0]);
    for (const x of [-.39, .39]) {
      box(g, [.055, .06, .79], [x, .64, -.005], m.wood, .022);
      rod(g, [x, .03, .29], [x, .64, .22], .025, m.wood);
      rod(g, [x, .03, -.33], [x, .75, -.28], .025, m.wood);
      cylinder(g, .009, .003, [x + Math.sign(x) * .03, .63, .21], m.brass, .009, 12).rotation.z = Math.PI / 2;
    }
    box(g, [.74, .035, .66], [0, .355, 0], m.walnut, .012);
  } else if (type === 'table' || type === 'diningTable') {
    const dining = type === 'diningTable', w = dining ? 1.95 : 1.25, d = dining ? .94 : .65, y = dining ? .75 : .38;
    box(g, [w, .045, d], [0, y - .0225, 0], m.wood, dining ? .035 : .11);
    box(g, [w - .08, .014, d - .08], [0, y - .052, 0], m.walnut, .02);
    if (dining) {
      for (const x of [-.76, .76]) for (const z of [-.3, .3]) rod(g, [x * 1.08, .025, z * 1.1], [x, y - .06, z], .036, m.wood);
      for (const z of [-.32, .32]) box(g, [1.6, .085, .027], [0, .65, z], m.wood, .003);
      for (const x of [-.4, .4]) { cylinder(g, .145, .008, [x, .757, .04], m.ceramic); cylinder(g, .09, .004, [x, .763, .04], m.ivory); }
      vase(g, [0, .755, -.14], m.ceramic, .18, .065);
    } else {
      for (const x of [-.4, .4]) box(g, [.085, .31, .38], [x, .177, 0], m.walnut, .018);
      book(g, [.32, .027, .23], [-.2, .407, .01], '#6d7762', .11);
      book(g, [.29, .022, .21], [-.2, .432, .01], '#b49e7d', -.06);
      cylinder(g, .115, .025, [.29, .403, -.035], m.ceramic);
      const bowl = mesh(g, new THREE.SphereGeometry(.12, 40, 18, 0, Math.PI * 2, .05, Math.PI * .5), m.ceramic, [.29, .455, -.035], [Math.PI, 0, 0]); bowl.scale.y = .4;
    }
  } else if (type === 'bed') {
    box(g, [1.95, .2, 2.15], [0, .185, 0], m.wood, .025);
    for (const x of [-.81, .81]) for (const z of [-.9, .9]) cylinder(g, .036, .1, [x, .055, z], m.walnut, .04, 16);
    cushion(g, [1.9, .22, 2.05], [0, .39, .015], m.ivory, m.seam);
    box(g, [2.02, .86, .11], [0, .6, -1.04], m.cloth, .05);
    for (const x of [-.47, .47]) { cushion(g, [.76, .15, .43], [x, .56, -.64], m.ivory, m.seam, [.07, 0, x * .1]); cushion(g, [.55, .12, .38], [x, .63, -.5], m.cloth, m.seam, [.21, 0, -.02]); }
    const duvet = new THREE.PlaneGeometry(2.02, 1.55, 30, 30), p = duvet.attributes.position;
    for (let i = 0; i < p.count; i++) { const x = p.getX(i), z = p.getY(i); const edge = Math.max(0, Math.abs(x) - .85); p.setXYZ(i, x, .524 - edge * .65 + Math.sin(x * 26 + z * 5) * .009 + Math.cos(z * 20) * .004, z + .32); }
    duvet.computeVertexNormals(); const cover = m.cloth.clone(); cover.side = THREE.DoubleSide; mesh(g, duvet, cover);
    box(g, [1.96, .018, .44], [0, .55, .74], m.accent, .016);
  } else if (type === 'diningChair') {
    cushion(g, [.44, .065, .43], [0, .455, 0], m.cloth, m.seam);
    box(g, [.47, .033, .46], [0, .407, 0], m.wood, .015);
    for (const x of [-.185, .185]) for (const z of [-.17, .17]) rod(g, [x * 1.12, .025, z * 1.1], [x, .42, z], .018, m.wood);
    for (const x of [-.2, .2]) rod(g, [x, .42, -.18], [x, .85, -.23], .018, m.wood);
    box(g, [.45, .18, .045], [0, .75, -.235], m.wood, .035, [-.08, 0, 0]);
    box(g, [.39, .1, .012], [0, .75, -.207], m.cloth, .02);
  } else if (type === 'desk') {
    box(g, [1.55, .038, .72], [0, .75, 0], m.wood, .02);
    for (const x of [-.65, .65]) for (const z of [-.25, .25]) box(g, [.045, .71, .045], [x, .374, z], m.walnut, .008);
    box(g, [.53, .1, .6], [.4, .675, .01], m.wood, .01); box(g, [.33, .011, .012], [.4, .68, .319], m.brass, .004);
    const laptop = new THREE.Group(); laptop.position.set(-.2, .774, -.07); laptop.rotation.y = -.12; g.add(laptop);
    box(laptop, [.34, .012, .23], [0, .006, 0], m.metal, .005);
    const screen = box(laptop, [.335, .224, .009], [0, .115, -.1], m.metal, .005, [-.15, 0, 0]);
    const display = new THREE.MeshStandardMaterial({ color: '#809189', roughness: .25, emissive: '#3a4f48', emissiveIntensity: .13 }); box(screen, [.31, .196, .001], [0, 0, .0055], display, .002);
    book(g, [.21, .019, .28], [.47, .785, .02], '#9b987f', .05);
    cylinder(g, .038, .09, [-.55, .813, -.14], m.ceramic); cylinder(g, .031, .002, [-.55, .858, -.14], new THREE.MeshStandardMaterial({ color: '#493728' }));
  } else if (type === 'shelf') {
    for (const x of [-.66, .66]) box(g, [.032, 1.96, .36], [x, .99, 0], m.wood, .004);
    const colors = ['#6d775f', '#c5b394', '#a28166', '#e0d6c0', '#637470', '#9b947d'];
    for (let level = 0; level < 5; level++) {
      const y = .13 + level * .435; box(g, [1.35, .031, .36], [0, y, 0], m.wood, .004);
      for (let i = 0; i < 6; i++) {
        if ((level + i) % 7 === 0) continue;
        const w = .035 + (i % 3) * .009, h = .22 + (i % 4) * .019;
        const volume = box(g, [w, h, .21], [-.5 + i * .062 + (level % 2) * .39, y + h / 2 + .02, .015], new THREE.MeshStandardMaterial({ color: colors[(i + level) % colors.length], roughness: .85 }), .002);
        for (const yy of [-.075, .075]) box(volume, [w * .8, .003, .001], [0, yy, .106], m.brass, 0);
      }
      if (level % 2 === 0) vase(g, [.42, y + .017, 0], m.ceramic, .25, .075);
    }
  } else if (type === 'cabinet') {
    box(g, [1.8, .61, .43], [0, .43, 0], m.wood, .012);
    box(g, [1.84, .032, .47], [0, .752, 0], m.walnut, .009);
    for (let i = 0; i < 4; i++) { const x = -.675 + i * .45; box(g, [.441, .558, .021], [x, .439, .228], m.wood, .004); box(g, [.004, .1, .018], [x + .16, .51, .247], m.brass, .002); }
    for (const x of [-.72, .72]) for (const z of [-.13, .13]) cylinder(g, .022, .12, [x, .075, z], m.walnut, .028, 16);
    vase(g, [.51, .769, -.04], m.ceramic, .29, .09); vase(g, [.71, .769, -.02], m.ivory, .17, .055);
    book(g, [.32, .026, .23], [-.53, .785, -.01], '#7d826a', -.06);
  } else if (type === 'stool' || type === 'bench') {
    const bench = type === 'bench', w = bench ? 1.45 : .43, d = bench ? .43 : .43;
    box(g, [w, .045, d], [0, .44, 0], m.wood, .036);
    for (const x of [-w * .35, w * .35]) for (const z of [-.14, .14]) rod(g, [x * 1.08, .02, z * 1.12], [x, .42, z], .021, m.wood);
    if (bench) cushion(g, [w - .08, .045, d - .06], [0, .485, 0], m.cloth, m.seam);
  } else if (type === 'lamp') {
    cylinder(g, .155, .027, [0, .025, 0], m.metal); cylinder(g, .01, 1.45, [0, .75, 0], m.brass, .013, 16);
    const shadeMaterial = m.ivory.clone(); shadeMaterial.side = THREE.DoubleSide; shadeMaterial.emissive = new THREE.Color('#edd8ad'); shadeMaterial.emissiveIntensity = .08;
    mesh(g, new THREE.CylinderGeometry(.155, .28, .31, 64, 1, true), shadeMaterial, [0, 1.55, 0]);
    for (const y of [1.395, 1.705]) { const ring = mesh(g, new THREE.TorusGeometry(y > 1.6 ? .155 : .28, .003, 6, 64), m.seam, [0, y, 0]); ring.rotation.x = Math.PI / 2; }
    const bulb = mesh(g, new THREE.SphereGeometry(.035, 16, 12), new THREE.MeshStandardMaterial({ color: '#fff4d5', emissive: '#ffe4ae', emissiveIntensity: .45 }), [0, 1.5, 0]);
    curveTube(g, [[0, .04, 0], [.14, .016, .07], [.31, .012, .13], [.43, .012, .09]], .0025, m.metal, false, 32);
  } else if (type === 'rug') {
    box(g, [3.35, .012, 2.35], [0, .018, 0], m.ivory, .025);
    box(g, [3.23, .004, 2.23], [0, .027, 0], m.cloth, .024);
    for (const x of [-1.67, 1.67]) for (let i = 0; i < 40; i++) rod(g, [x, .017, -1.12 + i * .057], [x + Math.sign(x) * .05, .013, -1.12 + i * .057 + Math.sin(i) * .005], .0018, m.ivory);
  } else if (type === 'plant') {
    const potProfile = [new THREE.Vector2(.16, 0), new THREE.Vector2(.19, .015), new THREE.Vector2(.23, .43), new THREE.Vector2(.23, .455), new THREE.Vector2(.212, .455), new THREE.Vector2(.21, .42), new THREE.Vector2(.16, .03)];
    mesh(g, new THREE.LatheGeometry(potProfile, 48), m.ceramic, [0, .018, 0]);
    cylinder(g, .209, .012, [0, .438, 0], new THREE.MeshStandardMaterial({ color: '#3e3425', roughness: 1 }));
    const bark = new THREE.MeshStandardMaterial({ color: '#71654a', roughness: .94 }); rod(g, [0, .43, 0], [.015, 1.65, -.01], .014, bark);
    const leaves = new THREE.MeshPhysicalMaterial({ map: leafMap, color: '#a6ba78', roughness: .66, clearcoat: .18, clearcoatRoughness: .6, side: THREE.DoubleSide });
    for (let i = 0; i < 24; i++) {
      const angle = i * 2.399, y = .65 + i * .041, reach = .21 + Math.sin(i * 1.9) * .07 + i * .003;
      const end = [Math.cos(angle) * reach, y + .12, Math.sin(angle) * reach]; rod(g, [.01, y, 0], end, .003, bark);
      const geo = new THREE.PlaneGeometry(.21 + (i % 4) * .012, .34 + (i % 3) * .023, 10, 18), p = geo.attributes.position;
      for (let j = 0; j < p.count; j++) { const t = THREE.MathUtils.clamp(p.getY(j) / (.34 + (i % 3) * .023) + .5, 0, 1); p.setX(j, p.getX(j) * Math.pow(Math.max(0, Math.sin(Math.PI * t)), .55)); p.setZ(j, Math.sin(t * Math.PI) * .035 + Math.abs(p.getX(j)) * .14); }
      geo.computeVertexNormals(); const leaf = mesh(g, geo, leaves, end, [-.45 - (i % 3) * .13, angle, -.35 + (i % 5) * .14]); leaf.rotateZ(Math.PI * .3);
    }
  }
  return g;
}

export function decorateFurniture(group, type, kit = {}) {
  if (!group || group.userData.mintDetailed || /pendant/i.test(group.name || '')) return group;
  const detailed = createDetailedFurniture(type, kit); if (!detailed) return group;
  group.children.slice().forEach(child => { group.remove(child); child.traverse(node => node.geometry?.dispose()); });
  detailed.children.slice().forEach(child => group.add(child));
  group.userData.mintDetailed = true;
  if (detailed.userData.mintAsset) group.userData.mintAsset = detailed.userData.mintAsset;
  return group;
}
