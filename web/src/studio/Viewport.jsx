import { Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { Grid, Html, Line, MapControls, OrbitControls, OrthographicCamera, PerspectiveCamera } from '@react-three/drei';
import { EffectComposer, N8AO, SMAA, ToneMapping } from '@react-three/postprocessing';
import { ToneMappingMode } from 'postprocessing';
import * as THREE from 'three';
import Architecture, { PlanOverlay, cutWalls, downlightSpots } from '../three/Architecture.jsx';
import Lighting from '../three/Lighting.jsx';
import Item from '../three/Item.jsx';
import { useScannedChair } from '../three/FurnitureItem.jsx';
import { CATALOG_INDEX } from '../lib/catalog.js';
import { setGlow } from '../lib/parametric.js';
import { blockers, levelHeight, moveItem, roomHeight } from '../lib/layout.js';
import { corners, frame } from '../lib/placement.js';
import { bounds, dist, homeBounds, moveVertex, nearestWall, projectOnSegment, snapPoint, wallAxes } from '../lib/plan.js';
import { useEditor, withWalls } from './store.js';

const DEG = Math.PI / 180;
const FLOOR = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
const hitFloor = ray => ray.intersectPlane(FLOOR, new THREE.Vector3());
const typing = target => target instanceof HTMLElement && (target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName));
const GLOW = { day: 0, golden: .5, evening: 1 };

function replaceItem(doc, id, patch) {
  return { ...doc, items: doc.items.map(item => (item.id === id ? { ...item, ...patch } : item)) };
}

/** Pointer drag that follows the floor under the cursor, outside React Three Fiber's event system. */
function floorDrag(onMove, onEnd) {
  const { api } = useEditor.getState();
  const move = event => { const p = api.pickFloor?.(event.clientX, event.clientY); if (p) onMove(p, event); };
  const up = event => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); onEnd?.(event); };
  window.addEventListener('pointermove', move); window.addEventListener('pointerup', up);
}

function EditorItem({ item, chairReady, controls, plan, tool, walls }) {
  const [hover, setHover] = useState(false);
  const root = useRef();
  const tall = (item.y || 0) > .95 || item.type === 'curtains' || (item.type === 'tvUnit' && item.params?.panel !== false);
  const host = useMemo(() => (tall && CATALOG_INDEX[item.type]?.against ? nearestWall(walls, [item.x, item.z], item.size.depth / 2 + .3)?.wall.id : null), [tall, item.x, item.z, item.type, item.size.depth, walls]);
  useFrame(() => { if (root.current) root.current.visible = !(host && cutWalls.get(host)); });
  if (item.hidden) return null;
  const onPointerDown = event => {
    if (event.button !== 0 || tool !== 'select') return;
    event.stopPropagation();
    const { select, beginGesture, preview, endGesture } = useEditor.getState();
    select({ kind: 'item', id: item.id });
    if (item.locked) return;
    const start = hitFloor(event.ray); if (!start) return;
    const offset = [item.x - start.x, item.z - start.z];
    if (controls.current) controls.current.enabled = false;
    beginGesture();
    floorDrag(([x, z], e) => {
      const { doc } = useEditor.getState(), current = doc.items.find(entry => entry.id === item.id);
      const moved = moveItem(doc, current, x + offset[0], z + offset[1], { snap: !e.altKey });
      preview(replaceItem(doc, item.id, { x: moved.x, z: moved.z, rotation: moved.rotation }));
    }, () => { if (controls.current) controls.current.enabled = true; endGesture(); });
  };
  return (
    <group ref={root} onPointerDown={onPointerDown} onClick={event => event.stopPropagation()} onPointerOver={event => { event.stopPropagation(); setHover(true); }} onPointerOut={() => setHover(false)}>
      <Item item={item} chairReady={chairReady} />
      {plan && hover && <Html position={[item.x, (item.y || 0) + item.size.height + .05, item.z]} center className="plan-tag" zIndexRange={[10, 0]}>{item.name || CATALOG_INDEX[item.type]?.name}</Html>}
      {hover && <Line points={[...corners(item), corners(item)[0]].map(([x, z]) => [x, .02, z])} color="#63785a" lineWidth={1.5} transparent opacity={.8} />}
    </group>
  );
}

