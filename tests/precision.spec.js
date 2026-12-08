import { test, expect } from '@playwright/test';
import { readFile } from 'node:fs/promises';

test.describe('precision architecture and rendering', () => {
  test.setTimeout(120_000);

  async function openStudio(page) {
    await page.goto('/');
    await page.locator('.header-cta').click();
    const editor = page.getByRole('dialog', { name: 'Studio Mint 3D design studio' });
    await expect(editor).toHaveAttribute('data-ready', 'true', { timeout: 45_000 });
    await expect(editor.locator('[data-canvas] canvas')).toBeVisible();
    return editor;
  }

  async function startEngine(page) {
    await page.goto('/');
    await page.evaluate(() => {
      globalThis.precisionReady = false;
      globalThis.precisionError = '';
      import('/src/scene.js').then(async ({ createDesignScene }) => {
        const target = document.createElement('div');
        target.style.cssText = 'position:fixed;left:0;top:0;width:960px;height:640px;z-index:100000;background:#eee';
        document.body.appendChild(target);
        globalThis.precisionEngine = await createDesignScene(target, { interactive: true, view: 'interior' });
        globalThis.precisionEngine.setQuality('draft');
        globalThis.precisionEngine.setRenderMode('design');
        globalThis.precisionReady = true;
      }).catch(error => { globalThis.precisionError = error.stack || error.message; });
    });
    await expect.poll(() => page.evaluate(() => globalThis.precisionError || globalThis.precisionReady), { timeout: 45_000 }).toBe(true);
  }

  async function exportFile(page, editor, type) {
    await editor.locator('[data-export-menu]').click();
    const pending = page.waitForEvent('download');
    await editor.locator(`[data-export-options] [data-export="${type}"]`).click();
    return pending;
  }

  async function projectFile(page, editor) {
    const download = await exportFile(page, editor, 'project');
    return JSON.parse(await readFile(await download.path(), 'utf8'));
  }

  test('2D CAD commands and millimetre opening controls create exact portable architecture', async ({ page }) => {
    const editor = await openStudio(page);
    await expect(editor.locator('.ed-modebar [data-workspace-mode="3d"]')).toHaveAttribute('aria-pressed', 'true');
    await expect(editor.locator('[data-view-label]')).toHaveText('Interior view');
    await editor.locator('.ed-modebar [data-workspace-mode="2d"]').click();
    await editor.locator('[data-cad-command]').fill('WALL 0,0 4.125,0');
    await editor.locator('[data-cad-command]').press('Enter');
    await expect(editor.locator('[data-command-result]')).toContainText('4.125 m');
    await editor.getByRole('tab', { name: 'Architecture', exact: true }).click();
    await expect(editor.locator('[data-wall-edit-length]')).toHaveValue('4.125');
    const wallId = await editor.locator('[data-wall-select]').inputValue();

    await editor.getByRole('tab', { name: 'Room', exact: true }).click();
    await editor.locator('[data-units="mm"]').click();
    await editor.getByRole('tab', { name: 'Architecture', exact: true }).click();
    await expect(editor.locator('[data-wall-edit-length]')).toHaveValue('4125');
    await editor.locator('[data-opening-type]').selectOption('door');
    for (const [key, value] of Object.entries({ width: '900', height: '2100', offset: '350', sill: '0', angle: '75' })) {
      await editor.locator(`[data-opening-${key}]`).fill(value);
    }
    await editor.locator('[data-opening-hinge]').selectOption('right');
    await editor.locator('[data-apply-opening]').click();
    await expect(editor.locator('[data-opening-list] [data-opening-edit]')).toHaveCount(1);
    await editor.locator('[data-opening-type]').selectOption('window');
    for (const [key, value] of Object.entries({ width: '1200', height: '1100', offset: '2100', sill: '900', angle: '0' })) {
      await editor.locator(`[data-opening-${key}]`).fill(value);
    }
    await editor.locator('[data-apply-opening]').click();
    await expect(editor.locator('[data-opening-list] [data-opening-edit]')).toHaveCount(2);

    const project = await projectFile(page, editor);
    const wall = project.scene.objects.find(object => object.id === wallId);
    expect(wall.type).toBe('wall');
    expect(wall.params.length).toBeCloseTo(4.125, 3);
    expect(project.meta.units).toBe('mm');
    expect(project.scene.camera.projection).toBe('2d');
    const openings = project.scene.architecture.openings.filter(opening => opening.wallId === wallId);
    expect(openings.find(opening => opening.type === 'door')).toMatchObject({ width: .9, height: 2.1, offset: .35, sill: 0, hinge: 'right', angle: 75 });
    expect(openings.find(opening => opening.type === 'window')).toMatchObject({ width: 1.2, height: 1.1, offset: 2.1, sill: .9 });
  });

  test('independent local dimensions, elevation, architecture, camera and render state survive storage and legacy loading', async ({ page }) => {
    await startEngine(page);
    const saved = await page.evaluate(async () => {
      const engine = globalThis.precisionEngine;
      engine.setTemplate('empty');
      const desk = engine.addFurniture('desk');
      engine.selectObject(desk.id);
      engine.setObjectDimensions(desk.id, { width: 1.801, depth: .703, height: .751 });
      engine.setObjectElevation(desk.id, .321);
      engine.setTransform({ x: 1.234, z: -.567, rotation: 0 });
      const beforeRotation = engine.getObjects().find(object => object.id === desk.id);
      engine.setTransform({ rotation: 37.5 });
      const rotated = engine.getObjects().find(object => object.id === desk.id);
      const wall = engine.addWall({ x1: -2, z1: -1, x2: 2, z2: -1, height: 2.9, thickness: .151 });
      const opening = engine.addOpening('window', { wallId: wall.id, width: 1.503, height: 1.201, offset: 1.2, sill: .913 });
      engine.setView('interior');
      engine.setCameraSettings({ fov: 57, eyeHeight: 1.725 });
      engine.moveCamera({ forward: 1 }, .15);
      const bookmark = engine.saveCameraBookmark('Material view');
      engine.setRenderMode('clay'); engine.setExposure(1.15); engine.setSnapStep(.01); engine.setOrtho(true);
      const camera = engine.getCameraState();
      const document = JSON.parse(JSON.stringify(await engine.serializeProject()));
      const { saveProject } = await import('/src/projects.js');
      const project = await saveProject({ name: 'Millimetre study', scene: document, meta: { units: 'mm' } });
      return { id: project.id, deskId: desk.id, wallId: wall.id, openingId: opening.id, bookmarkId: bookmark.id, beforeRotation, rotated, camera };
    });
    for (const [key, value] of Object.entries({ width: 1.801, depth: .703, height: .751 })) {
      expect(saved.beforeRotation[key]).toBeCloseTo(value, 3);
      expect(saved.rotated[key]).toBeCloseTo(value, 3);
    }
    expect(saved.rotated.elevation).toBeCloseTo(.321, 3);
    expect(saved.rotated.rotation).toBeCloseTo(37.5, 3);

    await startEngine(page);
    const restored = await page.evaluate(async ({ id, deskId }) => {
      const { getProject } = await import('/src/projects.js');
      const project = await getProject(id), engine = globalThis.precisionEngine;
      await engine.loadProject(project.scene);
      const current = { desk: engine.getObjects().find(object => object.id === deskId), walls: engine.getWalls(), openings: engine.getOpenings(), camera: engine.getCameraState(), stats: engine.getStats() };
      // An actual pre-precision v2 document has uniform scale, no elevation,
      // no architectural openings, and only camera position/target vectors.
      const legacy = JSON.parse(JSON.stringify(project.scene));
      delete legacy.architecture; delete legacy.rendering; delete legacy.snapStep; delete legacy.ortho;
      legacy.objects.forEach(object => { delete object.axisScale; delete object.y; });
      legacy.view = 'perspective'; legacy.camera = { position: [8.6, 6.7, 10.1], target: [0, 1.1, 0] };
      await engine.loadProject(legacy);
      return { current, legacy: { count: engine.getObjects().length, desk: engine.getObjects().find(object => object.id === deskId), camera: engine.getCameraState() } };
    }, { id: saved.id, deskId: saved.deskId });
    expect(restored.current.desk).toMatchObject({ x: 1.234, z: -.567, elevation: .321, rotation: 37.5, width: 1.801, depth: .703, height: .751 });
    expect(restored.current.walls.find(wall => wall.id === saved.wallId)).toMatchObject({ length: 4, thickness: .151, height: 2.9 });
    expect(restored.current.openings.find(opening => opening.id === saved.openingId)).toMatchObject({ width: 1.503, height: 1.201, sill: .913, offset: 1.2 });
    saved.camera.position.forEach((value, index) => expect(restored.current.camera.position[index]).toBeCloseTo(value, 6));
    saved.camera.target.forEach((value, index) => expect(restored.current.camera.target[index]).toBeCloseTo(value, 6));
    expect(restored.current.camera).toMatchObject({ fov: 57, eyeHeight: 1.725 });
    expect(restored.current.camera.bookmarks.some(bookmark => bookmark.id === saved.bookmarkId)).toBe(true);
    expect(restored.current.stats.rendering.renderMode || restored.current.stats.rendering.mode).toBe('clay');
    expect(restored.current.stats.rendering.exposure).toBeCloseTo(1.15);
    expect(restored.current.stats).toMatchObject({ snapStep: .01, ortho: true });
    expect(restored.legacy.count).toBe(2);
    expect(restored.legacy.desk).toMatchObject({ x: 1.234, z: -.567, elevation: 0, rotation: 37.5 });
    expect(restored.legacy.camera.projection).toBe('3d');
  });

  test('orthographic plans and walkthrough movement respect solid walls and operable door clearances', async ({ page }) => {
    await startEngine(page);
    const result = await page.evaluate(() => {
      const engine = globalThis.precisionEngine;
      engine.setTemplate('empty'); engine.setRoomDimensions({ width: 8, depth: 6, height: 3 });
      engine.setProjection('2d');
      const plan = engine.getCameraState();
      engine.setView('walkthrough');
      const start = engine.getCameraState(), p = start.position;
      const fx = start.target[0] - p[0], fz = start.target[2] - p[2], norm = Math.hypot(fx, fz);
      // Resolve the public forward/right controls into a world -Z movement.
      const movement = { forward: -fz / norm, right: -fx / norm };
      const wallZ = p[2] - .8;
      const wall = engine.addWall({ x1: p[0] - 1.5, z1: wallZ, x2: p[0] + 1.5, z2: wallZ, height: 3, thickness: .2 });
      for (let i = 0; i < 80; i++) engine.moveCamera(movement, .05);
      const solidStop = engine.getCameraState().position;
      const door = engine.addOpening('door', { wallId: wall.id, width: 1.2, height: 2.2, offset: .9, angle: 90 });
      for (let i = 0; i < 40; i++) engine.moveCamera(movement, .05);
      const passedOpenDoor = engine.getCameraState().position;
      engine.updateOpening(door.id, { angle: 0 });
      const reverse = { forward: -movement.forward, right: -movement.right };
      for (let i = 0; i < 80; i++) engine.moveCamera(reverse, .05);
      return { plan, start: p, wallZ, solidStop, passedOpenDoor, closedStop: engine.getCameraState().position, door: engine.getOpenings(wall.id)[0] };
    });
    expect(result.plan).toMatchObject({ view: 'top', projection: '2d' });
    expect(result.solidStop[1]).toBeCloseTo(1.6, 3);
    expect(result.solidStop[0]).toBeCloseTo(result.start[0], 3);
    expect(result.solidStop[2]).toBeLessThan(result.start[2] - .1);
    expect(result.solidStop[2]).toBeGreaterThan(result.wallZ + .25);
    expect(result.passedOpenDoor[2]).toBeLessThan(result.wallZ - .3);
    expect(result.closedStop[2]).toBeLessThan(result.wallZ - .25);
    expect(result.door.angle).toBe(0);
  });

  test('DXF layer import produces metric walls, CAD/vector exports, and a genuine clay render at 1920 pixels', async ({ page }) => {
    const editor = await openStudio(page);
    const dxf = [0, 'SECTION', 2, 'HEADER', 9, '$INSUNITS', 70, 4, 0, 'ENDSEC', 0, 'SECTION', 2, 'ENTITIES',
      0, 'LINE', 8, 'A-WALL', 10, 0, 20, 0, 11, 4000, 21, 0,
      0, 'LINE', 8, 'A-WALL', 10, 4000, 20, 0, 11, 4000, 21, 3000,
      0, 'LINE', 8, 'A-FURNITURE', 10, 600, 20, 700, 11, 1600, 21, 700,
      0, 'ENDSEC', 0, 'EOF'].join('\r\n') + '\r\n';
    await editor.getByRole('tab', { name: 'Import', exact: true }).click();
    await editor.locator('[data-file-input]').setInputFiles({ name: 'two-walls-mm.dxf', mimeType: 'application/dxf', buffer: Buffer.from(dxf) });
    await expect(editor.locator('[data-dxf-panel]')).toBeVisible();
    await expect(editor.locator('[data-dxf-layers] input[value="A-WALL"]')).toBeChecked();
    await expect(editor.locator('[data-dxf-layers] input[value="A-FURNITURE"]')).not.toBeChecked();
    await editor.locator('[data-import-dxf]').click();
    await expect(editor.locator('[data-notice]')).toContainText('2 precise wall segments');
    const project = await projectFile(page, editor);
    expect(project.scene.objects.filter(object => object.type === 'wall').map(wall => wall.params.length).sort()).toEqual([3, 4]);

    const dxfDownload = await exportFile(page, editor, 'dxf');
    const exportedDxf = await readFile(await dxfDownload.path(), 'utf8');
    const parsed = await page.evaluate(async text => (await import('/src/cad.js')).parseDxf(text, { units: 'auto' }), exportedDxf);
    const lengths = parsed.walls.map(wall => Math.hypot(wall.x2 - wall.x1, wall.z2 - wall.z1));
    expect(lengths.some(value => Math.abs(value - 3) < .001)).toBe(true);
    expect(lengths.some(value => Math.abs(value - 4) < .001)).toBe(true);
    expect(parsed.selectedLayers).toEqual(['A-WALL-CENTER']);
    const svgDownload = await exportFile(page, editor, 'svg');
    const svg = await readFile(await svgDownload.path(), 'utf8');
    const vector = await page.evaluate(text => { const doc = new DOMParser().parseFromString(text, 'image/svg+xml'); return { invalid: !!doc.querySelector('parsererror'), width: doc.documentElement.getAttribute('width'), shapes: doc.querySelectorAll('polygon').length }; }, svg);
    expect(vector.invalid).toBe(false); expect(vector.width).toMatch(/mm$/); expect(vector.shapes).toBeGreaterThan(0);
    expect(svg).toContain('1:50');

    await editor.locator('.ed-modebar [data-workspace-mode="3d"]').click();
    await editor.locator('[data-quality]').selectOption('draft');
    await editor.locator('.ed-modebar [data-workspace-mode="render"]').click();
    const render = editor.locator('[data-render-dialog]');
    await expect(render.locator('[data-render-preview]')).toHaveJSProperty('naturalWidth', 1280, { timeout: 45_000 });
    const realistic = await render.locator('[data-render-preview]').getAttribute('src');
    await render.locator('[data-render-mode]').selectOption('clay');
    await render.locator('[data-refresh-render]').click();
    await expect.poll(() => render.locator('[data-render-preview]').getAttribute('src')).not.toBe(realistic);
    await render.locator('[data-render-resolution]').selectOption('1920x1280');
    const pending = page.waitForEvent('download');
    await render.locator('[data-download-render]').click();
    const image = await readFile(await (await pending).path());
    expect([...image.subarray(0, 8)]).toEqual([137, 80, 78, 71, 13, 10, 26, 10]);
    expect(image.readUInt32BE(16)).toBe(1920); expect(image.readUInt32BE(20)).toBe(1280);
    expect(image.length).toBeGreaterThan(20_000);
  });
});
