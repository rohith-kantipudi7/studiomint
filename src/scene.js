import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { OBJLoader } from 'three/addons/loaders/OBJLoader.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { createArchitecture } from './architecture.js';

const PALETTES = {
  sage: { walls: '#e6e4d8', sofa: '#e3dfcf', floor: '#b28d62', accent: '#71806a' },
  sand: { walls: '#eee8dc', sofa: '#e6d6bb', floor: '#b89164', accent: '#9e7959' },
  clay: { walls: '#e8dfd4', sofa: '#c28f75', floor: '#ab815a', accent: '#97604b' },
  mono: { walls: '#e0dfd8', sofa: '#777d76', floor: '#9a9385', accent: '#3d4944' },
};

function seeded(seed) {
  let n = seed;
  return () => { n = (n * 1664525 + 1013904223) >>> 0; return n / 4294967296; };
}

function canvasTexture(width, height, draw, repeat = [1, 1]) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  draw(canvas.getContext('2d'), width, height);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(...repeat);
  texture.anisotropy = 4;
  return texture;
}

function makeWoodTexture() {
  const rand = seeded(46);
  return canvasTexture(256, 1024, (ctx, w, h) => {
    ctx.fillStyle = '#d5b78f'; ctx.fillRect(0, 0, w, h);
    for (let x = 0; x < w; x += 1) {
      ctx.beginPath();
      ctx.strokeStyle = `rgba(81,48,24,${0.025 + rand() * 0.1})`;
      ctx.lineWidth = .25 + rand() * 1.4;
      ctx.moveTo(x, 0);
      for (let y = 0; y <= h; y += 28) ctx.lineTo(x + Math.sin(y * .009 + x * .11) * 2.4, y);
      ctx.stroke();
    }
  });
}

function makeFabricTexture() {
  const rand = seeded(91);
  return canvasTexture(128, 128, (ctx, w, h) => {
    ctx.fillStyle = '#f0eee7'; ctx.fillRect(0, 0, w, h);
    for (let y = 0; y < h; y += 2) {
      ctx.strokeStyle = 'rgba(94,83,65,.055)'; ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke();
    }
    for (let i = 0; i < 1700; i++) {
      ctx.fillStyle = `rgba(103,89,73,${rand() * .11})`;
      ctx.fillRect(rand() * w, rand() * h, .7, .7);
    }
  }, [3, 3]);
}

function shadowTexture() {
  return canvasTexture(128, 128, (ctx, w, h) => {
    const gradient = ctx.createRadialGradient(w / 2, h / 2, 2, w / 2, h / 2, w / 2);
    gradient.addColorStop(0, 'rgba(34,29,20,.28)');
    gradient.addColorStop(.55, 'rgba(34,29,20,.13)');
    gradient.addColorStop(1, 'rgba(34,29,20,0)');
    ctx.fillStyle = gradient; ctx.fillRect(0, 0, w, h);
  });
}

