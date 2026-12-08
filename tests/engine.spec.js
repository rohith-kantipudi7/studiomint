import { test, expect } from '@playwright/test';
import { OBJ_CUBE } from './fixtures.js';

async function engine(page) {
  await page.goto('/');
  await page.evaluate(async () => {
    const { createDesignScene } = await import('/src/scene.js');
    const target = document.createElement('div');
    target.style.cssText = 'position:fixed;inset:0;background:#f0eee5;z-index:100000';
    document.body.appendChild(target);
    globalThis.engine = await createDesignScene(target, { interactive: true });
  });
}

test('room planning, individual objects, locking, duplication, and undo retain consistent geometry', async ({ page }) => {
  await engine(page);
  const result = await page.evaluate(async () => {
    const scene = globalThis.engine;
    await scene.setTemplate('empty');
    const emptyCount = scene.getObjects().length;
    scene.setRoomDimensions({ width: 7.2, depth: 5.5, height: 3.1 });
    const desk = scene.addFurniture('desk');
    scene.selectObject(desk.id);
    scene.setTransform({ x: 1.2, z: -.6, rotation: 35, scale: .9 });
    const placed = scene.getObjects().find(object => object.id === desk.id);
    scene.updateObject(desk.id, { name: 'Writing desk', locked: true });
    scene.setTransform({ x: 2.8 });
    const locked = scene.getObjects().find(object => object.id === desk.id);
    scene.updateObject(desk.id, { locked: false });
    const duplicate = scene.duplicateSelected();
    const duplicatedCount = scene.getObjects().length;
    scene.deleteSelected();
    const deletedCount = scene.getObjects().length;
    scene.undo();
    const undoneCount = scene.getObjects().length;
    scene.redo();
    return { emptyCount, room: scene.getRoomDimensions(), placed, locked, duplicate, duplicatedCount, deletedCount, undoneCount, redoneCount: scene.getObjects().length, history: scene.getHistoryState() };
  });
  expect(result.emptyCount).toBe(0);
  expect(result.room).toEqual({ width: 7.2, depth: 5.5, height: 3.1 });
  expect(result.placed.x).toBeCloseTo(1.2);
  expect(result.placed.rotation).toBeCloseTo(35);
  expect(result.locked.x).toBeCloseTo(1.2);
  expect(result.locked.name).toBe('Writing desk');
  expect(result.duplicate.id).not.toBe(result.placed.id);
  expect(result.duplicatedCount).toBe(2);
  expect(result.deletedCount).toBe(1);
  expect(result.undoneCount).toBe(2);
  expect(result.redoneCount).toBe(1);
});

test('room presets contain distinct usable furnishings and finish/environment changes render', async ({ page }) => {
  await engine(page);
  const result = await page.evaluate(async () => {
    const scene = globalThis.engine;
    const presets = {};
    for (const template of ['living', 'bedroom', 'dining', 'office']) {
      await scene.setTemplate(template);
      presets[template] = scene.getObjects().map(object => object.type);
    }
    const before = scene.capture();
    scene.setSurfaceFinish('floor', 'walnut');
    scene.setEnvironment('night');
    scene.setGrid(true);
    scene.setMeasurements(true);
    scene.setView('top');
    const after = scene.capture();
    const saved = await scene.serializeProject();
    const thumbnail = scene.captureFurniture('bed', { width: 320, height: 240 });
    return { presets, changed: before !== after, state: JSON.stringify(saved), thumbnail };
  });
  expect(result.presets.living).toContain('sofa');
  expect(result.presets.bedroom).toContain('bed');
  expect(result.presets.dining).toContain('diningTable');
  expect(result.presets.dining.filter(type => type === 'diningChair').length).toBeGreaterThanOrEqual(4);
  expect(result.presets.office).toContain('desk');
  expect(result.changed).toBe(true);
  expect(result.state).toContain('walnut');
  expect(result.state).toContain('night');
  expect(result.thumbnail).toMatch(/^data:image\/png;base64,/);
});

test('full scenes with imported geometry and floor plan assets restore after a page reload', async ({ page }) => {
  await engine(page);
  const saved = await page.evaluate(async obj => {
    const scene = globalThis.engine;
    await scene.importModel(new File([obj], 'courtyard.obj', { type: 'text/plain' }));
    const drawing = document.createElement('canvas'); drawing.width = 640; drawing.height = 480;
    const ctx = drawing.getContext('2d'); ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, 640, 480); ctx.strokeStyle = '#284f37'; ctx.lineWidth = 10; ctx.strokeRect(50, 50, 540, 380);
    const blob = await new Promise(resolve => drawing.toBlob(resolve));
    const temporaryUrl = URL.createObjectURL(blob);
    await scene.setFloorPlan(temporaryUrl);
    scene.setFloorPlanTransform({ scale: .8, rotation: 15, x: .5, z: -.2 });
    scene.setMode('overlay');
    scene.setRoomDimensions({ width: 9, depth: 7, height: 3.2 });
    scene.addFurniture('plant');
    const serialized = await scene.serializeProject();
    const { saveProject } = await import('/src/projects.js');
    const project = await saveProject({ name: 'Courtyard complete', scene: serialized, meta: { palette: 'sage' } });
    URL.revokeObjectURL(temporaryUrl);
    return { id: project.id, embedsAssets: !JSON.stringify(serialized).includes('blob:http'), count: scene.getObjects().length };
  }, OBJ_CUBE);
  expect(saved.embedsAssets).toBe(true);
  await page.reload();
  await engine(page);
  const restored = await page.evaluate(async id => {
    const { getProject } = await import('/src/projects.js');
    const project = await getProject(id);
    await globalThis.engine.loadProject(project.scene);
    return { stats: globalThis.engine.getStats(), objects: globalThis.engine.getObjects(), room: globalThis.engine.getRoomDimensions(), png: globalThis.engine.capture().slice(0, 30) };
  }, saved.id);
  expect(restored.room.width).toBe(9);
  expect(restored.objects).toHaveLength(saved.count);
  expect(restored.objects.some(item => item.type === 'model')).toBe(true);
  expect(restored.stats.hasFloorPlan).toBe(true);
  expect(restored.png).toMatch(/^data:image\/png;base64,/);
});

test('tracing on a plan creates editable 3D walls that survive undo and save', async ({ page }) => {
  await engine(page);
  await page.evaluate(async () => {
    await globalThis.engine.setTemplate('empty');
    globalThis.engine.setView('top');
    globalThis.engine.setTool('wall');
    globalThis.engine.setSnap(true);
  });
  // Both points are inside the visible room in the top view, away from the orbit controls.
  await page.mouse.click(610, 430);
  await page.mouse.move(850, 430);
  await page.mouse.click(850, 430);
  const result = await page.evaluate(async () => {
    const scene = globalThis.engine;
    const walls = scene.getObjects().filter(item => item.type === 'wall');
    if (!walls.length) return { wallCount: 0 };
    scene.selectObject(walls[0].id);
    scene.updateObject(walls[0].id, { name: 'Kitchen partition' });
    scene.deleteSelected(); scene.undo();
    const saved = await scene.serializeProject();
    await scene.loadProject(saved);
    return { wallCount: walls.length, walls: scene.getObjects().filter(item => item.type === 'wall') };
  });
  expect(result.wallCount).toBe(1);
  expect(result.walls[0].name).toBe('Kitchen partition');
  expect(result.walls[0].height).toBeGreaterThan(2);
});
