import * as THREE from 'three';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { RectAreaLightUniformsLib } from 'three/addons/lights/RectAreaLightUniformsLib.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { SSAOPass } from 'three/addons/postprocessing/SSAOPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { FXAAShader } from 'three/addons/shaders/FXAAShader.js';
import { restoreNativeFurnitureMaterial } from './detailed-furniture.js';

const MATERIALS = {
  oak: { color: '/textures/oak-color.jpg', normal: '/textures/oak-normal.jpg', roughness: '/textures/oak-roughness.jpg', repeat: [.24, .9], normalScale: .13, rough: .57 },
  linen: { color: '/textures/linen-color.jpg', normal: '/textures/linen-normal.jpg', roughness: '/textures/linen-roughness.jpg', repeat: [7, 7], normalScale: .075, rough: .96 },
  plaster: { color: '/textures/plaster-color.jpg', normal: '/textures/plaster-normal.jpg', roughness: '/textures/plaster-roughness.jpg', repeat: [3, 2], normalScale: .035, rough: .92 },
  marble: { color: '/textures/marble-color.jpg', normal: '/textures/marble-normal.jpg', roughness: '/textures/marble-roughness.jpg', repeat: [1.3, 1.3], normalScale: .045, rough: .25 },
};

function textureSettings(texture, repeat, color = false) {
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(...repeat); texture.anisotropy = 8;
  if (color) texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

// Preserve the scanned microstructure while allowing the editor's finish color to stay the color the user chose.
function neutralAlbedo(original, profile) {
  const source = original.image, canvas = document.createElement('canvas');
  canvas.width = source.width; canvas.height = source.height;
  const context = canvas.getContext('2d', { willReadFrequently: true }); context.drawImage(source, 0, 0);
  const data = context.getImageData(0, 0, canvas.width, canvas.height), pixels = data.data;
  for (let i = 0; i < pixels.length; i += 4) {
    const l = pixels[i] * .2126 + pixels[i + 1] * .7152 + pixels[i + 2] * .0722;
    const value = profile === 'linen' ? 223 + l * .12 : profile === 'plaster' ? 221 + l * .12 : profile === 'oak' ? 174 + l * .29 : 197 + l * .2;
    pixels[i] = pixels[i + 1] = pixels[i + 2] = value;
  }
  context.putImageData(data, 0, 0);
  const result = new THREE.CanvasTexture(canvas); result.userData.mintSource = profile;
  return textureSettings(result, MATERIALS[profile].repeat, true);
}

/** Physically based material and lighting layer. The editable scene remains the source of design state. */
export async function installRealism({ scene, renderer, getCamera, controls, roomGroup, objectsGroup, materials = {}, lights = {}, requestRender = () => {}, getRoomDimensions = () => ({ width: 8.4, depth: 6.5, height: 3.3 }), interactive = true } = {}) {
  if (!scene || !renderer || typeof getCamera !== 'function') throw new Error('The realism layer needs a scene, renderer, and active camera.');
  let disposed = false, quality = 'balanced', mode = 'design', environment = 'day', lighting = 70, exposure = 1;
  let composer, renderPass, aoPass, outputPass, antialiasPass, width = 1, height = 1, loadedProfiles = 0;
  let environmentTarget, fallbackEnvironment, environmentSource, usingHDR = false;
  const profiles = new Map(), ownedTextures = new Set(), specialLights = [];
  const loader = new THREE.TextureLoader();
  const clayMaterial = new THREE.MeshStandardMaterial({ color: '#d8d4c9', roughness: .7, metalness: 0 });
  const previous = { toneMapping: renderer.toneMapping, exposure: renderer.toneMappingExposure, environment: scene.environment, environmentIntensity: scene.environmentIntensity };
  renderer.toneMapping = THREE.AgXToneMapping;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.shadowMap.type = THREE.PCFShadowMap;

  RectAreaLightUniformsLib.init();
  const windowBounce = new THREE.RectAreaLight('#f7f2e6', 5.5, 2.8, 2.1);
  const ceilingBounce = new THREE.RectAreaLight('#fff4dc', 1.2, 3.2, 2.3);
  windowBounce.name = 'Window diffuse illumination'; ceilingBounce.name = 'Interior bounced light';
  windowBounce.userData.mintLight = ceilingBounce.userData.mintLight = true;
  scene.add(windowBounce, ceilingBounce); specialLights.push(windowBounce, ceilingBounce);

  function updateDimensions() {
    const room = getRoomDimensions();
    windowBounce.position.set(-room.width * .22, Math.min(room.height * .63, 2.25), -room.depth / 2 + .2);
    windowBounce.width = Math.min(room.width * .4, 3.4); windowBounce.height = Math.min(room.height * .66, 2.5);
    windowBounce.lookAt(0, .6, room.depth * .26);
    ceilingBounce.position.set(0, room.height - .13, .35); ceilingBounce.lookAt(0, 0, .35);
    ceilingBounce.width = Math.min(room.width * .52, 4.6); ceilingBounce.height = Math.min(room.depth * .45, 3.5);
    if (lights.sun?.shadow) {
      const span = Math.max(room.width, room.depth) * .76;
      Object.assign(lights.sun.shadow.camera, { left: -span, right: span, bottom: -span, top: span, far: Math.max(35, span * 4) }); lights.sun.shadow.camera.updateProjectionMatrix();
      lights.sun.shadow.normalBias = .014; lights.sun.shadow.bias = -.00012; lights.sun.shadow.radius = quality === 'ultra' ? 5 : 3;
    }
    requestRender();
  }

  function applyLighting() {
    const daylight = environment === 'day', golden = environment === 'golden';
    const room = getRoomDimensions();
    if (lights.sun) {
      lights.sun.color.set(daylight ? '#fff2da' : golden ? '#ffd29a' : '#a9c0df');
      lights.sun.intensity = daylight ? 3.1 : golden ? 3.45 : .12;
      // The light is outside the building: its ray crosses the north window below the ceiling.
      // A light above the room's footprint is completely screened by the physical roof.
      lights.sun.position.set(daylight ? -room.width * .7 : golden ? -room.width * 1.1 : -4, room.height * (golden ? 1.15 : 2.1), -room.depth * (golden ? 1.6 : 1.8));
    }
    if (lights.hemisphere) { lights.hemisphere.intensity = daylight ? .48 : golden ? .32 : .15; lights.hemisphere.color.set(daylight ? '#eff3ee' : golden ? '#ffe9c8' : '#a4b7c8'); lights.hemisphere.groundColor.set('#7d6e58'); }
    if (lights.fill) { lights.fill.intensity = daylight ? .24 : golden ? .18 : .05; lights.fill.color.set('#e0e9e8'); }
    if (lights.pendant) { lights.pendant.intensity = daylight ? 2.5 : golden ? 8 : 22; lights.pendant.color.set('#ffd8a4'); }
    windowBounce.color.set(daylight ? '#f2f2e9' : golden ? '#ffe0b5' : '#9fbad9'); windowBounce.intensity = daylight ? 5.2 : golden ? 5.8 : .35;
    ceilingBounce.color.set(daylight ? '#f7efe3' : '#ffdeb0'); ceilingBounce.intensity = daylight ? .85 : golden ? 1.2 : 2.1;
    scene.environmentIntensity = daylight ? .72 : golden ? .52 : .14;
    renderer.toneMappingExposure = exposure * (.78 + lighting / 100 * .42);
    requestRender();
  }

  function profileFor(material, target) {
    if (material.userData.mintFinish === 'terrazzo') return null;
    const hint = material.userData.mintFinish || material.userData.mintTexture;
    if (['marble'].includes(hint)) return 'marble';
    if (['linen', 'boucle', 'fabric'].includes(hint)) return 'linen';
    if (['oak', 'walnut', 'wood'].includes(hint)) return 'oak';
    if (['plaster', 'concrete', 'sage', 'paint'].includes(hint)) return 'plaster';
    const role = material.userData.mintRole || target;
    if (['wood', 'floor'].includes(role)) return 'oak';
    if (['walls', 'ceiling'].includes(role)) return 'plaster';
    if (['sofa', 'accent', 'rug'].includes(role)) return 'linen';
    return null;
  }

  function applyPBR(material, target) {
    if (!material || !('roughness' in material)) return;
    if (material.userData.mintTexture === 'scanned') { restoreNativeFurnitureMaterial(material); return; }
    const key = profileFor(material, target), profile = profiles.get(key);
    material.envMapIntensity = material.metalness > .5 ? .95 : .7;
    if (!profile) {
      if (material.userData.mintFinish && material.userData.mintPBR) {
        material.normalMap = null; material.roughnessMap = null; delete material.userData.mintPBR; material.needsUpdate = true;
      }
      return;
    }
    const isOverride = material.userData.mintSurfaceOverride;
    // Finish overrides retain their selected albedo; the matching measured micro-normal and roughness stay physical.
    if (!isOverride || material.userData.mintFinish === key || material.userData.mintFinish === 'walnut' && key === 'oak') material.map = profile.color;
    material.normalMap = profile.normal; material.normalScale.setScalar(MATERIALS[key].normalScale);
    material.roughnessMap = profile.roughness;
    if (!isOverride) material.roughness = MATERIALS[key].rough;
    if (key === 'linen' && material.isMeshPhysicalMaterial) { material.sheen = .65; material.sheenRoughness = .88; }
    material.userData.mintPBR = key; material.needsUpdate = true;
  }

  function applyDetailedFurniture(group, type) {
    if (!group || type === 'model') return;
    const seen = new Set();
    group.traverse(child => {
      if (!child.material || child.userData.helper) return;
      for (const material of Array.isArray(child.material) ? child.material : [child.material]) {
        if (!seen.has(material)) { seen.add(material); applyPBR(material, type === 'rug' ? 'rug' : undefined); }
      }
    });
  }

  function refreshMaterials() {
    for (const [target, list] of Object.entries(materials)) for (const material of list || []) applyPBR(material, target);
    const seen = new Set();
    scene.traverse(child => {
      if (!child.isMesh || !child.material || child.userData.helper) return;
      let ancestor = child;
      while (ancestor && ancestor !== scene) { if (ancestor.userData?.furniture === 'model') return; ancestor = ancestor.parent; }
      for (const material of Array.isArray(child.material) ? child.material : [child.material]) {
        if (!seen.has(material) && material.userData?.mintRole) { seen.add(material); applyPBR(material); }
      }
    });
    requestRender();
  }

  function disposeComposer() {
    if (!composer) return;
    for (const pass of composer.passes) pass.dispose?.(); composer.dispose(); composer = renderPass = aoPass = outputPass = antialiasPass = null;
  }
  function makeComposer() {
    if (composer || disposed) return;
    composer = new EffectComposer(renderer);
    renderPass = new RenderPass(scene, getCamera());
    aoPass = new SSAOPass(scene, getCamera(), 512, 512, 16);
    aoPass.kernelRadius = quality === 'ultra' ? .24 : .16; aoPass.minDistance = .002; aoPass.maxDistance = .12;
    outputPass = new OutputPass();
    // Postprocessing render targets do not inherit the canvas' antialiasing.
    // FXAA works on the final display-referred image, after tone mapping and AO.
    antialiasPass = new ShaderPass(FXAAShader);
    composer.addPass(renderPass); composer.addPass(aoPass); composer.addPass(outputPass); composer.addPass(antialiasPass);
    resize(width, height);
  }
  function resize(nextWidth, nextHeight) {
    width = Math.max(1, Math.round(nextWidth)); height = Math.max(1, Math.round(nextHeight));
    if (composer) {
      const pixelRatio = Math.min(renderer.getPixelRatio(), quality === 'ultra' ? 2 : 1.5);
      composer.setPixelRatio(pixelRatio); composer.setSize(width, height);
      antialiasPass.uniforms.resolution.value.set(1 / (width * pixelRatio), 1 / (height * pixelRatio));
      const ratio = quality === 'ultra' ? 1 : .65; aoPass.setSize(Math.max(1, Math.round(width * ratio)), Math.max(1, Math.round(height * ratio)));
    }
  }
  function setQuality(value) {
    if (!['draft', 'balanced', 'ultra'].includes(value)) return;
    quality = value;
    const resolution = quality === 'draft' ? 1024 : 2048;
    if (lights.sun?.shadow && lights.sun.shadow.mapSize.x !== resolution) { lights.sun.shadow.mapSize.set(resolution, resolution); lights.sun.shadow.map?.dispose(); lights.sun.shadow.map = null; }
    if (aoPass) { aoPass.kernelRadius = quality === 'ultra' ? .24 : .16; resize(width, height); }
    requestRender();
  }
  function setRenderMode(value) { if (['design', 'realistic', 'clay'].includes(value)) { mode = value; requestRender(); } }
  function setEnvironment(value) { if (['day', 'golden', 'night'].includes(value)) { environment = value; applyLighting(); } }
  function setLighting(value) { lighting = THREE.MathUtils.clamp(Number(value) || 0, 0, 100); applyLighting(); }
  function setExposure(value) { exposure = THREE.MathUtils.clamp(Number(value) || 1, .3, 2.5); applyLighting(); }

  function render() {
    if (disposed) return false;
    const camera = getCamera();
    // The measured 2D plan stays crisp and unshaded. PBR lighting is still active in every 3D view.
    if (mode === 'design' || camera.isOrthographicCamera) return false;
    const previousOverride = scene.overrideMaterial;
    if (mode === 'clay') {
      scene.overrideMaterial = clayMaterial;
      try { renderer.render(scene, camera); } finally { scene.overrideMaterial = previousOverride; }
      return true;
    }
    if (quality === 'draft') return false;
    try {
      makeComposer();
      const size = renderer.getSize(new THREE.Vector2()); if (size.x !== width || size.y !== height) resize(size.x, size.y);
      renderPass.camera = camera; aoPass.camera = camera;
      aoPass.ssaoMaterial.uniforms.cameraNear.value = camera.near;
      aoPass.ssaoMaterial.uniforms.cameraFar.value = camera.far;
      aoPass.ssaoMaterial.uniforms.cameraProjectionMatrix.value.copy(camera.projectionMatrix);
      aoPass.ssaoMaterial.uniforms.cameraInverseProjectionMatrix.value.copy(camera.projectionMatrixInverse);
      composer.render(); return true;
    } catch (error) {
      console.warn('Studio Mint ambient occlusion is unavailable; retaining physical materials and lighting.', error);
      disposeComposer(); mode = 'design'; return false;
    } finally { scene.overrideMaterial = previousOverride; }
  }

  const pmrem = new THREE.PMREMGenerator(renderer);
  try {
    const roomEnvironment = new RoomEnvironment(); fallbackEnvironment = pmrem.fromScene(roomEnvironment, .045);
    scene.environment = fallbackEnvironment.texture; roomEnvironment.dispose();
  } catch (error) { console.warn('Studio Mint environment preparation unavailable:', error); }
  const profileLoads = Object.entries(MATERIALS).map(async ([name, specification]) => {
    try {
      const [colorSource, normal, roughness] = await Promise.all([loader.loadAsync(specification.color), loader.loadAsync(specification.normal), loader.loadAsync(specification.roughness)]);
      if (disposed) { colorSource.dispose(); normal.dispose(); roughness.dispose(); return; }
      const color = neutralAlbedo(colorSource, name); colorSource.dispose();
      textureSettings(normal, specification.repeat); textureSettings(roughness, specification.repeat);
      profiles.set(name, { color, normal, roughness }); [color, normal, roughness].forEach(item => ownedTextures.add(item)); loadedProfiles += 1;
      refreshMaterials();
    } catch (error) { console.warn(`Studio Mint ${name} textures could not load; procedural finish retained.`, error); }
  });
  const hdriLoad = new HDRLoader().loadAsync('/textures/studio-small-08-1k.hdr').then(hdr => {
    if (disposed) { hdr.dispose(); return; }
    environmentSource = hdr; environmentTarget = pmrem.fromEquirectangular(hdr); scene.environment = environmentTarget.texture; usingHDR = true;
    fallbackEnvironment?.dispose(); fallbackEnvironment = null; hdr.dispose(); environmentSource = null; applyLighting(); requestRender();
  }).catch(error => console.warn('Studio Mint retains its local room environment because the HDR asset could not load.', error));
  const assetsReady = Promise.allSettled([...profileLoads, hdriLoad]).then(() => { if (!disposed) { refreshMaterials(); requestRender(); } return getState(); });
  function getState() { return { quality, mode, renderMode: mode, environment, lighting, exposure, assetsReady: loadedProfiles === Object.keys(MATERIALS).length && usingHDR, pbrMaterials: loadedProfiles, hdri: usingHDR, ambientOcclusion: mode === 'realistic' && quality !== 'draft', assetLicense: 'CC0 / Poly Haven' }; }
  updateDimensions(); applyLighting(); refreshMaterials();
  return {
    setQuality, setRenderMode, setEnvironment, setLighting, setExposure, applyDetailedFurniture, refreshMaterials, applyRoomMaterials: refreshMaterials, updateDimensions, resize, render, getState, assetsReady,
    dispose() {
      if (disposed) return; disposed = true; disposeComposer(); specialLights.forEach(light => { scene.remove(light); light.dispose(); });
      ownedTextures.forEach(item => item.dispose()); profiles.clear(); environmentTarget?.dispose(); fallbackEnvironment?.dispose(); environmentSource?.dispose(); pmrem.dispose(); clayMaterial.dispose();
      scene.environment = previous.environment; scene.environmentIntensity = previous.environmentIntensity; renderer.toneMapping = previous.toneMapping; renderer.toneMappingExposure = previous.exposure;
    },
  };
}
