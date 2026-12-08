import { useEffect, useMemo, useRef } from 'react';
import { useFrame, useLoader } from '@react-three/fiber';
import { Html, Line } from '@react-three/drei';
import * as THREE from 'three';
import { FLOOR_FINISHES, WALL_FINISHES, finishById, loadSet } from './surfaces.js';
import { bounds, cross, dist, pointInPolygon, wallAxes } from '../lib/plan.js';
import { levelHeight, roomHeight } from '../lib/layout.js';

const cache = new Map();
/** One shared, physically tiled material per surface finish (UVs are in metres). */
export function surfaceMaterial(kind, id) {
  const key = `${kind}:${id}`;
  if (cache.has(key)) return cache.get(key);
  const finish = finishById(kind === 'floor' ? FLOOR_FINISHES : WALL_FINISHES, id);
  const material = new THREE.MeshStandardMaterial({ color: finish.color, roughness: finish.roughness, envMapIntensity: .75 });
  loadSet(finish.set).then(set => {
    if (!set) return;
    for (const map of ['map', 'normalMap', 'roughnessMap']) {
      if (map === 'map' && finish.set === 'plaster') continue;
      const texture = set[map].clone(); texture.repeat.set(1 / finish.tile, 1 / finish.tile); texture.needsUpdate = true;
      material[map] = texture;
    }
    material.normalScale.set(.6, .6); material.needsUpdate = true;
  });
  cache.set(key, material);
  return material;
}

const core = new THREE.MeshStandardMaterial({ color: '#ece7dd', roughness: .9 });
const frameMat = new THREE.MeshStandardMaterial({ color: '#f1ece2', roughness: .5 });
const timber = new THREE.MeshStandardMaterial({ color: '#8a6a4c', roughness: .5 });
const glass = new THREE.MeshPhysicalMaterial({ color: '#dfe9e4', roughness: .05, transmission: .92, thickness: .02, transparent: true, opacity: .25, ior: 1.5 });
const metal = new THREE.MeshStandardMaterial({ color: '#2b2b2a', roughness: .4, metalness: .6 });
const ceilingMat = new THREE.MeshStandardMaterial({ color: '#f5f3ee', roughness: .95 });
const glowMat = new THREE.MeshStandardMaterial({ color: '#fff4dc', emissive: '#ffd79a', emissiveIntensity: 1.2 });
const skirting = new THREE.MeshStandardMaterial({ color: '#f3efe6', roughness: .6 });
const selectMat = new THREE.MeshBasicMaterial({ color: '#b5653d', transparent: true, opacity: .35, depthTest: false });
const look = new THREE.Vector3();
/** Walls currently lowered by the cutaway, so wall-hung pieces can hide with them. */
export const cutWalls = new Map();

const toShape = (polygon, flip = -1) => new THREE.Shape(polygon.map(([x, z]) => new THREE.Vector2(x, flip * z)));

/** How far each wall end should run on into the walls it meets, for clean corners. */
function wallExtents(walls) {
  const ends = new Map();
  const key = p => `${Math.round(p[0] * 1000)},${Math.round(p[1] * 1000)}`;
  for (const wall of walls) for (const end of ['a', 'b']) {
    const k = key(wall[end]); if (!ends.has(k)) ends.set(k, []); ends.get(k).push({ wall, end });
  }
  const result = new Map();
  for (const wall of walls) {
    const { dir } = wallAxes(wall), ext = { a: 0, b: 0 };
    for (const end of ['a', 'b']) {
      const others = ends.get(key(wall[end])).filter(entry => entry.wall !== wall);
      if (!others.length || others.some(o => Math.abs(cross(wallAxes(o.wall).dir, dir)) < .05)) continue;
      ext[end] = Math.max(...others.map(o => (o.wall.thickness ?? .16) / 2)) - .002;
    }
    result.set(wall.id, ext);
  }
  return result;
}

function wallShape(start, end, height, holes) {
  const shape = new THREE.Shape();
  shape.moveTo(start, 0); shape.lineTo(end, 0); shape.lineTo(end, height); shape.lineTo(start, height); shape.closePath();
  for (const h of holes) {
    const path = new THREE.Path();
    path.moveTo(h.x0, h.y0); path.lineTo(h.x0, h.y1); path.lineTo(h.x1, h.y1); path.lineTo(h.x1, h.y0); path.closePath();
    shape.holes.push(path);
  }
  return shape;
}

