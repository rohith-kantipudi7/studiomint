import { test, expect } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { glbModelFile, OBJ_CUBE, pdfFloorPlanFile } from './fixtures.js';

const TEAM = 'http://127.0.0.1:5176';
const credentials = { name: 'Test Studio Administrator', email: 'admin@studio-mint.test', password: 'Private studio test password 2026!' };
test.setTimeout(180_000);
async function authenticate(context) {
  const state = await (await context.request.get(`${TEAM}/api/session`)).json();
  const response = await context.request.post(`${TEAM}/api/${state.needsSetup ? 'setup' : 'login'}`, { headers: { Origin: TEAM }, data: credentials });
  expect(response.ok()).toBe(true);
}
async function openEditor(page) {
  await page.goto(TEAM);
  await page.locator('.header-cta').click();
  const editor = page.getByRole('dialog', { name: 'Studio Mint 3D design studio' });
  await expect(editor).toHaveAttribute('data-ready', 'true', { timeout: 60_000 });
  return editor;
}
async function exportProject(page, editor) {
  await editor.locator('[data-export-menu]').click();
  const pending = page.waitForEvent('download');
  await editor.locator('[data-export="project"]').click();
  return JSON.parse(await readFile(await (await pending).path(), 'utf8'));
}

test('private entry and assets require a session; first administrator uses the real setup form', async ({ page, context }) => {
  const api = await context.request.get(`${TEAM}/api/projects`); expect(api.status()).toBe(401);
  const asset = await context.request.get(`${TEAM}/assets/anything.js`, { maxRedirects: 0 }); expect(asset.status()).toBe(303); expect(asset.headers().location).toContain('/login');
  await page.goto(TEAM);
  await expect(page).toHaveURL(/\/login/);
  const state = await (await context.request.get(`${TEAM}/api/session`)).json();
  if (state.needsSetup) {
    await expect(page.getByRole('heading', { name: 'Set up your team studio.' })).toBeVisible();
    await page.getByLabel('Your name', { exact: true }).fill(credentials.name);
  }
  await page.getByLabel('Work email', { exact: true }).fill(credentials.email);
  await page.getByLabel('Password', { exact: true }).fill(credentials.password);
  await page.getByRole('button', { name: state.needsSetup ? /Create the first administrator/ : /Enter team workspace/ }).click();
  await expect(page.locator('.ws-private')).toContainText('PRIVATE STUDIO');
  await expect(page.locator('[data-workspace-view="team"]')).toBeVisible();
  const session = await (await context.request.get(`${TEAM}/api/session`)).json(); expect(session.user.role).toBe('admin');
  await page.getByRole('button', { name: 'Sign out', exact: true }).click();
  await expect(page).toHaveURL(/\/login/);
  expect((await context.request.get(`${TEAM}/api/projects`)).status()).toBe(401);
});

