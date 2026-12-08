import { useMemo } from 'react';
import * as THREE from 'three';

const walnut = new THREE.MeshStandardMaterial({ color: '#6f5039', roughness: .48 });
const brass = new THREE.MeshStandardMaterial({ color: '#b89a5e', roughness: .28, metalness: .9 });
const paper = new THREE.MeshStandardMaterial({ color: '#f3ead8', roughness: .9, emissive: '#ffcf8f', emissiveIntensity: .0, side: THREE.DoubleSide });

/** Vertical timber slats on the inner face of a wall (local x along the wall). */
export function SlatWall({ from, to, height, position, rotation = 0, pitch = .1 }) {
  const count = Math.floor((to - from) / pitch) + 1;
  const geometry = useMemo(() => new THREE.BoxGeometry(.038, height, .032), [height]);
  return (
    <group position={position} rotation={[0, rotation, 0]}>
      <instancedMesh args={[geometry, walnut, count]} castShadow receiveShadow ref={mesh => {
        if (!mesh) return;
        const m = new THREE.Matrix4();
        for (let i = 0; i < count; i++) mesh.setMatrixAt(i, m.makeTranslation(from + i * pitch, height / 2, .016));
        mesh.instanceMatrix.needsUpdate = true;
      }} />
    </group>
  );
}

function artTexture() {
  const canvas = document.createElement('canvas'); canvas.width = 512; canvas.height = 680;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#efe8da'; ctx.fillRect(0, 0, 512, 680);
  ctx.fillStyle = '#b5653d'; ctx.beginPath(); ctx.arc(300, 250, 130, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#63785a'; ctx.fillRect(70, 330, 250, 260);
  ctx.fillStyle = '#17271f'; ctx.fillRect(330, 470, 110, 8);
  ctx.strokeStyle = '#b89a5e'; ctx.lineWidth = 4; ctx.beginPath(); ctx.arc(190, 420, 190, Math.PI * 1.1, Math.PI * 1.75); ctx.stroke();
  const texture = new THREE.CanvasTexture(canvas); texture.colorSpace = THREE.SRGBColorSpace; return texture;
}

export function Artwork({ position, rotation = 0, width = .9, height = 1.2 }) {
  const material = useMemo(() => new THREE.MeshStandardMaterial({ map: artTexture(), roughness: .85 }), []);
  return (
    <group position={position} rotation={[0, rotation, 0]}>
      <mesh castShadow><boxGeometry args={[width + .06, height + .06, .04]} /><meshStandardMaterial color="#2b2420" roughness={.5} /></mesh>
      <mesh position={[0, 0, .021]} material={material}><planeGeometry args={[width - .04, height - .04]} /></mesh>
    </group>
  );
}

export function Curtains({ position, rotation = 0, span, height }) {
  const geometry = useMemo(() => {
    const result = new THREE.PlaneGeometry(.75, height, 48, 1), p = result.attributes.position;
    for (let i = 0; i < p.count; i++) p.setZ(i, Math.sin(p.getX(i) * 34) * .035);
    result.computeVertexNormals(); return result;
  }, [height]);
  const material = useMemo(() => new THREE.MeshPhysicalMaterial({ color: '#f6f1e6', roughness: .95, transmission: .35, transparent: true, opacity: .82, side: THREE.DoubleSide, sheen: .6 }), []);
  return (
    <group position={position} rotation={[0, rotation, 0]}>
      <mesh position={[0, height + .06, .02]} rotation={[0, 0, Math.PI / 2]} material={brass}><cylinderGeometry args={[.012, .012, span + 1.6, 16]} /></mesh>
      {[-1, 1].map(side => <mesh key={side} geometry={geometry} material={material} position={[side * (span / 2 + .3), height / 2 + .04, .05]} castShadow />)}
    </group>
  );
}

/** Paper lantern pendant; `glowRef` receives the shade material so evening can warm it. */
export function Pendant({ position, drop = .8, glowRef }) {
  const shade = useMemo(() => paper.clone(), []);
  if (glowRef) glowRef.current = shade;
  return (
    <group position={position}>
      <mesh position={[0, drop / 2, 0]} material={brass}><cylinderGeometry args={[.004, .004, drop, 8]} /></mesh>
      <mesh material={shade} scale={[1, .82, 1]} castShadow><sphereGeometry args={[.24, 40, 24]} /></mesh>
      {Array.from({ length: 7 }, (_, i) => {
        const h = (i - 3) * .055, r = .24 * Math.sqrt(Math.max(0, 1 - (h / .82 / .24) ** 2)) * 1.01;
        return <mesh key={i} position={[0, h, 0]} rotation={[Math.PI / 2, 0, 0]} material={brass}><torusGeometry args={[r, .0016, 6, 48]} /></mesh>;
      })}
    </group>
  );
}