function OpeningModel({ o, length, thickness, selected, onSelect }) {
  const x = o.t * length, w = o.width, h = o.height, s = o.sill || 0, f = .05;
  const handler = onSelect ? event => { event.stopPropagation(); onSelect({ kind: 'opening', id: o.id }, event); } : undefined;
  const leafSide = o.flip ? -1 : 1;
  return (
    <group position={[x, 0, 0]} onPointerDown={handler}>
      {o.kind !== 'opening' && (
        <>
          <mesh position={[0, s + h - f / 2, 0]} material={frameMat} castShadow><boxGeometry args={[w, f, thickness + .02]} /></mesh>
          {[-1, 1].map(side => <mesh key={side} position={[side * (w / 2 - f / 2), s + h / 2, 0]} material={frameMat} castShadow><boxGeometry args={[f, h, thickness + .02]} /></mesh>)}
        </>
      )}
      {o.kind === 'window' && (
        <>
          <mesh position={[0, s + f / 2, .02]} material={frameMat} castShadow><boxGeometry args={[w + .08, f, thickness + .08]} /></mesh>
          <mesh position={[0, s + h / 2, 0]} material={glass}><boxGeometry args={[w - f * 2, h - f * 2, .012]} /></mesh>
          {w > 1.1 && <mesh position={[0, s + h / 2, 0]} material={timber} castShadow><boxGeometry args={[.035, h - f * 2, .05]} /></mesh>}
        </>
      )}
      {o.kind === 'door' && (
        <group position={[0, 0, leafSide * (thickness / 2 - .03)]}>
          <mesh position={[0, (h - f) / 2, 0]} material={timber} castShadow receiveShadow><boxGeometry args={[w - f * 2, h - f, .04]} /></mesh>
          <mesh position={[(o.swing === 'right' ? -1 : 1) * (w / 2 - .14), 1.02, leafSide * .04]} material={metal}><boxGeometry args={[.13, .018, .018]} /></mesh>
        </group>
      )}
      {o.kind === 'double' && [-1, 1].map(side => (
        <mesh key={side} position={[side * (w / 4 - f / 4), (h - f) / 2, leafSide * (thickness / 2 - .03)]} material={timber} castShadow><boxGeometry args={[w / 2 - f - .004, h - f, .04]} /></mesh>
      ))}
      {o.kind === 'slider' && [-1, 1].map(side => (
        <group key={side} position={[side * w / 4 * .96, 0, side * .025]}>
          <mesh position={[0, (h - f) / 2, 0]} material={glass}><boxGeometry args={[w / 2, h - f, .012]} /></mesh>
          {[-1, 1].map(edge => <mesh key={edge} position={[edge * w / 4, (h - f) / 2, 0]} material={metal}><boxGeometry args={[.03, h - f, .04]} /></mesh>)}
        </group>
      ))}
      {selected && <mesh position={[0, s + h / 2, 0]} material={selectMat} renderOrder={5}><boxGeometry args={[w + .04, h + .04, thickness + .06]} /></mesh>}
    </group>
  );
}

