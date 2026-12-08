import { forwardRef, useEffect, useMemo, useState } from 'react';
import * as THREE from 'three';
import { FURNITURE_CATALOG } from '../lib/catalog.js';
import { createDetailedFurniture, preloadDetailedFurniture } from '../lib/furniture.js';
import { FABRIC_FINISHES, WOOD_FINISHES } from './surfaces.js';

export const CATALOG_BY_TYPE = Object.fromEntries(FURNITURE_CATALOG.map(item => [item.type, item]));

let chairPromise;
/** The scanned armchair arrives asynchronously; procedural geometry is used until it does. */
export function useScannedChair() {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    let live = true;
    chairPromise ||= preloadDetailedFurniture();
    chairPromise.then(ok => { if (live && ok) setReady(true); });
    return () => { live = false; };
  }, []);
  return ready;
}

function dispose(object) {
  object.traverse(child => {
    if (!child.isMesh) return;
    child.geometry?.dispose();
    (Array.isArray(child.material) ? child.material : [child.material]).forEach(material => material?.dispose());
  });
}

function applyFinish(object, type, fabric, wood) {
  const fabricColor = FABRIC_FINISHES.find(item => item.id === fabric)?.color;
  const woodColor = WOOD_FINISHES.find(item => item.id === wood)?.color;
  object.traverse(child => {
    if (!child.isMesh) return;
    for (const material of Array.isArray(child.material) ? child.material : [child.material]) {
      const role = material.userData.mintRole;
      if (!material.userData.baseColor) material.userData.baseColor = material.color.getHex();
      const fabricRole = role === 'sofa' || (role === 'accent' && ['chair', 'bench'].includes(type));
      const target = fabricRole ? fabricColor : role === 'wood' ? woodColor : undefined;
      material.color.set(target ?? material.userData.baseColor);
    }
  });
}

/** One catalog piece, sized in metres. `size` stretches the authored model to the requested footprint. */
const FurnitureItem = forwardRef(function FurnitureItem({ type, size, fabric, wood, chairReady = false, children, ...props }, ref) {
  const base = CATALOG_BY_TYPE[type];
  const object = useMemo(() => createDetailedFurniture(type) || new THREE.Group(), [type, type === 'chair' && chairReady]);
  useEffect(() => () => dispose(object), [object]);
  useEffect(() => applyFinish(object, type, fabric, wood), [object, type, fabric, wood]);
  const scale = base && size ? [size.width / base.width, size.height / base.height, size.depth / base.depth] : [1, 1, 1];
  return (
    <group ref={ref} {...props}>
      <primitive object={object} scale={scale} />
      {children}
    </group>
  );
});

export default FurnitureItem;
