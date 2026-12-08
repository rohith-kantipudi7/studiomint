import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';
import { RectAreaLightUniformsLib } from 'three/addons/lights/RectAreaLightUniformsLib.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { createDetailedFurniture, preloadDetailedFurniture } from './detailed-furniture.js';

const PALETTES = {
  sand: { wall: '#e4dfd2', cloth: '#e2d8c6', accent: '#9d856a', timber: '#e4c8a3', art: '#6f7966' },
  sage: { wall: '#dce0d2', cloth: '#e3e0d1', accent: '#74836b', timber: '#d3bb95', art: '#4c6555' },
  clay: { wall: '#e4d9cb', cloth: '#ca9a7b', accent: '#9c6651', timber: '#d0ad85', art: '#a36f59' },
  mono: { wall: '#deded6', cloth: '#8b9188', accent: '#454f49', timber: '#bdb6a5', art: '#3b4b43' },
};
const VIEWS = {
  overview: { position: [8.9, 6.55, 10.4], target: [0, .95, -.15], fov: 40 },
  interior: { position: [3.7, 2.55, 6.05], target: [-.38, 1.13, -.8], fov: 48 },
  detail: { position: [2.85, 1.6, 3.3], target: [-.18, .77, -.65], fov: 48 },
};
const clamp = (value, min = 0, max = 1) => THREE.MathUtils.clamp(Number.isFinite(Number(value)) ? Number(value) : min, min, max);
const ease = (value) => { const p = clamp(value); return p * p * (3 - 2 * p); };