function Wall({ wall, ext, doc, finishLeft, finishRight, selected, selection, onSelect, cutMode, homeCentre }) {
  const height = wall.height || levelHeight(doc), thickness = wall.thickness ?? .16;
  const { dir, normal, length } = wallAxes(wall);
  const rotation = Math.atan2(-dir[1], dir[0]);
  const full = useRef(), low = useRef();
  const openings = useMemo(() => doc.openings.filter(o => o.wallId === wall.id), [doc.openings, wall.id]);
  const holes = useMemo(() => openings.map(o => ({ x0: o.t * length - o.width / 2, x1: o.t * length + o.width / 2, y0: o.sill || 0, y1: (o.sill || 0) + o.height })), [openings, length]);
  const start = -ext.a, end = length + ext.b;
  const geometry = useMemo(() => {
    const g = new THREE.ExtrudeGeometry(wallShape(start, end, height, holes), { depth: thickness, bevelEnabled: false });
    g.translate(0, 0, -thickness / 2); return g;
  }, [start, end, height, holes, thickness]);
  const face = useMemo(() => new THREE.ShapeGeometry(wallShape(start, end, height, holes)), [start, end, height, holes]);
  const lowH = Math.min(1.05, height);
  const lowParts = useMemo(() => {
    let parts = [[start, end]];
    for (const h of holes.filter(entry => entry.y0 < .05)) parts = parts.flatMap(([a, b]) => [[a, Math.min(b, h.x0)], [Math.max(a, h.x1), b]]).filter(([a, b]) => b - a > .02);
    return parts;
  }, [holes, start, end]);
  const skirt = useMemo(() => {
    let parts = [[0, length]];
    for (const h of holes.filter(entry => entry.y0 < .05)) parts = parts.flatMap(([a, b]) => [[a, Math.min(b, h.x0)], [Math.max(a, h.x1), b]]).filter(([a, b]) => b - a > .03);
    return parts;
  }, [holes, length]);
  const mid = [(wall.a[0] + wall.b[0]) / 2, (wall.a[1] + wall.b[1]) / 2];

  useFrame(({ camera }) => {
    if (!full.current) return;
    let cut = cutMode === 'low';
    if (cutMode === 'auto' && camera.position.y > 1.9) {
      // Lower the walls that stand between the camera and the spot on the floor it looks at.
      camera.getWorldDirection(look);
      const reach = look.y < -.05 ? camera.position.y / -look.y : 30;
      const focus = [camera.position.x + look.x * reach, camera.position.z + look.z * reach];
      const flat = Math.hypot(look.x, look.z) || 1, toward = [-look.x / flat, -look.z / flat];
      const facing = Math.abs((camera.position.x - mid[0]) * normal[0] + (camera.position.z - mid[1]) * normal[1]);
      const ahead = (mid[0] - focus[0]) * toward[0] + (mid[1] - focus[1]) * toward[1];
      const centre = homeCentre || focus, outside = (mid[0] - centre[0]) * toward[0] + (mid[1] - centre[1]) * toward[1];
      cut = facing > thickness && (ahead > .25 || outside > .25) && Math.abs(normal[0] * toward[0] + normal[1] * toward[1]) > .3;
    }
    cutWalls.set(wall.id, cut);
    full.current.visible = !cut; low.current.visible = cut;
  });

  const select = event => { event.stopPropagation(); onSelect?.({ kind: 'wall', id: wall.id }, event); };
  return (
    <group position={[wall.a[0], 0, wall.a[1]]} rotation={[0, rotation, 0]} onClick={event => event.stopPropagation()}>
      <group ref={full}>
        <mesh geometry={geometry} material={core} castShadow receiveShadow onPointerDown={select} />
        <mesh geometry={face} material={surfaceMaterial('wall', finishLeft)} position={[0, 0, thickness / 2 + .0015]} receiveShadow />
        <mesh geometry={face} material={surfaceMaterial('wall', finishRight)} position={[0, 0, -thickness / 2 - .0015]} rotation={[0, Math.PI, 0]} scale={[-1, 1, 1]} receiveShadow />
        {[1, -1].map(side => skirt.map(([a, b]) => (
          <mesh key={`${side}${a}`} position={[(a + b) / 2, .045, side * (thickness / 2 + .008)]} material={skirting} receiveShadow><boxGeometry args={[b - a, .09, .016]} /></mesh>
        )))}
        {openings.map(o => <OpeningModel key={o.id} o={o} length={length} thickness={thickness} selected={selection?.kind === 'opening' && selection.id === o.id} onSelect={onSelect} />)}
      </group>
      <group ref={low} visible={false}>
        {lowParts.map(([a, b]) => <mesh key={a} position={[(a + b) / 2, lowH / 2, 0]} material={core} receiveShadow onPointerDown={select}><boxGeometry args={[b - a, lowH, thickness]} /></mesh>)}
      </group>
      {selected && <mesh position={[(start + end) / 2, height / 2, 0]} material={selectMat} renderOrder={5}><boxGeometry args={[end - start + .02, height + .02, thickness + .04]} /></mesh>}
    </group>
  );
}

