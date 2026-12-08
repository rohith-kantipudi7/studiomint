import { test, expect } from '@playwright/test';
import { parseDxf, createDxf, createSvgPlan, executeCadCommand, importDxf } from '../src/cad.js';

function dxf(entities, units = 6, blocks = '') {
  return `0\nSECTION\n2\nHEADER\n9\n$INSUNITS\n70\n${units}\n0\nENDSEC\n${blocks ? `0\nSECTION\n2\nBLOCKS\n${blocks}\n0\nENDSEC\n` : ''}0\nSECTION\n2\nENTITIES\n${entities}\n0\nENDSEC\n0\nEOF\n`;
}

const rectangle = '0\nLWPOLYLINE\n8\nA-WALL\n90\n4\n70\n1\n10\n0\n20\n0\n10\n5\n20\n0\n10\n5\n20\n4\n10\n0\n20\n4';
const walls = [
  { id: 'north', x1: -2.5, z1: -2, x2: 2.5, z2: -2, length: 5, height: 3, thickness: .15 },
  { id: 'east', x1: 2.5, z1: -2, x2: 2.5, z2: 2, length: 4, height: 3, thickness: .15 },
  { id: 'south', x1: 2.5, z1: 2, x2: -2.5, z2: 2, length: 5, height: 3, thickness: .15 },
  { id: 'west', x1: -2.5, z1: 2, x2: -2.5, z2: -2, length: 4, height: 3, thickness: .15 },
];
const scene = { getWalls: () => walls, getOpenings: () => [{ id: 'door', type: 'door', wallId: 'south', offset: 1, width: .9, height: 2.1 }, { id: 'window', type: 'window', wallId: 'north', offset: 1.5, width: 1.8, height: 1.2, sill: .9 }], getObjects: () => [{ id: 'desk', name: 'Oak desk', type: 'desk', x: 1, z: 1, width: 1.8, depth: .8, height: .75 }], getRoomDimensions: () => ({ width: 5, depth: 4, height: 3 }) };

test('ASCII DXF retains precise closed room dimensions and wall-layer selection', () => {
  const drawing = parseDxf(dxf(rectangle));
  expect(drawing.walls).toHaveLength(4);
  expect(drawing.units).toBe('m');
  expect(drawing.bounds.width).toBe(5);
  expect(drawing.bounds.depth).toBe(4);
  expect(drawing.selectedLayers).toEqual(['A-WALL']);
  expect(drawing.warnings).toHaveLength(0);
});

test('millimetre CAD blocks preserve rotation, insertion coordinates, and drawing scale', () => {
  const block = '0\nBLOCK\n2\nWALL-SEGMENT\n10\n0\n20\n0\n0\nLINE\n8\n0\n10\n0\n20\n0\n11\n4000\n21\n0\n0\nENDBLK';
  const entity = '0\nINSERT\n8\nA-WALL\n2\nWALL-SEGMENT\n10\n10000\n20\n20000\n50\n90';
  const drawing = parseDxf(dxf(entity, 4, block));
  expect(drawing.walls).toHaveLength(1);
  expect(drawing.walls[0].x1).toBeCloseTo(10);
  expect(drawing.walls[0].z1).toBeCloseTo(-20);
  expect(drawing.walls[0].x2).toBeCloseTo(10);
  expect(drawing.walls[0].z2).toBeCloseTo(-24);
  expect(drawing.bounds.depth).toBeCloseTo(4);
});

test('bulged polylines reconstruct curved wall centerlines in correct units', () => {
  const curved = '0\nLWPOLYLINE\n8\nA-WALL\n90\n2\n70\n0\n10\n0\n20\n0\n42\n1\n10\n4\n20\n0';
  const drawing = parseDxf(dxf(curved));
  expect(drawing.walls.length).toBeGreaterThan(8);
  expect(drawing.bounds.width).toBeCloseTo(4);
  expect(drawing.bounds.depth).toBeCloseTo(2, 1);
});

test('exported DXF round-trips exact architecture and separates doors, windows, and furniture', () => {
  const exported = createDxf(scene, { units: 'mm', name: 'My precise home' });
  const restored = parseDxf(exported);
  expect(restored.walls).toHaveLength(4);
  expect(restored.bounds.width).toBeCloseTo(5);
  expect(restored.bounds.depth).toBeCloseTo(4);
  expect(restored.units).toBe('mm');
  expect(restored.selectedLayers).toEqual(['A-WALL-CENTER']);
  expect(restored.layers).toContain('A-DOOR');
  expect(restored.layers).toContain('A-WINDOW');
  expect(restored.layers).toContain('A-FURNITURE');
});

test('scaled SVG plans contain real openings, dimensions, print scale, and safely escaped titles', () => {
  const svg = createSvgPlan(scene, { name: 'Mint <north> & friends', scale: 50 });
  expect(svg).toContain('Mint &lt;north&gt; &amp; friends');
  expect(svg).toContain('1:50');
  expect(svg).toContain('5.000 m');
  expect(svg).toContain('class="door"');
  expect(svg).toContain('class="glass"');
  expect(svg).toMatch(/width="[\d.]+mm"/);
});

test('numeric CAD commands convert display units and preserve independent exact dimensions', async () => {
  const calls = [];
  const commandScene = { ...scene, getStats: () => ({ selectedId: 'desk' }), addWall: options => { calls.push(options); return { id: 'wall-1' }; }, setObjectDimensions: (id, options) => calls.push({ id, ...options }), setTransform: options => calls.push(options) };
  await executeCadCommand('WALL 0,0 4500,0', commandScene, { units: 'mm' });
  expect(calls[0].x2).toBe(4.5);
  await executeCadCommand('DIM 1800,800,750', commandScene, { units: 'mm' });
  expect(calls[1]).toEqual({ id: 'desk', width: 1.8, depth: .8, height: .75 });
  await executeCadCommand('MOVE 4,3', commandScene, { units: 'ft' });
  expect(calls[2].x).toBeCloseTo(1.2192);
  expect(calls[2].z).toBeCloseTo(.9144);
  await expect(executeCadCommand('DIM -1,2,3', commandScene)).rejects.toThrow('Width');
});

test('invalid drawings fail before modifying a workspace and oversized plans explain unit correction', async () => {
  expect(() => parseDxf('hello')).toThrow('ASCII DXF');
  expect(() => parseDxf('AutoCAD Binary DXF\r\n')).toThrow('binary DXF');
  const enormous = dxf('0\nLINE\n8\nA-WALL\n10\n0\n20\n0\n11\n4500\n21\n0');
  let mutated = false;
  await expect(importDxf({ size: enormous.length, text: async () => enormous }, { addWall: () => { mutated = true; } })).rejects.toThrow('import units');
  expect(mutated).toBe(false);
});
