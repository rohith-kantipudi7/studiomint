import { forwardRef, useEffect, useMemo } from 'react';
import { useFrame } from '@react-three/fiber';
import { CATALOG_INDEX } from '../lib/catalog.js';
import { buildParametric } from '../lib/parametric.js';
import FurnitureItem from './FurnitureItem.jsx';

const DEG = Math.PI / 180;

function Parametric({ item }) {
  const sizeKey = `${item.size.width}|${item.size.depth}|${item.size.height}`;
  const paramKey = JSON.stringify(item.params || {}), finishKey = JSON.stringify(item.finish || {});
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const object = useMemo(() => buildParametric(item.type, item.size, item.params, item.finish), [item.type, sizeKey, paramKey, finishKey]);
  useEffect(() => () => object.traverse(child => child.geometry?.dispose()), [object]);
  const spinner = useMemo(() => object.getObjectByName('spin'), [object]);
  useFrame((_, delta) => { if (spinner) spinner.rotation.y += delta * 3.2; });
  return <primitive object={object} />;
}

/** Any catalog piece placed in a design, at its position, lift and turn. */
const Item = forwardRef(function Item({ item, chairReady, children, ...props }, ref) {
  const entry = CATALOG_INDEX[item.type];
  const position = [item.x, item.y || 0, item.z], rotation = [0, (item.rotation || 0) * DEG, 0];
  if (!entry) return null;
  if (entry.kind === 'detailed') {
    return (
      <FurnitureItem ref={ref} type={item.type} size={item.size} fabric={item.finish?.fabric ?? item.fabric} wood={item.finish?.wood ?? item.wood} chairReady={chairReady} position={position} rotation={rotation} {...props}>
        {children}
      </FurnitureItem>
    );
  }
  return (
    <group ref={ref} position={position} rotation={rotation} {...props}>
      <Parametric item={item} />
      {children}
    </group>
  );
});

export default Item;
