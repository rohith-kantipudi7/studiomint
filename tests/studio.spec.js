import { test, expect } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { OBJ_CUBE, floorPlanFile, pdfFloorPlanFile, glbModelFile } from './fixtures.js';

async function openStudio(page) {
  await page.goto('/');
  await page.locator('.header-cta').click();
  const editor = page.getByRole('dialog', { name: 'Studio Mint 3D design studio' });
  await expect(editor).toHaveAttribute('data-ready', 'true', { timeout: 45_000 });
  await expect(editor.locator('[data-scene-loading]')).toBeHidden();
  await expect(editor.locator('[data-scene-error]')).toBeHidden();
  await expect(editor.locator('[data-canvas] canvas')).toBeVisible();
  return editor;
}

async function setRange(locator, value) {
  await locator.evaluate((input, nextValue) => {
    input.value = String(nextValue);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  }, value);
}

const canvasImage = editor => editor.locator('[data-canvas] canvas').evaluate(canvas => canvas.toDataURL('image/png'));

async function downloadExport(page, editor, format) {
  await editor.locator('[data-export-menu]').click();
  const pending = page.waitForEvent('download');
  await editor.locator(`[data-export-options] [data-export="${format}"]`).click();
  return pending;
}

test('architecture website supports discovery, service tabs, concept stories, material moods, and FAQs', async ({ page }) => {
  await page.goto('/');
  await expect(page).toHaveTitle(/Studio Mint/);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(/Thoughtfully designed.*Uniquely yours/s);
  await expect.poll(() => page.locator('.hero-image').evaluate(image => image.naturalWidth)).toBeGreaterThan(0);
  await page.locator('button[data-hero-mode="photo"]').click();
  await page.getByRole('button', { name: 'Next featured space' }).click();
  await expect(page.locator('.hero-caption-label')).toHaveText('THE COURTYARD HOUSE');
  await page.getByRole('button', { name: 'Previous featured space' }).click();
  await expect(page.locator('.hero-caption-label')).toHaveText('THE MINT RESIDENCE');

  await page.getByRole('navigation', { name: 'Main navigation' }).getByRole('link', { name: 'Our work' }).click();
  await expect(page).toHaveURL(/#projects$/);
  await page.locator('[data-filter="architecture"]').click();
  await expect(page.locator('.project-card:visible')).toHaveCount(1);
  await page.locator('[data-filter="interiors"]').click();
  await expect(page.locator('.project-card:visible')).toHaveCount(3);
  await page.locator('[data-filter="all"]').click();
  await page.locator('[data-project="mint"]').click();
  const project = page.locator('#project-dialog');
  await expect(project.getByRole('heading')).toHaveText('The Mint Residence');
  await expect(project).toContainText('2,400 sq. ft.');
  await project.getByRole('tab', { name: 'Materials', exact: true }).click();
  await expect(project.locator('[data-case-panel]')).toContainText('Natural oak');
  await project.getByRole('tab', { name: 'Design notes', exact: true }).click();
  await expect(project.locator('[data-case-panel]')).toContainText('daylight');
  await project.locator('[data-case-thumb="hero"]').click();
  await expect(project.locator('[data-case-image]')).toHaveAttribute('src', '/images/hero.jpg');
  await project.getByRole('button', { name: 'Close project' }).click();

  await page.locator('[data-service="interiors"]').click();
  await expect(page.locator('#service-content')).toContainText('A space that feels like you.');
  await expect(page.locator('#service-content')).toContainText('Lighting & styling direction');
  await setRange(page.getByRole('slider', { name: 'Compare warm minimal and quiet natural design moods' }), 72);
  await expect(page.locator('.mood-comparison')).toHaveAttribute('style', /72%/);
  await page.locator('[data-material-palette="sage"]').click();
  await expect(page.locator('[data-material-palette="sage"]')).toHaveAttribute('aria-selected', 'true');
  await expect(page.locator('[data-material-board]')).toContainText('Sage mineral');
  const faq = page.locator('.faq-list details').filter({ hasText: 'Does a floor plan become a 3D model automatically?' });
  await faq.locator('summary').click();
  await expect(faq).toHaveAttribute('open', '');
  await expect(faq.locator('p')).toContainText('manual');
});

test('room dimensions, catalog search, scene layers, object editing, and undo work through the workspace', async ({ page }) => {
  const editor = await openStudio(page);
  await editor.getByRole('spinbutton', { name: 'Room width', exact: true }).fill('7.4');
  await editor.getByRole('spinbutton', { name: 'Room depth', exact: true }).fill('5.2');
  await editor.getByRole('spinbutton', { name: 'Room height', exact: true }).fill('3.0');
  await editor.getByRole('button', { name: 'Apply dimensions' }).click();
  await expect(editor.locator('[data-room-area]')).toContainText('38.48');

  await editor.getByRole('tab', { name: 'Furnish', exact: true }).click();
  const initialCount = await editor.locator('[data-object-id]').count();
  await editor.getByRole('searchbox', { name: 'Search furniture catalog' }).fill('writing');
  await expect(editor.locator('[data-catalog-grid] [data-add]')).toHaveCount(1);
  await editor.getByRole('button', { name: 'Add Atelier writing desk' }).click();
  await expect(editor.locator('[data-object-id]')).toHaveCount(initialCount + 1);
  await expect(editor.getByRole('textbox', { name: 'Selected object name' })).toBeEnabled();
  await editor.getByRole('textbox', { name: 'Selected object name' }).fill('My reading desk');
  await editor.getByRole('textbox', { name: 'Selected object name' }).press('Tab');
  await expect(editor.getByRole('button', { name: 'Select My reading desk', exact: true })).toBeVisible();
  await setRange(editor.locator('[data-rotation]'), 90);
  await expect(editor.locator('[data-rotation-value]')).toContainText('90');
  await editor.getByRole('spinbutton', { name: 'Selected object horizontal position in meters' }).fill('1.2');
  await editor.getByRole('spinbutton', { name: 'Selected object horizontal position in meters' }).press('Tab');
  await editor.locator('.ed-inspector [data-duplicate]').click();
  await expect(editor.locator('[data-object-id]')).toHaveCount(initialCount + 2);
  await editor.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect(editor.locator('[data-object-id]')).toHaveCount(initialCount + 1);
  await editor.getByRole('button', { name: 'Select My reading desk', exact: true }).click();
  await expect(editor.getByRole('textbox', { name: 'Selected object name' })).toHaveValue('My reading desk');
  await expect(editor.locator('[data-rotation-value]')).toContainText('90');
});

test('saving a named design lists it in My projects and restores its edited furniture after reload', async ({ page }) => {
  let editor = await openStudio(page);
  await editor.getByRole('textbox', { name: 'Project name', exact: true }).fill('My Mint Home');
  await editor.getByRole('tab', { name: 'Furnish', exact: true }).click();
  await editor.getByRole('searchbox', { name: 'Search furniture catalog' }).fill('floor light');
  await editor.getByRole('button', { name: 'Add Paper floor light' }).click();
  await editor.getByRole('textbox', { name: 'Selected object name' }).fill('My reading light');
  await editor.getByRole('textbox', { name: 'Selected object name' }).press('Tab');
  const count = await editor.locator('[data-object-id]').count();
  await editor.locator('[data-save]').click();
  await expect(editor.locator('[data-save-status]')).toHaveText('Saved on this device');
  await editor.getByRole('button', { name: 'My projects' }).click();
  const projects = editor.locator('[data-projects-dialog]');
  await expect(projects).toBeVisible();
  await expect(projects.getByRole('textbox', { name: 'Rename My Mint Home' })).toHaveValue('My Mint Home');
  await projects.getByRole('button', { name: 'Close projects' }).click();
  await page.reload();
  await page.locator('.header-cta').click();
  editor = page.getByRole('dialog', { name: 'Studio Mint 3D design studio' });
  await expect(editor).toHaveAttribute('data-ready', 'true', { timeout: 45_000 });
  await expect(editor.getByRole('textbox', { name: 'Project name', exact: true })).toHaveValue('My Mint Home');
  await expect(editor.locator('[data-object-id]')).toHaveCount(count);
  await expect(editor.getByRole('button', { name: 'Select My reading light', exact: true })).toBeVisible();
  await expect(editor.locator('[data-save-status]')).toHaveText('Saved on this device');
});

test('PNG and PDF floor plans support alignment, opacity, room overlay, and removal', async ({ page }) => {
  const editor = await openStudio(page);
  await editor.getByRole('tab', { name: 'Import', exact: true }).click();
  await editor.locator('[data-file-input]').setInputFiles(await floorPlanFile(page));
  await expect(editor.locator('[data-file-name]')).toHaveText('my-floor-plan.png');
  await expect(editor.locator('[data-plan-thumbnail]')).toHaveJSProperty('naturalWidth', 640);
  await expect(editor.locator('[data-view-label]')).toHaveText('Top view');
  await setRange(editor.locator('[data-plan-opacity]'), 35);
  await expect(editor.locator('[data-opacity-value]')).toHaveText('35%');
  await setRange(editor.locator('[data-plan-scale]'), 125);
  await expect(editor.locator('[data-plan-scale-value]')).toHaveText('125%');
  await setRange(editor.locator('[data-plan-rotation]'), 30);
  await expect(editor.locator('[data-plan-rotation-value]')).toContainText('30');
  await editor.getByRole('spinbutton', { name: 'Floor plan x position' }).fill('0.5');
  await editor.getByRole('spinbutton', { name: 'Floor plan x position' }).press('Tab');
  await editor.getByRole('button', { name: 'Room overlay', exact: true }).click();
  await expect(editor.locator('[data-view-label]')).toHaveText('3D perspective');
  await editor.locator('[data-remove-plan]').click();
  await expect(editor.locator('[data-reference]')).toBeHidden();
  await editor.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect(editor.locator('[data-reference]')).toBeVisible();
  await expect(editor.locator('[data-plan-thumbnail]')).toHaveJSProperty('naturalWidth', 640);
  await editor.getByRole('button', { name: 'Redo', exact: true }).click();
  await expect(editor.locator('[data-reference]')).toBeHidden();
  await expect(editor.locator('[data-notice]')).toHaveText('Floor plan reference removed.');
  await editor.locator('[data-file-input]').setInputFiles(pdfFloorPlanFile());
  await expect(editor.locator('[data-file-name]')).toHaveText('floor-plan.pdf');
  await expect(editor.locator('[data-file-description]')).toContainText('page 1');
  await expect.poll(() => editor.locator('[data-plan-thumbnail]').evaluate(image => image.naturalWidth)).toBeGreaterThan(640);
  await expect(editor.locator('[data-view-label]')).toHaveText('Top view');
});

test('OBJ and GLB models take finishes, export actual PNG images, and remain embedded in portable projects', async ({ page }) => {
  const editor = await openStudio(page);
  await editor.getByRole('textbox', { name: 'Project name', exact: true }).fill('Imported test');
  await editor.getByRole('tab', { name: 'Import', exact: true }).click();
  await editor.locator('[data-file-input]').setInputFiles({ name: 'test.obj', mimeType: 'text/plain', buffer: Buffer.from(OBJ_CUBE) });
  await expect(editor).toHaveAttribute('data-has-model', 'true');
  await expect(editor.locator('[data-room-title]')).toHaveText('test');
  await editor.getByRole('tab', { name: 'Materials', exact: true }).click();
  await expect(editor.getByLabel('Apply finish to')).toHaveValue('model');
  const before = await canvasImage(editor);
  await editor.getByRole('button', { name: 'Apply Smoked walnut finish', exact: true }).click();
  await expect.poll(() => canvasImage(editor)).not.toBe(before);
  const pngDownload = await downloadExport(page, editor, 'png');
  expect(pngDownload.suggestedFilename()).toBe('imported-test.png');
  const png = await readFile(await pngDownload.path());
  expect([...png.subarray(0, 8)]).toEqual([137, 80, 78, 71, 13, 10, 26, 10]);
  expect(png.length).toBeGreaterThan(10_000);
  await editor.getByRole('tab', { name: 'Import', exact: true }).click();
  await editor.locator('[data-file-input]').setInputFiles(glbModelFile());
  await expect(editor.locator('[data-file-name]')).toHaveText('mint-model.glb');
  await expect(editor.locator('[data-room-title]')).toHaveText('mint-model');
  const projectDownload = await downloadExport(page, editor, 'project');
  const project = JSON.parse(await readFile(await projectDownload.path(), 'utf8'));
  expect(project).toMatchObject({ format: 'studio-mint-project', version: 2, name: 'Imported test' });
  expect(project.scene.objects.some(object => object.type === 'model')).toBe(true);
  expect(project.scene.assets.length).toBeGreaterThan(0);
});

test('unsupported files, empty models, and unrelated JSON show actionable errors without losing the workspace', async ({ page }) => {
  const editor = await openStudio(page);
  await editor.getByRole('tab', { name: 'Import', exact: true }).click();
  await editor.locator('[data-file-input]').setInputFiles({ name: 'notes.txt', mimeType: 'text/plain', buffer: Buffer.from('Not a design file') });
  await expect(editor.locator('[data-notice]')).toHaveAttribute('data-type', 'error');
  await expect(editor.locator('[data-notice]')).toContainText('Choose a GLB');
  await editor.locator('[data-file-input]').setInputFiles({ name: 'empty.obj', mimeType: 'text/plain', buffer: Buffer.from('# No geometry in this file') });
  await expect(editor.locator('[data-notice]')).toContainText('no visible geometry');
  await editor.locator('[data-file-input]').setInputFiles({ name: 'unrelated.json', mimeType: 'application/json', buffer: Buffer.from('{"hello":"world"}') });
  await expect(editor.locator('[data-notice]')).toContainText('Studio Mint version 2');
  await expect(editor.locator('[data-file-status]')).toBeHidden();
  await expect(editor.locator('[data-canvas] canvas')).toBeVisible();
});

test('mobile navigation and workspace controls remain usable without horizontal overflow', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  const menu = page.getByRole('button', { name: 'Open navigation' });
  await menu.click();
  await page.locator('.mobile-nav').getByRole('link', { name: 'Our work' }).click();
  await expect(page).toHaveURL(/#projects$/);
  await expect(page.locator('.mobile-nav')).toBeHidden();
  await menu.click();
  await page.locator('.mobile-nav').getByRole('button', { name: 'Enter design studio' }).click();
  const editor = page.getByRole('dialog', { name: 'Studio Mint 3D design studio' });
  await expect(editor).toHaveAttribute('data-ready', 'true', { timeout: 45_000 });
  const canvas = await editor.locator('[data-canvas] canvas').boundingBox();
  expect(canvas.width).toBeLessThanOrEqual(390);
  expect(canvas.height).toBeGreaterThan(250);
  await editor.getByRole('tab', { name: 'Import', exact: true }).click();
  await expect(editor.locator('[data-dropzone]')).toBeVisible();
  await editor.getByRole('tab', { name: 'Architecture', exact: true }).click();
  await expect(editor.locator('[data-create-wall]')).toBeVisible();
  await editor.getByRole('tab', { name: 'Furnish', exact: true }).click();
  await editor.getByRole('searchbox', { name: 'Search furniture catalog' }).fill('writing');
  await expect(editor.getByRole('button', { name: 'Add Atelier writing desk' })).toBeVisible();
  await editor.getByRole('button', { name: 'Toggle design tools' }).click();
  await expect(editor.locator('[data-tools-toggle]')).toHaveAttribute('aria-expanded', 'false');
  await editor.getByRole('button', { name: 'Top view', exact: true }).click();
  await expect(editor.locator('[data-view-label]')).toHaveText('Top view');
  await editor.getByRole('button', { name: 'Close design studio' }).click();
  await expect(editor).toBeHidden();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test('project briefs include real scope, budget, location, style, and vision in a local download', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Tell us about your space' }).click();
  const dialog = page.locator('#contact-dialog');
  await dialog.getByLabel('Your name', { exact: true }).fill('Mint Client');
  await dialog.getByLabel('Email address', { exact: true }).fill('client@example.com');
  await dialog.getByLabel('What are you imagining?', { exact: true }).selectOption('Architecture');
  await dialog.getByLabel('Approximate area', { exact: true }).fill('2,400 sq. ft.');
  await dialog.getByLabel('Where is your space?', { exact: true }).fill('Hyderabad');
  await dialog.getByLabel('When would you like to start?', { exact: true }).selectOption('In 3–6 months');
  await dialog.getByLabel('Lighting', { exact: true }).check();
  await dialog.getByLabel('Approximate project budget', { exact: true }).selectOption('₹25–50 lakh');
  await dialog.getByLabel('A direction you feel drawn to', { exact: true }).selectOption('Quiet natural');
  await dialog.getByLabel('Tell us a little more', { exact: true }).fill('A calm home with natural light and warm timber.');
  await expect(dialog.locator('[data-brief-summary]')).toContainText('Lighting');
  const pending = page.waitForEvent('download');
  await dialog.getByRole('button', { name: 'Download my project brief', exact: true }).click();
  const download = await pending;
  expect(download.suggestedFilename()).toBe('studio-mint-project-brief.txt');
  const brief = await readFile(await download.path(), 'utf8');
  for (const value of ['Mint Client', 'Architecture', 'Hyderabad', 'Lighting', '₹25–50 lakh', 'Quiet natural', 'warm timber']) expect(brief).toContain(value);
  await expect(dialog).toBeHidden();
});

test('homepage live materials and starter room cards lead to an editable template', async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto('/');
  await expect(page.locator('.hero-visual')).toHaveAttribute('data-home-ready', 'true', { timeout: 60_000 });
  const canvas = page.locator('.hx-stage canvas');
  await expect(canvas).toBeVisible();
  const initial = await canvas.evaluate(element => element.toDataURL());
  expect(initial.length).toBeGreaterThan(30_000);
  await page.locator('button[data-home-palette="sage"]').click();
  await expect.poll(() => canvas.evaluate(element => element.toDataURL())).not.toBe(initial);
  await page.locator('.template-card[data-template="bedroom"]').click();
  const editor = page.getByRole('dialog', { name: 'Studio Mint 3D design studio' });
  await expect(editor).toHaveAttribute('data-ready', 'true', { timeout: 45_000 });
  await expect(editor.locator('[data-room-title]')).toHaveText('Bedroom');
  await expect(editor.locator('[data-object-list]')).toContainText(/bed/i);
});