test('model and PDF imports save to the team and reopen for an invited designer in another browser context', async ({ page, context, browser }) => {
  await authenticate(context);
  const editor = await openEditor(page);
  await editor.locator('[data-name]').fill('Shared material and import study');
  await editor.getByRole('tab', { name: 'Import', exact: true }).click();
  await editor.locator('[data-file-input]').setInputFiles({ name: 'supplier-part.obj', mimeType: 'text/plain', buffer: Buffer.from(OBJ_CUBE) });
  await expect(editor).toHaveAttribute('data-has-model', 'true');
  await editor.locator('[data-file-input]').setInputFiles(glbModelFile());
  await expect(editor.locator('[data-file-name]')).toHaveText('mint-model.glb');
  // The self-contained glTF path exercises data-URI buffer loading under the service CSP.
  const glb = glbModelFile().buffer, jsonBytes = glb.readUInt32LE(12), model = JSON.parse(glb.subarray(20, 20 + jsonBytes).toString('utf8').trim());
  const binaryHeader = 20 + jsonBytes; model.buffers[0].uri = `data:application/octet-stream;base64,${glb.subarray(binaryHeader + 8).toString('base64')}`;
  await editor.locator('[data-file-input]').setInputFiles({ name: 'supplier-part.gltf', mimeType: 'model/gltf+json', buffer: Buffer.from(JSON.stringify(model)) });
  await expect(editor.locator('[data-file-name]')).toHaveText('supplier-part.gltf');
  await editor.locator('[data-file-input]').setInputFiles(pdfFloorPlanFile());
  await expect(editor.locator('[data-plan-thumbnail]')).toBeVisible();
  await editor.locator('[data-name]').fill('Shared material and import study');
  await editor.locator('[data-save]').click();
  await expect(editor.locator('[data-save-status]')).toHaveText('Saved to team workspace', { timeout: 30_000 });
  const portable = await exportProject(page, editor); expect(portable.format).toBe('studio-mint-project'); expect(portable.scene.assets.length).toBeGreaterThan(0); expect(portable.scene.floorPlan).toBeTruthy();
  const projects = await (await context.request.get(`${TEAM}/api/projects`)).json(), saved = projects.find(project => project.name === 'Shared material and import study'); expect(saved.revision).toBe(1);
  const inviteResponse = await context.request.post(`${TEAM}/api/invites`, { headers: { Origin: TEAM }, data: { email: 'designer@studio-mint.test', role: 'designer' } });
  expect(inviteResponse.ok()).toBe(true); const invitation = await inviteResponse.json(); const token = new URL(invitation.url).searchParams.get('token');
  await page.close(); // Avoid concurrent WebGL renderers during the second user's review.
  const teammate = await browser.newContext();
  try {
    const joined = await teammate.request.post(`${TEAM}/api/invites/accept`, { headers: { Origin: TEAM }, data: { token, name: 'Test Studio Designer', email: 'designer@studio-mint.test', password: 'Another private test password 2026!' } }); expect(joined.ok()).toBe(true);
    const teammatePage = await teammate.newPage(); await teammatePage.goto(TEAM);
    await expect(teammatePage.locator('[data-workspace-view="team"]')).toHaveCount(0);
    await teammatePage.getByRole('button', { name: 'Open Shared material and import study', exact: true }).click();
    const reopened = teammatePage.getByRole('dialog', { name: 'Studio Mint 3D design studio' });
    await expect(reopened).toHaveAttribute('data-ready', 'true', { timeout: 60_000 });
    await expect(reopened.locator('[data-name]')).toHaveValue('Shared material and import study');
    await expect(reopened).toHaveAttribute('data-has-model', 'true');
    const restored = await exportProject(teammatePage, reopened); expect(restored.scene.assets.length).toBe(portable.scene.assets.length); expect(restored.scene.floorPlan).toBeTruthy();
  } finally { await teammate.close(); }
});

test('conflicting saves and expired sessions retain the open design and permit portable backup', async ({ page, context }) => {
  await authenticate(context); const editor = await openEditor(page);
  await editor.locator('[data-name]').fill('Revision protection study'); await editor.locator('[data-save]').click();
  await expect(editor.locator('[data-save-status]')).toHaveText('Saved to team workspace');
  const list = await (await context.request.get(`${TEAM}/api/projects`)).json(), summary = list.find(project => project.name === 'Revision protection study');
  const full = await (await context.request.get(`${TEAM}/api/projects/${summary.id}`)).json();
  const changed = await context.request.put(`${TEAM}/api/projects/${summary.id}`, { headers: { Origin: TEAM }, data: { ...full, name: 'A teammate’s saved revision' } }); expect(changed.ok()).toBe(true);
  await editor.locator('[data-name]').fill('My unsaved design option'); await editor.locator('[data-save]').click();
  await expect(editor.locator('[data-notice]')).toContainText('Another team member saved a newer version');
  await expect(editor.locator('[data-name]')).toHaveValue('My unsaved design option');
  await context.request.post(`${TEAM}/api/logout`, { headers: { Origin: TEAM }, data: {} });
  await editor.locator('[data-save]').click(); await expect(page.locator('[data-session-recovery]')).toBeVisible();
  const backup = await exportProject(page, editor); expect(backup.name).toBe('My unsaved design option'); expect(backup.scene.objects.length).toBeGreaterThan(0);
});