function SelectionGizmo({ item, controls }) {
  const doc = useEditor(state => state.doc);
  const blocked = useMemo(() => blockers(doc, item).length > 0, [doc, item]);
  const f = frame(item), reach = f.hd + .38;
  const knob = [item.x + f.front[0] * reach, .03, item.z + f.front[1] * reach];
  const outline = [...corners(item), corners(item)[0]].map(([x, z]) => [x, .022, z]);
  const color = blocked ? '#c0392b' : '#b5653d';
  const rotate = event => {
    event.stopPropagation();
    const { beginGesture, preview, endGesture } = useEditor.getState();
    if (controls.current) controls.current.enabled = false;
    beginGesture();
    floorDrag(([x, z], e) => {
      const { doc: current } = useEditor.getState(), live = current.items.find(entry => entry.id === item.id);
      let angle = Math.atan2(x - live.x, z - live.z) / DEG;
      if (!e.shiftKey) angle = Math.round(angle / 15) * 15;
      preview(replaceItem(current, item.id, { rotation: angle }));
    }, () => { if (controls.current) controls.current.enabled = true; endGesture(); });
  };
  return (
    <group>
      <Line points={outline} color={color} lineWidth={2.4} />
      <Line points={[[item.x + f.front[0] * f.hd, .022, item.z + f.front[1] * f.hd], knob]} color={color} lineWidth={1.2} dashed dashSize={.05} gapSize={.04} />
      {!item.locked && <mesh position={knob} rotation={[-Math.PI / 2, 0, 0]} onPointerDown={rotate}><circleGeometry args={[.11, 32]} /><meshBasicMaterial color={color} /></mesh>}
      <Html position={[item.x, (item.y || 0) + item.size.height + .3, item.z]} center className={`dim-tag${blocked ? ' is-blocked' : ''}`} zIndexRange={[20, 0]}>
        {item.size.width.toFixed(2)} × {item.size.depth.toFixed(2)} × {item.size.height.toFixed(2)} m{blocked ? ' · needs space' : ''}
      </Html>
    </group>
  );
}

/** Wall ends you can drag in plan; connected walls follow. */
function WallHandles({ wall, controls }) {
  const y = levelHeight(useEditor.getState().doc) + .06;
  const drag = end => event => {
    event.stopPropagation();
    const { beginGesture, preview, endGesture, doc: start } = useEditor.getState();
    const from = wall[end];
    if (controls.current) controls.current.enabled = false;
    beginGesture();
    floorDrag((p, e) => {
      const others = start.walls.filter(entry => !(dist(entry.a, from) < 1e-3 || dist(entry.b, from) < 1e-3));
      const anchor = end === 'a' ? wall.b : wall.a;
      const { point } = snapPoint(others, p, { from: anchor, angles: !e.shiftKey });
      preview(withWalls(start, moveVertex(start.walls, from, point)));
    }, () => { if (controls.current) controls.current.enabled = true; endGesture(); });
  };
  return ['a', 'b'].map(end => (
    <mesh key={end} position={[wall[end][0], y, wall[end][1]]} rotation={[-Math.PI / 2, 0, 0]} onPointerDown={drag(end)} renderOrder={10}>
      <circleGeometry args={[.13, 28]} /><meshBasicMaterial color="#b5653d" depthTest={false} />
    </mesh>
  ));
}