function Floor({ room, selected, onSelect }) {
  const geometry = useMemo(() => new THREE.ShapeGeometry(toShape(room.polygon)), [room.polygon]);
  return (
    <group>
      <mesh geometry={geometry} rotation={[-Math.PI / 2, 0, 0]} position={[0, .001, 0]} material={surfaceMaterial('floor', room.floor)} receiveShadow name="floor"
        onClick={event => { if (event.delta < 5) onSelect?.({ kind: 'room', id: room.id }, event, true); }} />
      {selected && <mesh geometry={geometry} rotation={[-Math.PI / 2, 0, 0]} position={[0, .004, 0]} material={selectMat} renderOrder={4} />}
    </group>
  );
}

/** Inset a rectangular room's outline (cove and tray ceilings need a perimeter band). */
function rectInset(polygon, inset) {
  const b = bounds(polygon), area = (b.maxX - b.minX) * (b.maxZ - b.minZ);
  const actual = Math.abs(polygon.reduce((sum, p, i) => { const q = polygon[(i + 1) % polygon.length]; return sum + p[0] * q[1] - q[0] * p[1]; }, 0) / 2);
  if (Math.abs(area - actual) > .05 || b.maxX - b.minX < inset * 2 + .8 || b.maxZ - b.minZ < inset * 2 + .8) return null;
  return [[b.minX + inset, b.minZ + inset], [b.maxX - inset, b.minZ + inset], [b.maxX - inset, b.maxZ - inset], [b.minX + inset, b.maxZ - inset]];
}

export function downlightSpots(room) {
  const b = bounds(room.polygon), spots = [];
  const nx = Math.max(1, Math.round((b.maxX - b.minX) / 1.4)), nz = Math.max(1, Math.round((b.maxZ - b.minZ) / 1.4));
  for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) {
    const p = [b.minX + (b.maxX - b.minX) * (i + .5) / nx, b.minZ + (b.maxZ - b.minZ) * (j + .5) / nz];
    if (pointInPolygon(p, room.polygon)) spots.push(p);
  }
  return spots;
}

function Ceiling({ room, doc }) {
  const ref = useRef();
  const height = roomHeight(doc, room), type = room.ceiling?.type || 'flat', drop = .22;
  const parts = useMemo(() => {
    if (type === 'none') return null;
    const flat = new THREE.ShapeGeometry(toShape(room.polygon, 1));
    const inner = ['cove', 'tray'].includes(type) ? rectInset(room.polygon, .55) : null;
    let band = null, fascia = [];
    if (inner) {
      const shape = toShape(room.polygon, 1); shape.holes.push(new THREE.Path(inner.map(([x, z]) => new THREE.Vector2(x, z))));
      band = new THREE.ShapeGeometry(shape);
      fascia = inner.map((p, i) => { const q = inner[(i + 1) % 4]; return { p, q, length: dist(p, q), angle: Math.atan2(-(q[1] - p[1]), q[0] - p[0]) }; });
    }
    const beams = [];
    if (type === 'beams') {
      const b = bounds(room.polygon), alongX = b.maxX - b.minX < b.maxZ - b.minZ;
      const span = alongX ? b.maxZ - b.minZ : b.maxX - b.minX, count = Math.floor(span / .9);
      for (let i = 1; i < count; i++) beams.push(alongX ? { x: (b.minX + b.maxX) / 2, z: b.minZ + i * span / count, w: b.maxX - b.minX, rot: 0 } : { x: b.minX + i * span / count, z: (b.minZ + b.maxZ) / 2, w: b.maxZ - b.minZ, rot: Math.PI / 2 });
    }
    return { flat, band, fascia, inner, beams };
  }, [room.polygon, type]);
  const spots = useMemo(() => (room.ceiling?.lights === 'downlights' ? downlightSpots(room) : []), [room]);
  useFrame(({ camera }) => { if (ref.current) ref.current.visible = camera.position.y < height - .05 && camera.position.y > 0; });
  if (!parts) return null;
  const lowered = height - (parts.inner ? drop : 0);
  return (
    <group ref={ref}>
      <mesh geometry={parts.flat} rotation={[Math.PI / 2, 0, 0]} position={[0, height, 0]} material={ceilingMat} />
      {parts.band && <mesh geometry={parts.band} rotation={[Math.PI / 2, 0, 0]} position={[0, height - drop, 0]} material={ceilingMat} />}
      {parts.fascia.map(({ p, q, length, angle }, i) => (
        <group key={i} position={[(p[0] + q[0]) / 2, height - drop / 2, (p[1] + q[1]) / 2]} rotation={[0, angle, 0]}>
          <mesh material={ceilingMat}><boxGeometry args={[length, drop, .02]} /></mesh>
          {type === 'cove' && <mesh position={[0, drop / 2 - .02, -.03]} material={glowMat}><boxGeometry args={[length, .015, .02]} /></mesh>}
        </group>
      ))}
      {parts.beams.map((beam, i) => <mesh key={i} position={[beam.x, height - .12, beam.z]} rotation={[0, beam.rot, 0]} material={timber} castShadow><boxGeometry args={[beam.w, .24, .14]} /></mesh>)}
      {spots.map(([x, z], i) => (
        <mesh key={i} position={[x, (parts.inner && !pointInPolygon([x, z], parts.inner) ? lowered : height) - .004, z]} rotation={[Math.PI / 2, 0, 0]} material={glowMat}><circleGeometry args={[.045, 20]} /></mesh>
      ))}
    </group>
  );
}

