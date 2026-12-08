import { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { FLOOR_FINISHES, WALL_FINISHES, finishById, useSurfaceMaterial } from './surfaces.js';
import { WALLS, clampOpening, wallFrame } from '../lib/room.js';

const NORMALS = { north: [0, -1], south: [0, 1], west: [-1, 0], east: [1, 0] };

const frameMaterial = new THREE.MeshStandardMaterial({ color: '#efe9dd', roughness: .55 });
const timberMaterial = new THREE.MeshStandardMaterial({ color: '#8a6a4c', roughness: .5 });
const glassMaterial = new THREE.MeshPhysicalMaterial({ color: '#dfe9e4', roughness: .05, transmission: .92, thickness: .02, transparent: true, opacity: .25, ior: 1.5 });
const brassMaterial = new THREE.MeshStandardMaterial({ color: '#b89a5e', roughness: .3, metalness: .9 });
const skirtingMaterial = new THREE.MeshStandardMaterial({ color: '#f3efe6', roughness: .6 });
const stubMaterial = new THREE.MeshStandardMaterial({ color: '#dcd6ca', roughness: .9 });

function Opening({ opening, thickness, selected, onSelect }) {
  const { kind, offset, width, height, sill } = opening;
  const f = .05;
  const cy = sill + height / 2;
  const handler = onSelect ? event => { event.stopPropagation(); onSelect(opening.id); } : undefined;
  return (
    <group position={[offset, 0, -thickness / 2]} onPointerDown={handler}>
      <mesh position={[0, sill + height - f / 2, 0]} material={frameMaterial} castShadow><boxGeometry args={[width, f, thickness + .02]} /></mesh>
      {kind === 'window' && <mesh position={[0, sill + f / 2, .02]} material={frameMaterial} castShadow><boxGeometry args={[width + .08, f, thickness + .08]} /></mesh>}
      {[-1, 1].map(side => (
        <mesh key={side} position={[side * (width / 2 - f / 2), cy, 0]} material={frameMaterial} castShadow><boxGeometry args={[f, height, thickness + .02]} /></mesh>
      ))}
      {kind === 'window' ? (
        <>
          <mesh position={[0, cy, 0]} material={glassMaterial}><boxGeometry args={[width - f * 2, height - f * 2, .012]} /></mesh>
          <mesh position={[0, cy, 0]} material={timberMaterial} castShadow><boxGeometry args={[.035, height - f * 2, .05]} /></mesh>
          {height > 1.4 && <mesh position={[0, sill + height * .68, 0]} material={timberMaterial} castShadow><boxGeometry args={[width - f * 2, .035, .05]} /></mesh>}
        </>
      ) : (
        <group position={[0, 0, thickness / 2 - .03]}>
          <mesh position={[0, (height - f) / 2, 0]} material={timberMaterial} castShadow receiveShadow><boxGeometry args={[width - f * 2, height - f, .04]} /></mesh>
          <mesh position={[width / 2 - .14, 1.02, .04]} material={brassMaterial}><boxGeometry args={[.13, .018, .018]} /></mesh>
        </group>
      )}
      {selected && <mesh position={[0, cy, 0]}><boxGeometry args={[width + .04, height + .04, thickness + .06]} /><meshBasicMaterial color="#b5653d" wireframe transparent opacity={.9} /></mesh>}
    </group>
  );
}

function Wall({ wall, room, material, openings, selectedId, onSelectOpening, cutaway, decor }) {
  const { width, depth, height } = room, thickness = room.thickness ?? .16;
  const frame = wallFrame(wall, width, depth, thickness);
  const full = useRef(), stub = useRef();
  const geometry = useMemo(() => {
    const shape = new THREE.Shape();
    shape.moveTo(-frame.length / 2, 0); shape.lineTo(frame.length / 2, 0); shape.lineTo(frame.length / 2, height); shape.lineTo(-frame.length / 2, height); shape.closePath();
    for (const o of openings) {
      const hole = new THREE.Path();
      hole.moveTo(o.offset - o.width / 2, o.sill); hole.lineTo(o.offset - o.width / 2, o.sill + o.height); hole.lineTo(o.offset + o.width / 2, o.sill + o.height); hole.lineTo(o.offset + o.width / 2, o.sill); hole.closePath();
      shape.holes.push(hole);
    }
    const result = new THREE.ExtrudeGeometry(shape, { depth: thickness, bevelEnabled: false });
    result.translate(0, 0, -thickness);
    return result;
  }, [frame.length, height, thickness, openings]);
  const skirting = useMemo(() => {
    let segments = [[-frame.inner / 2, frame.inner / 2]];
    for (const o of openings.filter(item => item.kind === 'door')) {
      segments = segments.flatMap(([a, b]) => [[a, Math.min(b, o.offset - o.width / 2)], [Math.max(a, o.offset + o.width / 2), b]]).filter(([a, b]) => b - a > .02);
    }
    return segments;
  }, [frame.inner, openings]);

  useFrame(({ camera }) => {
    if (!full.current) return;
    const [nx, nz] = NORMALS[wall];
    const limit = (nx ? width : depth) / 2 + .02;
    const cut = cutaway === 'all' || (cutaway === 'auto' && camera.position.x * nx + camera.position.z * nz > limit && camera.position.y < 40);
    full.current.visible = !cut;
    stub.current.visible = cut;
  });

  return (
    <group position={frame.position} rotation={[0, frame.rotation, 0]}>
      <group ref={full}>
        <mesh geometry={geometry} material={material} castShadow receiveShadow />
        {openings.map(o => <Opening key={o.id} opening={o} thickness={thickness} selected={o.id === selectedId} onSelect={onSelectOpening} />)}
        {decor}
        {skirting.map(([a, b]) => (
          <mesh key={`${a}`} position={[(a + b) / 2, .045, .008]} material={skirtingMaterial} receiveShadow><boxGeometry args={[b - a, .09, .016]} /></mesh>
        ))}
      </group>
      <mesh ref={stub} position={[0, .06, -thickness / 2]} material={stubMaterial} visible={false} receiveShadow><boxGeometry args={[frame.length, .12, thickness]} /></mesh>
    </group>
  );
}

/** Room shell: textured floor, four extruded walls with real openings, skirting and an automatic dollhouse cutaway. */
export default function Room({ room, surfaces = {}, openings = [], cutaway = 'auto', floorReveal = 1, revealRef, selectedOpening, onSelectOpening, floorProps, wallDecor = {}, children }) {
  const { width, depth } = room, thickness = room.thickness ?? .16;
  const floorFinish = finishById(FLOOR_FINISHES, surfaces.floor);
  const floor = useSurfaceMaterial(floorFinish, width, depth);
  const walls = useSurfaceMaterial(finishById(WALL_FINISHES, surfaces.walls), 1, 1);
  const accent = useSurfaceMaterial(finishById(WALL_FINISHES, surfaces.accent || surfaces.walls), 1, 1);
  const bare = useSurfaceMaterial(finishById(FLOOR_FINISHES, 'concrete'), width, depth);
  useFrame(() => {
    const reveal = revealRef ? revealRef.current : floorReveal;
    if (floor.opacity === reveal) return;
    const blended = reveal < .995;
    if (floor.transparent !== blended) { floor.transparent = blended; floor.depthWrite = !blended; floor.needsUpdate = true; }
    floor.opacity = reveal;
  });
  const byWall = useMemo(() => Object.fromEntries(WALLS.map(wall => [wall, openings.filter(o => o.wall === wall).map(o => clampOpening(o, room))])), [openings, room]);
  return (
    <group>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -.004, 0]} receiveShadow material={bare}>
        <planeGeometry args={[width + thickness * 2, depth + thickness * 2]} />
      </mesh>
      <mesh rotation={[-Math.PI / 2, 0, 0]} receiveShadow material={floor} name="floor" {...floorProps}>
        <planeGeometry args={[width, depth]} />
      </mesh>
      {WALLS.map(wall => (
        <Wall key={wall} wall={wall} room={room} material={surfaces.accentWall === wall ? accent : walls} openings={byWall[wall]} selectedId={selectedOpening} onSelectOpening={onSelectOpening} decor={wallDecor[wall]} cutaway={Array.isArray(cutaway) ? (cutaway.includes(wall) ? 'all' : 'none') : cutaway} />
      ))}
      {children}
    </group>
  );
}