function CameraRig({ view, doc, controls }) {
  const { size } = useThree();
  const b = useMemo(() => homeBounds(doc), [doc.walls.length]); // eslint-disable-line react-hooks/exhaustive-deps
  const centre = [(b.minX + b.maxX) / 2, (b.minZ + b.maxZ) / 2], span = Math.max(b.maxX - b.minX, b.maxZ - b.minZ, 4);
  if (view === 'plan') {
    const zoom = Math.min(size.width / (b.maxX - b.minX + 2.6), size.height / (b.maxZ - b.minZ + 2.6));
    const tool = useEditor.getState().tool;
    return (
      <>
        <OrthographicCamera makeDefault position={[centre[0], 60, centre[1]]} up={[0, 0, -1]} zoom={zoom} near={.1} far={200} onUpdate={camera => camera.lookAt(centre[0], 0, centre[1])} />
        <MapControls ref={controls} makeDefault target={[centre[0], 0, centre[1]]} enableRotate={false} screenSpacePanning minZoom={6} maxZoom={500} mouseButtons={{ LEFT: tool === 'select' ? THREE.MOUSE.PAN : -1, MIDDLE: THREE.MOUSE.DOLLY, RIGHT: THREE.MOUSE.PAN }} />
      </>
    );
  }
  if (view === 'walk') return <><PerspectiveCamera makeDefault fov={68} near={.05} far={120} /><WalkControls doc={doc} /></>;
  return (
    <>
      <PerspectiveCamera makeDefault fov={40} near={.1} far={200} position={[centre[0] + span * .7, span * .9, centre[1] + span * 1.05]} />
      <OrbitControls ref={controls} makeDefault target={[centre[0], .6, centre[1]]} enableDamping dampingFactor={.09} maxPolarAngle={Math.PI * .495} minDistance={1} maxDistance={span * 4} />
    </>
  );
}