function Underlay({ underlay }) {
  const texture = useLoader(THREE.TextureLoader, underlay.src);
  texture.colorSpace = THREE.SRGBColorSpace;
  const height = underlay.width * underlay.aspect;
  return (
    <mesh position={[underlay.x, .006, underlay.z]} rotation={[-Math.PI / 2, 0, -underlay.rotation * Math.PI / 180]} renderOrder={1}>
      <planeGeometry args={[underlay.width, height]} />
      <meshBasicMaterial map={texture} transparent opacity={underlay.opacity} depthWrite={false} toneMapped={false} />
    </mesh>
  );
}

function roomForSide(rooms, wall, side) {
  const { normal } = wallAxes(wall), mid = [(wall.a[0] + wall.b[0]) / 2, (wall.a[1] + wall.b[1]) / 2];
  const probe = [mid[0] + normal[0] * side * ((wall.thickness ?? .16) / 2 + .08), mid[1] + normal[1] * side * ((wall.thickness ?? .16) / 2 + .08)];
  return rooms.find(room => pointInPolygon(probe, room.polygon));
}

/** The whole home: floors, walls with real openings, skirting and ceilings. */
export default function Architecture({ doc, selection, onSelect, cutMode = 'auto', showCeilings = true, plan = false, lighting = 'day' }) {
  const extents = useMemo(() => wallExtents(doc.walls), [doc.walls]);
  useEffect(() => { glowMat.emissiveIntensity = { day: .6, golden: 1.4, evening: 2.6 }[lighting] ?? .6; }, [lighting]);
  const centre = useMemo(() => {
    if (!doc.walls.length) return [0, 0];
    const b = bounds(doc.walls.flatMap(wall => [wall.a, wall.b]));
    return [(b.minX + b.maxX) / 2, (b.minZ + b.maxZ) / 2];
  }, [doc.walls]);
  return (
    <group>
      {doc.underlay?.visible && plan && <Underlay underlay={doc.underlay} />}
      {doc.rooms.map(room => <Floor key={room.id} room={room} selected={selection?.kind === 'room' && selection.id === room.id} onSelect={onSelect} />)}
      {doc.walls.map(wall => {
        const left = wall.finish?.left || roomForSide(doc.rooms, wall, 1)?.walls || 'limewash';
        const right = wall.finish?.right || roomForSide(doc.rooms, wall, -1)?.walls || 'limewash';
        return <Wall key={wall.id} wall={wall} ext={extents.get(wall.id)} doc={doc} finishLeft={left} finishRight={right} selected={selection?.kind === 'wall' && selection.id === wall.id} selection={selection} onSelect={onSelect} cutMode={plan ? 'up' : cutMode} homeCentre={centre} />;
      })}
      {showCeilings && !plan && doc.rooms.map(room => <Ceiling key={room.id} room={room} doc={doc} />)}
    </group>
  );
}

