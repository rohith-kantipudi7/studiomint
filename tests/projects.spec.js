import { test, expect } from '@playwright/test';
import { readFile } from 'node:fs/promises';

test('saved projects retain complete assets across reload and provide lightweight dashboard summaries', async ({ page }) => {
  await page.goto('/');
  const saved = await page.evaluate(async () => {
    const storage = await import('/src/projects.js');
    const scene = { format: 'studio-mint-scene', version: 2, room: { width: 7.2, depth: 5.5, height: 3 }, objects: [{ id: 'chair-1', type: 'chair', x: 2.4, z: -.6, rotation: 45 }], assets: { model: { embedded: 'A saved model asset' }, floorPlan: 'data:image/png;base64,retained-asset' } };
    const project = await storage.saveProject({ name: 'My courtyard study', scene, meta: { palette: 'sage', units: 'm' } });
    const summary = (await storage.listProjects()).find(item => item.id === project.id);
    return { id: project.id, summary };
  });
  expect(saved.summary.name).toBe('My courtyard study');
  expect(saved.summary).not.toHaveProperty('scene');
  await page.reload();
  const restored = await page.evaluate(async id => (await import('/src/projects.js')).getProject(id), saved.id);
  expect(restored.scene.room.width).toBe(7.2);
  expect(restored.scene.objects[0].rotation).toBe(45);
  expect(restored.scene.assets.floorPlan).toContain('retained-asset');
  expect(restored.meta.units).toBe('m');
});

test('duplicating, editing, and deleting a saved project leave the source intact', async ({ page }) => {
  await page.goto('/');
  const result = await page.evaluate(async () => {
    const storage = await import('/src/projects.js');
    const source = await storage.saveProject({ name: 'Original', scene: { version: 2, objects: [{ id: 'a', x: 0 }] } });
    const copy = await storage.duplicateProject(source.id);
    copy.scene.objects[0].x = 2;
    await storage.saveProject({ ...copy, name: 'Changed copy' });
    const sourceAfter = await storage.getProject(source.id);
    const copyAfter = await storage.getProject(copy.id);
    await storage.deleteProject(copy.id);
    const summaries = await storage.listProjects();
    let deletedError;
    try { await storage.getProject(copy.id); } catch (error) { deletedError = error.message; }
    return { sourceAfter, copyAfter, sourceExists: summaries.some(item => item.id === source.id), copyExists: summaries.some(item => item.id === copy.id), deletedError };
  });
  expect(result.sourceAfter.scene.objects[0].x).toBe(0);
  expect(result.copyAfter.scene.objects[0].x).toBe(2);
  expect(result.copyAfter.id).not.toBe(result.sourceAfter.id);
  expect(result.sourceExists).toBe(true);
  expect(result.copyExists).toBe(false);
  expect(result.deletedError).toContain('no longer');
});

test('project files round-trip as valid self-contained JSON and reject unrelated or damaged files', async ({ page }) => {
  await page.goto('/');
  const downloadEvent = page.waitForEvent('download');
  await page.evaluate(async () => {
    const storage = await import('/src/projects.js');
    storage.downloadProject({ name: 'A small room', scene: { version: 2, room: { width: 5 }, embedded: 'data:image/png;base64,saved' }, meta: { units: 'ft' } });
  });
  const download = await downloadEvent;
  expect(download.suggestedFilename()).toBe('a-small-room.mint.json');
  const text = await readFile(await download.path(), 'utf8');
  const result = await page.evaluate(async text => {
    const storage = await import('/src/projects.js');
    const project = await storage.parseProject(new File([text], 'a-small-room.mint.json'));
    const errors = [];
    for (const invalid of ['not JSON', '{"version":2}', '{"format":"studio-mint-project","version":999,"scene":{}}']) {
      try { await storage.parseProject(new File([invalid], 'invalid.json')); } catch (error) { errors.push(error.message); }
    }
    return { project, errors };
  }, text);
  expect(result.project.scene.embedded).toContain('saved');
  expect(result.project.meta.units).toBe('ft');
  expect(result.errors).toHaveLength(3);
});

test('furniture schedule counts project objects and exports clear planning allowances', async ({ page }) => {
  await page.goto('/');
  const downloadEvent = page.waitForEvent('download');
  const inventory = await page.evaluate(async () => {
    const catalog = await import('/src/catalog.js');
    const objects = [{ type: 'chair', visible: true }, { type: 'chair', visible: false }, { type: 'bed', width: 2.013, depth: 2.209, height: 1.007 }, { type: 'model' }];
    const inventory = catalog.getInventory(objects);
    catalog.downloadInventory(objects, '=A1');
    return inventory;
  });
  expect(inventory.find(item => item.type === 'chair').quantity).toBe(2);
  expect(inventory.find(item => item.type === 'bed').quantity).toBe(1);
  expect(inventory.find(item => item.type === 'bed').width).toBe(2.013);
  const download = await downloadEvent;
  const csv = await readFile(await download.path(), 'utf8');
  expect(csv).toContain('planning allowances');
  expect(csv).toContain("'=A1");
  expect(csv).toContain('Arc lounge chair');
  expect(csv).toContain('INR');
  expect(csv).toContain('2.013');
});
