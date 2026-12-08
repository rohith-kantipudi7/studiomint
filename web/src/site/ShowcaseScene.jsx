import { Suspense, useMemo, useRef } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import Architecture from '../three/Architecture.jsx';
import Lighting from '../three/Lighting.jsx';
import Item from '../three/Item.jsx';
import { useScannedChair } from '../three/FurnitureItem.jsx';
import { createDoc } from '../lib/doc.js';

const CYCLE = .42;

/** Each piece drops into the furnished home in turn, the way the studio places them. */
function Piece({ item, index, clock, count, chairReady }) {
  const ref = useRef();
  const lift = item.y || 0;
  useFrame(() => {
    const group = ref.current; if (!group) return;
    const cycle = count * CYCLE + 4, t = clock.current % cycle;
    const local = Math.min(1, Math.max(0, (t - index * CYCLE) / .7));
    const out = t > cycle - 1 ? 1 - (t - (cycle - 1)) : 1;
    group.visible = local > 0 && out > 0;
    const e = 1 - (1 - local) ** 3;
    group.position.y = lift + (1 - e) * 1.4;
    group.scale.setScalar(Math.max(.001, (.85 + .15 * e) * out));
  });
  return <Item ref={ref} item={item} chairReady={chairReady} />;
}

function Demo({ doc, onStep }) {
  const clock = useRef(0), last = useRef(-1);
  const chairReady = useScannedChair();
  useFrame((state, delta) => {
    clock.current += Math.min(delta, .05);
    const cycle = doc.items.length * CYCLE + 4, step = Math.min(doc.items.length - 1, Math.floor((clock.current % cycle) / CYCLE));
    if (step !== last.current) { last.current = step; onStep(step); }
    const a = .55 + Math.sin(clock.current * .1) * .25;
    state.camera.position.set(Math.sin(a) * 13.5, 12.5, Math.cos(a) * 13.5);
    state.camera.lookAt(0, 0, .2);
  });
  return (
    <>
      <Lighting mode="day" extent={8} shadowSize={1024} />
      <Architecture doc={doc} cutMode="low" showCeilings={false} />
      {doc.items.map((item, index) => <Piece key={item.id} item={item} index={index} clock={clock} count={doc.items.length} chairReady={chairReady} />)}
    </>
  );
}

export default function ShowcaseScene({ onStep, active }) {
  const doc = useMemo(() => createDoc('apartment'), []);
  return (
    <Canvas shadows dpr={[1, 1.5]} frameloop={active ? 'always' : 'never'} camera={{ fov: 30, position: [9, 12, 10] }} gl={{ antialias: true }} onCreated={({ gl }) => { gl.toneMapping = THREE.AgXToneMapping; }} aria-hidden="true">
      <Suspense fallback={null}><Demo doc={doc} onStep={index => onStep(doc.items[index])} /></Suspense>
    </Canvas>
  );
}
