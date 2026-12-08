import assert from 'node:assert/strict';
import test from 'node:test';
import { ROOM_TEMPLATES } from '../src/lib/catalog.js';
import { createDoc, migrateDoc } from '../src/lib/doc.js';
import { blockers, moveItem, roomFrame } from '../src/lib/layout.js';
import { collisions, extents, overlaps } from '../src/lib/placement.js';
import { pointInPolygon } from '../src/lib/plan.js';

const count = (doc, type) => doc.items.filter(item => item.type === type).length;

for (const template of ROOM_TEMPLATES) {
  test(`${template.id} template is furnished without clashes`, () => {
    const doc = createDoc(template.id);
    assert.ok(doc.rooms.length >= 1);
    for (const item of doc.items) {
      assert.ok(doc.rooms.some(room => pointInPolygon([item.x, item.z], room.polygon)), `${item.type} sits inside a room`);
      assert.deepEqual(blockers(doc, item).map(hit => `${hit.type}:${hit.id}`), [], `${item.type} at ${item.x},${item.z} y${item.y}`);
    }
  });
}

test('the two-bedroom home has five named rooms, each furnished for its use', () => {
  const doc = createDoc('apartment');
  assert.deepEqual(doc.rooms.map(room => room.type).sort(), ['bath', 'bedroom', 'bedroom', 'kitchen', 'living']);
  assert.equal(count(doc, 'bed'), 2);
  assert.ok(count(doc, 'wardrobe') >= 2, 'wardrobes in both bedrooms');
  for (const type of ['sofa', 'kitchenBase', 'vanity', 'wc', 'shower', 'diningTable']) assert.ok(count(doc, type) >= 1, type);
  assert.ok(doc.openings.length >= 10);
});

test('kitchen wall cabinets sit above the base run and the hood above the hob', () => {
  const doc = createDoc('kitchen');
  const base = doc.items.find(item => item.type === 'kitchenBase');
  const upper = doc.items.find(item => item.type === 'kitchenWall');
  const hood = doc.items.find(item => item.type === 'hood');
  assert.ok(base && hood && upper);
  assert.ok(upper.y >= base.size.height + .4, 'uppers clear the worktop');
  assert.equal(hood.rotation, base.rotation);
});

test('living room keeps the conversational layout', () => {
  const doc = createDoc('living');
  const sofa = doc.items.find(item => item.type === 'sofa'), table = doc.items.find(item => item.type === 'table');
  const gap = Math.hypot(table.x - sofa.x, table.z - sofa.z) - sofa.size.depth / 2 - table.size.depth / 2;
  assert.ok(Math.abs(gap - .45) < .03, `sofa to table clearance ${gap}`);
  const tv = doc.items.find(item => item.type === 'tv'), unit = doc.items.find(item => item.type === 'tvUnit');
  assert.ok(tv.y > unit.size.height, 'the screen hangs above its console');
});

test('room frames match the interior faces of their walls', () => {
  const doc = createDoc('bedroom');
  const { doc: local } = roomFrame(doc, doc.rooms[0]);
  assert.ok(Math.abs(local.room.width - (6 - .16)) < 1e-6);
  assert.equal(local.openings.length, 2);
});

test('wall pieces dragged near any wall snap flat against it', () => {
  const doc = createDoc('empty');
  const wardrobe = { id: 'w', type: 'wardrobe', x: 0, z: 0, y: 0, rotation: 0, size: { width: 2, depth: .6, height: 2.4 } };
  const moved = moveItem({ ...doc, items: [] }, wardrobe, 1, doc.level.height ? -6.5 / 2 + .5 : 0);
  assert.equal(moved.rotation, 0);
  assert.ok(Math.abs(moved.z - (-6.5 / 2 + .08 + .3 + .01)) < .01);
  assert.equal(moved.collides, false);
});

test('pieces pushed through a wall are flagged', () => {
  const doc = createDoc('empty');
  const table = { id: 't', type: 'diningTable', x: 4.2, z: 0, y: 0, rotation: 0, size: { width: 1.95, depth: .94, height: .76 } };
  assert.equal(moveItem({ ...doc, items: [] }, table, 4.2, 0).collides, true);
});

test('vertical separation lets wall cabinets hang above base units', () => {
  const base = { id: 'a', type: 'kitchenBase', x: 0, z: 0, y: 0, rotation: 0, size: { width: 2.4, depth: .6, height: .9 } };
  const upper = { id: 'b', type: 'kitchenWall', x: 0, z: -.12, y: 1.45, rotation: 0, size: { width: 2.4, depth: .35, height: .7 } };
  assert.deepEqual(collisions({ room: { width: 9, depth: 9 }, openings: [], items: [base] }, upper), []);
  assert.ok(overlaps(base, upper));
});

test('SAT overlap respects rotation', () => {
  const a = { x: 0, z: 0, rotation: 0, size: { width: 2, depth: .4 } };
  assert.ok(overlaps(a, { ...a, x: 1.5 }));
  assert.ok(!overlaps(a, { ...a, z: 1 }));
  assert.ok(overlaps(a, { ...a, z: .8, rotation: 90 }));
});

test('public hero study is collision-free', async () => {
  const { HERO_ROOM, HERO_OPENINGS, HERO_ITEMS } = await import('../src/site/heroLayout.js');
  const doc = { room: HERO_ROOM, openings: HERO_OPENINGS, items: HERO_ITEMS };
  for (const item of HERO_ITEMS) {
    const [hx, hz] = extents(item);
    assert.ok(Math.abs(item.x) + hx <= HERO_ROOM.width / 2 + 1e-6 && Math.abs(item.z) + hz <= HERO_ROOM.depth / 2 + 1e-6, `${item.id} inside`);
    assert.deepEqual(collisions(doc, item).map(hit => hit.id), [], `${item.id} collides`);
  }
});

test('single-room v3 projects become a walled home', () => {
  const doc = migrateDoc({ name: 'Old room', scene: { version: 3, room: { width: 6, depth: 5, height: 3 }, surfaces: { floor: 'walnut', walls: 'sage', accentWall: 'north', accent: 'clay' }, openings: [{ id: 'o', kind: 'door', wall: 'east', offset: 1, width: .9, height: 2.1 }], items: [{ id: 'i', type: 'sofa', x: 0, z: -1.9, rotation: 0, size: { width: 2.78, depth: 1.03, height: 1.06 }, fabric: 'sage' }] } });
  assert.equal(doc.version, 4);
  assert.equal(doc.walls.length, 4);
  assert.equal(doc.rooms.length, 1);
  assert.equal(doc.rooms[0].floor, 'walnut');
  assert.equal(doc.openings[0].t, .5 + 1 / 5);
  assert.equal(doc.items[0].finish.fabric, 'sage');
});

test('legacy v2 projects migrate', () => {
  const doc = migrateDoc({ name: 'Old', scene: { room: { width: 6, depth: 5, height: 3 }, objects: [{ type: 'sofa', x: 1, z: -1, rotation: 90, scale: 1, axisScale: { x: 1, y: 1, z: 1 } }, { type: 'model' }] } });
  assert.equal(doc.version, 4);
  assert.equal(doc.items.length, 1);
  assert.equal(doc.items[0].rotation, 90);
});
