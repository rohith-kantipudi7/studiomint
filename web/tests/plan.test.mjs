import assert from 'node:assert/strict';
import test from 'node:test';
import { detectFaces, moveVertex, normalizeWalls, rectWalls, remapOpenings, snapPoint, syncRooms } from '../src/lib/plan.js';

let n = 0;
const id = prefix => `${prefix}-${n++}`;

test('a partition across a rectangle makes two rooms', () => {
  const walls = normalizeWalls([...rectWalls(0, 0, 6, 4, id), { id: 'p', a: [3, 0], b: [3, 4], thickness: .1 }], id);
  assert.equal(walls.length, 7, 'top and bottom walls split at the T-junctions');
  const faces = detectFaces(walls).sort((a, b) => a.polygon[0][0] - b.polygon[0][0]);
  assert.equal(faces.length, 2);
  faces.forEach(face => assert.ok(Math.abs(face.area - 12) < 1e-6));
});

test('crossing walls split into four rooms', () => {
  const walls = normalizeWalls([...rectWalls(0, 0, 4, 4, id), { id: 'h', a: [0, 2], b: [4, 2] }, { id: 'v', a: [2, 0], b: [2, 4] }], id);
  assert.equal(detectFaces(walls).length, 4);
});

test('dangling walls do not create rooms', () => {
  const walls = normalizeWalls([...rectWalls(0, 0, 4, 4, id), { id: 'stub', a: [2, 0], b: [2, 1.5] }], id);
  const faces = detectFaces(walls);
  assert.equal(faces.length, 1);
  assert.ok(Math.abs(faces[0].area - 16) < 1e-6);
});

test('room names survive wall edits', () => {
  const walls = normalizeWalls(rectWalls(0, 0, 4, 4, id), id);
  let doc = { walls, rooms: [] };
  doc.rooms = syncRooms(doc, id);
  doc.rooms[0] = { ...doc.rooms[0], name: 'Study' };
  const moved = moveVertex(moveVertex(walls, [4, 0], [5, 0]), [4, 4], [5, 4]);
  const rooms = syncRooms({ walls: moved, rooms: doc.rooms }, id);
  assert.equal(rooms[0].name, 'Study');
  assert.ok(Math.abs(rooms[0].area - 20) < 1e-6);
});

test('openings follow a split wall', () => {
  const before = rectWalls(0, 0, 6, 4, id);
  const bottom = before[0];
  const openings = [{ id: 'd', wallId: bottom.id, t: .75, width: .9 }];
  const after = normalizeWalls([...before, { id: 'p', a: [3, 0], b: [3, 4] }], id);
  const [moved] = remapOpenings(openings, before, after);
  assert.notEqual(moved.wallId, undefined);
  const host = after.find(wall => wall.id === moved.wallId);
  assert.ok(Math.abs(host.a[0] + (host.b[0] - host.a[0]) * moved.t - 4.5) < 1e-6);
});

test('snapping prefers wall ends, then right angles', () => {
  const walls = rectWalls(0, 0, 4, 4, id);
  assert.deepEqual(snapPoint(walls, [4.1, .08]).point, [4, 0]);
  const angled = snapPoint([], [2.03, 1.21], { from: [0, 1.2] });
  assert.equal(angled.kind, 'angle');
  assert.ok(Math.abs(angled.point[1] - 1.2) < 1e-9);
});
