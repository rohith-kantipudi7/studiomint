import { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import { assetUrl } from '../lib/assets.js';

// Measured CC0 texture sets in /public/textures (Poly Haven). tile = metres covered by one repeat.
export const FLOOR_FINISHES = [
  { id: 'oak', name: 'Natural oak', set: 'oak', color: '#ffffff', roughness: .62, tile: 1.6 },
  { id: 'ash', name: 'Pale ash', set: 'oak', color: '#f3e7d6', roughness: .66, tile: 1.6 },
  { id: 'walnut', name: 'Smoked walnut', set: 'oak', color: '#8d6a4f', roughness: .5, tile: 1.6 },
  { id: 'marble', name: 'Calacatta cream', set: 'marble', color: '#ffffff', roughness: .24, tile: 2.4 },
  { id: 'terrazzo', name: 'Warm terrazzo', set: 'plaster', color: '#d9cfbd', roughness: .6, tile: 1.1 },
  { id: 'concrete', name: 'Soft concrete', set: 'plaster', color: '#b6b7ae', roughness: .9, tile: 2.2 },
];

export const WALL_FINISHES = [
  { id: 'limewash', name: 'Limewash ivory', set: 'plaster', color: '#f2ede2', roughness: .95, tile: 2.6 },
  { id: 'mist', name: 'Morning mist', set: 'plaster', color: '#e2e5dd', roughness: .95, tile: 2.6 },
  { id: 'sage', name: 'Botanical sage', set: 'plaster', color: '#aab59c', roughness: .9, tile: 2.6 },
  { id: 'clay', name: 'Terracotta clay', set: 'plaster', color: '#d3a586', roughness: .92, tile: 2.6 },
  { id: 'charcoal', name: 'Soft charcoal', set: 'plaster', color: '#6f726c', roughness: .9, tile: 2.6 },
  { id: 'linen', name: 'Linen panelling', set: 'linen', color: '#f1e9d8', roughness: .98, tile: .8 },
  { id: 'marble', name: 'Calacatta slab', set: 'marble', color: '#ffffff', roughness: .3, tile: 2.6 },
];

export const FABRIC_FINISHES = [
  { id: 'linen', name: 'Oatmeal linen', color: '#ddd2bd' },
  { id: 'boucle', name: 'Ivory bouclé', color: '#f1ebdd' },
  { id: 'sage', name: 'Botanical sage', color: '#8f9a7f' },
  { id: 'clay', name: 'Terracotta', color: '#b97e5f' },
  { id: 'ochre', name: 'Ochre velvet', color: '#c49a52' },
  { id: 'charcoal', name: 'Charcoal wool', color: '#5a5d5b' },
];

export const WOOD_FINISHES = [
  { id: 'oak', name: 'Natural oak', color: '#b2956b' },
  { id: 'ash', name: 'Pale ash', color: '#d5c2a0' },
  { id: 'walnut', name: 'Smoked walnut', color: '#6f4f38' },
  { id: 'ebonised', name: 'Ebonised oak', color: '#3c3631' },
];

export const finishById = (list, id) => list.find(item => item.id === id) || list[0];

export const FRONT_FINISHES = [
  { id: 'white', name: 'Matt white', color: '#efece6', roughness: .62 },
  { id: 'ivory', name: 'Warm ivory', color: '#e6ddcb', roughness: .6 },
  { id: 'sage', name: 'Sage lacquer', color: '#9eab92', roughness: .5 },
  { id: 'clay', name: 'Clay lacquer', color: '#c08e72', roughness: .5 },
  { id: 'ink', name: 'Ink blue', color: '#2f3d4c', roughness: .45 },
  { id: 'charcoal', name: 'Charcoal', color: '#3f4240', roughness: .5 },
  { id: 'oak', name: 'Oak veneer', color: '#e6cfab', roughness: .55, set: 'oak' },
  { id: 'walnut', name: 'Walnut veneer', color: '#8a6448', roughness: .5, set: 'oak' },
];
export const TOP_FINISHES = [
  { id: 'quartz', name: 'White quartz', color: '#f1efe9', roughness: .25 },
  { id: 'marble', name: 'Calacatta marble', color: '#ffffff', roughness: .2, set: 'marble' },
  { id: 'granite', name: 'Black granite', color: '#2b2c2c', roughness: .18 },
  { id: 'terrazzo', name: 'Warm terrazzo', color: '#d9cfbd', roughness: .45 },
  { id: 'oak', name: 'Oak worktop', color: '#e8cfa8', roughness: .5, set: 'oak' },
];
export const METAL_FINISHES = [
  { id: 'brass', name: 'Brushed brass', color: '#b89a5e', roughness: .32, metalness: .9 },
  { id: 'black', name: 'Matt black', color: '#262625', roughness: .45, metalness: .5 },
  { id: 'steel', name: 'Brushed steel', color: '#babdbd', roughness: .3, metalness: .9 },
];
export const APPLIANCE_FINISHES = [
  { id: 'steel', name: 'Stainless steel', color: '#c3c6c6', roughness: .28, metalness: .85 },
  { id: 'white', name: 'Gloss white', color: '#f2f2ef', roughness: .2 },
  { id: 'black', name: 'Black glass', color: '#1f2021', roughness: .15, metalness: .3 },
];
export const FINISH_SLOTS = {
  front: { label: 'Fronts', list: FRONT_FINISHES },
  top: { label: 'Worktop', list: TOP_FINISHES },
  metal: { label: 'Metalwork', list: METAL_FINISHES },
  appliance: { label: 'Finish', list: APPLIANCE_FINISHES },
  fabric: { label: 'Fabric', list: FABRIC_FINISHES },
  wood: { label: 'Timber', list: WOOD_FINISHES },
};

const loader = new THREE.TextureLoader();
const sets = new Map();
export function loadSet(name) {
  if (!sets.has(name)) {
    sets.set(name, Promise.all(['color', 'normal', 'roughness'].map(kind => loader.loadAsync(assetUrl(`textures/${name}-${kind}.jpg`)))).then(([map, normalMap, roughnessMap]) => {
      map.colorSpace = THREE.SRGBColorSpace;
      for (const texture of [map, normalMap, roughnessMap]) { texture.wrapS = texture.wrapT = THREE.RepeatWrapping; texture.anisotropy = 8; }
      return { map, normalMap, roughnessMap };
    }).catch(() => null));
  }
  return sets.get(name);
}
export const preloadSurfaces = () => Promise.all(['oak', 'plaster', 'marble', 'linen'].map(loadSet));

/** A physically-scaled surface material whose maps arrive without suspending the scene. */
export function useSurfaceMaterial(finish, width, height) {
  const material = useMemo(() => new THREE.MeshStandardMaterial({ envMapIntensity: .75 }), []);
  useEffect(() => {
    let live = true;
    material.color.set(finish.color);
    material.roughness = finish.roughness;
    loadSet(finish.set).then(set => {
      if (!live || !set) return;
      for (const key of ['map', 'normalMap', 'roughnessMap']) {
        material[key]?.dispose();
        // Plaster maps carry texture, not colour: painted finishes keep their exact tint.
        if (key === 'map' && finish.set === 'plaster') { material.map = null; continue; }
        const texture = set[key].clone();
        texture.repeat.set(width / finish.tile, height / finish.tile);
        texture.needsUpdate = true;
        material[key] = texture;
      }
      material.normalScale.set(.6, .6);
      material.needsUpdate = true;
    });
    return () => { live = false; };
  }, [material, finish, width, height]);
  useEffect(() => () => {
    for (const key of ['map', 'normalMap', 'roughnessMap']) material[key]?.dispose();
    material.dispose();
  }, [material]);
  return material;
}