/** A self-contained, client-side Studio Mint room and model viewer. */
export async function createDesignScene(container, options = {}) {
  if (!container) throw new Error('A scene container is required.');
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(options.background || '#e9e7df');
  const perspectiveCamera = new THREE.PerspectiveCamera(60, 1, .025, 200);
  const planCamera = new THREE.OrthographicCamera(-6, 6, 5, -5, .01, 200);
  let camera = perspectiveCamera;
  let orthographicSpan = 10;
  let realism = null;
  let architecture = null;
  let detailedFactory = null;
  let detailedDecorator = null;
  let cameraSettings = { fov: 60, eyeHeight: 1.6 };
  camera.position.set(8.6, 6.7, 10.1);
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, preserveDrawingBuffer: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.15;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.domElement.style.cssText = 'display:block;width:100%;height:100%;touch-action:none;outline:none;';
  renderer.domElement.setAttribute('aria-label', 'Interactive 3D interior. Drag to orbit and scroll to zoom.');
  renderer.domElement.setAttribute('role', 'img');
  container.appendChild(renderer.domElement);
  try {
    const detailed = await import('./detailed-furniture.js');
    await detailed.preloadDetailedFurniture?.();
    detailedFactory = detailed.createDetailedFurniture;
    detailedDecorator = detailed.decorateFurniture;
  } catch (error) { console.warn('Detailed furniture is unavailable; using the local procedural collection.', error); }

  const controls = new OrbitControls(camera, renderer.domElement);
  controls.target.set(0, 1.1, 0);
  controls.enabled = options.interactive !== false;
  controls.enableDamping = false;
  controls.minDistance = 3;
  controls.maxDistance = 22;
  controls.maxPolarAngle = Math.PI * .485;
  controls.minPolarAngle = .025;
  controls.enablePan = true;
  controls.update();

  let disposed = false;
  let requestedFrame = 0;
  let currentPalette = 'sage';
  let currentMode = 'furnished';
  let currentView = 'perspective';
  let imported = null;
  let importedName = null;
  let floorPlan = null;
  let floorPlanTexture = null;
  let selectedObject = null;
  let currentTemplate = 'living';
  let currentEnvironment = 'day';
  let currentLighting = 62;
  let currentTool = 'select';
  let gridVisible = false;
  let measurementsVisible = false;
  let snapEnabled = true;
  let shellVisible = true;
  let roomDimensions = { width: 8.4, depth: 6.5, height: 3.3 };
  let floorPlanState = null;
  let suspended = true;
  let changeQueued = false;
  let historyTimer = null;
  let history = [];
  let historyIndex = -1;
  let restoring = false;
  let lastHistoryKey = null;
  let lastHistoryTime = 0;
  const objectPool = new Map();
  let activeIds = [];
  const assets = new Map();
  const surfaceState = {
    walls: { color: PALETTES.sage.walls, finish: 'plaster' },
    floor: { color: PALETTES.sage.floor, finish: 'oak' },
    sofa: { color: PALETTES.sage.sofa, finish: 'linen' },
    accent: { color: PALETTES.sage.accent, finish: 'linen' },
  };
  const furniture = {};
  const textures = [];
  const materialGroups = { walls: [], sofa: [], floor: [], accent: [] };
  const defaultRoom = new THREE.Group();
  defaultRoom.name = 'Studio Mint living room';
  scene.add(defaultRoom);
  const addedFurniture = new THREE.Group();
  addedFurniture.name = 'Your added furniture';
  scene.add(addedFurniture);

  function render() {
    if (disposed || requestedFrame) return;
    requestedFrame = requestAnimationFrame(() => {
      requestedFrame = 0;
      if (!disposed && container.clientWidth > 0 && container.clientHeight > 0) {
        architecture?.updateVisibility();
        if (realism?.render?.() !== true) renderer.render(scene, camera);
      }
    });
  }
  controls.addEventListener('change', render);

  const hemisphere = new THREE.HemisphereLight('#fff9ed', '#928a77', 2.3);
  scene.add(hemisphere);
  const sun = new THREE.DirectionalLight('#fff4d9', 4.2);
  sun.position.set(-3.5, 9, 3.3);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.camera.left = -9; sun.shadow.camera.right = 9;
  sun.shadow.camera.top = 9; sun.shadow.camera.bottom = -9;
  sun.shadow.camera.near = .5; sun.shadow.camera.far = 30;
  sun.shadow.bias = -.0003;
  sun.shadow.normalBias = .025;
  sun.shadow.radius = 4;
  scene.add(sun);
  const fill = new THREE.DirectionalLight('#e8f1ef', 1.2);
  fill.position.set(4, 5, -3);
  scene.add(fill);

  const woodTexture = makeWoodTexture();
  const fabricTexture = makeFabricTexture();
  const contactTexture = shadowTexture();
  textures.push(woodTexture, fabricTexture, contactTexture);
  const wallMat = new THREE.MeshStandardMaterial({ color: PALETTES.sage.walls, roughness: .94 });
  const fabricMat = new THREE.MeshStandardMaterial({ color: PALETTES.sage.sofa, map: fabricTexture, roughness: .98 });
  const oakMat = new THREE.MeshStandardMaterial({ color: '#bd9b70', map: woodTexture, roughness: .66 });
  const darkOakMat = new THREE.MeshStandardMaterial({ color: '#735237', map: woodTexture, roughness: .7 });
  const accentMat = new THREE.MeshStandardMaterial({ color: PALETTES.sage.accent, map: fabricTexture, roughness: .97 });
  const creamMat = new THREE.MeshStandardMaterial({ color: '#ece6d8', roughness: .93 });
  const blackMat = new THREE.MeshStandardMaterial({ color: '#353730', roughness: .55, metalness: .15 });
  const brassMat = new THREE.MeshStandardMaterial({ color: '#a58b57', roughness: .4, metalness: .65 });
  materialGroups.walls.push(wallMat);
  materialGroups.sofa.push(fabricMat);
  materialGroups.accent.push(accentMat);

  function box(parent, size, position, material, radius = 0, rotation = null) {
    const geometry = radius ? new RoundedBoxGeometry(...size, 3, radius) : new THREE.BoxGeometry(...size);
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(...position);
    if (rotation) mesh.rotation.set(...rotation);
    mesh.castShadow = true; mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  }
  function cylinder(parent, topRadius, bottomRadius, height, position, material, segments = 48) {
    const mesh = new THREE.Mesh(new THREE.CylinderGeometry(topRadius, bottomRadius, height, segments), material);
    mesh.position.set(...position); mesh.castShadow = true; mesh.receiveShadow = true;
    parent.add(mesh); return mesh;
  }
  function sphere(parent, radius, position, scale, material) {
    const mesh = new THREE.Mesh(new THREE.SphereGeometry(radius, 24, 16), material);
    mesh.position.set(...position); mesh.scale.set(...scale); mesh.castShadow = true; mesh.receiveShadow = true;
    parent.add(mesh); return mesh;
  }
  function contact(parent, width, depth, x, z, opacity = .55) {
    const mat = new THREE.MeshBasicMaterial({ map: contactTexture, transparent: true, opacity, depthWrite: false });
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(width, depth), mat);
    mesh.rotation.x = -Math.PI / 2; mesh.position.set(x, .023, z);
    parent.add(mesh); return mesh;
  }

  // A slightly raised architectural plinth keeps the room readable from every angle.
  box(defaultRoom, [8.4, .2, 6.5], [0, -.12, 0], new THREE.MeshStandardMaterial({ color: '#d6d1c4', roughness: .9 }), .035);
  const rand = seeded(173);
  const floorMats = Array.from({ length: 7 }, (_, i) => {
    const mat = new THREE.MeshStandardMaterial({ color: new THREE.Color(PALETTES.sage.floor).offsetHSL(0, -.03, (i - 3) * .015), map: woodTexture, roughness: .73 });
    materialGroups.floor.push(mat); return mat;
  });
  const plankWidth = .4;
  for (let column = 0; column < 20; column++) {
    const offset = (column % 3) * .65;
    for (let row = -1; row < 4; row++) {
      const start = Math.max(-3.1, -3.1 + row * 2 + offset);
      const end = Math.min(3.1, -3.1 + (row + 1) * 2 + offset);
      if (end - start < .01) continue;
      box(defaultRoom, [plankWidth - .007, .038, end - start - .008], [-3.8 + column * plankWidth, -.002, (start + end) / 2], floorMats[Math.floor(rand() * floorMats.length)]);
    }
  }

  // Back wall with a full-height oak-framed window and a quiet art wall.
  box(defaultRoom, [8.18, .62, .16], [0, .31, -3.1], wallMat);
  box(defaultRoom, [8.18, .5, .16], [0, 3.25, -3.1], wallMat);
  box(defaultRoom, [.48, 2.45, .16], [-3.85, 1.82, -3.1], wallMat);
  box(defaultRoom, [4.5, 2.45, .16], [1.84, 1.82, -3.1], wallMat);
  box(defaultRoom, [.16, 3.5, 6.35], [-4.08, 1.75, 0], wallMat);
  box(defaultRoom, [8.05, .1, .06], [0, .08, -2.99], creamMat);
  box(defaultRoom, [.06, .1, 6.1], [-3.98, .08, 0], creamMat);

  const outdoorTexture = canvasTexture(256, 256, (ctx, w, h) => {
    const gradient = ctx.createLinearGradient(0, 0, 0, h);
    gradient.addColorStop(0, '#c8d6d0'); gradient.addColorStop(.6, '#e5e7d8'); gradient.addColorStop(.62, '#bec6a8'); gradient.addColorStop(1, '#849271');
    ctx.fillStyle = gradient; ctx.fillRect(0, 0, w, h);
    const r = seeded(82);
    for (let i = 0; i < 80; i++) {
      ctx.fillStyle = `rgba(81,108,77,${.05 + r() * .1})`;
      ctx.beginPath(); ctx.ellipse(r() * w, h * (.6 + r() * .6), 10 + r() * 28, 30 + r() * 55, 0, 0, Math.PI * 2); ctx.fill();
    }
  });
  textures.push(outdoorTexture);
  const outdoors = new THREE.Mesh(new THREE.PlaneGeometry(3.5, 2.65), new THREE.MeshBasicMaterial({ map: outdoorTexture }));
  outdoors.position.set(-2.04, 1.82, -3.205); defaultRoom.add(outdoors);
  for (const x of [-3.62, -2.05, -.48]) box(defaultRoom, [.045, 2.42, .12], [x, 1.82, -3.02], darkOakMat);
  for (const y of [.61, 1.83, 3.03]) box(defaultRoom, [3.18, .045, .12], [-2.05, y, -3.02], darkOakMat);
  box(defaultRoom, [3.35, .09, .28], [-2.05, .59, -2.97], oakMat, .01);

  // Linen curtains use folded geometry rather than flat billboards.
  function curtain(x, width) {
    const geometry = new THREE.PlaneGeometry(width, 2.88, 32, 8);
    const pos = geometry.attributes.position;
    for (let i = 0; i < pos.count; i++) pos.setZ(i, Math.sin((pos.getX(i) / width + .5) * Math.PI * 12) * .045);
    geometry.computeVertexNormals();
    const mesh = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ color: '#eae4d3', roughness: 1, side: THREE.DoubleSide, map: fabricTexture }));
    mesh.position.set(x, 1.57, -2.8); mesh.castShadow = true; defaultRoom.add(mesh);
  }
  curtain(-3.62, .58); curtain(-.45, .53);
  box(defaultRoom, [3.9, .04, .04], [-2.04, 3.08, -2.79], brassMat, .01);

  // Low oak cabinetry, sculptural ceramics, and a framed abstract print.
  const consoleGroup = new THREE.Group(); defaultRoom.add(consoleGroup);
  box(consoleGroup, [3.24, .63, .5], [2.08, .55, -2.69], oakMat, .025);
  box(consoleGroup, [3.33, .07, .57], [2.08, .89, -2.69], darkOakMat, .015);
  for (let i = 0; i < 5; i++) box(consoleGroup, [.012, .52, .01], [.8 + i * .64, .55, -2.432], darkOakMat);
  for (const x of [.77, 3.35]) for (const z of [-2.84, -2.53]) cylinder(consoleGroup, .035, .03, .22, [x, .13, z], darkOakMat, 16);
  cylinder(consoleGroup, .12, .18, .34, [2.9, 1.1, -2.7], creamMat);
  cylinder(consoleGroup, .065, .11, .16, [2.9, 1.35, -2.7], creamMat);
  cylinder(consoleGroup, .09, .07, .23, [3.2, 1.04, -2.7], new THREE.MeshStandardMaterial({ color: '#8b7359', roughness: .9 }));
  box(consoleGroup, [.48, .045, .3], [1.13, .96, -2.7], accentMat, .008);
  box(consoleGroup, [.42, .035, .29], [1.16, 1.0, -2.7], creamMat, .005, [0, -.12, 0]);

  const artTexture = canvasTexture(256, 320, (ctx, w, h) => {
    ctx.fillStyle = '#eee8db'; ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#87927c'; ctx.beginPath(); ctx.arc(115, 150, 75, Math.PI, 0); ctx.lineTo(190, 260); ctx.lineTo(40, 260); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#c4aa85'; ctx.beginPath(); ctx.ellipse(164, 245, 66, 48, -.4, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#ebe2d2'; ctx.beginPath(); ctx.arc(140, 176, 45, Math.PI, 0); ctx.lineTo(185, 268); ctx.lineTo(95, 268); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = '#475445'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(61, 287); ctx.bezierCurveTo(25, 190, 167, 165, 96, 61); ctx.stroke();
  });
  textures.push(artTexture);
  box(defaultRoom, [1.48, 1.85, .065], [1.75, 2.05, -2.975], darkOakMat, .008);
  const artwork = new THREE.Mesh(new THREE.PlaneGeometry(1.34, 1.71), new THREE.MeshStandardMaterial({ map: artTexture, roughness: .9 }));
  artwork.position.set(1.75, 2.05, -2.932); defaultRoom.add(artwork);

  // Woven wool rug with a subtle bound edge.
  const rugMat = new THREE.MeshStandardMaterial({ color: '#d2ccb9', roughness: 1, map: fabricTexture });
  const originalRug = new THREE.Group(); originalRug.position.set(.05, 0, .65); defaultRoom.add(originalRug);
  box(originalRug, [5.15, .025, 3.65], [0, .035, 0], rugMat, .05);
  box(originalRug, [4.91, .008, 3.42], [0, .052, 0], new THREE.MeshStandardMaterial({ color: '#e1dbca', roughness: 1, map: fabricTexture }), .045);

  function sofa(parent, position = [-.85, 0, -.5]) {
    const group = new THREE.Group(); group.name = 'Sofa'; group.userData.furniture = 'sofa'; parent.add(group); group.position.set(...position);
    contact(group, 4.2, 2.05, 0, 0, .62);
    box(group, [3.62, .28, 1.46], [0, .3, 0], fabricMat, .12);
    for (let i = 0; i < 3; i++) {
      box(group, [1.06, .26, 1.22], [-1.08 + i * 1.08, .57, .08], fabricMat, .12);
      box(group, [1.08, .84, .28], [-1.08 + i * 1.08, 1.05, -.51], fabricMat, .105, [-.12, 0, 0]);
    }
    for (const x of [-1.83, 1.83]) box(group, [.28, .66, 1.55], [x, .68, -.02], fabricMat, .105);
    box(group, [.58, .58, .19], [-1.25, .98, -.22], accentMat, .11, [-.12, 0, -.2]);
    box(group, [.53, .53, .18], [-.63, .95, -.22], new THREE.MeshStandardMaterial({ color: '#b79776', roughness: .97, map: fabricTexture }), .11, [-.2, .06, .18]);
    box(group, [.62, .58, .19], [1.12, .97, -.21], creamMat, .12, [-.16, 0, .23]);
    for (const x of [-1.5, 1.5]) for (const z of [-.48, .48]) cylinder(group, .045, .035, .18, [x, .11, z], darkOakMat, 16);
    return group;
  }
  furniture.sofa = [sofa(defaultRoom)];

  function table(parent, position = [-.25, 0, 1.25]) {
    const group = new THREE.Group(); group.name = 'Coffee table'; group.userData.furniture = 'table'; parent.add(group); group.position.set(...position);
    contact(group, 2.8, 1.8, 0, 0, .5);
    const top = cylinder(group, 1, 1, .13, [0, .5, 0], oakMat, 64); top.scale.set(1.12, 1, .63);
    for (const x of [-.65, .65]) box(group, [.16, .43, .62], [x, .24, 0], darkOakMat, .035);
    box(group, [.52, .055, .38], [-.35, .6, .06], creamMat, .008, [0, .17, 0]);
    box(group, [.46, .04, .34], [-.36, .65, .05], accentMat, .008, [0, .04, 0]);
    const bowl = new THREE.Mesh(new THREE.SphereGeometry(.2, 32, 16, 0, Math.PI * 2, .15, Math.PI * .5), new THREE.MeshStandardMaterial({ color: '#a48360', roughness: .85, side: THREE.DoubleSide }));
    bowl.position.set(.45, .6, -.02); bowl.rotation.x = Math.PI; bowl.scale.y = .5; group.add(bowl);
    return group;
  }
  furniture.table = [table(defaultRoom)];

  function chair(parent, position = [2.65, 0, .65]) {
    const group = new THREE.Group(); group.name = 'Lounge chair'; group.userData.furniture = 'chair'; parent.add(group); group.position.set(...position); group.rotation.y = -.48;
    contact(group, 1.8, 1.9, 0, 0, .5);
    box(group, [1.05, .24, 1.05], [0, .51, 0], accentMat, .13);
    box(group, [1.08, .75, .25], [0, .92, -.47], accentMat, .12, [-.13, 0, 0]);
    for (const x of [-.59, .59]) {
      box(group, [.1, .11, 1.15], [x, .76, -.02], oakMat, .045);
      box(group, [.095, .69, .1], [x, .36, .43], oakMat, .025, [0, 0, x > 0 ? -.04 : .04]);
      box(group, [.095, .65, .1], [x, .34, -.43], oakMat, .025);
    }
    return group;
  }
  furniture.chair = [chair(defaultRoom)];

  function plant(parent, position = [-3.1, 0, 1.7], size = 1) {
    const group = new THREE.Group(); group.name = 'Indoor plant'; group.userData.furniture = 'plant'; parent.add(group); group.position.set(...position); group.scale.setScalar(size);
    contact(group, 1.4, 1.4, 0, 0, .45);
    cylinder(group, .3, .23, .55, [0, .295, 0], new THREE.MeshStandardMaterial({ color: '#d6cbb7', roughness: .95 }));
    cylinder(group, .265, .265, .018, [0, .575, 0], new THREE.MeshStandardMaterial({ color: '#4d4231', roughness: 1 }));
    const leafMat = new THREE.MeshStandardMaterial({ color: '#506444', roughness: .88, side: THREE.DoubleSide });
    const leafLight = new THREE.MeshStandardMaterial({ color: '#71815b', roughness: .88, side: THREE.DoubleSide });
    const stemMat = new THREE.MeshStandardMaterial({ color: '#6e6d42', roughness: 1 });
    cylinder(group, .02, .035, 1.65, [0, 1.33, 0], stemMat, 8);
    const random = seeded(185);
    for (let i = 0; i < 17; i++) {
      const angle = i * 2.399;
      const y = .88 + i * .078;
      const reach = .32 + random() * .35;
      const leaf = sphere(group, .24, [Math.cos(angle) * reach, y, Math.sin(angle) * reach], [.65, 1.7, .1], i % 3 ? leafMat : leafLight);
      leaf.rotation.set(.5 + random() * .5, -angle, -.6 + random() * 1.2);
      const start = new THREE.Vector3(0, y - .15, 0);
      const end = leaf.position;
      const stem = new THREE.Mesh(new THREE.CylinderGeometry(.007, .01, start.distanceTo(end), 6), stemMat);
      stem.position.copy(start).add(end).multiplyScalar(.5);
      stem.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), end.clone().sub(start).normalize());
      group.add(stem);
    }
    return group;
  }
  furniture.plant = [plant(defaultRoom), plant(defaultRoom, [3.37, 0, -1.68], 1.02)];

  // Organic paper pendant, with visible suspension and warm inner glow.
  cylinder(defaultRoom, .012, .012, .9, [-.2, 3.47, -.1], blackMat, 8);
  const pendant = sphere(defaultRoom, .57, [-.2, 2.8, -.1], [1, .65, 1], new THREE.MeshStandardMaterial({ color: '#f5ead2', roughness: 1, transparent: true, opacity: .96, emissive: '#d7ae65', emissiveIntensity: .15 }));
  pendant.castShadow = false;
  for (let i = 0; i < 11; i++) {
    const y = 2.47 + i * .061;
    const ringRadius = .57 * Math.sqrt(Math.max(0, 1 - ((y - 2.8) / .37) ** 2));
    const ring = new THREE.Mesh(new THREE.TorusGeometry(ringRadius, .004, 5, 48), new THREE.MeshStandardMaterial({ color: '#d4c8ab', transparent: true, opacity: .4 }));
    ring.rotation.x = Math.PI / 2; ring.position.set(-.2, y, -.1); defaultRoom.add(ring);
  }
  const pendantLight = new THREE.PointLight('#ffd9a2', 8, 6, 2); pendantLight.position.set(-.2, 2.45, -.1); scene.add(pendantLight);

  // Small side table and a floor lamp balance the right side of the composition.
  const originalSideTable = new THREE.Group(); originalSideTable.position.set(1.65, 0, -1.45); defaultRoom.add(originalSideTable);
  cylinder(originalSideTable, .31, .31, .055, [0, .77, 0], darkOakMat);
  cylinder(originalSideTable, .045, .045, .69, [0, .4, 0], darkOakMat, 16);
  cylinder(originalSideTable, .2, .2, .045, [0, .05, 0], darkOakMat);
  const originalLamp = new THREE.Group(); originalLamp.position.set(-3.15, 0, -1.7); defaultRoom.add(originalLamp);
  cylinder(originalLamp, .21, .21, .035, [0, .05, 0], blackMat);
  cylinder(originalLamp, .018, .018, 1.85, [0, .98, 0], brassMat, 16);
  cylinder(originalLamp, .2, .38, .43, [0, 1.98, 0], creamMat);

  const ground = new THREE.Mesh(new THREE.PlaneGeometry(200, 200), new THREE.MeshStandardMaterial({ color: '#e7e5dc', roughness: 1 }));
  ground.rotation.x = -Math.PI / 2; ground.position.y = -.235; ground.receiveShadow = true; scene.add(ground);

  Object.values(furniture).flat().forEach((object) => {
    object.userData.initialTransform = { position: object.position.clone(), rotation: object.rotation.clone(), scale: object.scale.clone() };
    object.userData.baseScale = object.scale.x;
  });

  const initialCamera = camera.position.clone();
  const initialTarget = controls.target.clone();

  function resize() {
    if (disposed) return;
    const width = Math.max(container.clientWidth, 1);
    const height = Math.max(container.clientHeight, 1);
    if (camera.isOrthographicCamera) {
      const aspect = width / height; camera.left = -orthographicSpan * aspect / 2; camera.right = orthographicSpan * aspect / 2; camera.top = orthographicSpan / 2; camera.bottom = -orthographicSpan / 2;
    } else {
      camera.aspect = width / height;
      camera.fov = Math.min(105, THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(cameraSettings.fov) / 2) * Math.max(1, 1.05 / camera.aspect))));
    }
    camera.updateProjectionMatrix();
    renderer.setSize(width, height, false); realism?.resize?.(width, height); render();
  }
  const resizeObserver = new ResizeObserver(resize); resizeObserver.observe(container);
  resize();

  function setMaterial(target, color) {
    const resolved = typeof color === 'string' ? color : color?.color;
    if (!resolved) return;
    if (target === 'model' && imported) {
      imported.traverse((object) => {
        if (object.isMesh && object.material) {
          const mats = Array.isArray(object.material) ? object.material : [object.material];
          mats.forEach((mat) => { if (mat.color) mat.color.set(resolved); });
        }
      });
    } else {
      (materialGroups[target] || []).forEach((mat, i) => {
        mat.color.set(resolved);
        if (target === 'floor') mat.color.offsetHSL(0, 0, (i - 3) * .015);
      });
    }
    render();
  }
  function setPalette(name) {
    const palette = PALETTES[name] || PALETTES.sage;
    currentPalette = PALETTES[name] ? name : 'sage';
    for (const key of ['walls', 'sofa', 'floor', 'accent']) setMaterial(key, palette[key]);
    render();
  }
  function setLighting(value) {
    const amount = THREE.MathUtils.clamp(Number(value) / 100, 0, 1);
    sun.intensity = 1.1 + amount * 5;
    hemisphere.intensity = 1.2 + amount * 1.4;
    pendantLight.intensity = 14 - amount * 10;
    renderer.toneMappingExposure = .86 + amount * .45;
    render();
  }
  function setView(view) {
    currentView = view;
    let target = imported ? new THREE.Vector3(0, 1.1, 0) : initialTarget.clone();
    if (view === 'top') {
      camera.position.set(.01, 13.5, .01); controls.target.set(0, 0, 0);
    } else if (view === 'front') {
      camera.position.set(0, 3.1, 12.7); controls.target.copy(target);
    } else {
      currentView = 'perspective'; camera.position.copy(initialCamera); controls.target.copy(target);
    }
    controls.update(); render();
  }
  function setFurnitureVisible(type, visible) {
    (furniture[type] || []).forEach((group) => { group.visible = Boolean(visible); }); render();
  }
  function addFurniture(type) {
    const factories = { sofa, chair, table, plant };
    if (!factories[type]) return null;
    const count = furniture[type]?.length || 0;
    const positions = { sofa: [0, 0, 2], chair: [2.2 - (count % 2) * 1.4, 0, 1.7], table: [1.7 - (count % 2) * 1.5, 0, 1.8], plant: [-3 + (count % 4) * 1.5, 0, 2.3] };
    const item = factories[type](addedFurniture, positions[type]);
    item.userData.baseScale = item.scale.x;
    furniture[type] ||= []; furniture[type].push(item);
    selectedObject = item;
    render();
    return { type, count: furniture[type].length, name: item.name, x: item.position.x, z: item.position.z, rotation: THREE.MathUtils.radToDeg(item.rotation.y), scale: 1 };
  }
  function setTransform({ rotation, scale, x, z } = {}) {
    const object = selectedObject || imported;
    if (!object) return;
    if (rotation !== undefined) object.rotation.y = THREE.MathUtils.degToRad(Number(rotation));
    if (scale !== undefined) object.scale.setScalar((object.userData.baseScale || 1) * Number(scale));
    if (Number.isFinite(Number(x)) && x !== undefined) object.position.x = THREE.MathUtils.clamp(Number(x), -8, 8);
    if (Number.isFinite(Number(z)) && z !== undefined) object.position.z = THREE.MathUtils.clamp(Number(z), -8, 8);
    render();
  }
  function disposeObject(object) {
    object.traverse((child) => {
      child.geometry?.dispose();
      if (child.material) {
        (Array.isArray(child.material) ? child.material : [child.material]).forEach((material) => {
          for (const val of Object.values(material)) if (val?.isTexture) val.dispose();
          material.dispose();
        });
      }
    });
  }
  async function importModel(file) {
    const extension = file.name.split('.').pop().toLowerCase();
    let object;
    if (extension === 'obj') {
      object = new OBJLoader().parse(await file.text());
    } else if (extension === 'glb' || extension === 'gltf') {
      const data = extension === 'glb' ? await file.arrayBuffer() : await file.text();
      try {
        const gltf = await new GLTFLoader().parseAsync(data, ''); object = gltf.scene;
      } catch (error) {
        throw new Error('This model could not be loaded. Use a GLB, OBJ, or a glTF with embedded textures and geometry. ' + (error.message || ''));
      }
    } else throw new Error('Please choose a .glb, .gltf, or .obj 3D model.');
    if (disposed) { disposeObject(object); throw new Error('The 3D studio was closed before the model finished loading.'); }
    const bounds = new THREE.Box3().setFromObject(object);
    if (bounds.isEmpty()) { disposeObject(object); throw new Error('The model has no visible geometry.'); }
    const size = bounds.getSize(new THREE.Vector3());
    const center = bounds.getCenter(new THREE.Vector3());
    const maxDimension = Math.max(size.x, size.y, size.z);
    const fittingScale = 5.5 / maxDimension;
    const wrapper = new THREE.Group();
    object.position.sub(center);
    object.position.y += size.y / 2;
    wrapper.add(object); wrapper.scale.setScalar(fittingScale); wrapper.userData.baseScale = fittingScale;
    wrapper.name = file.name;
    object.traverse((child) => {
      if (child.isMesh) {
        child.castShadow = true; child.receiveShadow = true;
        if (!child.material) child.material = fabricMat.clone();
        else if (Array.isArray(child.material)) child.material = child.material.map((mat) => mat.clone());
        else child.material = child.material.clone();
      }
    });
    if (imported) { scene.remove(imported); disposeObject(imported); }
    imported = wrapper; importedName = file.name; selectedObject = wrapper; scene.add(wrapper);
    defaultRoom.visible = false;
    if (floorPlan) floorPlan.visible = false;
    controls.target.set(0, Math.min(size.y * fittingScale / 2, 2), 0);
    camera.position.set(7, 5, 8); controls.update();
    render();
    return { name: file.name, size: { x: size.x, y: size.y, z: size.z }, scale: fittingScale };
  }
  async function setFloorPlan(url) {
    if (!url) {
      if (floorPlan) {
        scene.remove(floorPlan); floorPlan.geometry.dispose(); floorPlan.material.dispose(); floorPlanTexture?.dispose();
        floorPlan = null; floorPlanTexture = null;
      }
      currentMode = 'furnished';
      defaultRoom.visible = !imported;
      addedFurniture.visible = true;
      if (imported) imported.visible = true;
      setView('perspective'); render();
      return null;
    }
    let texture;
    try { texture = await new THREE.TextureLoader().loadAsync(url); }
    catch { throw new Error('This floor plan image could not be opened. Choose a PNG, JPG, or WebP image.'); }
    if (disposed) { texture.dispose(); throw new Error('The 3D studio was closed before the plan finished loading.'); }
    texture.colorSpace = THREE.SRGBColorSpace;
    const image = texture.image;
    const ratio = image.width / image.height;
    const width = ratio >= 1 ? 7.8 : 5.8 * ratio;
    const depth = ratio >= 1 ? 7.8 / ratio : 5.8;
    if (floorPlan) { scene.remove(floorPlan); floorPlan.geometry.dispose(); floorPlan.material.dispose(); floorPlanTexture?.dispose(); }
    floorPlanTexture = texture;
    floorPlan = new THREE.Mesh(new THREE.PlaneGeometry(width, depth), new THREE.MeshStandardMaterial({ map: texture, transparent: true, opacity: .92, roughness: 1, side: THREE.DoubleSide, depthWrite: false }));
    floorPlan.rotation.x = -Math.PI / 2; floorPlan.position.y = .085; floorPlan.renderOrder = 3;
    floorPlan.name = 'Imported floor plan'; scene.add(floorPlan);
    currentMode = 'plan';
    if (imported) imported.visible = false;
    defaultRoom.visible = false;
    floorPlan.visible = true;
    addedFurniture.visible = false;
    setView('top'); render();
    return { width: image.width, height: image.height };
  }
  function setFloorPlanOpacity(value) {
    if (floorPlan) {
      const amount = Number(value);
      floorPlan.material.opacity = THREE.MathUtils.clamp(amount > 1 ? amount / 100 : amount, 0, 1); render();
    }
  }
  function setMode(mode) {
    currentMode = mode;
    const planOnly = mode === 'plan' && floorPlan;
    defaultRoom.visible = !planOnly && !imported;
    addedFurniture.visible = !planOnly;
    if (imported) imported.visible = !planOnly;
    if (floorPlan) floorPlan.visible = mode === 'plan' || mode === 'overlay';
    const roots = [imported || defaultRoom, addedFurniture];
    roots.forEach(root => root.traverse((child) => {
      if (!child.isMesh || !child.material) return;
      (Array.isArray(child.material) ? child.material : [child.material]).forEach((material) => { material.wireframe = mode === 'wireframe'; });
    }));
    if (planOnly) setView('top');
    render();
  }
  function reset() {
    if (imported) { scene.remove(imported); disposeObject(imported); imported = null; importedName = null; }
    if (floorPlan) { scene.remove(floorPlan); floorPlan.geometry.dispose(); floorPlan.material.dispose(); floorPlanTexture?.dispose(); floorPlan = null; floorPlanTexture = null; }
    for (const [type, items] of Object.entries(furniture)) {
      const initialCount = type === 'plant' ? 2 : 1;
      items.splice(initialCount).forEach((item) => {
        item.parent.remove(item);
        item.traverse((child) => child.geometry?.dispose());
      });
      items.forEach((item) => {
        item.visible = true;
        const initial = item.userData.initialTransform;
        if (initial) { item.position.copy(initial.position); item.rotation.copy(initial.rotation); item.scale.copy(initial.scale); }
      });
    }
    selectedObject = null; defaultRoom.visible = true;
    setPalette('sage'); setLighting(62); setMode('furnished'); setView('perspective'); render();
  }
  const raycaster = new THREE.Raycaster();
  const pointer = new THREE.Vector2();
  let pointerStart = null;
  function pointerDown(event) { pointerStart = { x: event.clientX, y: event.clientY }; }
  function pointerUp(event) {
    if (!controls.enabled || !pointerStart || Math.hypot(event.clientX - pointerStart.x, event.clientY - pointerStart.y) > 5) return;
    const rect = renderer.domElement.getBoundingClientRect();
    pointer.set((event.clientX - rect.left) / rect.width * 2 - 1, -((event.clientY - rect.top) / rect.height) * 2 + 1);
    raycaster.setFromCamera(pointer, camera);
    const intersections = raycaster.intersectObjects([imported || defaultRoom, addedFurniture], true);
    if (!intersections.length) return;
    let object = intersections[0].object;
    while (object.parent && object !== imported && !object.userData.furniture && object.parent !== defaultRoom) object = object.parent;
    if (object === imported || object.userData.furniture) {
      selectedObject = object;
      options.onSelect?.({ type: object.userData.furniture || 'model', name: object.name || 'Imported model', x: object.position.x, z: object.position.z, rotation: THREE.MathUtils.radToDeg(object.rotation.y), scale: object.scale.x / (object.userData.baseScale || 1) });
    }
  }
  renderer.domElement.addEventListener('pointerdown', pointerDown);
  renderer.domElement.addEventListener('pointerup', pointerUp);

  const controller = {
    setPalette, setMaterial, setLighting, setView, addFurniture, setFurnitureVisible,
    setTransform, importModel, setFloorPlan, setFloorPlanOpacity, setMode, reset, resize,
    capture() { renderer.render(scene, camera); return renderer.domElement.toDataURL('image/png'); },
    getStats() { return { palette: currentPalette, mode: currentMode, view: currentView, importedModel: importedName, hasFloorPlan: Boolean(floorPlan), furniture: Object.fromEntries(Object.entries(furniture).map(([key, list]) => [key, list.filter((item) => item.visible).length])), triangles: renderer.info.render.triangles }; },
    dispose() {
      if (disposed) return;
      disposed = true; cancelAnimationFrame(requestedFrame); resizeObserver.disconnect();
      controls.removeEventListener('change', render); controls.dispose();
      renderer.domElement.removeEventListener('pointerdown', pointerDown);
      renderer.domElement.removeEventListener('pointerup', pointerUp);
      disposeObject(scene); textures.forEach((texture) => texture.dispose());
      renderer.dispose(); renderer.domElement.remove();
    },
  };
  async function installAdvanced(api) {
    renderer.domElement.removeEventListener('pointerdown', pointerDown);
    renderer.domElement.removeEventListener('pointerup', pointerUp);
    const recordMaterials = new Map();
    const planPool = new Map();
    const modelPrototypes = new Map();
    let queuedObjectsDirty = false;
    let selectedShellId = null;
    let snapStep = .1;
    let orthoEnabled = false;
    let transactionDepth = 0;
    let transactionChanged = false;
    let transactionName = 'transaction';
    let cameraBookmarks = [];
    let walkingFrame = 0;
    let walkLook = null;
    const walkKeys = new Set();
    const nativeSurfaces = [...materialGroups.walls, ...materialGroups.floor, ...materialGroups.sofa, ...materialGroups.accent].map(material => ({ material, color: material.color.clone(), map: material.map, roughness: material.roughness }));
    const uid = () => `mint-${globalThis.crypto?.randomUUID?.() || `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`}`;
    const clamp = (value, min, max, fallback = min) => Number.isFinite(Number(value)) ? THREE.MathUtils.clamp(Number(value), min, max) : fallback;
    const cleanColor = value => typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value) ? value : null;
    const round = value => Math.round(value * 1000) / 1000;
    const allRecords = () => activeIds.map(id => objectPool.get(id)).filter(Boolean);
    const primaryWood = new Set(['table', 'diningTable', 'desk', 'shelf', 'stool', 'cabinet', 'bench', 'art']);

    const terrazzoTexture = canvasTexture(512, 512, (ctx, w, h) => {
      const r = seeded(711); ctx.fillStyle = '#e9e4d9'; ctx.fillRect(0, 0, w, h);
      const colors = ['#c0b4a0', '#9b9e8d', '#d3c3ac', '#b88d75', '#f7f3e9', '#89927f'];
      for (let i = 0; i < 1100; i++) {
        const x = r() * w, y = r() * h, size = 1 + r() * 7;
        ctx.fillStyle = colors[i % colors.length]; ctx.beginPath();
        for (let j = 0; j < 5; j++) { const a = j * Math.PI * .4; const radius = size * (.5 + r() * .5); j ? ctx.lineTo(x + Math.cos(a) * radius, y + Math.sin(a) * radius) : ctx.moveTo(x + Math.cos(a) * radius, y + Math.sin(a) * radius); }
        ctx.closePath(); ctx.fill();
      }
    }, [2, 2]);
    const marbleTexture = canvasTexture(512, 512, (ctx, w, h) => {
      const r = seeded(29); ctx.fillStyle = '#f1eee5'; ctx.fillRect(0, 0, w, h);
      for (let i = 0; i < 22; i++) {
        ctx.beginPath(); const offset = r() * w * 2 - w / 2;
        for (let y = 0; y <= h; y += 4) { const x = offset + y * .48 + Math.sin(y * .018 + i * 2) * 30 + Math.sin(y * .08 + i) * 7; y ? ctx.lineTo(x, y) : ctx.moveTo(x, y); }
        ctx.strokeStyle = `rgba(111,112,99,${.06 + r() * .19})`; ctx.lineWidth = .3 + r() * 2.6; ctx.stroke();
      }
    });
    const concreteTexture = canvasTexture(256, 256, (ctx, w, h) => {
      const r = seeded(23); ctx.fillStyle = '#c7c5bb'; ctx.fillRect(0, 0, w, h);
      for (let i = 0; i < 12000; i++) { ctx.fillStyle = `rgba(${r() > .5 ? '255,255,255' : '45,45,38'},${r() * .08})`; ctx.fillRect(r() * w, r() * h, r() * 2, r() * 2); }
    }, [2, 2]);
    const boucleTexture = canvasTexture(128, 128, (ctx, w, h) => {
      const r = seeded(98); ctx.fillStyle = '#e8e4d9'; ctx.fillRect(0, 0, w, h);
      for (let i = 0; i < 900; i++) { ctx.beginPath(); ctx.strokeStyle = `rgba(107,98,78,${.04 + r() * .12})`; ctx.lineWidth = .6; ctx.arc(r() * w, r() * h, 1 + r() * 1.4, 0, 5); ctx.stroke(); }
    }, [4, 4]);
    textures.push(terrazzoTexture, marbleTexture, concreteTexture, boucleTexture);
    const finishes = {
      oak: { color: '#bfa17d', map: woodTexture, roughness: .65, metalness: 0 },
      walnut: { color: '#74513a', map: woodTexture, roughness: .62, metalness: 0 },
      terrazzo: { color: '#eee9de', map: terrazzoTexture, roughness: .74, metalness: 0 },
      marble: { color: '#f1eee5', map: marbleTexture, roughness: .28, metalness: .03 },
      concrete: { color: '#b5b6ad', map: concreteTexture, roughness: .91, metalness: 0 },
      linen: { color: '#e6ddcc', map: fabricTexture, roughness: .99, metalness: 0 },
      boucle: { color: '#e8e0d1', map: boucleTexture, roughness: 1, metalness: 0 },
      plaster: { color: '#e9e5da', map: concreteTexture, roughness: .97, metalness: 0 },
      sage: { color: '#81927a', map: concreteTexture, roughness: .91, metalness: 0 },
    };

    function makeFurniture(type, position = [0, 0, 0], params = {}) {
      const detailed = type !== 'wall' && type !== 'art' && !params.hanging ? detailedFactory?.(type, { materials: { fabric: fabricMat, accent: accentMat, oak: oakMat, walnut: darkOakMat, cream: creamMat, metal: brassMat } }) : null;
      if (detailed) { detailed.position.set(...position); detailed.name ||= type; detailed.userData.furniture = type; addedFurniture.add(detailed); return detailed; }
      if (type === 'sofa') return sofa(addedFurniture, position);
      if (type === 'chair') return chair(addedFurniture, position);
      if (type === 'table') return table(addedFurniture, position);
      if (type === 'plant') return plant(addedFurniture, position);
      const group = new THREE.Group(); group.position.set(...position); addedFurniture.add(group);
      const names = { bed: 'Upholstered bed', diningTable: 'Gather dining table', diningChair: 'Oak dining chair', desk: 'Studio desk', shelf: 'Open oak shelving', lamp: 'Sculptural floor lamp', rug: 'Woven wool rug', stool: 'Oak counter stool', cabinet: 'Low oak sideboard', bench: 'Upholstered bench', wall: 'Custom wall', art: 'Botanical wall art' };
      group.name = names[type] || type; group.userData.furniture = type;
      if (type === 'bed') {
        contact(group, 2.7, 3.3, 0, 0);
        box(group, [2.15, .32, 2.6], [0, .27, 0], darkOakMat, .06);
        box(group, [2.05, .32, 2.5], [0, .57, .04], creamMat, .12);
        box(group, [2.32, 1.24, .22], [0, .87, -1.24], fabricMat, .12);
        box(group, [2.1, .15, 1.75], [0, .79, .4], fabricMat, .08);
        for (const x of [-.52, .52]) box(group, [.86, .18, .59], [x, .88, -.74], creamMat, .12, [.08, 0, x * .08]);
        box(group, [2.12, .045, .55], [0, .89, 1.04], accentMat, .02);
        for (const x of [-.85, .85]) for (const z of [-1.05, 1.04]) cylinder(group, .045, .035, .2, [x, .12, z], darkOakMat, 12);
      } else if (type === 'diningTable' || type === 'desk') {
        const width = type === 'desk' ? 1.7 : 2.35, depth = type === 'desk' ? .75 : 1.06;
        contact(group, width + .5, depth + .5, 0, 0);
        box(group, [width, .095, depth], [0, .78, 0], oakMat, .055);
        for (const x of [-width / 2 + .16, width / 2 - .16]) for (const z of [-depth / 2 + .12, depth / 2 - .12]) box(group, [.1, .73, .1], [x, .375, z], darkOakMat, .018);
        if (type === 'desk') {
          box(group, [.48, .24, .62], [.43, .6, 0], oakMat, .025);
          box(group, [.24, .018, .19], [-.28, .845, .04], accentMat, .003, [0, -.13, 0]);
          box(group, [.58, .018, .36], [-.28, .851, -.1], blackMat, .01);
          box(group, [.58, .38, .02], [-.28, 1.04, -.27], blackMat, .012, [-.15, 0, 0]);
        } else {
          cylinder(group, .11, .14, .26, [0, .95, 0], creamMat);
          for (const x of [-.8, .8]) cylinder(group, .17, .17, .018, [x, .84, .1], creamMat);
        }
      } else if (type === 'diningChair' || type === 'stool') {
        const seatY = type === 'stool' ? .78 : .5;
        contact(group, .95, .95, 0, 0, .4);
        box(group, [.54, .11, .56], [0, seatY, 0], oakMat, .08);
        for (const x of [-.21, .21]) for (const z of [-.21, .21]) box(group, [.065, seatY - .05, .065], [x, seatY / 2, z], darkOakMat, .015);
        if (type === 'diningChair') {
          for (const x of [-.23, .23]) box(group, [.045, .5, .045], [x, .76, -.23], oakMat, .012, [-.1, 0, 0]);
          box(group, [.57, .3, .065], [0, .94, -.26], oakMat, .06, [-.1, 0, 0]);
          box(group, [.43, .035, .44], [0, .57, 0], fabricMat, .04);
        } else for (const x of [-.21, .21]) box(group, [.045, .045, .46], [x, .29, 0], darkOakMat, .01);
      } else if (type === 'shelf' || type === 'cabinet') {
        const width = type === 'shelf' ? 1.45 : 2.2, height = type === 'shelf' ? 2.1 : .82;
        contact(group, width + .5, 1, 0, 0);
        if (type === 'shelf') {
          for (const x of [-width / 2, width / 2]) box(group, [.06, height, .37], [x, height / 2, 0], darkOakMat, .012);
          for (let y = .13; y < height; y += .49) box(group, [width, .055, .41], [0, y, 0], oakMat, .012);
          const bookColors = ['#b9baa4', '#c9b9a2', '#e8decd', '#88917c', '#a58e75'];
          for (let row = 0; row < 3; row++) for (let b = 0; b < 5; b++) box(group, [.065, .2 + (b % 3) * .025, .21], [-.48 + b * .08 + (row % 2) * .25, .27 + row * .49, .02], new THREE.MeshStandardMaterial({ color: bookColors[b], roughness: 1 }), .006, [0, 0, b === 4 ? -.14 : 0]);
          cylinder(group, .12, .15, .24, [.35, 1.72, .02], creamMat);
        } else {
          box(group, [width, .6, .5], [0, .48, 0], oakMat, .025);
          box(group, [width + .04, .055, .55], [0, .81, 0], darkOakMat, .014);
          for (const x of [-.52, 0, .52]) box(group, [.008, .52, .008], [x, .48, .255], darkOakMat);
          for (const x of [-.9, .9]) for (const z of [-.17, .17]) cylinder(group, .035, .03, .2, [x, .1, z], darkOakMat, 12);
          cylinder(group, .11, .16, .29, [.57, .98, 0], creamMat);
        }
      } else if (type === 'lamp') {
        if (params.hanging) {
          cylinder(group, .012, .012, .9, [0, 3.47, 0], blackMat, 8);
          sphere(group, .57, [0, 2.8, 0], [1, .65, 1], creamMat);
        } else {
          contact(group, .9, .9, 0, 0, .4);
          cylinder(group, .23, .23, .06, [0, .055, 0], blackMat);
          cylinder(group, .017, .017, 1.65, [0, .89, 0], brassMat, 12);
          cylinder(group, .21, .4, .44, [0, 1.83, 0], creamMat);
          const glow = new THREE.PointLight('#ffd9a2', 4, 3); glow.position.y = 1.7; group.add(glow);
        }
      } else if (type === 'rug') {
        box(group, [3.4, .025, 2.4], [0, .035, 0], new THREE.MeshStandardMaterial({ color: '#d4c9b6', roughness: 1, map: fabricTexture }), .04);
        box(group, [3.22, .008, 2.23], [0, .052, 0], fabricMat, .035);
      } else if (type === 'bench') {
        contact(group, 2.2, .9, 0, 0);
        box(group, [1.8, .2, .57], [0, .53, 0], fabricMat, .1);
        box(group, [1.8, .09, .54], [0, .39, 0], oakMat, .025);
        for (const x of [-.7, .7]) box(group, [.11, .36, .46], [x, .2, 0], darkOakMat, .025);
      } else if (type === 'wall') {
        box(group, [clamp(params.length, .02, 30, 3), clamp(params.height, .3, 8, roomDimensions.height), clamp(params.thickness, .04, .8, .14)], [0, clamp(params.height, .3, 8, roomDimensions.height) / 2, 0], wallMat, .006);
      } else if (type === 'art') {
        box(group, [1.48, 1.85, .065], [0, 2.05, 0], darkOakMat, .008);
        const print = new THREE.Mesh(new THREE.PlaneGeometry(1.34, 1.71), new THREE.MeshStandardMaterial({ map: artTexture, roughness: .9 }));
        print.position.set(0, 2.05, .043); group.add(print);
      } else { group.removeFromParent(); return null; }
      return group;
    }

    function boundsOf(group) {
      group.updateWorldMatrix(true, true);
      const bounds = new THREE.Box3();
      group.traverse(child => {
        if (!child.isMesh || child.userData.helper || child.material?.transparent && child.material?.depthWrite === false) return;
        child.geometry.computeBoundingBox();
        if (child.geometry.boundingBox) bounds.union(child.geometry.boundingBox.clone().applyMatrix4(child.matrixWorld));
      });
      return bounds.isEmpty() ? new THREE.Box3(group.position.clone(), group.position.clone()) : bounds;
    }
    function localSizeOf(group) {
      group.updateWorldMatrix(true, true);
      const inverse = group.matrixWorld.clone().invert(), bounds = new THREE.Box3();
      group.traverse(child => {
        if (!child.isMesh || child.userData.helper || child.material?.transparent && child.material?.depthWrite === false) return;
        child.geometry.computeBoundingBox();
        if (child.geometry.boundingBox) bounds.union(child.geometry.boundingBox.clone().applyMatrix4(inverse.clone().multiply(child.matrixWorld)));
      });
      return bounds.isEmpty() ? new THREE.Vector3(.001, .001, .001) : bounds.getSize(new THREE.Vector3());
    }
    function register(group, type, saved = {}) {
      const id = saved.id || uid();
      group.name = String(saved.name || group.name || type).slice(0, 80);
      group.userData.objectId = id;
      group.userData.furniture = type;
      const cloned = new Map(); const materials = []; let firstOpaque = true;
      group.traverse(child => {
        if (!child.isMesh || !child.material) return;
        const old = Array.isArray(child.material) ? child.material : [child.material];
        const next = old.map(original => {
          if (cloned.has(original)) return cloned.get(original);
          const material = original.clone();
          const helper = child.userData.helper || (material.transparent && material.depthWrite === false);
          if (helper) child.userData.helper = true;
          const role = original.userData.mintRole || (original === fabricMat ? 'sofa' : original === accentMat ? 'accent' : original === oakMat || original === darkOakMat ? 'wood' : original === wallMat ? 'walls' : 'detail');
          material.userData.mintRole = role;
          const primary = !helper && material.color && (type === 'model' || type === 'wall' && (child.userData.wallPanel || original === wallMat || role === 'walls') || type === 'rug' || type === 'plant' && firstOpaque || type === 'lamp' && (original === creamMat || child === pendant) || primaryWood.has(type) && role === 'wood' || ['sofa', 'bed', 'bench'].includes(type) && role === 'sofa' || ['chair', 'diningChair'].includes(type) && ['accent', 'wood'].includes(role));
          materials.push({ material, role, primary, color: material.color?.clone(), map: material.map, roughness: material.roughness, metalness: material.metalness });
          if (!helper) firstOpaque = false;
          cloned.set(original, material); return material;
        });
        child.material = Array.isArray(child.material) ? next : next[0];
      });
      recordMaterials.set(id, materials);
      const record = { id, type, group, assetId: saved.assetId || null, params: type === 'wall' ? { length: 3, height: roomDimensions.height, thickness: .14, ...saved.params } : saved.params ? { ...saved.params } : {}, visible: saved.visible !== false, locked: saved.locked === true, baseScale: saved.baseScale || group.userData.baseScale || group.scale.x || 1, uniformScale: saved.scale || 1, axisScale: saved.axisScale ? { ...saved.axisScale } : { x: 1, y: 1, z: 1 }, color: cleanColor(saved.color), finish: finishes[saved.finish] ? saved.finish : null, preset: Boolean(saved.preset) };
      group.userData.baseScale = record.baseScale;
      objectPool.set(id, record); activeIds.push(id);
      addedFurniture.add(group);
      applyRecord(record);
      if (type === 'wall' && architecture) architecture.registerCustomWall(id, group, record.params, materials.find(entry => entry.primary)?.material);
      return record;
    }
    function describe(record) {
      if (!record) return null;
      const scale = record.group.scale;
      const size = localSizeOf(record.group).multiply(new THREE.Vector3(Math.abs(scale.x), Math.abs(scale.y), Math.abs(scale.z)));
      if (record.type === 'wall' && architecture) { const wall = architecture.getWalls().find(item => item.id === record.id); if (wall) size.set(wall.length, wall.height, wall.thickness); }
      return { id: record.id, name: record.group.name, type: record.type, visible: record.visible, locked: record.locked, x: round(record.group.position.x), z: round(record.group.position.z), y: round(record.group.position.y), elevation: round(record.group.position.y), rotation: round((THREE.MathUtils.radToDeg(record.group.rotation.y) % 360 + 360) % 360), scale: round(record.uniformScale), color: record.color || `#${recordMaterials.get(record.id)?.find(entry => entry.primary)?.material.color?.getHexString() || 'ded5c5'}`, finish: record.finish, width: round(size.x), depth: round(size.z), height: round(size.y), dimensions: { width: round(size.x), depth: round(size.z), height: round(size.y) }, params: { ...record.params } };
    }
    function getObjects() { return allRecords().map(describe); }
    function selectedRecord() { return selectedObject ? objectPool.get(selectedObject.userData.objectId) : null; }
    function applyFinish(material, finish, color) {
      const profile = finishes[finish];
      if (profile && 'roughness' in material) { material.map = profile.map; material.roughness = profile.roughness; material.metalness = profile.metalness; }
      if (material.color && color) material.color.set(color);
      material.needsUpdate = true;
    }
    function applyRecord(record) {
      (recordMaterials.get(record.id) || []).forEach(entry => {
        const { material, role } = entry;
        if (entry.color && material.color) material.color.copy(entry.color);
        material.map = entry.map;
        if (entry.roughness !== undefined) material.roughness = entry.roughness;
        if (entry.metalness !== undefined) material.metalness = entry.metalness;
        if (surfaceState[role] && role !== 'wood') applyFinish(material, surfaceState[role].finish, surfaceState[role].color);
        if (entry.primary && (record.finish || record.color)) applyFinish(material, record.finish, record.color || finishes[record.finish]?.color);
        material.userData.mintFinish = entry.primary && record.finish || surfaceState[role]?.finish || material.userData.mintFinish;
        material.userData.mintSurfaceOverride = Boolean(entry.primary && record.finish || surfaceState[role] && !['linen', 'plaster', 'oak'].includes(surfaceState[role].finish));
        material.wireframe = currentMode === 'wireframe'; material.needsUpdate = true;
      });
      record.group.visible = record.visible;
      realism?.applyDetailedFurniture?.(record.group, record.type);
    }
    function cloneGeometry(group) { group.traverse(child => { if (child.geometry) child.geometry = child.geometry.clone(); }); return group; }
    function disposeOwned(group) {
      const geometries = new Set(), materials = new Set();
      group.traverse(child => { if (child.geometry) geometries.add(child.geometry); if (child.material) (Array.isArray(child.material) ? child.material : [child.material]).forEach(material => materials.add(material)); });
      geometries.forEach(geometry => geometry.dispose()); materials.forEach(material => material.dispose());
    }
    function disposeModelTextures() {
      const owned = new Set();
      const collect = material => Object.values(material || {}).forEach(value => { if (value?.isTexture && !textures.includes(value)) owned.add(value); });
      modelPrototypes.forEach(group => group.traverse(child => { if (child.material) (Array.isArray(child.material) ? child.material : [child.material]).forEach(collect); }));
      objectPool.forEach(record => {
        if (record.type !== 'model') return;
        (recordMaterials.get(record.id) || []).forEach(entry => { if (entry.map && !textures.includes(entry.map)) owned.add(entry.map); collect(entry.material); });
      });
      owned.forEach(texture => texture.dispose());
    }

    furniture.sofa[0].position.set(-1.1, 0, -1.55);
    furniture.table[0].position.set(-.55, 0, -.2);
    furniture.chair[0].position.set(1.75, 0, .5); furniture.chair[0].rotation.y = -.48;
    originalRug.position.set(-.2, 0, -.05);
    Object.entries(furniture).forEach(([type, groups]) => groups.forEach(group => { detailedDecorator?.(group, type); register(group, type, { preset: true }); }));
    detailedDecorator?.(originalRug, 'rug');
    register(originalRug, 'rug', { name: 'Living room wool rug', preset: true });
    consoleGroup.children.forEach(child => { child.position.x -= 2.08; child.position.z += 2.69; }); consoleGroup.position.set(2.08, 0, -2.69);
    detailedDecorator?.(consoleGroup, 'cabinet');
    register(consoleGroup, 'cabinet', { name: 'Oak media sideboard', preset: true });
    detailedDecorator?.(originalSideTable, 'stool');
    register(originalSideTable, 'stool', { name: 'Oak side table', preset: true });
    detailedDecorator?.(originalLamp, 'lamp');
    register(originalLamp, 'lamp', { name: 'Linen floor lamp', preset: true });
    const pendantGroup = new THREE.Group(); pendantGroup.position.set(-.2, 0, -.1);
    defaultRoom.children.slice().filter(child => child === pendant || child.geometry?.type === 'TorusGeometry' || child.isMesh && Math.abs(child.position.x + .2) < .001 && Math.abs(child.position.y - 3.47) < .001).forEach(child => { child.position.x += .2; child.position.z += .1; pendantGroup.add(child); });
    register(pendantGroup, 'lamp', { name: 'Paper pendant', params: { hanging: true }, preset: true });
    const artGroup = new THREE.Group(); artGroup.position.set(1.75, 0, -2.975);
    defaultRoom.children.slice().filter(child => child === artwork || child.isMesh && Math.abs(child.position.x - 1.75) < .001 && Math.abs(child.position.y - 2.05) < .001).forEach(child => { child.position.x -= 1.75; child.position.z += 2.975; artGroup.add(child); });
    register(artGroup, 'art', { name: 'Botanical wall art', preset: true });
    const initialLiving = activeIds.map(id => snapshotRecord(objectPool.get(id)));

    // The original window view and curtains remain; structural walls are rebuilt as editable solids.
    defaultRoom.children.forEach(child => {
      if (!child.isMesh) return;
      if (child.material === wallMat || child.material === creamMat && Math.abs(child.position.y - .08) < .001 || [oakMat, darkOakMat].includes(child.material) && child.position.z < -2.7 && child.position.x < -.4 && child.position.y > .5) child.visible = false;
    });
    outdoors.position.z = -3.5;
    architecture = createArchitecture({ scene, getRoomDimensions: () => roomDimensions, wallMaterial: wallMat, trimMaterial: creamMat, woodMaterial: darkOakMat, getCamera: () => camera, requestRender: render });

    const floorSurfaceMaterial = new THREE.MeshStandardMaterial({ color: '#eee9de', roughness: .7 });
    const floorSurface = new THREE.Mesh(new THREE.PlaneGeometry(8.04, 6.22), floorSurfaceMaterial);
    floorSurface.rotation.x = -Math.PI / 2; floorSurface.position.y = .023; floorSurface.receiveShadow = true; floorSurface.visible = false; defaultRoom.add(floorSurface);
    const gridGroup = new THREE.Group(); gridGroup.name = 'Architectural grid'; scene.add(gridGroup);
    const measureGroup = new THREE.Group(); measureGroup.name = 'Room measurements'; scene.add(measureGroup);
    const selectionOutline = new THREE.BoxHelper(undefined, '#66875e');
    selectionOutline.material.depthTest = false; selectionOutline.material.transparent = true; selectionOutline.material.opacity = .8;
    selectionOutline.renderOrder = 20; selectionOutline.visible = false; scene.add(selectionOutline);
    const placementPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
    const selectionFootprint = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ color: '#7e9c69', transparent: true, opacity: .12, depthWrite: false, side: THREE.DoubleSide }));
    selectionFootprint.rotation.x = -Math.PI / 2; selectionFootprint.position.y = .027; selectionFootprint.renderOrder = 4; selectionFootprint.visible = false; scene.add(selectionFootprint);
    const wallPreview = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]), new THREE.LineBasicMaterial({ color: '#7d9b62', depthTest: false }));
    wallPreview.renderOrder = 25; wallPreview.visible = false; scene.add(wallPreview);
    let wallAnchor = null;
    let drag = null;
    let down = null;
    const wallLiveLabel = labelSprite('0.000 m  |  0.0°'); wallLiveLabel.visible = false; wallLiveLabel.renderOrder = 30; scene.add(wallLiveLabel);
    const snapMarker = new THREE.Mesh(new THREE.RingGeometry(.045, .07, 32), new THREE.MeshBasicMaterial({ color: '#4c7d88', depthTest: false, side: THREE.DoubleSide })); snapMarker.rotation.x = -Math.PI / 2; snapMarker.visible = false; snapMarker.renderOrder = 30; scene.add(snapMarker);
    let lastSnap = null;

    function updateSelection() {
      const record = selectedRecord();
      const shell = selectedShellId ? architecture?.getWalls().find(wall => wall.id === selectedShellId) : null;
      const group = record?.group || (shell ? architecture.getWallGroup(shell.id) : null);
      const visible = Boolean(record && record.visible && addedFurniture.visible || shell?.visible);
      selectionOutline.visible = visible;
      selectionFootprint.visible = visible && !record?.locked && !shell?.locked;
      if (visible) {
        const bounds = boundsOf(group);
        const center = bounds.getCenter(new THREE.Vector3()), size = bounds.getSize(new THREE.Vector3());
        const { min, max } = bounds;
        selectionOutline.geometry.attributes.position.array.set([max.x, max.y, max.z, min.x, max.y, max.z, min.x, min.y, max.z, max.x, min.y, max.z, max.x, max.y, min.z, min.x, max.y, min.z, min.x, min.y, min.z, max.x, min.y, min.z]);
        selectionOutline.geometry.attributes.position.needsUpdate = true; selectionOutline.geometry.computeBoundingSphere();
        selectionOutline.material.color.set(record?.locked || shell?.locked ? '#a78c66' : '#66875e');
        selectionFootprint.position.set(center.x, .026, center.z);
        selectionFootprint.scale.set(Math.max(.1, size.x + .13), Math.max(.1, size.z + .13), 1);
      }
    }
    function notifySelection() {
      updateSelection();
      if (!suspended) options.onSelect?.(describe(selectedRecord()) || (selectedShellId ? architecture.getWalls().find(wall => wall.id === selectedShellId) : null) || null);
    }
    function emitChange(objectsChanged = true) {
      render(); updateSelection();
      queuedObjectsDirty ||= objectsChanged;
      if (suspended || disposed || changeQueued) return;
      changeQueued = true;
      queueMicrotask(() => {
        changeQueued = false;
        if (disposed || suspended) return;
        const dirty = queuedObjectsDirty; queuedObjectsDirty = false;
        if (dirty) options.onObjectsChange?.(getObjects());
        options.onChange?.({ canUndo: historyIndex > 0, canRedo: historyIndex < history.length - 1, stats: getStats() });
      });
    }
    function snapshotRecord(record) {
      return { id: record.id, type: record.type, name: record.group.name, assetId: record.assetId, params: { ...record.params }, visible: record.visible, locked: record.locked, baseScale: record.baseScale, x: record.group.position.x, y: record.group.position.y, z: record.group.position.z, rotation: THREE.MathUtils.radToDeg(record.group.rotation.y), scale: record.uniformScale, axisScale: { ...record.axisScale }, color: record.color, finish: record.finish, preset: record.preset };
    }
    function snapshot() {
      return {
        room: { ...roomDimensions }, template: currentTemplate, palette: currentPalette,
        environment: currentEnvironment, lighting: currentLighting, shellVisible,
        grid: gridVisible, measurements: measurementsVisible, snap: snapEnabled, snapStep, ortho: orthoEnabled,
        mode: currentMode, view: currentView, tool: currentTool,
        selectedId: selectedRecord()?.id || selectedShellId || null,
        surfaces: Object.fromEntries(Object.entries(surfaceState).map(([key, value]) => [key, { ...value }])),
        objects: allRecords().map(snapshotRecord),
        floorPlan: floorPlanState ? { ...floorPlanState, transform: { ...floorPlanState.transform } } : null,
        camera: getCameraState(), architecture: architecture.serialize(), rendering: realism?.getState?.() || null,
      };
    }
    function commit(key = 'change', merge = false) {
      if (suspended || restoring) return;
      if (transactionDepth > 0) { transactionChanged = true; return; }
      const now = performance.now();
      const state = snapshot();
      history.splice(historyIndex + 1);
      if (merge && key === lastHistoryKey && now - lastHistoryTime < 600 && historyIndex > 0) history[historyIndex] = state;
      else { history.push(state); historyIndex += 1; }
      if (history.length > 70) { history.shift(); historyIndex -= 1; }
      lastHistoryKey = key; lastHistoryTime = now;
      emitChange();
    }
    function clearHistory() { history = [snapshot()]; historyIndex = 0; lastHistoryKey = null; emitChange(); }
    function beginTransaction(label = 'Edit architecture') { if (transactionDepth === 0) { transactionName = String(label); transactionChanged = false; } transactionDepth += 1; }
    function endTransaction() { if (transactionDepth === 0) return false; transactionDepth -= 1; if (transactionDepth === 0 && transactionChanged) { transactionChanged = false; commit(transactionName); return true; } return false; }
    function selectObject(id) {
      const record = id && activeIds.includes(id) ? objectPool.get(id) : null;
      selectedShellId = !record && architecture.getWalls().some(wall => wall.id === id && wall.shell) ? id : null;
      selectedObject = record?.group || null;
      notifySelection(); render();
      return describe(record) || (selectedShellId ? architecture.getWalls().find(wall => wall.id === selectedShellId) : null);
    }
    function updateObject(id, changes = {}) {
      const record = activeIds.includes(id) ? objectPool.get(id) : null;
      if (!record) { const shell = architecture.setWallProperties(id, changes); if (shell) { notifySelection(); commit('shell-properties'); } return shell; }
      if (typeof changes.name === 'string' && changes.name.trim()) record.group.name = changes.name.trim().slice(0, 80);
      if (typeof changes.visible === 'boolean') record.visible = changes.visible;
      if (typeof changes.locked === 'boolean') record.locked = changes.locked;
      applyRecord(record); notifySelection(); commit('object-properties');
      return describe(record);
    }
    function setMaterial(target, color) {
      const resolved = cleanColor(typeof color === 'string' ? color : color?.color);
      if (!resolved) return false;
      if (target === 'selected' && selectedShellId) { const result = architecture.setWallSurface(selectedShellId, { color: resolved }); if (result) { realism?.applyRoomMaterials?.(); notifySelection(); commit(`shell-finish-${selectedShellId}`, true); } return result; }
      if (target === 'selected' || target === 'model') {
        const record = target === 'selected' ? selectedRecord() : [...allRecords()].reverse().find(item => item.type === 'model');
        if (!record || record.locked) return false;
        record.color = resolved; applyRecord(record); notifySelection();
        commit(`material-${record.id}`, true);
      } else if (surfaceState[target]) {
        surfaceState[target].color = resolved; applySurfaces();
        commit(`material-${target}`, true);
      } else return false;
      return true;
    }
    function setSurfaceFinish(target, finish) {
      if (!finishes[finish]) return false;
      if (target === 'selected' && selectedShellId) { const result = architecture.setWallSurface(selectedShellId, { ...finishes[finish], finish }); if (result) { realism?.applyRoomMaterials?.(); notifySelection(); commit(`shell-finish-${selectedShellId}`); } return result; }
      if (target === 'selected' || target === 'model') {
        const record = target === 'selected' ? selectedRecord() : [...allRecords()].reverse().find(item => item.type === 'model');
        if (!record || record.locked) return false;
        record.finish = finish; record.color = finishes[finish].color; applyRecord(record); notifySelection();
      } else if (surfaceState[target]) surfaceState[target] = { finish, color: finishes[finish].color };
      else return false;
      applySurfaces(); commit('surface-finish'); return true;
    }
    function applySurfaces() {
      Object.entries(surfaceState).forEach(([target, value]) => {
        (materialGroups[target] || []).forEach((material, index) => {
          material.userData.mintRole = target; material.userData.mintFinish = value.finish;
          material.userData.mintSurfaceOverride = ![target === 'floor' ? 'oak' : target === 'walls' ? 'plaster' : 'linen', 'walnut'].includes(value.finish);
          applyFinish(material, value.finish, value.color);
          if (target === 'floor' && ['oak', 'walnut'].includes(value.finish)) material.color.offsetHSL(0, 0, (index - 3) * .015);
          material.wireframe = currentMode === 'wireframe';
        });
      });
      const floor = surfaceState.floor;
      floorSurface.visible = !['oak', 'walnut'].includes(floor.finish);
      applyFinish(floorSurfaceMaterial, floor.finish, floor.color);
      floorSurfaceMaterial.wireframe = currentMode === 'wireframe';
      allRecords().forEach(applyRecord);
      realism?.applyRoomMaterials?.();
      emitChange();
    }
    function setPalette(name) {
      currentPalette = PALETTES[name] ? name : 'sage';
      const palette = PALETTES[currentPalette];
      ['walls', 'floor', 'sofa', 'accent'].forEach(key => { surfaceState[key] = { color: palette[key], finish: key === 'floor' ? 'oak' : key === 'walls' ? 'plaster' : 'linen' }; });
      allRecords().forEach(record => { record.color = null; record.finish = null; });
      applySurfaces(); notifySelection(); commit('palette');
    }
    function applyLighting() {
      const amount = currentLighting / 100;
      const night = currentEnvironment === 'night', golden = currentEnvironment === 'golden';
      sun.color.set(golden ? '#ffd3a0' : night ? '#9cb6d8' : '#fff4df');
      sun.position.set(golden ? -8 : -3.5, golden ? 3.5 : 9, golden ? -1 : 3.3);
      sun.intensity = night ? .15 + amount * .45 : golden ? 1.8 + amount * 3 : 1.1 + amount * 5;
      hemisphere.color.set(night ? '#9bacc3' : golden ? '#ffe4bd' : '#fff9ed');
      hemisphere.groundColor.set(night ? '#333b47' : '#928a77');
      hemisphere.intensity = night ? .52 + amount * .6 : 1.2 + amount * 1.4;
      fill.intensity = night ? .35 : golden ? .6 : 1.2;
      pendantLight.intensity = night ? 32 : 14 - amount * 10;
      renderer.toneMappingExposure = night ? .95 : golden ? 1.02 + amount * .2 : .86 + amount * .45;
      if (!scene.background?.isColor) scene.background = new THREE.Color();
      scene.background.set(night ? '#303b40' : golden ? '#e5d8c4' : options.background || '#e9e7df');
      ground.material.color.set(night ? '#424d4e' : golden ? '#ddd2bf' : '#e7e5dc');
      allRecords().forEach(record => record.group.traverse(child => { if (child.isPointLight) child.intensity = night ? 18 : 4; }));
      if (realism) { realism.setEnvironment?.(currentEnvironment); realism.setLighting?.(currentLighting); }
      render();
    }
    function setLighting(value) { currentLighting = clamp(value, 0, 100, 62); applyLighting(); commit('lighting', true); }
    function setEnvironment(value) { if (!['day', 'golden', 'night'].includes(value)) return false; currentEnvironment = value; applyLighting(); commit('environment'); return true; }
    function setView(view) {
      const span = Math.max(roomDimensions.width, roomDimensions.depth);
      currentView = ['top', 'front', 'interior', 'walkthrough'].includes(view) ? view : 'perspective';
      camera = currentView === 'top' ? planCamera : perspectiveCamera;
      controls.object = camera;
      controls.enableRotate = currentView !== 'top';
      controls.enablePan = !['interior', 'walkthrough'].includes(currentView);
      controls.minPolarAngle = currentView === 'top' ? 0 : .025;
      controls.maxPolarAngle = currentView === 'interior' ? Math.PI * .94 : Math.PI * .495;
      controls.minDistance = ['interior', 'walkthrough'].includes(currentView) ? .1 : 1;
      controls.enabled = options.interactive !== false && currentView !== 'walkthrough';
      walkKeys.clear(); walkLook = null;
      if (currentView === 'top') {
        const aspect = Math.max(1, container.clientWidth) / Math.max(1, container.clientHeight);
        orthographicSpan = Math.max(roomDimensions.depth + 1.8, (roomDimensions.width + 1.8) / aspect);
        camera.zoom = 1; camera.position.set(0, 30, .000001); controls.target.set(0, 0, 0);
      } else if (['interior', 'walkthrough'].includes(currentView)) {
        camera.position.set(roomDimensions.width * .4, cameraSettings.eyeHeight, roomDimensions.depth * .4);
        controls.target.set(-roomDimensions.width * .12, cameraSettings.eyeHeight * .85, -roomDimensions.depth * .18);
        camera.lookAt(controls.target); architecture.setCutaway(false); architecture.setCeiling(true);
      } else if (currentView === 'front') {
        camera.position.set(0, roomDimensions.height * .9, span * 1.6); controls.target.set(0, roomDimensions.height * .35, 0); architecture.setCutaway(true);
      } else {
        camera.position.set(span * 1.025, span * .8, span * 1.2); controls.target.set(0, Math.min(1.2, roomDimensions.height * .35), 0); architecture.setCutaway(true);
      }
      architecture.setPlanMode(currentView === 'top');
      controls.maxDistance = Math.max(25, span * 5); controls.update(); resize();
      rebuildGuides(); updateSelection(); emitChange(false);
    }
    function setProjection(value) { setView(value === '2d' ? 'top' : 'perspective'); }
    function setCutaway(value) { architecture.setCutaway(value); commit('cutaway'); }
    function setCeiling(value) { architecture.setCeiling(value); commit('ceiling'); }
    function getCameraState() { return { view: currentView, projection: camera.isOrthographicCamera ? '2d' : '3d', position: camera.position.toArray(), target: controls.target.toArray(), fov: cameraSettings.fov, eyeHeight: cameraSettings.eyeHeight, zoom: camera.zoom, orthographicSpan, bookmarks: cameraBookmarks.map(bookmark => ({ ...bookmark, position: [...bookmark.position], target: [...bookmark.target] })) }; }
    function setCameraSettings(values = {}) {
      cameraSettings = { fov: clamp(values.fov ?? cameraSettings.fov, 25, 110, 60), eyeHeight: clamp(values.eyeHeight ?? cameraSettings.eyeHeight, .6, 2.3, 1.6) };
      if (['interior', 'walkthrough'].includes(currentView)) { const dy = cameraSettings.eyeHeight - camera.position.y; camera.position.y += dy; controls.target.y += dy; }
      resize(); commit('camera-settings', true); return getCameraState();
    }
    function saveCameraBookmark(name = 'Saved view') { const state = getCameraState(); delete state.bookmarks; const bookmark = { ...state, id: uid(), name: String(name).slice(0, 80) }; cameraBookmarks.push(bookmark); commit('camera-bookmark'); return { ...bookmark }; }
    function restoreCameraState(state = {}) {
      if (Array.isArray(state.bookmarks)) cameraBookmarks = state.bookmarks.map(bookmark => ({ ...bookmark }));
      if (state.fov || state.eyeHeight) cameraSettings = { fov: clamp(state.fov, 25, 110, 60), eyeHeight: clamp(state.eyeHeight, .6, 2.3, 1.6) };
      camera = state.projection === '2d' || currentView === 'top' ? planCamera : perspectiveCamera;
      controls.object = camera; controls.enableRotate = camera !== planCamera; controls.enablePan = !['interior', 'walkthrough'].includes(currentView);
      controls.enabled = options.interactive !== false && currentView !== 'walkthrough'; controls.minPolarAngle = camera === planCamera ? 0 : .025;
      controls.maxPolarAngle = currentView === 'interior' ? Math.PI * .94 : Math.PI * .495;
      orthographicSpan = clamp(state.orthographicSpan, 1, 100, Math.max(roomDimensions.width, roomDimensions.depth) + 2);
      camera.zoom = clamp(state.zoom, .05, 500, 1);
      if (Array.isArray(state.position)) camera.position.fromArray(state.position);
      if (Array.isArray(state.target)) controls.target.fromArray(state.target);
      camera.lookAt(controls.target); controls.update(); architecture.setPlanMode(camera === planCamera); resize();
    }
    function goToBookmark(id) { const bookmark = cameraBookmarks.find(item => item.id === id || item.name === id); if (!bookmark) return false; currentView = bookmark.view; restoreCameraState(bookmark); emitChange(false); return true; }
    function fitView() {
      if (camera.isOrthographicCamera) { const aspect = Math.max(1, container.clientWidth) / Math.max(1, container.clientHeight); orthographicSpan = Math.max(roomDimensions.depth + 2, (roomDimensions.width + 2) / aspect); camera.zoom = 1; controls.target.set(0, 0, 0); camera.position.set(0, 30, .000001); controls.update(); resize(); emitChange(false); return; }
      const bounds = new THREE.Box3();
      if (defaultRoom.visible) bounds.union(new THREE.Box3().setFromObject(defaultRoom));
      allRecords().filter(record => record.visible).forEach(record => bounds.union(boundsOf(record.group)));
      if (bounds.isEmpty()) return setView('perspective');
      const center = bounds.getCenter(new THREE.Vector3()), size = bounds.getSize(new THREE.Vector3());
      const span = Math.max(size.x, size.y, size.z, 3);
      controls.target.copy(center); controls.target.y = Math.max(.3, center.y);
      const distance = span / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2)) * 1.2;
      const direction = currentView === 'top' ? new THREE.Vector3(0, 1, .001) : currentView === 'front' ? new THREE.Vector3(0, .15, 1) : new THREE.Vector3(.7, .55, .9);
      camera.position.copy(center).add(direction.normalize().multiplyScalar(distance)); controls.update(); emitChange(false);
    }
    function labelSprite(text) {
      const texture = canvasTexture(512, 128, ctx => {
        ctx.clearRect(0, 0, 512, 128); ctx.fillStyle = 'rgba(250,249,243,.94)';
        ctx.beginPath(); ctx.roundRect(10, 15, 492, 98, 22); ctx.fill();
        ctx.fillStyle = '#38553e'; ctx.font = '500 44px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(text, 256, 65);
      });
      const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture, depthTest: false, transparent: true }));
      sprite.scale.set(1.75, .4375, 1); sprite.renderOrder = 12; return sprite;
    }
    function rebuildGuides() {
      for (const group of [gridGroup, measureGroup]) {
        group.children.slice().forEach(child => { group.remove(child); child.geometry?.dispose(); if (child.material) { child.material.map?.dispose(); child.material.dispose(); } });
      }
      const w = roomDimensions.width / 2, d = roomDimensions.depth / 2, h = roomDimensions.height;
      const points = [];
      const visibleSpan = camera.isOrthographicCamera ? orthographicSpan / camera.zoom : Math.max(w, d) * 2;
      const spacingRatio = Math.max(1, visibleSpan / (160 * snapStep)), decade = 10 ** Math.floor(Math.log10(spacingRatio));
      const step = snapStep * decade * ([1, 2, 5, 10].find(value => value >= spacingRatio / decade) || 10), major = [];
      const aspect = Math.max(1, container.clientWidth) / Math.max(1, container.clientHeight);
      const minX = camera.isOrthographicCamera ? Math.max(-w, controls.target.x - visibleSpan * aspect * .6) : -w, maxX = camera.isOrthographicCamera ? Math.min(w, controls.target.x + visibleSpan * aspect * .6) : w;
      const minZ = camera.isOrthographicCamera ? Math.max(-d, controls.target.z - visibleSpan * .6) : -d, maxZ = camera.isOrthographicCamera ? Math.min(d, controls.target.z + visibleSpan * .6) : d;
      for (let i = Math.ceil(minX / step); i <= Math.floor(maxX / step); i++) { const x = i * step; points.push(new THREE.Vector3(x, .095, minZ), new THREE.Vector3(x, .095, maxZ)); }
      for (let i = Math.ceil(minZ / step); i <= Math.floor(maxZ / step); i++) { const z = i * step; points.push(new THREE.Vector3(minX, .095, z), new THREE.Vector3(maxX, .095, z)); }
      for (let x = Math.ceil(-w); x <= w; x++) major.push(new THREE.Vector3(x, .097, -d), new THREE.Vector3(x, .097, d));
      for (let z = Math.ceil(-d); z <= d; z++) major.push(new THREE.Vector3(-w, .097, z), new THREE.Vector3(w, .097, z));
      gridGroup.add(new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(points), new THREE.LineBasicMaterial({ color: '#8c9ca0', transparent: true, opacity: .2, depthWrite: false })));
      gridGroup.add(new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(major), new THREE.LineBasicMaterial({ color: '#6f8c91', transparent: true, opacity: .42, depthWrite: false })));
      gridGroup.visible = gridVisible;
      const m = .45, linePoints = [new THREE.Vector3(-w, .07, d + m), new THREE.Vector3(w, .07, d + m), new THREE.Vector3(w + m, .07, -d), new THREE.Vector3(w + m, .07, d), new THREE.Vector3(-w - m, 0, -d), new THREE.Vector3(-w - m, h, -d)];
      for (const x of [-w, w]) linePoints.push(new THREE.Vector3(x, .07, d + m - .14), new THREE.Vector3(x, .07, d + m + .14));
      for (const z of [-d, d]) linePoints.push(new THREE.Vector3(w + m - .14, .07, z), new THREE.Vector3(w + m + .14, .07, z));
      measureGroup.add(new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(linePoints), new THREE.LineBasicMaterial({ color: '#6e8067', depthTest: false, transparent: true, opacity: .8 })));
      const widthLabel = labelSprite(`${roomDimensions.width.toFixed(2)} m`); widthLabel.position.set(0, .11, d + .65); measureGroup.add(widthLabel);
      const depthLabel = labelSprite(`${roomDimensions.depth.toFixed(2)} m`); depthLabel.position.set(w + .65, .11, 0); measureGroup.add(depthLabel);
      const heightLabel = labelSprite(`${roomDimensions.height.toFixed(2)} m`); heightLabel.position.set(-w - .45, h / 2, -d); measureGroup.add(heightLabel);
      measureGroup.visible = measurementsVisible;
    }
    function applyDimensions() {
      defaultRoom.scale.set(roomDimensions.width / 8.4, roomDimensions.height / 3.5, roomDimensions.depth / 6.5);
      pendantLight.position.y = roomDimensions.height * .75;
      architecture?.updateDimensions(); realism?.updateDimensions?.(); rebuildGuides(); render();
    }
    function setRoomDimensions(values = {}) {
      roomDimensions = { width: clamp(values.width ?? roomDimensions.width, 2, 30, 8.4), depth: clamp(values.depth ?? roomDimensions.depth, 2, 30, 6.5), height: clamp(values.height ?? roomDimensions.height, 2.2, 8, 3.3) };
      allRecords().filter(record => record.type !== 'wall').forEach(record => { record.group.position.x = clamp(record.group.position.x, -roomDimensions.width / 2 + .15, roomDimensions.width / 2 - .15); record.group.position.z = clamp(record.group.position.z, -roomDimensions.depth / 2 + .15, roomDimensions.depth / 2 - .15); });
      applyDimensions(); notifySelection(); commit('room-dimensions', true); return { ...roomDimensions };
    }
    function setGrid(value) { gridVisible = Boolean(value); gridGroup.visible = gridVisible; commit('grid'); }
    function setMeasurements(value) { measurementsVisible = Boolean(value); measureGroup.visible = measurementsVisible; commit('measurements'); }
    function setSnap(value) { snapEnabled = Boolean(value); emitChange(false); }
    function setSnapStep(value) { snapStep = clamp(value, .001, 1, .1); rebuildGuides(); emitChange(false); return snapStep; }
    function setOrtho(value) { orthoEnabled = Boolean(value); emitChange(false); }
    function setTool(value) {
      currentTool = ['select', 'move', 'rotate', 'wall'].includes(value) ? value : 'select';
      wallAnchor = null; wallPreview.visible = false; wallLiveLabel.visible = false; snapMarker.visible = false;
      renderer.domElement.style.cursor = currentTool === 'move' ? 'move' : currentTool === 'rotate' ? 'ew-resize' : currentTool === 'wall' ? 'crosshair' : 'grab';
      emitChange(false);
    }
    function syncMode() {
      const planOnly = currentMode === 'plan' && floorPlan;
      defaultRoom.visible = shellVisible && !planOnly;
      architecture?.setShellVisible(shellVisible && !planOnly);
      addedFurniture.visible = !planOnly;
      if (floorPlan) floorPlan.visible = currentMode === 'plan' || currentMode === 'overlay';
      allRecords().forEach(applyRecord);
      defaultRoom.traverse(child => { if (child.material && child.isMesh) (Array.isArray(child.material) ? child.material : [child.material]).forEach(material => { material.wireframe = currentMode === 'wireframe'; }); });
      imported = [...allRecords()].reverse().find(record => record.type === 'model')?.group || null;
      importedName = imported?.name || null;
      syncArchitectureWalls();
      updateSelection(); render();
    }
    function setMode(value) {
      currentMode = ['furnished', 'overlay', 'plan', 'wireframe'].includes(value) ? value : 'furnished';
      syncMode(); if (currentMode === 'plan' && floorPlan) setView('top'); emitChange(false);
    }
    function transform(record, values) {
      if (!record || record.locked) return false;
      if (values.rotation !== undefined) record.group.rotation.y = THREE.MathUtils.degToRad(clamp(values.rotation, -3600, 3600, 0));
      if (values.scale !== undefined) record.uniformScale = clamp(values.scale, .1, 5, 1);
      record.group.scale.set(record.baseScale * record.uniformScale * record.axisScale.x, record.baseScale * record.uniformScale * record.axisScale.y, record.baseScale * record.uniformScale * record.axisScale.z);
      if (values.x !== undefined) record.group.position.x = clamp(values.x, -30, 30, 0);
      if (values.z !== undefined) record.group.position.z = clamp(values.z, -30, 30, 0);
      if (values.y !== undefined || values.elevation !== undefined) record.group.position.y = clamp(values.elevation ?? values.y, -1, 10, 0);
      record.group.traverse(child => { if (child.userData.helper && !child.userData.planOnly) child.visible = record.group.position.y < .025; });
      if (record.type === 'wall') architecture?.rebuildWall(record.id);
      record.group.updateWorldMatrix(true, true); updateSelection(); render(); return true;
    }
    function setTransform(values = {}) {
      if (selectedShellId) return false;
      const record = selectedRecord() || [...allRecords()].reverse().find(item => item.type === 'model');
      if (!transform(record, values)) return false;
      notifySelection(); commit(`transform-${record.id}`, true); return describe(record);
    }
    function syncArchitectureWalls() {
      architecture?.syncCustomWalls(allRecords().filter(record => record.type === 'wall').map(record => ({ id: record.id, group: record.group, params: record.params, material: recordMaterials.get(record.id)?.find(entry => entry.primary)?.material })));
    }
    function metric(value, min, max, label) {
      const number = Number(value);
      if (!Number.isFinite(number) || number < min || number > max) throw new Error(`${label} must be between ${min} and ${max} metres.`);
      return Math.round(number * 1000) / 1000;
    }
    function setObjectDimensions(id, values = {}) {
      const record = objectPool.get(id);
      if (!record || !activeIds.includes(id)) {
        if (architecture.getWalls().some(wall => wall.id === id)) return updateWall(id, { length: values.width, thickness: values.depth, height: values.height });
        return null;
      }
      if (record.locked) return false;
      if (record.type === 'wall') return updateWall(id, { length: values.width, thickness: values.depth, height: values.height });
      const size = localSizeOf(record.group), axes = { width: 'x', height: 'y', depth: 'z' };
      const next = { ...record.axisScale };
      Object.entries(axes).forEach(([name, axis]) => {
        if (values[name] === undefined) return;
        const dimension = metric(values[name], .01, 30, name);
        if (size[axis] < .000001) throw new Error(`This flat model has no ${name} to resize.`);
        next[axis] = dimension / (size[axis] * record.baseScale * record.uniformScale);
      });
      record.axisScale = next; transform(record, {}); notifySelection(); commit(`dimensions-${id}`, true); return describe(record);
    }
    function setObjectElevation(id, value) {
      const record = activeIds.includes(id) ? objectPool.get(id) : null;
      if (!record || record.locked) return false;
      const elevation = metric(value, -1, 10, 'Elevation'); transform(record, { elevation });
      notifySelection(); commit(`elevation-${id}`, true); return describe(record);
    }
    function addWall(config = {}) {
      const x1 = metric(config.x1, -30, 30, 'Wall start X'), z1 = metric(config.z1, -30, 30, 'Wall start Z');
      const x2 = metric(config.x2, -30, 30, 'Wall end X'), z2 = metric(config.z2, -30, 30, 'Wall end Z');
      const length = metric(Math.hypot(x2 - x1, z2 - z1), .02, 30, 'Wall length');
      const height = metric(config.height ?? roomDimensions.height, .3, 8, 'Wall height');
      const thickness = metric(config.thickness ?? .14, .04, .8, 'Wall thickness');
      return addFurniture('wall', { x: (x1 + x2) / 2, z: (z1 + z2) / 2, rotation: -THREE.MathUtils.radToDeg(Math.atan2(z2 - z1, x2 - x1)), name: config.name || 'Custom wall', params: { length, height, thickness } });
    }
    function updateWall(id, values = {}) {
      const wall = architecture.getWalls().find(item => item.id === id);
      if (!wall) return null;
      const record = objectPool.get(id); if (record?.locked || wall.locked) return false;
      const next = {};
      if (values.length !== undefined) next.length = metric(values.length, wall.shell ? 2 : .02, 30, 'Wall length');
      if (values.height !== undefined) next.height = metric(values.height, .3, 8, 'Wall height');
      if (values.thickness !== undefined) next.thickness = metric(values.thickness, .04, .8, 'Wall thickness');
      beginTransaction('Edit wall');
      try {
        if (wall.shell && next.length !== undefined) setRoomDimensions({ [id === 'shell-back' || id === 'shell-front' ? 'width' : 'depth']: next.length });
        const updated = architecture.updateWall(id, next);
        notifySelection(); commit('wall-dimensions'); return updated;
      } finally { endTransaction(); }
    }
    function addOpening(type, config = {}) {
      const wallId = config.wallId || selectedShellId || (selectedRecord()?.type === 'wall' ? selectedRecord().id : null);
      const result = architecture.addOpening(type, { ...config, wallId });
      notifySelection(); commit('add-opening'); return result;
    }
    function updateOpening(id, values = {}) { const result = architecture.updateOpening(id, values); if (result) { notifySelection(); commit(`opening-${id}`, true); } return result; }
    function removeOpening(id) { const result = architecture.removeOpening(id); if (result) { notifySelection(); commit('remove-opening'); } return result; }
    function addFurniture(type, config = {}) {
      if (activeIds.length >= 250) throw new Error('This workspace has reached its 250-object limit.');
      const count = allRecords().filter(record => record.type === type).length;
      const offset = (count % 4) * .42;
      const group = makeFurniture(type, [config.x ?? offset, 0, config.z ?? 1 + offset], config.params || {});
      if (!group) return null;
      const record = register(group, type, { params: config.params || {}, name: config.name });
      if (config.rotation !== undefined || config.scale !== undefined) transform(record, config);
      if (currentMode === 'plan') currentMode = floorPlan ? 'overlay' : 'furnished';
      syncMode(); selectObject(record.id); commit('add-object'); return describe(record);
    }
    function setFurnitureVisible(type, value) {
      allRecords().filter(record => record.type === type).forEach(record => { record.visible = Boolean(value); applyRecord(record); });
      notifySelection(); commit('visibility');
    }
    function duplicateSelected() {
      const source = selectedRecord(); if (!source) return null;
      const saved = snapshotRecord(source);
      saved.id = uid(); saved.name += ' copy'; saved.locked = false; saved.preset = false;
      const copy = cloneGeometry(source.group.clone(true));
      const record = register(copy, source.type, saved);
      const sourceMaterials = recordMaterials.get(source.id) || [];
      (recordMaterials.get(record.id) || []).forEach((entry, index) => {
        const original = sourceMaterials[index];
        if (original) { entry.color = original.color?.clone(); entry.map = original.map; entry.roughness = original.roughness; entry.metalness = original.metalness; entry.primary = original.primary; }
      });
      applyRecord(record);
      transform(record, { ...saved, x: saved.x + .4, z: saved.z + .4 });
      if (source.type === 'wall') {
        architecture.getOpenings(source.id).forEach(opening => {
          const { id: originalId, wallId: originalWallId, ...parameters } = opening;
          architecture.addOpening(opening.type, { ...parameters, wallId: record.id, autoDefault: false });
        });
      }
      selectObject(record.id); commit('duplicate-object'); return describe(record);
    }
    function deleteSelected() {
      const record = selectedRecord(); if (!record || record.locked) return false;
      record.group.removeFromParent(); activeIds = activeIds.filter(id => id !== record.id);
      selectedObject = null; notifySelection(); syncMode(); commit('delete-object'); return true;
    }

    function restoreRecord(saved) {
      let record = objectPool.get(saved.id);
      if (!record) {
        const group = saved.type === 'model'
          ? cloneGeometry(modelPrototypes.get(saved.assetId)?.clone(true))
          : makeFurniture(saved.type, [0, 0, 0], saved.params);
        if (!group) throw new Error(`The ${saved.type} object could not be restored.`);
        record = register(group, saved.type, saved);
      }
      record.visible = saved.visible !== false; record.locked = false;
      record.color = cleanColor(saved.color); record.finish = finishes[saved.finish] ? saved.finish : null;
      record.params = { ...saved.params }; record.assetId = saved.assetId || null; record.preset = Boolean(saved.preset);
      record.group.name = saved.name;
      record.baseScale = saved.baseScale || record.baseScale;
      record.uniformScale = saved.scale || 1; record.axisScale = saved.axisScale ? { ...saved.axisScale } : { x: 1, y: 1, z: 1 };
      transform(record, saved); record.group.position.y = Number.isFinite(saved.y) ? saved.y : 0;
      record.locked = saved.locked === true;
      addedFurniture.add(record.group); applyRecord(record);
      return record;
    }
    function applyPlanState() {
      if (!floorPlan || !floorPlanState) return;
      floorPlan.material.opacity = floorPlanState.opacity;
      const t = floorPlanState.transform;
      floorPlan.position.set(t.x, .085, t.z);
      floorPlan.rotation.set(-Math.PI / 2, 0, 0);
      floorPlan.rotateOnWorldAxis(new THREE.Vector3(0, 1, 0), THREE.MathUtils.degToRad(t.rotation));
      floorPlan.scale.setScalar(t.scale);
      render();
    }
    function restoreState(state) {
      restoring = true;
      try {
        allRecords().forEach(record => record.group.removeFromParent());
        activeIds = [];
        Object.assign(roomDimensions, state.room);
        currentTemplate = state.template; currentPalette = state.palette;
        currentEnvironment = state.environment; currentLighting = state.lighting;
        shellVisible = state.shellVisible; gridVisible = state.grid; measurementsVisible = state.measurements; snapEnabled = state.snap;
        snapStep = clamp(state.snapStep, .001, 1, .1); orthoEnabled = Boolean(state.ortho);
        currentMode = state.mode; currentView = state.view; currentTool = state.tool || 'select';
        Object.entries(state.surfaces).forEach(([key, value]) => { surfaceState[key] = { ...value }; });
        state.objects.forEach(saved => { const record = restoreRecord(saved); if (!activeIds.includes(record.id)) activeIds.push(record.id); });
        if (floorPlan) floorPlan.removeFromParent();
        floorPlanState = state.floorPlan ? { ...state.floorPlan, transform: { ...state.floorPlan.transform } } : null;
        floorPlan = floorPlanState ? planPool.get(floorPlanState.assetId)?.mesh || null : null;
        floorPlanTexture = floorPlan?.material.map || null;
        if (floorPlan) { scene.add(floorPlan); applyPlanState(); }
        selectedObject = state.selectedId && activeIds.includes(state.selectedId) ? objectPool.get(state.selectedId)?.group : null;
        selectedShellId = !selectedObject && state.selectedId?.startsWith('shell-') ? state.selectedId : null;
        syncArchitectureWalls(); architecture.restore(state.architecture || null);
        (state.architecture?.shell || []).forEach(wall => { if (wall.color || wall.finish) architecture.setWallSurface(wall.id, { ...finishes[wall.finish], color: wall.color || finishes[wall.finish]?.color, finish: wall.finish, restore: true }); });
        applyDimensions(); applySurfaces(); applyLighting(); syncMode();
        if (state.camera) restoreCameraState(state.camera);
        if (state.rendering) { realism?.setQuality?.(state.rendering.quality); realism?.setRenderMode?.(state.rendering.renderMode); if (state.rendering.exposure !== undefined) realism?.setExposure?.(state.rendering.exposure); }
        wallAnchor = null; wallPreview.visible = false; wallLiveLabel.visible = false; snapMarker.visible = false;
        renderer.domElement.style.cursor = currentTool === 'wall' ? 'crosshair' : currentTool === 'move' ? 'move' : 'grab';
        notifySelection();
      } finally { restoring = false; }
      emitChange();
    }
    function undo() {
      if (historyIndex <= 0) return false;
      historyIndex -= 1; lastHistoryKey = null; restoreState(history[historyIndex]); return true;
    }
    function redo() {
      if (historyIndex >= history.length - 1) return false;
      historyIndex += 1; lastHistoryKey = null; restoreState(history[historyIndex]); return true;
    }
    function readDataUrl(file) {
      return new Promise((resolve, reject) => { const reader = new FileReader(); reader.onload = () => resolve(reader.result); reader.onerror = () => reject(new Error('This file could not be read.')); reader.readAsDataURL(file); });
    }
    function dataUrlBytes(dataUrl) {
      const comma = dataUrl.indexOf(',');
      const binary = atob(dataUrl.slice(comma + 1));
      const bytes = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
      return bytes;
    }
    async function parseAsset(asset) {
      const extension = asset.name.split('.').pop().toLowerCase();
      const bytes = dataUrlBytes(asset.dataUrl);
      let model;
      if (extension === 'obj') model = new OBJLoader().parse(new TextDecoder().decode(bytes));
      else if (extension === 'glb' || extension === 'gltf') {
        let input = bytes.buffer;
        if (extension === 'gltf') {
          input = new TextDecoder().decode(bytes);
          const document = JSON.parse(input);
          if ([...(document.buffers || []), ...(document.images || [])].some(item => item.uri && !item.uri.startsWith('data:'))) throw new Error('Use a glTF with embedded geometry and textures, or export a single GLB file.');
        }
        try { model = (await new GLTFLoader().parseAsync(input, '')).scene; }
        catch (error) { throw new Error(`This model could not be opened. Export an uncompressed GLB or a glTF with embedded assets. ${String(error.message || '').slice(0, 80)}`); }
      } else throw new Error('Use a GLB, glTF, or OBJ model.');
      const bounds = new THREE.Box3().setFromObject(model);
      if (bounds.isEmpty()) { disposeOwned(model); throw new Error('The model has no visible geometry.'); }
      const size = bounds.getSize(new THREE.Vector3()), center = bounds.getCenter(new THREE.Vector3());
      if (!Number.isFinite(size.length()) || size.length() < .000001) { disposeOwned(model); throw new Error('The model geometry is too small or invalid.'); }
      const wrapper = new THREE.Group();
      model.position.sub(center); model.position.y += size.y / 2; wrapper.add(model);
      const fittingScale = 5.5 / Math.max(size.x, size.y, size.z);
      wrapper.scale.setScalar(fittingScale); wrapper.userData.baseScale = fittingScale; wrapper.name = asset.name;
      model.traverse(child => {
        if (child.isMesh) { child.castShadow = true; child.receiveShadow = true; if (!child.material) child.material = fabricMat.clone(); }
      });
      return wrapper;
    }
    async function importModel(file) {
      if (!file || file.size > 50 * 1024 * 1024) throw new Error('Choose a model smaller than 50 MB.');
      const asset = { id: uid(), name: file.name, kind: 'model', dataUrl: await readDataUrl(file) };
      const group = await parseAsset(asset);
      if (disposed) { disposeOwned(group); throw new Error('The studio was closed.'); }
      if (!allRecords().some(record => record.type === 'model')) {
        allRecords().filter(record => record.preset).forEach(record => { record.visible = false; });
        shellVisible = false;
      }
      assets.set(asset.id, asset);
      modelPrototypes.set(asset.id, cloneGeometry(group.clone(true)));
      const record = register(group, 'model', { assetId: asset.id });
      imported = group; importedName = file.name;
      currentTemplate = 'custom'; currentMode = 'furnished';
      syncMode(); selectObject(record.id); fitView(); clearHistory();
      return { ...describe(record), size: boundsOf(group).getSize(new THREE.Vector3()).toArray() };
    }
    async function preparePlan(url, name = 'Floor plan reference', id = uid()) {
      const texture = await new THREE.TextureLoader().loadAsync(url);
      const image = texture.image;
      const scale = Math.min(1, 4096 / Math.max(image.width, image.height));
      const canvas = document.createElement('canvas'); canvas.width = Math.max(1, Math.round(image.width * scale)); canvas.height = Math.max(1, Math.round(image.height * scale));
      try { canvas.getContext('2d').drawImage(image, 0, 0, canvas.width, canvas.height); }
      catch { texture.dispose(); throw new Error('This floor plan cannot be saved locally. Import an image file from your device.'); }
      const dataUrl = canvas.toDataURL('image/png');
      texture.dispose();
      const raster = new THREE.CanvasTexture(canvas); raster.colorSpace = THREE.SRGBColorSpace;
      const ratio = canvas.width / canvas.height;
      const maxWidth = roomDimensions.width - .6, maxDepth = roomDimensions.depth - .6;
      const width = Math.min(maxWidth, maxDepth * ratio), depth = width / ratio;
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(width, depth), new THREE.MeshStandardMaterial({ map: raster, transparent: true, opacity: .8, roughness: 1, side: THREE.DoubleSide, depthWrite: false }));
      mesh.rotation.x = -Math.PI / 2; mesh.position.y = .085; mesh.renderOrder = 3; mesh.name = name;
      return { mesh, asset: { id, name, kind: 'floorPlan', dataUrl }, width: canvas.width, height: canvas.height, worldWidth: width, worldDepth: depth };
    }
    async function setFloorPlan(url, config = {}) {
      if (!url) {
        if (floorPlan) floorPlan.removeFromParent();
        floorPlan = null; floorPlanTexture = null; floorPlanState = null;
        currentMode = 'furnished'; syncMode(); setView('perspective'); commit('remove-floor-plan'); return null;
      }
      const prepared = await preparePlan(url, config.name || 'Floor plan reference');
      if (disposed) { disposeOwned(prepared.mesh); throw new Error('The studio was closed.'); }
      if (floorPlan) floorPlan.removeFromParent();
      assets.set(prepared.asset.id, prepared.asset); planPool.set(prepared.asset.id, prepared);
      floorPlan = prepared.mesh; floorPlanTexture = floorPlan.material.map;
      floorPlanState = { assetId: prepared.asset.id, name: prepared.asset.name, width: prepared.worldWidth, depth: prepared.worldDepth, opacity: .8, transform: { x: 0, z: 0, rotation: 0, scale: 1 } };
      scene.add(floorPlan); applyPlanState(); currentMode = 'plan'; selectObject(null); syncMode(); setView('top'); clearHistory();
      return { width: prepared.width, height: prepared.height, dataUrl: prepared.asset.dataUrl };
    }
    function setFloorPlanOpacity(value) {
      if (!floorPlanState) return false;
      floorPlanState.opacity = clamp(Number(value) > 1 ? Number(value) / 100 : value, 0, 1, .8);
      applyPlanState(); commit('floor-plan-opacity', true); return true;
    }
    function setFloorPlanTransform(values = {}) {
      if (!floorPlanState) return false;
      const previous = floorPlanState.transform;
      floorPlanState.transform = { x: clamp(values.x ?? previous.x, -30, 30, 0), z: clamp(values.z ?? previous.z, -30, 30, 0), rotation: clamp(values.rotation ?? previous.rotation, -3600, 3600, 0), scale: clamp(values.scale ?? previous.scale, .1, 10, 1) };
      applyPlanState(); commit('floor-plan-transform', true); return { ...floorPlanState.transform };
    }
    function setTemplate(template) {
      if (!['living', 'bedroom', 'dining', 'office', 'empty'].includes(template)) return false;
      const previousView = currentView;
      allRecords().forEach(record => record.group.removeFromParent()); activeIds = []; selectedObject = null; selectedShellId = null;
      shellVisible = true; currentTemplate = template;
      const add = (type, x, z, rotation = 0, scale = 1) => {
        const group = makeFurniture(type, [x, 0, z]); const record = register(group, type, { preset: true }); transform(record, { rotation, scale }); return record;
      };
      if (template === 'living') {
        initialLiving.forEach(saved => {
          const group = makeFurniture(saved.type, [saved.x, 0, saved.z], saved.params);
          const record = register(group, saved.type, { name: saved.name, preset: true }); transform(record, saved);
        });
      } else if (template === 'bedroom') {
        add('rug', 0, .25, 0, 1.25); add('bed', 0, -.65); add('stool', -1.6, -1.25); add('stool', 1.6, -1.25);
        add('bench', 0, 1.25); add('plant', -3.1, .9); add('cabinet', 2.9, -1.3, 270); add('lamp', -2.7, -1.7);
      } else if (template === 'dining') {
        add('rug', 0, .2, 0, 1.2); add('diningTable', 0, .2);
        for (const x of [-.75, .75]) { add('diningChair', x, -.65, 0); add('diningChair', x, 1.05, 180); }
        add('cabinet', 2.2, -2.6); add('plant', -3.05, -1.8); add('shelf', -3.55, .1, 90);
      } else if (template === 'office') {
        add('rug', -.5, .2); add('desk', -.5, -.6); add('chair', -.5, .45, 180, .8);
        add('shelf', 2.35, -2.5); add('cabinet', -.1, -2.55); add('plant', -3.05, 1.5); add('lamp', 2.8, .8);
      }
      currentMode = floorPlan ? 'overlay' : 'furnished'; syncMode(); applySurfaces(); applyLighting(); notifySelection(); setView(previousView === 'walkthrough' ? 'interior' : previousView); commit('room-template'); return true;
    }
    function reset() {
      const previousSuspended = suspended; suspended = true;
      if (floorPlan) floorPlan.removeFromParent(); floorPlan = null; floorPlanState = null; floorPlanTexture = null;
      roomDimensions = { width: 8.4, depth: 6.5, height: 3.3 };
      currentEnvironment = 'day'; currentLighting = 62; gridVisible = false; measurementsVisible = false; snapEnabled = true;
      architecture.restore(null); setPalette('sage'); setTemplate('living'); setTool('select'); applyDimensions(); setView('interior');
      suspended = previousSuspended; notifySelection(); commit('reset-room');
    }
    async function serializeProject() {
      const state = snapshot();
      const assetIds = new Set(state.objects.filter(object => object.assetId).map(object => object.assetId));
      return { format: 'studio-mint-scene', version: 2, ...state, assets: [...assetIds].map(id => ({ ...assets.get(id) })), floorPlan: state.floorPlan ? { ...state.floorPlan, dataUrl: assets.get(state.floorPlan.assetId)?.dataUrl || '' } : null };
    }
    function validateProject(data) {
      if (!data || data.format !== 'studio-mint-scene' || data.version !== 2) throw new Error('This is not a supported Studio Mint project (version 2 required).');
      if (!Array.isArray(data.objects) || data.objects.length > 250) throw new Error('This project has an invalid object list.');
      const validTypes = ['sofa', 'chair', 'table', 'plant', 'bed', 'diningTable', 'diningChair', 'desk', 'shelf', 'lamp', 'rug', 'stool', 'cabinet', 'bench', 'wall', 'art', 'model'];
      const ids = new Set();
      const finite = (value, min, max) => Number.isFinite(value) && value >= min && value <= max;
      if (!data.room || !finite(data.room.width, 2, 30) || !finite(data.room.depth, 2, 30) || !finite(data.room.height, 2.2, 8)) throw new Error('The saved room dimensions are invalid.');
      const objectList = data.objects.map(object => {
        if (typeof object.id !== 'string' || object.id.length > 100 || ids.has(object.id) || !validTypes.includes(object.type) || !finite(object.x, -30, 30) || !finite(object.z, -30, 30) || !finite(object.scale, .1, 5) || !finite(object.rotation, -3600, 3600)) throw new Error('A saved object contains invalid dimensions or transforms.');
        ids.add(object.id);
        if (object.type === 'wall' && (!finite(object.params?.length, .02, 30) || !finite(object.params?.height, .3, 8) || !finite(object.params?.thickness, .04, .8))) throw new Error('A saved wall has invalid dimensions.');
        if (object.axisScale && !['x', 'y', 'z'].every(axis => finite(object.axisScale[axis], .000001, 1000000))) throw new Error('A saved object has invalid independent dimensions.');
        return { ...object, name: String(object.name || object.type).slice(0, 80), y: finite(object.y, -1, 30) ? object.y : 0, color: cleanColor(object.color), finish: finishes[object.finish] ? object.finish : null, baseScale: finite(object.baseScale, .000001, 100000) ? object.baseScale : 1, params: object.params && typeof object.params === 'object' ? { ...object.params } : {} };
      });
      const modelAssets = Array.isArray(data.assets) ? data.assets : [];
      if (modelAssets.length > 100 || modelAssets.some(asset => !asset || typeof asset.id !== 'string' || typeof asset.name !== 'string' || !/\.(glb|gltf|obj)$/i.test(asset.name) || typeof asset.dataUrl !== 'string' || !/^data:[^,]*;base64,/.test(asset.dataUrl) || asset.dataUrl.length > 72 * 1024 * 1024)) throw new Error('A saved 3D model is missing or too large.');
      const assetIds = new Set(modelAssets.map(asset => asset.id));
      if (objectList.some(object => object.type === 'model' && !assetIds.has(object.assetId))) throw new Error('The project is missing an imported model asset.');
      if (data.floorPlan && (typeof data.floorPlan.dataUrl !== 'string' || !/^data:image\/(png|jpeg|webp);base64,/.test(data.floorPlan.dataUrl) || data.floorPlan.dataUrl.length > 100 * 1024 * 1024)) throw new Error('The saved floor plan is missing or invalid.');
      const surfaces = {};
      for (const key of ['walls', 'floor', 'sofa', 'accent']) surfaces[key] = { color: cleanColor(data.surfaces?.[key]?.color) || PALETTES.sage[key], finish: finishes[data.surfaces?.[key]?.finish] ? data.surfaces[key].finish : key === 'floor' ? 'oak' : key === 'walls' ? 'plaster' : 'linen' };
      const validCameraVectors = item => item && [item.position, item.target].every(array => Array.isArray(array) && array.length === 3 && array.every(value => finite(value, -300, 300)));
      const cameraData = validCameraVectors(data.camera) ? { position: [...data.camera.position], target: [...data.camera.target], projection: data.camera.projection === '2d' ? '2d' : data.view === 'top' ? '2d' : '3d', fov: clamp(data.camera.fov, 25, 110, 60), eyeHeight: clamp(data.camera.eyeHeight, .6, 2.3, 1.6), zoom: clamp(data.camera.zoom, .05, 500, 1), orthographicSpan: clamp(data.camera.orthographicSpan, 1, 100, 10), bookmarks: Array.isArray(data.camera.bookmarks) ? data.camera.bookmarks.filter(validCameraVectors).slice(0, 20).map(bookmark => ({ ...bookmark, id: String(bookmark.id || uid()).slice(0, 100), name: String(bookmark.name || 'Saved view').slice(0, 80), position: [...bookmark.position], target: [...bookmark.target] })) : [] } : { position: initialCamera.toArray(), target: initialTarget.toArray() };
      architecture.validate(data.architecture);
      if (data.architecture?.openings?.some(opening => !['shell-back', 'shell-front', 'shell-left', 'shell-right', ...objectList.filter(object => object.type === 'wall').map(object => object.id)].includes(opening.wallId))) throw new Error('A saved opening refers to a missing wall.');
      const floor = data.floorPlan;
      const floorState = floor ? { assetId: String(floor.assetId || uid()), name: String(floor.name || 'Floor plan reference').slice(0, 80), width: clamp(floor.width, .1, 30, data.room.width - .6), depth: clamp(floor.depth, .1, 30, data.room.depth - .6), opacity: clamp(floor.opacity, 0, 1, .8), transform: { x: clamp(floor.transform?.x, -30, 30, 0), z: clamp(floor.transform?.z, -30, 30, 0), rotation: clamp(floor.transform?.rotation, -3600, 3600, 0), scale: clamp(floor.transform?.scale, .1, 10, 1) } } : null;
      return { ...data, objects: objectList, assets: modelAssets, surfaces, room: { ...data.room }, camera: cameraData, floorPlan: floorState, template: ['living', 'bedroom', 'dining', 'office', 'empty', 'custom'].includes(data.template) ? data.template : 'custom', palette: PALETTES[data.palette] ? data.palette : 'sage', lighting: clamp(data.lighting, 0, 100, 62), environment: ['day', 'golden', 'night'].includes(data.environment) ? data.environment : 'day', mode: ['furnished', 'overlay', 'plan', 'wireframe'].includes(data.mode) ? data.mode : 'furnished', view: ['perspective', 'top', 'front', 'interior', 'walkthrough'].includes(data.view) ? data.view : 'perspective', tool: ['select', 'move', 'rotate', 'wall'].includes(data.tool) ? data.tool : 'select', shellVisible: data.shellVisible !== false, grid: Boolean(data.grid), snap: data.snap !== false, snapStep: clamp(data.snapStep, .001, 1, .1), ortho: Boolean(data.ortho), measurements: Boolean(data.measurements) };
    }
    async function loadProject(data) {
      const validated = validateProject(data);
      const preparedModels = new Map(); let preparedPlan;
      try {
        for (const asset of validated.assets) preparedModels.set(asset.id, await parseAsset(asset));
        if (validated.floorPlan) {
          preparedPlan = await preparePlan(data.floorPlan.dataUrl, validated.floorPlan.name, validated.floorPlan.assetId);
          preparedPlan.mesh.geometry.dispose(); preparedPlan.mesh.geometry = new THREE.PlaneGeometry(validated.floorPlan.width, validated.floorPlan.depth);
        }
      } catch (error) { preparedModels.forEach(disposeOwned); if (preparedPlan) disposeOwned(preparedPlan.mesh); throw error; }
      const previous = suspended; suspended = true;
      try {
        disposeModelTextures();
        objectPool.forEach(record => { record.group.removeFromParent(); disposeOwned(record.group); });
        modelPrototypes.forEach(disposeOwned);
        planPool.forEach(plan => { plan.mesh.removeFromParent(); plan.mesh.material.map?.dispose(); disposeOwned(plan.mesh); });
        activeIds = []; objectPool.clear(); recordMaterials.clear(); modelPrototypes.clear(); planPool.clear(); assets.clear(); selectedObject = null; floorPlan = null;
        validated.assets.forEach(asset => assets.set(asset.id, { id: asset.id, kind: 'model', name: asset.name, dataUrl: asset.dataUrl }));
        preparedModels.forEach((group, id) => modelPrototypes.set(id, group));
        if (preparedPlan) { assets.set(preparedPlan.asset.id, preparedPlan.asset); planPool.set(preparedPlan.asset.id, preparedPlan); }
        restoreState(validated);
      } finally { suspended = previous; }
      notifySelection(); clearHistory(); render(); return getStats();
    }

    function pointerCoordinates(event) {
      const rect = renderer.domElement.getBoundingClientRect();
      pointer.set((event.clientX - rect.left) / rect.width * 2 - 1, -((event.clientY - rect.top) / rect.height) * 2 + 1);
      // Input can arrive before the first render after a projection change.
      camera.updateMatrixWorld(true);
      raycaster.setFromCamera(pointer, camera);
    }
    function floorPoint(event) {
      pointerCoordinates(event);
      const point = raycaster.ray.intersectPlane(placementPlane, new THREE.Vector3());
      if (!point) return null;
      point.x = clamp(point.x, -30, 30); point.z = clamp(point.z, -30, 30);
      const threshold = camera.isOrthographicCamera ? Math.max(.001, Math.min(snapStep * 1.15, orthographicSpan / camera.zoom / Math.max(1, container.clientHeight) * 12)) : Math.max(.06, snapStep * 1.15);
      const snapped = architecture.snapPoint(point, { enabled: snapEnabled, step: snapStep, threshold, anchor: wallAnchor, ortho: event.shiftKey || orthoEnabled });
      lastSnap = snapped.snap;
      snapMarker.visible = lastSnap === 'endpoint' && currentTool === 'wall';
      snapMarker.position.set(snapped.point.x, .14, snapped.point.z);
      snapMarker.scale.setScalar(camera.isOrthographicCamera ? 1 / Math.max(1, camera.zoom) : 1);
      const length = wallAnchor ? wallAnchor.distanceTo(snapped.point) : 0;
      const angle = wallAnchor ? (THREE.MathUtils.radToDeg(Math.atan2(snapped.point.z - wallAnchor.z, snapped.point.x - wallAnchor.x)) + 360) % 360 : 0;
      options.onCursor?.({ x: round(snapped.point.x), z: round(snapped.point.z), length: round(length), angle: round(angle), snap: lastSnap, tool: currentTool });
      return snapped.point;
    }
    function pick(event) {
      if (!addedFurniture.visible) return null;
      pointerCoordinates(event);
      const hits = raycaster.intersectObjects([...allRecords().filter(record => record.visible).map(record => record.group), ...architecture.getWalls().filter(wall => wall.shell && wall.visibleInView).map(wall => architecture.getWallGroup(wall.id))], true);
      for (const hit of hits) {
        if (hit.object.userData.helper || hit.object.material?.transparent && hit.object.material?.depthWrite === false) continue;
        let object = hit.object;
        if (object.userData.wallId?.startsWith('shell-')) return { id: object.userData.wallId, type: 'wall', shell: true, locked: false };
        let openingParent = object;
        while (openingParent && !openingParent.userData.shellWallId) openingParent = openingParent.parent;
        if (openingParent?.userData.shellWallId) return { id: openingParent.userData.shellWallId, type: 'wall', shell: true, locked: false };
        while (object && !object.userData.objectId) object = object.parent;
        if (object && activeIds.includes(object.userData.objectId)) return objectPool.get(object.userData.objectId);
      }
      return null;
    }
    function drawWall(point) {
      if (!point) return;
      if (!wallAnchor) { wallAnchor = point.clone(); wallPreview.visible = true; return; }
      const length = wallAnchor.distanceTo(point);
      if (length < .02) return;
      const start = wallAnchor.clone();
      const record = addWall({ x1: start.x, z1: start.z, x2: point.x, z2: point.z });
      wallAnchor = point.clone();
      wallPreview.geometry.setFromPoints([new THREE.Vector3(point.x, .13, point.z), new THREE.Vector3(point.x, .13, point.z)]);
      if (record) currentTool = 'wall';
    }
    function advancedDown(event) {
      if (options.interactive === false || event.button !== 0) return;
      if (currentView === 'walkthrough') {
        const euler = new THREE.Euler().setFromQuaternion(camera.quaternion, 'YXZ');
        walkLook = { x: event.clientX, y: event.clientY, yaw: euler.y, pitch: euler.x };
        renderer.domElement.setPointerCapture?.(event.pointerId); event.preventDefault(); event.stopImmediatePropagation(); return;
      }
      down = { x: event.clientX, y: event.clientY };
      if (currentTool === 'wall') {
        event.preventDefault(); event.stopImmediatePropagation(); drawWall(floorPoint(event)); return;
      }
      const record = pick(event);
      if (record && !record.shell && ['move', 'rotate'].includes(currentTool)) {
        selectObject(record.id);
        if (record.locked) return;
        const point = floorPoint(event);
        if (!point) return;
        drag = { id: record.id, start: point, x: record.group.position.x, z: record.group.position.z, rotation: record.group.rotation.y, screenX: event.clientX, moved: false };
        controls.enabled = false; event.preventDefault(); event.stopImmediatePropagation();
        renderer.domElement.setPointerCapture?.(event.pointerId);
      }
    }
    function advancedMove(event) {
      if (walkLook) {
        const yaw = walkLook.yaw - (event.clientX - walkLook.x) * .003, pitch = THREE.MathUtils.clamp(walkLook.pitch - (event.clientY - walkLook.y) * .003, -1.25, 1.25);
        camera.rotation.set(pitch, yaw, 0, 'YXZ'); controls.target.copy(camera.position).add(camera.getWorldDirection(new THREE.Vector3()));
        event.preventDefault(); event.stopImmediatePropagation(); render(); return;
      }
      if (currentView !== 'walkthrough') floorPoint(event);
      if (currentTool === 'wall' && wallAnchor) {
        const point = floorPoint(event);
        if (point) {
          wallPreview.geometry.setFromPoints([new THREE.Vector3(wallAnchor.x, .13, wallAnchor.z), new THREE.Vector3(point.x, .13, point.z)]); wallPreview.visible = true;
          const canvas = wallLiveLabel.material.map.image, ctx = canvas.getContext('2d'); ctx.clearRect(0, 0, canvas.width, canvas.height); ctx.fillStyle = 'rgba(250,249,243,.95)'; ctx.beginPath(); ctx.roundRect(6, 18, 500, 92, 18); ctx.fill(); ctx.fillStyle = '#244d57'; ctx.font = '500 34px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
          const angle = (THREE.MathUtils.radToDeg(Math.atan2(point.z - wallAnchor.z, point.x - wallAnchor.x)) + 360) % 360;
          ctx.fillText(`${wallAnchor.distanceTo(point).toFixed(3)} m  |  ${angle.toFixed(1)}°`, 256, 65); wallLiveLabel.material.map.needsUpdate = true;
          wallLiveLabel.position.copy(wallAnchor).add(point).multiplyScalar(.5); wallLiveLabel.position.y = .2; wallLiveLabel.visible = true; render();
          const labelScale = camera.isOrthographicCamera ? 1 / Math.max(1, camera.zoom) : 1; wallLiveLabel.scale.set(2.2 * labelScale, .55 * labelScale, 1);
        }
      }
      if (!drag) return;
      const record = objectPool.get(drag.id);
      if (currentTool === 'rotate') {
        let rotation = THREE.MathUtils.radToDeg(drag.rotation) + (event.clientX - drag.screenX) * .65;
        if (snapEnabled) rotation = Math.round(rotation / 15) * 15;
        transform(record, { rotation });
      } else {
        const point = floorPoint(event); if (!point) return;
        let x = drag.x + point.x - drag.start.x, z = drag.z + point.z - drag.start.z;
        if (snapEnabled) { x = Math.round(x / snapStep) * snapStep; z = Math.round(z / snapStep) * snapStep; }
        transform(record, { x, z });
      }
      drag.moved = true; event.preventDefault(); event.stopImmediatePropagation(); notifySelection(); emitChange();
    }
    function advancedUp(event) {
      if (walkLook) { walkLook = null; if (renderer.domElement.hasPointerCapture?.(event.pointerId)) renderer.domElement.releasePointerCapture(event.pointerId); event.preventDefault(); event.stopImmediatePropagation(); emitChange(false); return; }
      if (drag) {
        const moved = drag.moved; drag = null;
        controls.enabled = options.interactive !== false;
        if (renderer.domElement.hasPointerCapture?.(event.pointerId)) renderer.domElement.releasePointerCapture(event.pointerId);
        event.preventDefault(); event.stopImmediatePropagation();
        if (moved) commit('direct-transform');
      } else if (currentTool !== 'wall' && down && Math.hypot(event.clientX - down.x, event.clientY - down.y) < 5) selectObject(pick(event)?.id || null);
      down = null;
    }
    function cancelPointer() { drag = null; down = null; walkLook = null; controls.enabled = options.interactive !== false && currentView !== 'walkthrough'; }
    function contextMenu(event) { if (currentTool === 'wall') { event.preventDefault(); wallAnchor = null; wallPreview.visible = false; wallLiveLabel.visible = false; snapMarker.visible = false; render(); } }
    function cameraEnd() { if (camera.isOrthographicCamera) rebuildGuides(); emitChange(false); }
    function moveCamera(movement = {}, distance = .3) {
      if (!['walkthrough', 'interior'].includes(currentView)) return false;
      const forward = camera.getWorldDirection(new THREE.Vector3()); forward.y = 0; forward.normalize();
      const right = new THREE.Vector3().crossVectors(forward, new THREE.Vector3(0, 1, 0)).normalize();
      const delta = forward.multiplyScalar((Number(movement.forward) || 0) * distance).add(right.multiplyScalar((Number(movement.right) || 0) * distance));
      const initial = camera.position.clone(), candidate = camera.position.clone(); candidate.y = cameraSettings.eyeHeight;
      candidate.x += delta.x;
      if (!architecture.isBlocked(candidate, .18, cameraSettings.eyeHeight + .1)) camera.position.x = candidate.x;
      candidate.copy(camera.position); candidate.z += delta.z;
      if (!architecture.isBlocked(candidate, .18, cameraSettings.eyeHeight + .1)) camera.position.z = candidate.z;
      camera.position.y = cameraSettings.eyeHeight;
      controls.target.add(camera.position.clone().sub(initial)); render(); return !camera.position.equals(initial);
    }
    let walkTime = 0;
    function walkFrame(time) {
      walkingFrame = 0;
      if (disposed || currentView !== 'walkthrough' || !walkKeys.size || !container.getClientRects().length) return;
      const dt = Math.min(.04, Math.max(.001, (time - walkTime) / 1000)); walkTime = time;
      const forward = (walkKeys.has('w') || walkKeys.has('arrowup') ? 1 : 0) - (walkKeys.has('s') || walkKeys.has('arrowdown') ? 1 : 0);
      const right = (walkKeys.has('d') || walkKeys.has('arrowright') ? 1 : 0) - (walkKeys.has('a') || walkKeys.has('arrowleft') ? 1 : 0);
      const divisor = forward && right ? Math.SQRT2 : 1;
      moveCamera({ forward: forward / divisor, right: right / divisor }, dt * (walkKeys.has('shift') ? 3.6 : 1.8));
      walkingFrame = requestAnimationFrame(walkFrame);
    }
    function walkKeyDown(event) {
      if (options.interactive === false || currentView !== 'walkthrough' || !container.getClientRects().length || event.target?.closest?.('input,textarea,select,[contenteditable="true"]') || !['w', 'a', 's', 'd', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright', 'shift'].includes(event.key.toLowerCase())) return;
      event.preventDefault(); walkKeys.add(event.key.toLowerCase()); if (!walkingFrame) { walkTime = performance.now(); walkingFrame = requestAnimationFrame(walkFrame); }
    }
    function walkKeyUp(event) { if (walkKeys.delete(event.key.toLowerCase()) && !walkKeys.size) emitChange(false); }
    function stopWalking() { walkKeys.clear(); walkLook = null; cancelAnimationFrame(walkingFrame); walkingFrame = 0; }
    renderer.domElement.addEventListener('pointerdown', advancedDown, true);
    renderer.domElement.addEventListener('pointermove', advancedMove, true);
    renderer.domElement.addEventListener('pointerup', advancedUp, true);
    renderer.domElement.addEventListener('pointercancel', cancelPointer);
    renderer.domElement.addEventListener('contextmenu', contextMenu);
    controls.addEventListener('end', cameraEnd);
    document.addEventListener('keydown', walkKeyDown); document.addEventListener('keyup', walkKeyUp); window.addEventListener('blur', stopWalking);

    function capture(config = {}) {
      if (typeof config === 'number') config = { scale: config };
      const oldSize = renderer.getSize(new THREE.Vector2()), pixelRatio = renderer.getPixelRatio();
      const aspect = camera.aspect, fov = camera.fov, frustum = camera.isOrthographicCamera ? { left: camera.left, right: camera.right, top: camera.top, bottom: camera.bottom } : null;
      const scale = clamp(config.scale ?? 1, .25, 4, 1);
      const width = Math.round(clamp(config.width ?? oldSize.x * scale, 64, 4096));
      const height = Math.round(clamp(config.height ?? oldSize.y * scale, 64, 4096));
      const outlineVisible = selectionOutline.visible, footprintVisible = selectionFootprint.visible;
      selectionOutline.visible = false; selectionFootprint.visible = false; wallPreview.visible = false;
      try {
        renderer.setPixelRatio(1); renderer.setSize(width, height, false);
        if (frustum) { const halfHeight = (frustum.top - frustum.bottom) / 2; camera.left = -halfHeight * width / height; camera.right = halfHeight * width / height; }
        else camera.aspect = width / height;
        camera.updateProjectionMatrix(); realism?.resize?.(width, height); if (realism?.render?.() !== true) renderer.render(scene, camera);
        return renderer.domElement.toDataURL('image/png');
      } finally {
        renderer.setPixelRatio(pixelRatio); renderer.setSize(oldSize.x, oldSize.y, false);
        if (frustum) Object.assign(camera, frustum); else { camera.aspect = aspect; camera.fov = fov; } camera.updateProjectionMatrix();
        selectionOutline.visible = outlineVisible; selectionFootprint.visible = footprintVisible;
        realism?.resize?.(oldSize.x, oldSize.y); if (realism?.render?.() !== true) renderer.render(scene, camera);
      }
    }
    function captureFurniture(type, config = {}) {
      const group = makeFurniture(type, [0, 0, 0]);
      if (!group) throw new Error('This furniture type is not in the catalog.');
      group.removeFromParent();
      const materials = new Map();
      group.traverse(child => {
        if (!child.material) return;
        const clone = material => { if (!materials.has(material)) materials.set(material, material.clone()); return materials.get(material); };
        child.material = Array.isArray(child.material) ? child.material.map(clone) : clone(child.material);
      });
      const previewScene = new THREE.Scene(); previewScene.background = new THREE.Color('#eeeee7'); previewScene.add(group);
      const bounds = boundsOf(group), center = bounds.getCenter(new THREE.Vector3()), size = bounds.getSize(new THREE.Vector3());
      const previewCamera = new THREE.PerspectiveCamera(35, 1.25, .01, 100);
      const distance = Math.max(size.x / 1.25, size.y, size.z, .5) / (2 * Math.tan(THREE.MathUtils.degToRad(35) / 2)) * 1.4;
      previewCamera.position.copy(center).add(new THREE.Vector3(1, .7, 1.2).normalize().multiplyScalar(distance)); previewCamera.lookAt(center);
      previewScene.add(new THREE.HemisphereLight('#fff9ef', '#8e927e', 2.8));
      const key = new THREE.DirectionalLight('#fff1db', 4); key.position.set(-3, 7, 5); key.castShadow = true;
      key.shadow.mapSize.set(1024, 1024); key.shadow.camera.left = key.shadow.camera.bottom = -6; key.shadow.camera.right = key.shadow.camera.top = 6; key.shadow.normalBias = .02; previewScene.add(key);
      const plane = new THREE.Mesh(new THREE.PlaneGeometry(60, 60), new THREE.MeshStandardMaterial({ color: '#eeeee7', roughness: 1 }));
      plane.rotation.x = -Math.PI / 2; plane.position.y = -.02; plane.receiveShadow = true; previewScene.add(plane);
      const oldSize = renderer.getSize(new THREE.Vector2()), oldPixelRatio = renderer.getPixelRatio(), oldExposure = renderer.toneMappingExposure;
      const width = Math.round(clamp(config.width ?? 400, 64, 1600)), height = Math.round(clamp(config.height ?? 320, 64, 1600));
      try {
        renderer.setPixelRatio(1); renderer.setSize(width, height, false); renderer.toneMappingExposure = 1.05;
        previewCamera.aspect = width / height; previewCamera.updateProjectionMatrix(); renderer.render(previewScene, previewCamera);
        return renderer.domElement.toDataURL('image/png');
      } finally {
        renderer.setPixelRatio(oldPixelRatio); renderer.setSize(oldSize.x, oldSize.y, false); renderer.toneMappingExposure = oldExposure;
        disposeOwned(group); disposeOwned(plane); key.shadow.map?.dispose(); renderer.render(scene, camera);
      }
    }
    function getStats() {
      const records = allRecords();
      const architectureState = architecture.getState();
      return { palette: currentPalette, mode: currentMode, view: currentView, projection: camera.isOrthographicCamera ? '2d' : '3d', importedModel: [...records].reverse().find(record => record.type === 'model')?.group.name || null, hasFloorPlan: Boolean(floorPlanState), floorPlan: floorPlanState ? { ...floorPlanState, transform: { ...floorPlanState.transform } } : null, furniture: Object.fromEntries([...new Set(records.map(record => record.type))].map(type => [type, records.filter(record => record.type === type && record.visible).length])), objects: records.length, objectCount: records.length, visibleObjects: records.filter(record => record.visible).length, triangles: renderer.info.render.triangles, room: { ...roomDimensions }, area: round(roomDimensions.width * roomDimensions.depth), template: currentTemplate, environment: currentEnvironment, lighting: currentLighting, tool: currentTool, grid: gridVisible, measurements: measurementsVisible, snap: snapEnabled, snapStep, ortho: orthoEnabled, cutaway: architectureState.cutaway, ceiling: architectureState.ceiling, selectedId: selectedRecord()?.id || selectedShellId || null, wallCount: architecture.getWalls().length, openingCount: architecture.getOpenings().length, cameraSettings: { ...cameraSettings }, camera: getCameraState(), rendering: realism?.getState?.() || { quality: 'balanced', mode: 'design', renderMode: 'design', exposure: 1 }, canUndo: historyIndex > 0, canRedo: historyIndex < history.length - 1, surfaces: Object.fromEntries(Object.entries(surfaceState).map(([key, value]) => [key, { ...value }])) };
    }
    function dispose() {
      if (disposed) return;
      disposed = true; cancelAnimationFrame(requestedFrame); clearTimeout(historyTimer); resizeObserver.disconnect();
      stopWalking(); document.removeEventListener('keydown', walkKeyDown); document.removeEventListener('keyup', walkKeyUp); window.removeEventListener('blur', stopWalking);
      realism?.dispose?.(); architecture?.dispose();
      controls.removeEventListener('change', render); controls.removeEventListener('end', cameraEnd); controls.dispose();
      renderer.domElement.removeEventListener('pointerdown', advancedDown, true);
      renderer.domElement.removeEventListener('pointermove', advancedMove, true);
      renderer.domElement.removeEventListener('pointerup', advancedUp, true);
      renderer.domElement.removeEventListener('pointercancel', cancelPointer);
      renderer.domElement.removeEventListener('contextmenu', contextMenu);
      disposeModelTextures();
      objectPool.forEach(record => disposeOwned(record.group)); modelPrototypes.forEach(disposeOwned);
      planPool.forEach(plan => { plan.mesh.material.map?.dispose(); disposeOwned(plan.mesh); });
      disposeObject(scene); textures.forEach(texture => texture.dispose());
      objectPool.clear(); assets.clear(); modelPrototypes.clear(); planPool.clear();
      renderer.dispose(); renderer.domElement.remove();
    }
    Object.assign(api, {
      getObjects, selectObject, updateObject, duplicateSelected, deleteSelected,
      setMaterial, setSurfaceFinish, setPalette, setLighting, setEnvironment,
      setView, fitView, setTool, setRoomDimensions, getRoomDimensions: () => ({ ...roomDimensions }),
      setProjection, setCutaway, setCeiling, setCameraSettings, getCameraState, saveCameraBookmark, goToBookmark, moveCamera,
      setGrid, setGridVisible: setGrid, setMeasurements, setMeasurementsVisible: setMeasurements, setSnap,
      setSnapStep, setSnapSize: setSnapStep, setOrtho,
      setMode, setTransform, addFurniture, setFurnitureVisible, importModel,
      setObjectDimensions, setObjectElevation, addWall, updateWall, getWalls: () => architecture.getWalls(), addOpening, updateOpening, removeOpening, getOpenings: wallId => architecture.getOpenings(wallId), beginTransaction, endTransaction,
      setFloorPlan, setFloorPlanOpacity, setFloorPlanTransform,
      setTemplate, applyTemplate: setTemplate, reset, undo, redo,
      getHistoryState: () => ({ canUndo: historyIndex > 0, canRedo: historyIndex < history.length - 1 }),
      serializeProject, loadProject, capture, captureFurniture, getStats, dispose,
      setQuality: value => { realism?.setQuality?.(value); commit('render-quality'); return realism?.getState?.(); },
      setRenderMode: value => { realism?.setRenderMode?.(value); commit('render-mode'); return realism?.getState?.(); },
      setExposure: value => { realism?.setExposure?.(value); commit('exposure', true); return realism?.getState?.(); },
    });
    try {
      const { installRealism } = await import('./realism.js');
      realism = await installRealism({ scene, renderer, getCamera: () => camera, controls, roomGroup: defaultRoom, objectsGroup: addedFurniture, materials: materialGroups, lights: { sun, hemisphere, fill, pendant: pendantLight }, requestRender: render, getRoomDimensions: () => roomDimensions, interactive: options.interactive !== false });
    } catch (error) { console.warn('Studio lighting could not be upgraded; the local renderer is still available.', error); }
    applyDimensions(); applySurfaces(); applyLighting(); syncMode();
    setView(options.view || 'interior');
    suspended = false;
    history = [snapshot()]; historyIndex = 0;
    setTimeout(() => { if (!disposed) { notifySelection(); emitChange(); } }, 0);
  }

  setLighting(62);
  await installAdvanced(controller);
  render();
  options.onReady?.(controller);
  return controller;
}