function WalkControls({ doc }) {
  const { camera, gl } = useThree();
  const keys = useRef(new Set()), look = useRef({ yaw: 0, pitch: -.05 }), drag = useRef(null);
  useEffect(() => {
    const room = [...doc.rooms].sort((a, b) => b.area - a.area)[0];
    const rb = room ? bounds(room.polygon) : null;
    const start = rb ? [(rb.minX + rb.maxX) / 2, rb.maxZ - .9] : [0, 0];
    camera.position.set(start[0], 1.6, start[1]);
    look.current = { yaw: 0, pitch: .02 };
    const down = event => { drag.current = [event.clientX, event.clientY]; };
    const move = event => {
      if (!drag.current) return;
      look.current.yaw -= (event.clientX - drag.current[0]) * .0042;
      look.current.pitch = Math.max(-1.2, Math.min(1.2, look.current.pitch - (event.clientY - drag.current[1]) * .0042));
      drag.current = [event.clientX, event.clientY];
    };
    const up = () => { drag.current = null; };
    const key = pressed => event => { if (typing(event.target)) return; const k = event.key.toLowerCase(); if (['w', 'a', 's', 'd', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright', 'shift'].includes(k)) { if (pressed) keys.current.add(k); else keys.current.delete(k); } };
    const keyDown = key(true), keyUp = key(false);
    gl.domElement.addEventListener('pointerdown', down); window.addEventListener('pointermove', move); window.addEventListener('pointerup', up);
    window.addEventListener('keydown', keyDown); window.addEventListener('keyup', keyUp);
    return () => {
      gl.domElement.removeEventListener('pointerdown', down); window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up);
      window.removeEventListener('keydown', keyDown); window.removeEventListener('keyup', keyUp);
    };
  }, [camera, gl]); // eslint-disable-line react-hooks/exhaustive-deps
  useFrame((_, delta) => {
    const k = keys.current, speed = (k.has('shift') ? 3 : 1.5) * delta, { yaw, pitch } = look.current;
    const forward = (k.has('w') || k.has('arrowup') ? 1 : 0) - (k.has('s') || k.has('arrowdown') ? 1 : 0);
    const strafe = (k.has('d') || k.has('arrowright') ? 1 : 0) - (k.has('a') || k.has('arrowleft') ? 1 : 0);
    const next = [camera.position.x + (-Math.sin(yaw) * forward + Math.cos(yaw) * strafe) * speed, camera.position.z + (-Math.cos(yaw) * forward - Math.sin(yaw) * strafe) * speed];
    // Walk through doorways, never through walls.
    const { doc: live } = useEditor.getState();
    const blockedBy = live.walls.find(wall => {
      const hit = projectOnSegment(next, wall.a, wall.b);
      if (hit.distance > (wall.thickness ?? .16) / 2 + .2) return false;
      const along = hit.t * Math.hypot(wall.b[0] - wall.a[0], wall.b[1] - wall.a[1]);
      return !live.openings.some(o => o.wallId === wall.id && o.kind !== 'window' && Math.abs(along - o.t * Math.hypot(wall.b[0] - wall.a[0], wall.b[1] - wall.a[1])) < o.width / 2 - .15);
    });
    if (!blockedBy) { camera.position.x = next[0]; camera.position.z = next[1]; }
    camera.rotation.set(pitch, yaw, 0, 'YXZ');
  });
  return null;
}

/** Plan drawing tools: walls, rectangular rooms, openings on walls and plan calibration. */
function ToolLayer({ tool, doc, onCalibrate }) {
  const [points, setPoints] = useState([]);
  const [cursor, setCursor] = useState(null);
  const [hoverWall, setHoverWall] = useState(null);
  const [rect, setRect] = useState(null);
  const y = levelHeight(doc) + .08;
  const snap = (p, from, event) => snapPoint(doc.walls, p, { from, angles: !event?.shiftKey, radius: .28 });

  useEffect(() => { setPoints([]); setRect(null); setHoverWall(null); }, [tool]);
  useEffect(() => {
    const key = event => {
      if (typing(event.target)) return;
      if (event.key === 'Escape') { setPoints([]); setRect(null); }
      if (event.key === 'Enter' && tool === 'wall' && points.length > 1) finishWalls(points);
      if (event.key === 'Backspace' && tool === 'wall' && points.length) { event.preventDefault(); setPoints(list => list.slice(0, -1)); }
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  });

  const finishWalls = list => {
    useEditor.getState().addWalls(list.slice(1).map((p, i) => [list[i], p]));
    setPoints([]);
  };
  const onMove = event => {
    const p = [event.point.x, event.point.z];
    if (tool === 'wall') setCursor(snap(p, points.at(-1), event));
    else if (tool === 'room') { const s = snap(p, null, event); setCursor(s); if (rect) setRect({ ...rect, b: s.point }); }
    else if (tool === 'calibrate') setCursor({ point: p });
    else {
      const hit = useEditor.getState().wallAt(p, .6);
      setHoverWall(hit ? { wall: hit.wall, t: hit.t } : null);
    }
  };
  const onDown = event => {
    if (event.button !== 0) return;
    event.stopPropagation();
    const p = [event.point.x, event.point.z];
    if (tool === 'wall') {
      const { point } = snap(p, points.at(-1), event);
      if (points.length && dist(point, points[0]) < 1e-3 && points.length > 2) { finishWalls([...points, point]); return; }
      setPoints(list => (list.length && dist(list.at(-1), point) < 1e-3 ? list : [...list, point]));
    } else if (tool === 'room') {
      const { point } = snap(p, null, event);
      setRect({ a: point, b: point });
    } else if (tool === 'calibrate') {
      setPoints(list => {
        const next = [...list, p];
        if (next.length === 2) { onCalibrate(next); return []; }
        return next;
      });
    } else if (hoverWall) {
      useEditor.getState().addOpening(tool, hoverWall.wall.id, hoverWall.t);
    }
  };
  const onUp = () => {
    if (tool !== 'room' || !rect) return;
    const [x0, z0] = rect.a, [x1, z1] = rect.b;
    if (Math.abs(x1 - x0) > .5 && Math.abs(z1 - z0) > .5) {
      const pts = [[x0, z0], [x1, z0], [x1, z1], [x0, z1]];
      useEditor.getState().addWalls(pts.map((p, i) => [p, pts[(i + 1) % 4]]));
    }
    setRect(null);
  };

  const last = points.at(-1), live = cursor?.point;
  const ghost = hoverWall && (() => {
    const { wall, t } = hoverWall, { dir, normal, length } = wallAxes(wall), width = { door: .9, double: 1.5, slider: 2.2, opening: 1.2, window: 1.5 }[tool] || 1;
    const centre = [wall.a[0] + dir[0] * t * length, wall.a[1] + dir[1] * t * length], th = (wall.thickness ?? .16) / 2 + .05;
    const c = (s, n) => [centre[0] + dir[0] * s + normal[0] * n, y, centre[1] + dir[1] * s + normal[1] * n];
    return [c(-width / 2, -th), c(width / 2, -th), c(width / 2, th), c(-width / 2, th), c(-width / 2, -th)];
  })();
  return (
    <group>
      <mesh position={[0, y - .01, 0]} rotation={[-Math.PI / 2, 0, 0]} onPointerMove={onMove} onPointerDown={onDown} onPointerUp={onUp} onDoubleClick={event => { event.stopPropagation(); if (tool === 'wall' && points.length > 1) finishWalls(points); }} onPointerLeave={() => setHoverWall(null)}>
        <planeGeometry args={[400, 400]} /><meshBasicMaterial transparent opacity={0} depthWrite={false} />
      </mesh>
      {tool === 'wall' && points.length > 0 && <Line points={[...points, ...(live ? [live] : [])].map(([x, z]) => [x, y, z])} color="#b5653d" lineWidth={3} />}
      {tool === 'wall' && last && live && (
        <Html position={[(last[0] + live[0]) / 2, y, (last[1] + live[1]) / 2]} center className="draw-tag">{dist(last, live).toFixed(2)} m</Html>
      )}
      {(tool === 'wall' || tool === 'room') && live && <mesh position={[live[0], y, live[1]]} rotation={[-Math.PI / 2, 0, 0]}><ringGeometry args={[.07, .11, 24]} /><meshBasicMaterial color={cursor.kind === 'end' ? '#b5653d' : '#20352a'} /></mesh>}
      {rect && (
        <>
          <Line points={[[rect.a[0], y, rect.a[1]], [rect.b[0], y, rect.a[1]], [rect.b[0], y, rect.b[1]], [rect.a[0], y, rect.b[1]], [rect.a[0], y, rect.a[1]]]} color="#b5653d" lineWidth={3} />
          <Html position={[(rect.a[0] + rect.b[0]) / 2, y, (rect.a[1] + rect.b[1]) / 2]} center className="draw-tag">{Math.abs(rect.b[0] - rect.a[0]).toFixed(2)} × {Math.abs(rect.b[1] - rect.a[1]).toFixed(2)} m</Html>
        </>
      )}
      {tool === 'calibrate' && points.map(([x, z], i) => <mesh key={i} position={[x, y, z]} rotation={[-Math.PI / 2, 0, 0]}><circleGeometry args={[.09, 20]} /><meshBasicMaterial color="#b5653d" /></mesh>)}
      {tool === 'calibrate' && points[0] && live && <Line points={[[points[0][0], y, points[0][1]], [live[0], y, live[1]]]} color="#b5653d" lineWidth={2} dashed dashSize={.1} gapSize={.06} />}
      {ghost && <Line points={ghost} color="#b5653d" lineWidth={2.5} />}
    </group>
  );
}

function Registrar() {
  const { gl, camera, raycaster, size } = useThree();
  const register = useEditor(state => state.register);
  useEffect(() => {
    const pick = (clientX, clientY) => {
      const rect = gl.domElement.getBoundingClientRect();
      raycaster.setFromCamera(new THREE.Vector2(((clientX - rect.left) / rect.width) * 2 - 1, -((clientY - rect.top) / rect.height) * 2 + 1), camera);
      const hit = hitFloor(raycaster.ray);
      return hit ? [hit.x, hit.z] : null;
    };
    register({
      capture: () => gl.domElement.toDataURL('image/png'),
      thumbnail: () => {
        const source = gl.domElement, canvas = document.createElement('canvas'), width = 480;
        canvas.width = width; canvas.height = Math.round(width * source.height / source.width);
        canvas.getContext('2d').drawImage(source, 0, 0, canvas.width, canvas.height);
        return canvas.toDataURL('image/jpeg', .72);
      },
      pickFloor: pick,
      viewCentre: () => { const rect = gl.domElement.getBoundingClientRect(); return pick(rect.left + rect.width / 2, rect.top + rect.height / 2); },
    });
  }, [gl, camera, raycaster, register, size]);
  return null;
}

function Scene({ onCalibrate }) {
  const doc = useEditor(state => state.doc);
  const selection = useEditor(state => state.selection);
  const view = useEditor(state => state.view);
  const tool = useEditor(state => state.tool);
  const quality = useEditor(state => state.quality);
  const wallMode = useEditor(state => state.walls);
  const ceilings = useEditor(state => state.ceilings);
  const chairReady = useScannedChair();
  const controls = useRef(null);
  const plan = view === 'plan';
  useEffect(() => setGlow(GLOW[doc.lighting] ?? 0), [doc.lighting]);

  const practicals = useMemo(() => {
    const lights = doc.items.filter(item => !item.hidden && CATALOG_INDEX[item.type]?.light).map(item => [item.x, (item.y || 0) + item.size.height * CATALOG_INDEX[item.type].light, item.z]);
    for (const room of doc.rooms) if (room.ceiling?.lights === 'downlights') { const spots = downlightSpots(room); if (spots.length) lights.push([room.seed[0], roomHeight(doc, room) - .35, room.seed[1]]); }
    return lights.slice(0, 6);
  }, [doc]);
  const b = useMemo(() => homeBounds(doc), [doc]);
  const selected = selection?.kind === 'item' ? doc.items.find(item => item.id === selection.id) : null;
  const selectedWall = selection?.kind === 'wall' ? doc.walls.find(wall => wall.id === selection.id) : null;

  const onSelect = (next, event, fromFloor) => {
    const state = useEditor.getState();
    if (state.tool !== 'select') return;
    if (fromFloor && event.delta > 4) return;
    state.select(next);
    if (next.kind === 'opening' && !fromFloor) {
      const opening = state.doc.openings.find(o => o.id === next.id), wall = state.doc.walls.find(w => w.id === opening.wallId);
      if (controls.current) controls.current.enabled = false;
      state.beginGesture();
      floorDrag(p => {
        const { doc: current } = useEditor.getState(), live = current.openings.find(o => o.id === next.id);
        const t = projectOnSegment(p, wall.a, wall.b).t;
        if (live) useEditor.getState().preview({ ...current, openings: current.openings.map(o => (o.id === next.id ? { ...o, t: Math.min(Math.max(t, (o.width / 2 + .05) / wallAxes(wall).length), 1 - (o.width / 2 + .05) / wallAxes(wall).length) } : o)) });
      }, () => { if (controls.current) controls.current.enabled = true; useEditor.getState().endGesture(); });
    }
    if (next.kind === 'wall' && plan) {
      const start = event.point ? [event.point.x, event.point.z] : null, base = state.doc;
      if (!start) return;
      if (controls.current) controls.current.enabled = false;
      state.beginGesture();
      floorDrag((p, e) => {
        const wall = base.walls.find(w => w.id === next.id), { normal } = wallAxes(wall);
        let shift = (p[0] - start[0]) * normal[0] + (p[1] - start[1]) * normal[1];
        if (!e.altKey) shift = Math.round(shift / .05) * .05;
        if (Math.abs(shift) < .001) return;
        let walls = moveVertex(base.walls, wall.a, [wall.a[0] + normal[0] * shift, wall.a[1] + normal[1] * shift]);
        walls = moveVertex(walls, wall.b, [wall.b[0] + normal[0] * shift, wall.b[1] + normal[1] * shift]);
        useEditor.getState().preview(withWalls(base, walls));
      }, () => { if (controls.current) controls.current.enabled = true; useEditor.getState().endGesture(); });
    }
  };

  return (
    <>
      <Lighting mode={doc.lighting} practicals={practicals} extent={Math.max(b.maxX - b.minX, b.maxZ - b.minZ) / 2 + 3} />
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -.012, 0]} receiveShadow onPointerDown={event => { if (event.button === 0 && useEditor.getState().tool === 'select') useEditor.getState().select(null); }}>
        <planeGeometry args={[300, 300]} />
        <meshStandardMaterial color={plan ? '#f1ede4' : '#e2ddd1'} roughness={1} />
      </mesh>
      {plan && <Grid position={[0, -.008, 0]} args={[80, 80]} cellSize={.5} sectionSize={1} cellColor="#d6cfbf" sectionColor="#bdb39f" cellThickness={.6} sectionThickness={1} fadeDistance={120} infiniteGrid />}
      <Suspense fallback={null}>
        <Architecture doc={doc} selection={selection} onSelect={onSelect} cutMode={view === 'walk' ? 'up' : wallMode} showCeilings={ceilings || view === 'walk'} plan={plan} lighting={doc.lighting} />
      </Suspense>
      {doc.items.map(item => <EditorItem key={item.id} item={item} chairReady={chairReady} controls={controls} plan={plan} tool={tool} walls={doc.walls} />)}
      {selected && !selected.hidden && view !== 'walk' && <SelectionGizmo item={selected} controls={controls} />}
      {plan && <PlanOverlay doc={doc} selection={selection} />}
      {plan && selectedWall && tool === 'select' && <WallHandles wall={selectedWall} controls={controls} />}
      {plan && tool !== 'select' && <ToolLayer tool={tool} doc={doc} onCalibrate={onCalibrate} />}
      <CameraRig key={`${view}-${tool === 'select'}`} view={view} doc={doc} controls={controls} />
      <Registrar />
      <EffectComposer multisampling={0}>
        {quality === 'high' && !plan && <N8AO halfRes aoRadius={.5} intensity={2.2} distanceFalloff={.5} quality="medium" />}
        <ToneMapping mode={ToneMappingMode.AGX} />
        <SMAA />
      </EffectComposer>
    </>
  );
}

const HINTS = {
  '3d': 'Drag to orbit · Right-drag to pan · Scroll to zoom · Drag furniture to move it · Click a floor to select its room',
  plan: 'Drag to pan · Scroll to zoom · Click a wall to move it or drag its ends · Drag doors and windows along their wall',
  walk: 'Drag to look around · W A S D or arrow keys to walk through doorways · Shift to hurry',
};
const TOOL_HINTS = {
  wall: 'Click to place wall corners · Double-click or Enter to finish · Click the first corner to close · Shift for free angles · Esc to cancel',
  room: 'Drag to draw a room — its walls join any walls they touch',
  door: 'Click a wall to add a door', double: 'Click a wall to add double doors', slider: 'Click a wall to add a sliding door',
  opening: 'Click a wall to add an open passage', window: 'Click a wall to add a window',
  calibrate: 'Click two points on the plan whose real distance you know',
};

export default function Viewport({ onCalibrate }) {
  const view = useEditor(state => state.view);
  const tool = useEditor(state => state.tool);
  const [over, setOver] = useState(false);
  const onDrop = event => {
    const type = event.dataTransfer.getData('application/x-mint-furniture');
    setOver(false);
    if (!type) return;
    event.preventDefault();
    const { api, addItem } = useEditor.getState();
    addItem(type, api.pickFloor?.(event.clientX, event.clientY) || undefined);
  };
  return (
    <div className={`viewport${over ? ' is-drop' : ''} tool-${tool}`} onDragOver={event => { if (event.dataTransfer.types.includes('application/x-mint-furniture')) { event.preventDefault(); setOver(true); } }} onDragLeave={() => setOver(false)} onDrop={onDrop} onContextMenu={event => event.preventDefault()}>
      <Canvas shadows dpr={[1, 2]} gl={{ preserveDrawingBuffer: true, antialias: false }} onCreated={({ gl }) => { gl.toneMapping = THREE.NoToneMapping; }}>
        <Suspense fallback={null}><Scene onCalibrate={onCalibrate} /></Suspense>
      </Canvas>
      <p className="viewport-hint">{tool !== 'select' ? TOOL_HINTS[tool] : HINTS[view]}</p>
    </div>
  );
}
