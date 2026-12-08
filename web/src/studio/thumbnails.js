import { useEffect, useState } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { CATALOG_INDEX, defaultParams } from '../lib/catalog.js';
import { buildParametric } from '../lib/parametric.js';
import { assetUrl } from '../lib/assets.js';

// Catalog previews for parametric pieces, rendered once in the browser and cached for the session.
const done = new Map();
const waiting = new Map();
let renderer, scene, camera, queue = Promise.resolve();

function setup() {
  if (renderer) return;
  renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
  renderer.setSize(220, 170, false);
  renderer.toneMapping = THREE.AgXToneMapping;
  scene = new THREE.Scene();
  scene.environment = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), .04).texture;
  const sun = new THREE.DirectionalLight('#fff4e0', 2.2); sun.position.set(3, 5, 4); scene.add(sun);
  camera = new THREE.PerspectiveCamera(30, 220 / 170, .01, 100);
}

function render(type) {
  setup();
  const entry = CATALOG_INDEX[type];
  const object = buildParametric(type, { width: entry.width, depth: entry.depth, height: entry.height }, defaultParams(type), {});
  scene.add(object);
  const box = new THREE.Box3().setFromObject(object), size = box.getSize(new THREE.Vector3()), centre = box.getCenter(new THREE.Vector3());
  const radius = Math.max(size.length() / 2, .2);
  camera.position.copy(centre).add(new THREE.Vector3(.9, .65, 1.25).normalize().multiplyScalar(radius / Math.sin(15 * Math.PI / 180) * .95));
  camera.lookAt(centre);
  renderer.render(scene, camera);
  const url = renderer.domElement.toDataURL('image/png');
  scene.remove(object);
  object.traverse(child => child.geometry?.dispose());
  return url;
}

export function thumbnail(type) {
  const entry = CATALOG_INDEX[type];
  if (!entry) return Promise.resolve('');
  if (entry.kind === 'detailed') return Promise.resolve(assetUrl(`catalog/${type}.png`));
  if (done.has(type)) return Promise.resolve(done.get(type));
  if (!waiting.has(type)) {
    queue = queue.then(() => new Promise(resolve => setTimeout(resolve, 0))).then(() => {
      let url = '';
      try { url = render(type); } catch { url = ''; }
      done.set(type, url); return url;
    });
    waiting.set(type, queue);
  }
  return waiting.get(type);
}

export function useThumbnail(type) {
  const entry = CATALOG_INDEX[type];
  const [url, setUrl] = useState(() => (entry?.kind === 'detailed' ? assetUrl(`catalog/${type}.png`) : done.get(type) || ''));
  useEffect(() => {
    let live = true;
    thumbnail(type).then(value => { if (live) setUrl(value); });
    return () => { live = false; };
  }, [type]);
  return url;
}