function paintedCanvas(width, height, draw) {
  const canvas = document.createElement('canvas'); canvas.width = width; canvas.height = height;
  draw(canvas.getContext('2d'), width, height);
  const texture = new THREE.CanvasTexture(canvas); texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

/** Public-site interior, independent of editable projects. One canvas is used for the matched before/after view. */
export async function createHomeScene(container, { onReady, onChange } = {}) {
  if (!container) throw new Error('A homepage scene container is required.');
  let disposed = false, active = true, ready = false, reducedMotion = false, exploring = false;
  let progress = 0, compare = null, paletteId = 'sand', environment = 'day', view = 'overview';
  let manualView = null, frame = 0, width = 1, height = 1, triangles = 0, lastTime = 0;
  let pointerX = 0, pointerY = 0, hdri = false, assetReady = false, contextLost = false;
  let shadowDirty = true, transitionStarted = 0, lastPaintMs = 0, slowDevice = false, renderTimer = 0, compiling = false;
  const textures = new Set(), materials = new Set(), detachedGeometries = new Set(), assetErrors = [];
  const scene = new THREE.Scene(); scene.background = new THREE.Color('#e8e7de');
  const camera = new THREE.PerspectiveCamera(40, 1, .035, 100);
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, powerPreference: 'high-performance', preserveDrawingBuffer: true });
  let softwareRenderer = false;
  try {
    const gl = renderer.getContext(), extension = gl.getExtension('WEBGL_debug_renderer_info');
    const gpu = extension ? String(gl.getParameter(extension.UNMASKED_RENDERER_WEBGL)) : '';
    softwareRenderer = /swiftshader|llvmpipe|software|microsoft basic render/i.test(gpu);
  } catch { /* Browsers may hide GPU diagnostics. Frame timing still adapts the viewport. */ }
  slowDevice = softwareRenderer;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, window.innerWidth < 700 ? 1.25 : 1.5));
  renderer.outputColorSpace = THREE.SRGBColorSpace; renderer.toneMapping = THREE.AgXToneMapping; renderer.toneMappingExposure = 1.12;
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap; renderer.shadowMap.autoUpdate = false;
  renderer.domElement.style.cssText = 'display:block;width:100%;height:100%;outline:none;touch-action:pan-y;';
  renderer.domElement.setAttribute('role', 'img');
  renderer.domElement.setAttribute('aria-label', 'Live three-dimensional Studio Mint interior. Use the page controls to explore the room and compare before and after.');
  container.append(renderer.domElement);
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enabled = false; controls.enableZoom = false; controls.enableDamping = false;
  controls.enablePan = true; controls.minPolarAngle = .18; controls.maxPolarAngle = Math.PI * .485;
  controls.target.set(0, .95, -.15); renderer.domElement.style.touchAction = 'pan-y';
  const cameraGoal = new THREE.Vector3(), lookGoal = new THREE.Vector3(), currentLook = controls.target;
  const room = new THREE.Group(), furnishing = new THREE.Group(), details = new THREE.Group(), construction = new THREE.Group();
  const floorAfter = new THREE.Group(), planGuides = new THREE.Group();
  room.add(floorAfter, furnishing, details, construction, planGuides); scene.add(room);
  const wallFaces = [], trimPieces = [], staging = [];

  function material(config) { const result = new THREE.MeshStandardMaterial(config); materials.add(result); return result; }
  function physical(config) {
    // Software WebGL keeps measured surfaces and illumination, without the extra clearcoat/sheen shader lobes.
    const values = { ...config };
    if (softwareRenderer) for (const key of ['clearcoat', 'clearcoatRoughness', 'sheen', 'sheenColor', 'sheenRoughness', 'transmission', 'ior']) delete values[key];
    const result = softwareRenderer ? new THREE.MeshStandardMaterial(values) : new THREE.MeshPhysicalMaterial(values);
    materials.add(result); return result;
  }
  const m = {
    wall: material({ color: '#e4dfd2', roughness: .94 }),
    oldWall: material({ color: '#c5c5b8', roughness: 1 }),
    oldFloor: material({ color: '#a7aaa0', roughness: .98 }),
    wood: physical({ color: '#dfc29b', roughness: .52, clearcoat: .12, clearcoatRoughness: .6 }),
    darkWood: physical({ color: '#8c7155', roughness: .5, clearcoat: .12 }),
    floor: physical({ color: '#e4c9a7', roughness: .65, clearcoat: .08, clearcoatRoughness: .7 }),
    trim: material({ color: '#efebe1', roughness: .65 }),
    metal: material({ color: '#333d35', roughness: .45, metalness: .65 }),
    brass: material({ color: '#9f8b61', roughness: .32, metalness: .82 }),
    cloth: physical({ color: '#e2d8c6', roughness: .96, sheen: .8, sheenRoughness: .86, sheenColor: '#efe8d9' }),
    accent: physical({ color: '#9d856a', roughness: .93, sheen: .7, sheenRoughness: .86 }),
    ivory: physical({ color: '#eae5d8', roughness: .95, sheen: .35 }),
    seam: material({ color: '#b5aa94', roughness: 1 }),
    ceramic: physical({ color: '#cfcaaf', roughness: .55, clearcoat: .12 }),
    glass: physical({ color: '#cddbd1', roughness: .12, transparent: true, opacity: .22, metalness: .04, side: THREE.DoubleSide }),
    art: material({ color: '#6f7966', roughness: .95 }),
    paper: physical({ color: '#ede8db', roughness: .93, side: THREE.DoubleSide, emissive: '#d0aa69', emissiveIntensity: .04 }),
  };
  const kit = { cloth: m.cloth, accent: m.accent, ivory: m.ivory, wood: m.wood, walnut: m.darkWood, metal: m.metal, brass: m.brass, ceramic: m.ceramic, seam: m.seam };

  function mesh(parent, geometry, surface, position = [0, 0, 0], rotation) {
    const item = new THREE.Mesh(geometry, surface); item.position.set(...position);
    if (rotation) item.rotation.set(...rotation);
    item.castShadow = true; item.receiveShadow = true; parent.add(item); return item;
  }
  function box(parent, size, position, surface, radius = 0) {
    return mesh(parent, radius ? new RoundedBoxGeometry(...size, 3, Math.min(radius, ...size.map(n => n * .4))) : new THREE.BoxGeometry(...size), surface, position);
  }
  function cylinder(parent, radius, length, position, surface, radiusBottom = radius) {
    return mesh(parent, new THREE.CylinderGeometry(radius, radiusBottom, length, 40), surface, position);
  }
  function wall(size, position) { const item = box(room, size, position, m.wall); wallFaces.push(item); return item; }
  function trim(size, position) { const item = box(details, size, position, m.trim, .003); trimPieces.push(item); return item; }
  function furnish(type, position, rotation = 0) {
    const anchor = new THREE.Group(), item = createDetailedFurniture(type, kit);
    if (!item) return anchor;
    anchor.position.set(...position); anchor.rotation.y = rotation; anchor.add(item); furnishing.add(anchor);
    staging.push({ object: anchor, y: position[1], lift: type === 'rug' ? .01 : .1 + staging.length * .008 });
    return anchor;
  }
  function mergeStaticMeshes(group) {
    group.updateWorldMatrix(true, true);
    const inverse = group.matrixWorld.clone().invert(), buckets = new Map();
    group.traverse(child => {
      if (!child.isMesh || Array.isArray(child.material) || child.isSkinnedMesh) return;
      for (let parent = child.parent; parent && parent !== group; parent = parent.parent) if (parent.userData.homeDynamic) return;
      const signature = `${child.material.uuid}:${Object.keys(child.geometry.attributes).sort().join(',')}:${Boolean(child.geometry.index)}`;
      if (!buckets.has(signature)) buckets.set(signature, []);
      buckets.get(signature).push(child);
    });
    for (const list of buckets.values()) {
      if (list.length < 2) continue;
      const pieces = list.map(child => child.geometry.clone().applyMatrix4(new THREE.Matrix4().multiplyMatrices(inverse, child.matrixWorld)));
      const geometry = mergeGeometries(pieces, false); pieces.forEach(piece => piece.dispose());
      if (!geometry) continue;
      const combined = new THREE.Mesh(geometry, list[0].material); combined.castShadow = list.some(child => child.castShadow); combined.receiveShadow = true;
      group.add(combined);
      for (const child of list) { child.removeFromParent(); child.geometry.dispose(); }
    }
  }

  // The 7.2 × 5.6 m room has an open front/right for the architectural overview.
  box(room, [7.42, .2, 5.82], [0, -.14, 0], material({ color: '#d8d9ce', roughness: .86 }), .025);
  box(room, [7.22, .03, 5.62], [0, -.025, 0], material({ color: '#6c7568', roughness: .86 }));
  const beforeFloor = box(room, [7.2, .025, 5.6], [0, -.006, 0], m.oldFloor);
  const rows = 18, plankWidth = 7.2 / rows;
  for (let row = 0; row < rows; row++) {
    let z = -2.8, segment = 0;
    const firstLength = row % 3 === 0 ? 1.05 : row % 3 === 1 ? 1.75 : 2.4;
    while (z < 2.799) {
      const length = Math.min(segment === 0 ? firstLength : 2.3, 2.8 - z);
      const item = box(floorAfter, [plankWidth - .003, .027, length - .003], [-3.6 + plankWidth * (row + .5), .001, z + length / 2], m.floor, .002);
      item.castShadow = false; z += length; segment++;
    }
  }
  wall([7.4, 3.15, .18], [0, 1.55, -2.89]);
  // Left wall framing around a real opening: sill, header and piers, rather than a painted window.
  wall([.18, 3.15, .76], [-3.69, 1.55, -2.42]);
  wall([.18, 3.15, 1.16], [-3.69, 1.55, 2.22]);
  wall([.18, .58, 3.68], [-3.69, .265, -.2]);
  wall([.18, .35, 3.68], [-3.69, 2.95, -.2]);
  trim([7.15, .09, .035], [0, .062, -2.785]);
  trim([.035, .09, 5.55], [-3.585, .062, 0]);
  trim([7.18, .055, .055], [0, 3.075, -2.77]);
  trim([.055, .055, 5.55], [-3.57, 3.075, 0]);
  const windowGroup = new THREE.Group(); room.add(windowGroup);
  for (const z of [-2.015, 1.615]) box(windowGroup, [.115, 2.25, .075], [-3.59, 1.66, z], m.darkWood, .006);
  for (const y of [.56, 2.76]) box(windowGroup, [.115, .075, 3.7], [-3.59, y, -.2], m.darkWood, .006);
  for (const z of [-.8, .405]) box(windowGroup, [.06, 2.18, .035], [-3.565, 1.66, z], m.darkWood, .003);
  box(windowGroup, [.04, .035, 3.62], [-3.56, 1.5, -.2], m.darkWood, .002);
  const glass = box(windowGroup, [.009, 2.1, 3.56], [-3.64, 1.66, -.2], m.glass); glass.castShadow = false;
  box(details, [.24, .045, 3.83], [-3.57, .545, -.2], m.trim, .005);
  const outdoor = material({ color: '#bac8b0', roughness: 1 });
  const outside = box(room, [.025, 2.1, 3.56], [-4.03, 1.66, -.2], outdoor); outside.castShadow = false;
  for (let i = 0; i < 5; i++) {
    const tree = mesh(room, new THREE.SphereGeometry(.36 + i * .035, 18, 12), material({ color: ['#899d79', '#9bab8b', '#7d9272'][i % 3], roughness: 1 }), [-4.01, .68 + i * .24, -1.65 + i * .59]);
    tree.scale.set(.1, 1.9, 1.2); tree.castShadow = false;
  }
  // Timber feature wall, fine slats, a floating sideboard and an original geometric art study.
  box(details, [1.68, 3.04, .065], [2.7, 1.53, -2.755], m.darkWood, .003);
  for (let i = 0; i < 24; i++) box(details, [.035, 3.04, .04], [1.91 + i * .069, 1.53, -2.706], m.wood, .002);
  const art = new THREE.Group(); art.position.set(.05, 1.95, -2.73); details.add(art);
  box(art, [1.2, 1.02, .035], [0, 0, 0], m.darkWood, .01);
  box(art, [1.13, .95, .012], [0, 0, .024], m.ivory, .002);
  const arc = mesh(art, new THREE.CircleGeometry(.31, 64, 0, Math.PI), m.art, [-.13, -.03, .034]);
  arc.rotation.z = Math.PI / 2;
  box(art, [.24, .59, .002], [.16, -.09, .035], m.art);
  box(art, [.26, .036, .003], [-.18, -.31, .038], m.wood);
  // Sheer curtains are corrugated geometry with a restrained woven surface.
  const curtain = physical({ color: '#eeeadd', transparent: true, opacity: .69, roughness: .97, side: THREE.DoubleSide, depthWrite: false });
  for (const [zStart, span] of [[-2.17, .65], [1.08, .72]]) {
    const geometry = new THREE.PlaneGeometry(span, 2.58, 52, 2), p = geometry.attributes.position;
    for (let i = 0; i < p.count; i++) p.setZ(i, Math.cos(p.getX(i) * Math.PI * 18) * .038);
    geometry.computeVertexNormals();
    mesh(details, geometry, curtain, [-3.43, 1.49, zStart + span / 2], [0, Math.PI / 2, 0]);
  }
  const rod = cylinder(details, .012, 4.04, [-3.43, 2.85, -.2], m.brass); rod.rotation.x = Math.PI / 2;
  for (const z of [-2.22, 1.82]) {
    const cap = mesh(details, new THREE.SphereGeometry(.022, 16, 12), m.brass, [-3.43, 2.85, z]); cap.castShadow = false;
  }

  furnish('sofa', [-.5, .025, -1.7]);
  furnish('rug', [-.25, .018, .25]);
  furnish('table', [-.25, .045, .14], -.04);
  const chairAnchor = furnish('chair', [1.65, .025, .95], -1.02);
  furnish('plant', [-2.83, .025, -2.08]);
  furnish('lamp', [-2.14, .025, -1.77]);
  const sideboard = furnish('cabinet', [2.35, .025, -2.37]); sideboard.scale.setScalar(.84);
  furnish('stool', [-1.65, .025, 1.45]);
  // A suspended paper lantern and warm practical light add a focal point above the seating group.
  const pendant = new THREE.Group(); pendant.userData.homeDynamic = true; pendant.position.set(-.2, 2.32, -.04); details.add(pendant);
  cylinder(pendant, .0045, .75, [0, .7, 0], m.metal);
  const lantern = mesh(pendant, new THREE.SphereGeometry(.43, 64, 36), m.paper); lantern.scale.set(1, .79, 1);
  for (let i = 1; i < 16; i++) {
    const y = -.335 + i * .042;
    const radius = Math.sqrt(Math.max(.001, .43 * .43 - (y / .79) ** 2));
    const ring = mesh(pendant, new THREE.TorusGeometry(radius, .0017, 4, 64), m.seam, [0, y, 0], [Math.PI / 2, 0, 0]); ring.castShadow = false;
  }

  const shadowMap = paintedCanvas(128, 128, (ctx, w, h) => {
    const gradient = ctx.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
    gradient.addColorStop(0, '#22291e55'); gradient.addColorStop(.4, '#22291e20'); gradient.addColorStop(1, '#22291e00');
    ctx.fillStyle = gradient; ctx.fillRect(0, 0, w, h);
  }); textures.add(shadowMap);
  function contact(x, z, sx, sz, opacity) {
    const surface = new THREE.MeshBasicMaterial({ map: shadowMap, transparent: true, opacity, depthWrite: false, toneMapped: false }); materials.add(surface);
    const plane = mesh(furnishing, new THREE.PlaneGeometry(sx, sz), surface, [x, .022, z], [-Math.PI / 2, 0, 0]); plane.castShadow = plane.receiveShadow = false;
  }
  contact(-.5, -1.66, 3.3, 1.65, .55); contact(-.25, .14, 1.8, 1.25, .36); contact(1.65, .95, 1.55, 1.55, .38);
  const groundShadow = paintedCanvas(256, 256, (ctx, w, h) => {
    const g = ctx.createRadialGradient(w * .5, h * .5, 35, w * .5, h * .5, w * .5);
    g.addColorStop(0, '#34413266'); g.addColorStop(.65, '#34413222'); g.addColorStop(1, '#34413200'); ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
  }); textures.add(groundShadow);
  const groundMaterial = new THREE.MeshBasicMaterial({ map: groundShadow, transparent: true, opacity: .4, depthWrite: false }); materials.add(groundMaterial);
  mesh(scene, new THREE.PlaneGeometry(13, 11), groundMaterial, [0, -.27, 0], [-Math.PI / 2, 0, 0]);

  const guideMaterial = new THREE.LineBasicMaterial({ color: '#6c8066', transparent: true, opacity: .32 }); materials.add(guideMaterial);
  const planPositions = [-3.85,.04,3.12,3.6,.04,3.12, -3.85,.04,3.02,-3.85,.04,3.22, 3.6,.04,3.02,3.6,.04,3.22, -4.12,.04,-2.8,-4.12,.04,2.8, -4.02,.04,-2.8,-4.22,.04,-2.8, -4.02,.04,2.8,-4.22,.04,2.8];
  const guideGeometry = new THREE.BufferGeometry(); guideGeometry.setAttribute('position', new THREE.Float32BufferAttribute(planPositions, 3));
  planGuides.add(new THREE.LineSegments(guideGeometry, guideMaterial));
  // A few honest construction details remain visible in the unstyled state.
  for (const x of [-2.3, 1.05]) {
    box(construction, [.09, .09, .025], [x, .29, -2.777], material({ color: '#8b8e82', roughness: 1 }), .003);
    box(construction, [.016, .035, .01], [x, .29, -2.76], m.metal);
  }
  const hemi = new THREE.HemisphereLight('#f2f5ed', '#958872', 1.55); scene.add(hemi);
  const sun = new THREE.DirectionalLight('#fff0cf', 3.25); sun.position.set(-5.8, 6.1, 2.2);
  sun.castShadow = true; sun.shadow.mapSize.set(softwareRenderer ? 512 : 1024, softwareRenderer ? 512 : 1024);
  Object.assign(sun.shadow.camera, { left: -6.5, right: 6.5, top: 6, bottom: -6, near: .5, far: 25 });
  sun.shadow.normalBias = .025; sun.shadow.bias = -.0001; sun.shadow.radius = 3; sun.target.position.set(-.3, 0, -.6); scene.add(sun, sun.target);
  RectAreaLightUniformsLib.init();
  const windowLight = new THREE.RectAreaLight('#f3f3de', 5.3, 3.2, 2.1); windowLight.position.set(-3.42, 1.75, -.25); windowLight.lookAt(0, .6, .3); if (!softwareRenderer) scene.add(windowLight);
  const roomFill = new THREE.RectAreaLight('#f0e3c7', 1.4, 3.3, 3.8); roomFill.position.set(0, 3.3, .2); roomFill.lookAt(0, 0, 0); if (!softwareRenderer) scene.add(roomFill);
  const practical = new THREE.PointLight('#ffd7a0', 4, 6, 2); practical.position.set(-.2, 2.28, -.04); scene.add(practical);
  // Shared materials allow static geometry to batch into far fewer draw calls, without losing modeled detail.
  mergeStaticMeshes(floorAfter); mergeStaticMeshes(details); mergeStaticMeshes(pendant); mergeStaticMeshes(construction); mergeStaticMeshes(windowGroup);
  staging.forEach(entry => mergeStaticMeshes(entry.object));

  function state() {
    return { ready, progress, compare, palette: paletteId, environment, view, exploring, reducedMotion, active, triangles, hdri, assetsReady: assetReady, contextLost, adaptive: slowDevice, softwareRenderer, renderMs: Math.round(lastPaintMs), assetErrors: [...assetErrors] };
  }
  function notify() { if (!disposed) onChange?.(state()); }
  function visibleState(before) {
    furnishing.visible = !before; details.visible = !before; construction.visible = before;
    beforeFloor.visible = before; floorAfter.visible = !before;
    for (const face of wallFaces) { face.material = before ? m.oldWall : m.wall; face.receiveShadow = !before; }
    // The unfinished pass does not receive the furnished scene's cached contact shadows.
    beforeFloor.receiveShadow = false; windowGroup.traverse(child => { if (child.isMesh) child.receiveShadow = !before; });
    practical.intensity = before ? 0 : environment === 'evening' ? 15 : 4;
    planGuides.visible = !before && progress < .32 && !exploring;
  }
  function paint() {
    if (disposed || contextLost || !active || width < 2 || height < 2) return;
    const started = performance.now();
    renderer.setScissorTest(false); renderer.setViewport(0, 0, width, height); renderer.clear();
    if (compare === null) {
      visibleState(false); renderer.shadowMap.needsUpdate = shadowDirty; renderer.render(scene, camera); shadowDirty = false; triangles = renderer.info.render.triangles;
    } else {
      const split = Math.round(width * clamp(compare));
      renderer.setScissorTest(true);
      if (split > 0) { visibleState(true); renderer.shadowMap.needsUpdate = false; renderer.setScissor(0, 0, split, height); renderer.render(scene, camera); }
      if (split < width) { visibleState(false); renderer.shadowMap.needsUpdate = shadowDirty; renderer.setScissor(split, 0, width - split, height); renderer.render(scene, camera); shadowDirty = false; }
      triangles = renderer.info.render.triangles; renderer.setScissorTest(false); visibleState(false);
    }
    lastPaintMs = performance.now() - started;
    if (!slowDevice && lastPaintMs > 100) { slowDevice = true; resize(); }
  }
  function request() {
    if (frame || renderTimer || compiling || disposed || contextLost || !active) return;
    const interval = slowDevice ? 100 : 34, delay = Math.max(0, interval - (performance.now() - lastTime));
    if (delay > 4) renderTimer = setTimeout(() => { renderTimer = 0; if (!disposed && active && !compiling) frame = requestAnimationFrame(tick); }, delay);
    else frame = requestAnimationFrame(tick);
  }
  function getCameraGoal() {
    let a, b, t;
    if (manualView) { a = b = VIEWS[manualView]; t = 0; }
    else if (progress < .56) { a = VIEWS.overview; b = VIEWS.interior; t = ease((progress - .06) / .5); }
    else { a = VIEWS.interior; b = VIEWS.detail; t = ease((progress - .56) / .44); }
    cameraGoal.fromArray(a.position).lerp(new THREE.Vector3(...b.position), t);
    lookGoal.fromArray(a.target).lerp(new THREE.Vector3(...b.target), t);
    const narrow = clamp(1.2 / Math.max(camera.aspect, .55), 1, 1.65);
    cameraGoal.sub(lookGoal).multiplyScalar(narrow).add(lookGoal);
    if (!reducedMotion && !exploring) { cameraGoal.x += pointerX * .15; cameraGoal.y += pointerY * .085; }
    return THREE.MathUtils.lerp(a.fov, b.fov, t);
  }
  function tick(now) {
    frame = 0; if (disposed || contextLost || compiling || !active) return;
    const gap = lastTime ? now - lastTime : 16, dt = Math.min(gap / 1000, .06); lastTime = now;
    let moving = false;
    if (!exploring) {
      const snap = reducedMotion || slowDevice || gap > 100 || performance.now() - transitionStarted > 300;
      const goalFov = getCameraGoal(), blend = snap ? 1 : 1 - Math.exp(-dt * 12);
      camera.position.lerp(cameraGoal, blend); currentLook.lerp(lookGoal, blend);
      camera.fov = THREE.MathUtils.lerp(camera.fov, goalFov, blend);
      moving = !snap && (camera.position.distanceToSquared(cameraGoal) > .00002 || currentLook.distanceToSquared(lookGoal) > .00002 || Math.abs(camera.fov - goalFov) > .01);
      camera.lookAt(currentLook); camera.updateProjectionMatrix(); controls.update();
    }
    camera.updateMatrixWorld(); paint(); if (moving) request();
  }
  function updateStaging() {
    const build = ease(progress / .4);
    for (const entry of staging) {
      const next = entry.y + (reducedMotion || slowDevice ? 0 : entry.lift * (1 - build));
      if (Math.abs(entry.object.position.y - next) > .00001) shadowDirty = true;
      entry.object.position.y = next;
    }
    guideMaterial.opacity = .3 * (1 - ease(progress / .3));
    pendant.position.y = 2.32 + (reducedMotion ? 0 : .12 * (1 - build));
  }
  function setProgress(value) {
    progress = clamp(value); manualView = null; view = progress < .28 ? 'overview' : progress < .78 ? 'interior' : 'detail';
    updateStaging(); request(); notify();
  }
  function setCompare(value) { compare = value === null || value === undefined || value === false ? null : clamp(value); request(); notify(); }
  function setPalette(value) {
    if (!PALETTES[value]) return;
    paletteId = value; const p = PALETTES[value];
    m.wall.color.set(p.wall); m.cloth.color.set(p.cloth); m.accent.color.set(p.accent); m.floor.color.set(p.timber); m.art.color.set(p.art);
    m.seam.color.set(p.cloth).multiplyScalar(.8); request(); notify();
  }
  function setEnvironment(value) {
    if (!['day', 'evening'].includes(value)) return;
    environment = value; const evening = value === 'evening';
    shadowDirty = true;
    sun.color.set(evening ? '#ffce8c' : '#fff0cf'); sun.intensity = evening ? 1.5 : 3.25;
    sun.position.set(evening ? -6.8 : -5.8, evening ? 3.65 : 6.1, evening ? 4.4 : 2.2);
    hemi.intensity = evening ? .67 : 1.55; hemi.color.set(evening ? '#d5e0de' : '#f2f5ed');
    windowLight.intensity = evening ? 2 : 5.3; windowLight.color.set(evening ? '#e4d6c2' : '#f3f3de');
    roomFill.intensity = evening ? 2 : 1.4; practical.intensity = evening ? 15 : 4;
    m.paper.emissiveIntensity = evening ? .55 : .04; scene.environmentIntensity = evening ? .25 : .6;
    scene.background.set(evening ? '#bcc1b4' : '#e8e7de'); renderer.toneMappingExposure = evening ? 1.02 : 1.12; request(); notify();
  }
  function setView(value) {
    if (!VIEWS[value]) return;
    manualView = value; view = value; pointerX = pointerY = 0;
    transitionStarted = performance.now();
    if (exploring) { exploring = false; controls.enabled = false; renderer.domElement.style.touchAction = 'pan-y'; }
    request(); notify();
  }
  function setExploring(value) {
    const next = Boolean(value);
    if (next && !exploring) {
      // Honor a pending chapter/view before giving the camera to OrbitControls.
      camera.fov = getCameraGoal(); camera.position.copy(cameraGoal); controls.target.copy(lookGoal); camera.lookAt(lookGoal); camera.updateProjectionMatrix(); camera.updateMatrixWorld(true);
    }
    exploring = next; controls.enabled = exploring; controls.enableZoom = false;
    renderer.domElement.style.touchAction = exploring ? 'none' : 'pan-y';
    renderer.domElement.setAttribute('aria-label', exploring ? 'Live 3D interior. Drag to orbit; right-drag to pan. Page scrolling remains available.' : 'Live three-dimensional Studio Mint interior. Use the page controls to explore the room and compare before and after.');
    request(); notify();
  }
  function setActive(value) {
    active = Boolean(value); lastTime = 0;
    if (!active && frame) { cancelAnimationFrame(frame); frame = 0; }
    if (!active && renderTimer) { clearTimeout(renderTimer); renderTimer = 0; }
    if (active) request();
  }
  function setReducedMotion(value) { reducedMotion = Boolean(value); pointerX = pointerY = 0; updateStaging(); request(); notify(); }
  function resize() {
    if (disposed) return;
    const rect = container.getBoundingClientRect(); width = Math.max(1, Math.round(rect.width)); height = Math.max(1, Math.round(rect.height));
    const pixelBudget = slowDevice ? 380000 : 1800000;
    const pixelRatio = Math.min(window.devicePixelRatio || 1, slowDevice ? 1 : 1.5, Math.sqrt(pixelBudget / (width * height)));
    renderer.setPixelRatio(Math.max(.5, pixelRatio));
    renderer.setSize(width, height, false); camera.aspect = width / height; camera.updateProjectionMatrix(); request();
  }
  function captureComparison({ width: outputWidth = 1200, height: outputHeight = 800 } = {}) {
    if (disposed || contextLost) throw new Error('This homepage scene is not available.');
    const exportWidth = Math.round(clamp(outputWidth, 320, 2400)), exportHeight = Math.round(clamp(outputHeight, 240, 1800));
    const scale = slowDevice ? Math.min(1, Math.sqrt(380000 / (exportWidth * exportHeight))) : 1;
    const renderWidth = Math.round(exportWidth * scale), renderHeight = Math.round(exportHeight * scale);
    const captureImage = () => {
      if (scale === 1) return renderer.domElement.toDataURL('image/jpeg', .92);
      const output = document.createElement('canvas'); output.width = exportWidth; output.height = exportHeight;
      const context = output.getContext('2d'); context.drawImage(renderer.domElement, 0, 0, exportWidth, exportHeight);
      return output.toDataURL('image/jpeg', .9);
    };
    const saved = {
      width, height, pixelRatio: renderer.getPixelRatio(), active, progress, compare, manualView, pointerX, pointerY,
      position: camera.position.clone(), quaternion: camera.quaternion.clone(), target: controls.target.clone(),
      fov: camera.fov, aspect: camera.aspect, staging: staging.map(entry => entry.object.position.y), pendantY: pendant.position.y,
    };
    let before, after;
    try {
      // Capture is deliberately independent of visibility, so an offscreen hero can supply a lower-page comparison.
      renderer.setPixelRatio(1); renderer.setSize(renderWidth, renderHeight, false);
      width = renderWidth; height = renderHeight; camera.aspect = exportWidth / exportHeight;
      manualView = 'interior'; pointerX = pointerY = 0; progress = .6; getCameraGoal();
      camera.position.copy(cameraGoal); camera.fov = VIEWS.interior.fov; camera.lookAt(lookGoal); camera.updateProjectionMatrix(); camera.updateMatrixWorld(true);
      for (const entry of staging) entry.object.position.y = entry.y; pendant.position.y = 2.32;
      renderer.setScissorTest(false); renderer.setViewport(0, 0, renderWidth, renderHeight);
      visibleState(true); renderer.shadowMap.needsUpdate = false; renderer.render(scene, camera); before = captureImage();
      visibleState(false); renderer.shadowMap.needsUpdate = true; renderer.render(scene, camera); shadowDirty = false; after = captureImage();
    } finally {
      width = saved.width; height = saved.height; progress = saved.progress; compare = saved.compare; manualView = saved.manualView;
      pointerX = saved.pointerX; pointerY = saved.pointerY;
      renderer.setPixelRatio(saved.pixelRatio); renderer.setSize(width, height, false);
      camera.aspect = saved.aspect; camera.fov = saved.fov; camera.position.copy(saved.position); camera.quaternion.copy(saved.quaternion); controls.target.copy(saved.target);
      camera.updateProjectionMatrix(); camera.updateMatrixWorld(true);
      staging.forEach((entry, index) => { entry.object.position.y = saved.staging[index]; }); pendant.position.y = saved.pendantY;
      visibleState(false); shadowDirty = true;
      if (saved.active) paint();
    }
    return { before, after };
  }
  function pointerMove(event) {
    if (!active || exploring || reducedMotion || slowDevice || event.pointerType === 'touch') return;
    const rect = renderer.domElement.getBoundingClientRect(); pointerX = clamp((event.clientX - rect.left) / rect.width, 0, 1) * 2 - 1; pointerY = -(clamp((event.clientY - rect.top) / rect.height, 0, 1) * 2 - 1); request();
  }
  function pointerLeave() { if (!pointerX && !pointerY) return; pointerX = pointerY = 0; request(); }
  function orbitChange() { if (exploring) request(); }
  function handleContextLost(event) { event.preventDefault(); contextLost = true; setActive(false); assetErrors.push('The 3D context was interrupted. Reload to restore the live view.'); notify(); }
  controls.addEventListener('change', orbitChange);
  renderer.domElement.addEventListener('pointermove', pointerMove); renderer.domElement.addEventListener('pointerleave', pointerLeave);
  renderer.domElement.addEventListener('webglcontextlost', handleContextLost);
  const resizeObserver = new ResizeObserver(resize); resizeObserver.observe(container);
  const pmrem = new THREE.PMREMGenerator(renderer); let environmentTarget;
  try {
    if (!softwareRenderer) { const fallback = new RoomEnvironment(); environmentTarget = pmrem.fromScene(fallback, .05); scene.environment = environmentTarget.texture; fallback.dispose(); }
  } catch { /* The room remains lit even if image-based lighting cannot initialize. */ }
  scene.environmentIntensity = .6;
  const loader = new THREE.TextureLoader();
  async function textureMap(url, color, repeat) {
    const result = await loader.loadAsync(url);
    if (disposed) { result.dispose(); return null; }
    if (color) result.colorSpace = THREE.SRGBColorSpace;
    result.wrapS = result.wrapT = THREE.RepeatWrapping; result.repeat.set(...repeat); result.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy()); textures.add(result); return result;
  }
  async function loadMaps(name, targets, repeat, normalScale) {
    try {
      const [map, normalMap, roughnessMap] = await Promise.all([textureMap(`/textures/${name}-color.jpg`, true, repeat), textureMap(`/textures/${name}-normal.jpg`, false, repeat), textureMap(`/textures/${name}-roughness.jpg`, false, repeat)]);
      if (disposed || !map || !normalMap || !roughnessMap) return;
      // Keep the measured grain/weave while letting the selected palette set its color.
      // A captured blue textile or brown plaster must not override an ivory finish.
      const canvas = document.createElement('canvas'); canvas.width = map.image.width; canvas.height = map.image.height;
      const context = canvas.getContext('2d', { willReadFrequently: true }); context.drawImage(map.image, 0, 0);
      const data = context.getImageData(0, 0, canvas.width, canvas.height);
      for (let index = 0; index < data.data.length; index += 4) {
        const luminance = data.data[index] * .2126 + data.data[index + 1] * .7152 + data.data[index + 2] * .0722;
        const value = name === 'oak' ? 174 + luminance * .29 : name === 'linen' ? 223 + luminance * .12 : 221 + luminance * .12;
        data.data[index] = data.data[index + 1] = data.data[index + 2] = value;
      }
      context.putImageData(data, 0, 0);
      const paletteMap = new THREE.CanvasTexture(canvas); paletteMap.colorSpace = THREE.SRGBColorSpace;
      paletteMap.wrapS = paletteMap.wrapT = THREE.RepeatWrapping; paletteMap.repeat.set(...repeat); paletteMap.anisotropy = map.anisotropy;
      textures.add(paletteMap); textures.delete(map); map.dispose();
      return () => { for (const target of targets) { target.map = paletteMap; target.normalMap = normalMap; target.roughnessMap = roughnessMap; target.normalScale.setScalar(normalScale); target.needsUpdate = true; } };
    } catch { assetErrors.push(`${name} textures unavailable; retaining the base material.`); }
  }
  resize(); updateStaging(); getCameraGoal(); camera.position.copy(cameraGoal); camera.lookAt(lookGoal); controls.target.copy(lookGoal); controls.update(); camera.updateMatrixWorld();
  visibleState(false); compiling = true;
  try { await renderer.compileAsync(scene, camera); }
  finally { compiling = false; }
  ready = true; paint(); notify(); onReady?.(state());
  const assetsSettled = (async () => {
    // Give initial page controls a paint/input opportunity before loading richer surface/scan shaders.
    await new Promise(resolve => { if ('requestIdleCallback' in window) window.requestIdleCallback(resolve, { timeout: 1200 }); else setTimeout(resolve, 250); });
    if (disposed || contextLost) return state();
    const jobs = [
      loadMaps('oak', [m.wood, m.darkWood, m.floor], [.28, 1.05], .1),
      loadMaps('linen', [m.cloth, m.accent, m.ivory], [4, 4], .055),
      loadMaps('plaster', [m.wall], [3, 2], .035),
      softwareRenderer ? Promise.resolve(null) : new HDRLoader().loadAsync('/textures/studio-small-08-1k.hdr').then(hdr => {
        if (disposed) { hdr.dispose(); return null; }
        return () => { const target = pmrem.fromEquirectangular(hdr); hdr.dispose(); environmentTarget?.dispose(); environmentTarget = target; scene.environment = target.texture; hdri = true; };
      }).catch(() => { assetErrors.push('HDR environment unavailable; retaining the local room environment.'); return null; }),
      preloadDetailedFurniture().then(loaded => {
        if (!loaded || disposed) return null;
        return () => {
          const chair = createDetailedFurniture('chair', kit); if (!chair) return;
          for (const child of chairAnchor.children.slice()) { chairAnchor.remove(child); child.traverse(node => { if (node.geometry) detachedGeometries.add(node.geometry); }); }
          chairAnchor.add(chair); mergeStaticMeshes(chairAnchor); shadowDirty = true;
        };
      }).catch(() => null),
    ];
    const results = await Promise.allSettled(jobs);
    if (disposed || contextLost) return state();
    compiling = true;
    try {
      for (const result of results) if (result.status === 'fulfilled' && typeof result.value === 'function') result.value();
      await renderer.compileAsync(scene, camera);
    } catch { assetErrors.push('Some material preparation was unavailable; retaining the live room.'); }
    finally { compiling = false; }
    if (disposed || contextLost) return state();
    assetReady = true; request(); notify(); return state();
  })();

  return {
    setProgress, setCompare, setPalette, setEnvironment, setView, setExploring, setActive, setReducedMotion, resize, captureComparison, getState: state, whenAssetsReady: () => assetsSettled,
    dispose() {
      if (disposed) return; disposed = true; cancelAnimationFrame(frame); clearTimeout(renderTimer); resizeObserver.disconnect();
      controls.removeEventListener('change', orbitChange); controls.dispose();
      renderer.domElement.removeEventListener('pointermove', pointerMove); renderer.domElement.removeEventListener('pointerleave', pointerLeave); renderer.domElement.removeEventListener('webglcontextlost', handleContextLost);
      const geometries = new Set(detachedGeometries);
      scene.traverse(node => { if (node.geometry) geometries.add(node.geometry); for (const surface of Array.isArray(node.material) ? node.material : node.material ? [node.material] : []) materials.add(surface); });
      geometries.forEach(geometry => geometry.dispose()); materials.forEach(surface => surface.dispose()); textures.forEach(texture => texture.dispose());
      sun.shadow.map?.dispose(); environmentTarget?.dispose(); pmrem.dispose(); renderer.dispose(); renderer.domElement.remove();
    },
  };
}
