import { useEffect, useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { Environment } from '@react-three/drei';
import * as THREE from 'three';
import { assetUrl } from '../lib/assets.js';

const PRESETS = {
  day: { sun: '#fff1d8', sunI: 3.4, sunPos: [-7.5, 7.2, 3.2], sky: '#eef2ea', ground: '#9d907a', hemi: 1.05, env: .85, bg: '#ebe6db', lamp: 0, exposure: 1.02 },
  golden: { sun: '#ffb877', sunI: 2.6, sunPos: [-8.5, 3.1, 4.8], sky: '#f3dcc4', ground: '#8a6f55', hemi: .62, env: .55, bg: '#e7d5c0', lamp: .55, exposure: 1.05 },
  evening: { sun: '#93a6cc', sunI: .32, sunPos: [-6, 5.2, 2], sky: '#56657c', ground: '#2b251e', hemi: .28, env: .16, bg: '#24292c', lamp: 1, exposure: 1.12 },
};
export const LIGHTING_MODES = [
  { id: 'day', name: 'Daylight' },
  { id: 'golden', name: 'Golden hour' },
  { id: 'evening', name: 'Evening' },
];

const c1 = new THREE.Color(), c2 = new THREE.Color();
function mixPreset(t) {
  const [a, b, k] = t <= .5 ? [PRESETS.day, PRESETS.golden, t / .5] : [PRESETS.golden, PRESETS.evening, (t - .5) / .5];
  const lerp = (x, y) => x + (y - x) * k;
  const color = (x, y) => '#' + c1.set(x).lerp(c2.set(y), k).getHexString();
  return {
    sun: color(a.sun, b.sun), sunI: lerp(a.sunI, b.sunI), sunPos: a.sunPos.map((v, i) => lerp(v, b.sunPos[i])),
    sky: color(a.sky, b.sky), ground: color(a.ground, b.ground), hemi: lerp(a.hemi, b.hemi), env: lerp(a.env, b.env),
    bg: color(a.bg, b.bg), lamp: lerp(a.lamp, b.lamp), exposure: lerp(a.exposure, b.exposure),
  };
}
const MODE_T = { day: 0, golden: .5, evening: 1 };

/**
 * Sun, sky bounce, HDR environment and warm practical lights.
 * `mode` picks a preset; `blendRef` (0 day → 1 evening) overrides it for scroll-driven scenes.
 */
export default function Lighting({ mode = 'day', blendRef, practicals = [], shadowSize = 2048, extent = 6.5 }) {
  const sun = useRef(), hemi = useRef(), lamps = useRef([]);
  const { scene, gl } = useThree();
  const current = useRef(MODE_T[mode]);
  const background = useMemo(() => new THREE.Color(PRESETS.day.bg), []);
  useEffect(() => { scene.background = background; return () => { scene.background = null; }; }, [scene, background]);

  useFrame((_, delta) => {
    const goal = blendRef ? blendRef.current : MODE_T[mode];
    current.current += (goal - current.current) * Math.min(1, delta * (blendRef ? 8 : 3.5));
    const p = mixPreset(current.current);
    if (sun.current) { sun.current.color.set(p.sun); sun.current.intensity = p.sunI; sun.current.position.set(...p.sunPos); }
    if (hemi.current) { hemi.current.color.set(p.sky); hemi.current.groundColor.set(p.ground); hemi.current.intensity = p.hemi; }
    lamps.current.forEach(light => { if (light) light.intensity = p.lamp * 5.5; });
    scene.environmentIntensity = p.env;
    background.set(p.bg);
    gl.toneMappingExposure = p.exposure;
  });

  return (
    <>
      <Environment files={assetUrl('textures/studio-small-08-1k.hdr')} />
      <hemisphereLight ref={hemi} args={['#eef2ea', '#9d907a', 1]} />
      <directionalLight
        ref={sun}
        castShadow
        position={PRESETS.day.sunPos}
        shadow-mapSize={[shadowSize, shadowSize]}
        shadow-bias={-.00035}
        shadow-radius={5}
        shadow-blurSamples={16}
        shadow-normalBias={.025}
        shadow-camera-left={-extent}
        shadow-camera-right={extent}
        shadow-camera-top={extent}
        shadow-camera-bottom={-extent}
        shadow-camera-near={.5}
        shadow-camera-far={30}
      />
      {practicals.map((position, index) => (
        <pointLight key={index} ref={light => { lamps.current[index] = light; }} position={position} color="#ffc98a" intensity={0} distance={6.5} decay={2} castShadow={index === 0} shadow-mapSize={[512, 512]} shadow-bias={-.002} />
      ))}
    </>
  );
}