/** Plan graphics: solid poché walls, door swings, glazing lines, room names, areas and wall lengths. */
export function PlanOverlay({ doc, selection, showDimensions = true }) {
  const y = levelHeight(doc) + .03;
  return (
    <group>
      {doc.walls.map(wall => {
        const { dir, normal, length } = wallAxes(wall), t = wall.thickness ?? .16, rotation = Math.atan2(-dir[1], dir[0]);
        const openings = doc.openings.filter(o => o.wallId === wall.id);
        const picked = selection?.kind === 'wall' && selection.id === wall.id;
        const label = [(wall.a[0] + wall.b[0]) / 2 + normal[0] * (t / 2 + .28), (wall.a[1] + wall.b[1]) / 2 + normal[1] * (t / 2 + .28)];
        return (
          <group key={wall.id}>
            <group position={[wall.a[0], y, wall.a[1]]} rotation={[0, rotation, 0]}>
              <mesh position={[length / 2, 0, 0]} rotation={[-Math.PI / 2, 0, 0]}><planeGeometry args={[length + t, t]} /><meshBasicMaterial color={picked ? '#b5653d' : '#1d2420'} /></mesh>
              {openings.map(o => {
                const x = o.t * length, swing = [];
                const s = o.flip ? -1 : 1, hinge = o.swing === 'right' ? 1 : -1;
                if (o.kind === 'door') for (let i = 0; i <= 24; i++) { const a = (i / 24) * Math.PI / 2; swing.push([x + hinge * o.width / 2 - hinge * Math.cos(a) * o.width, .01, s * (t / 2 + Math.sin(a) * o.width)]); }
                const chosen = selection?.kind === 'opening' && selection.id === o.id;
                return (
                  <group key={o.id}>
                    <mesh position={[x, .005, 0]} rotation={[-Math.PI / 2, 0, 0]}><planeGeometry args={[o.width, t + .01]} /><meshBasicMaterial color={chosen ? '#d99a74' : o.kind === 'window' ? '#dfe9e4' : '#f4f1ea'} /></mesh>
                    {o.kind === 'window' && <Line points={[[x - o.width / 2, .012, 0], [x + o.width / 2, .012, 0]]} color="#1d2420" lineWidth={1.2} />}
                    {o.kind === 'slider' && <><Line points={[[x - o.width / 2, .012, .02], [x + .05, .012, .02]]} color="#1d2420" lineWidth={1.2} /><Line points={[[x - .05, .012, -.02], [x + o.width / 2, .012, -.02]]} color="#1d2420" lineWidth={1.2} /></>}
                    {o.kind === 'door' && <><Line points={swing} color="#1d2420" lineWidth={1} dashed dashSize={.06} gapSize={.04} /><Line points={[[x + hinge * o.width / 2, .01, s * t / 2], [x + hinge * o.width / 2, .01, s * (t / 2 + o.width)]]} color="#1d2420" lineWidth={1.4} /></>}
                    {o.kind === 'double' && [-1, 1].map(h => <Line key={h} points={Array.from({ length: 17 }, (_, i) => { const a = (i / 16) * Math.PI / 2, r = o.width / 2; return [x + h * r - h * Math.cos(a) * r, .01, s * (t / 2 + Math.sin(a) * r)]; })} color="#1d2420" lineWidth={1} dashed dashSize={.06} gapSize={.04} />)}
                  </group>
                );
              })}
            </group>
            {showDimensions && length > .6 && <Html position={[label[0], y, label[1]]} center className="plan-len" zIndexRange={[10, 0]}>{length.toFixed(2)}</Html>}
          </group>
        );
      })}
      {doc.rooms.map(room => (
        <Html key={room.id} position={[room.seed[0], y, room.seed[1]]} center className={`plan-room${selection?.kind === 'room' && selection.id === room.id ? ' is-on' : ''}`} zIndexRange={[12, 0]}>
          <b>{room.name}</b><span>{room.area.toFixed(1)} m²</span>
        </Html>
      ))}
    </group>
  );
}
