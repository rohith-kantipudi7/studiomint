import { Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { OrbitControls, PerformanceMonitor } from '@react-three/drei';
import { Bloom, EffectComposer, N8AO, SMAA, ToneMapping, Vignette } from '@react-three/postprocessing';
import { ToneMappingMode } from 'postprocessing';
import * as THREE from 'three';
import Room from '../three/Room.jsx';
import Lighting from '../three/Lighting.jsx';
import FurnitureItem, { useScannedChair } from '../three/FurnitureItem.jsx';
import { Artwork, Curtains, Pendant, SlatWall } from '../three/Decor.jsx';
import { preloadSurfaces } from '../three/surfaces.js';
import { preloadDetailedFurniture } from '../lib/furniture.js';
import { CAMERA_KEYS, CAPTURE_VIEW, HERO_ITEMS, HERO_OPENINGS, HERO_ROOM, HERO_SURFACES, PRACTICALS } from './heroLayout.js';
import { useSiteStore } from './store.js';

const DEG = Math.PI / 180;
const clamp01 = v => Math.min(1, Math.max(0, v));
const smooth = (a, b, v) => { const t = clamp01((v - a) / (b - a)); return t * t * (3 - 2 * t); };
const easeOutCubic = t => 1 - (1 - t) ** 3;
const easeOutBack = t => 1 + 2.2 * (t - 1) ** 3 + 1.2 * (t - 1) ** 2;

// Wall-local coordinates: x runs along the wall, z points into the room.
const WALL_DECOR = {
  north: <SlatWall from={-1.05} to={1.65} height={HERO_ROOM.height} position={[0, 0, 0]} />,
  east: <Artwork position={[-1.05, 1.72, .025]} />,
  west: <Curtains position={[.2, 0, .06]} span={2.8} height={2.78} />,
};

const posCurve = new THREE.CatmullRomCurve3(CAMERA_KEYS.map(k => new THREE.Vector3(...k.pos)), false, 'centripetal');
const targetCurve = new THREE.CatmullRomCurve3(CAMERA_KEYS.map(k => new THREE.Vector3(...k.target)), false, 'centripetal');
function cameraAt(p, pos, target) {
  let i = 0;
  while (i < CAMERA_KEYS.length - 2 && p > CAMERA_KEYS[i + 1].p) i++;
  const a = CAMERA_KEYS[i], b = CAMERA_KEYS[i + 1], u = clamp01((p - a.p) / (b.p - a.p)), eased = u * u * (3 - 2 * u);
  const t = (i + eased) / (CAMERA_KEYS.length - 1);
  posCurve.getPoint(t, pos); targetCurve.getPoint(t, target);
  return a.fov + (b.fov - a.fov) * eased;
}

function AnimatedPiece({ item, index, count, buildRef, chairReady }) {
  const ref = useRef();
  useFrame(() => {
    const group = ref.current; if (!group) return;
    const start = (index / count) * .74, local = clamp01((buildRef.current - start) / .26);
    group.visible = local > .002;
    const drop = 1 - easeOutCubic(local);
    group.position.y = drop * 2.6;
    group.rotation.y = item.rotation * DEG + drop * .6;
    group.scale.setScalar(.86 + .14 * clamp01(easeOutBack(local)));
  });
  return <FurnitureItem ref={ref} type={item.type} size={item.size} fabric={item.fabric} wood={item.wood} chairReady={chairReady} position={[item.x, 0, item.z]} />;
}

/** Drives the whole study from scroll progress, and captures the matched before/after pair once. */
function Director({ progressRef, refs, controls }) {
  const { camera, size, gl } = useThree();
  const smoothed = useRef(0), pointer = useRef(new THREE.Vector2());
  const pos = useMemo(() => new THREE.Vector3(), []), target = useMemo(() => new THREE.Vector3(), []);
  const look = useRef(new THREE.Vector3(0, .6, -.4));
  const capture = useRef({ stage: 'waiting', frames: 0 });
  const glow = refs.glow;

  useEffect(() => {
    let live = true;
    Promise.all([preloadSurfaces(), preloadDetailedFurniture()]).then(() => { if (live) capture.current = { stage: 'before', frames: 0 }; });
    return () => { live = false; };
  }, []);

  useFrame((state, delta) => {
    const { lighting, exploring } = useSiteStore.getState();
    const stage = capture.current.stage;
    const k = 1 - Math.exp(-delta * 3.2);
    smoothed.current += (progressRef.current - smoothed.current) * k;
    const p = smoothed.current;
    if (stage === 'before' || stage === 'after') {
      const after = stage === 'after';
      refs.build.current = after ? 1 : 0; refs.reveal.current = after ? 1 : 0; refs.blend.current = 0;
      camera.position.set(...CAPTURE_VIEW.pos); camera.fov = CAPTURE_VIEW.fov; camera.lookAt(...CAPTURE_VIEW.target); camera.clearViewOffset();
      return;
    }
    refs.build.current = smooth(.08, .5, p);
    refs.reveal.current = smooth(.02, .2, p);
    refs.blend.current = lighting === 'day' ? 0 : lighting === 'evening' ? 1 : smooth(.6, .8, p);
    if (glow.current) glow.current.emissiveIntensity = refs.blend.current * 1.4;
    if (exploring) return;
    const fov = cameraAt(p, pos, target) * (size.width < size.height ? 1.32 : 1);
    pointer.current.lerp(state.pointer, 1 - Math.exp(-delta * 2));
    pos.x += pointer.current.x * .22; pos.y += pointer.current.y * .1;
    camera.position.lerp(pos, 1 - Math.exp(-delta * 6));
    look.current.lerp(target, 1 - Math.exp(-delta * 6));
    camera.lookAt(look.current);
    if (Math.abs(camera.fov - fov) > .01) camera.fov += (fov - camera.fov) * k * 2;
    // Frame the room to the right of the headline while the intro is on screen.
    const shift = size.width > size.height * 1.1 ? size.width * .16 * (1 - smooth(0, .13, p)) : 0;
    if (shift > .5) camera.setViewOffset(size.width, size.height, -shift, 0, size.width, size.height);
    else camera.clearViewOffset();
    if (controls.current) controls.current.target.copy(look.current);
  }, -1);

  // Runs after the composer has drawn, while the frame is still in the canvas.
  useFrame(() => {
    const job = capture.current;
    if (job.stage !== 'before' && job.stage !== 'after') return;
    if (++job.frames < 4) return;
    const image = gl.domElement.toDataURL('image/jpeg', .9);
    if (job.stage === 'before') { capture.current = { stage: 'after', frames: 0, before: image }; return; }
    useSiteStore.getState().set({ captures: { before: job.before, after: image }, status: 'live' });
    capture.current = { stage: 'done', frames: 0 };
  }, 2);
  return null;
}

function Study({ progressRef }) {
  const chairReady = useScannedChair();
  const exploring = useSiteStore(state => state.exploring);
  const controls = useRef();
  const refs = { build: useRef(0), reveal: useRef(0), blend: useRef(0), glow: useRef(null) };
  const [effects, setEffects] = useState(true);
  return (
    <>
      <PerformanceMonitor onDecline={() => setEffects(false)} />
      <Lighting blendRef={refs.blend} practicals={PRACTICALS} extent={6} />
      <Room room={HERO_ROOM} surfaces={HERO_SURFACES} openings={HERO_OPENINGS} revealRef={refs.reveal} wallDecor={WALL_DECOR} />
      <Pendant position={[.3, 2.15, -.955]} drop={.85} glowRef={refs.glow} />
      {HERO_ITEMS.map((item, index) => <AnimatedPiece key={item.id} item={item} index={index} count={HERO_ITEMS.length} buildRef={refs.build} chairReady={chairReady} />)}
      <Director progressRef={progressRef} refs={refs} controls={controls} />
      {exploring && <OrbitControls ref={controls} enableDamping dampingFactor={.08} minDistance={1.4} maxDistance={17} maxPolarAngle={Math.PI * .48} />}
      <EffectComposer multisampling={0} enableNormalPass={false}>
        {effects && <N8AO halfRes aoRadius={.55} intensity={2.4} distanceFalloff={.5} quality="medium" />}
        <Bloom mipmapBlur luminanceThreshold={.92} luminanceSmoothing={.2} intensity={.55} />
        <ToneMapping mode={ToneMappingMode.ACES_FILMIC} />
        <Vignette offset={.32} darkness={.3} />
        <SMAA />
      </EffectComposer>
    </>
  );
}

export default function HeroScene({ progressRef, eventSource }) {
  return (
    <Canvas
      shadows
      dpr={[1, 1.6]}
      camera={{ fov: 34, near: .1, far: 80, position: CAMERA_KEYS[0].pos }}
      gl={{ antialias: false, powerPreference: 'high-performance' }}
      eventSource={eventSource}
      eventPrefix="client"
      onCreated={({ gl }) => { gl.toneMapping = THREE.NoToneMapping; }}
      aria-hidden="true"
    >
      <Suspense fallback={null}>
        <Study progressRef={progressRef} />
      </Suspense>
    </Canvas>
  );
}
