import { chromium } from 'playwright';
import { existsSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { FURNITURE_CATALOG } from '../src/catalog.js';

const candidates = [process.env.PLAYWRIGHT_BROWSER_PATH, 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', 'C:/Program Files/Google/Chrome/Application/chrome.exe'].filter(Boolean);
const executablePath = candidates.find(path => existsSync(path));
const browser = await chromium.launch({ ...(executablePath ? { executablePath } : {}), headless: true, args: ['--enable-webgl', '--ignore-gpu-blocklist', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
try {
  const page = await browser.newPage({ viewport: { width: 800, height: 640 } });
  const warnings = [];
  page.on('console', message => { if (['warning', 'error'].includes(message.type())) warnings.push(message.text().slice(0, 300)); });
  page.on('pageerror', error => warnings.push(error.message));
  await page.goto(process.env.STUDIO_MINT_URL || 'http://127.0.0.1:5173', { waitUntil: 'domcontentloaded' });
  await page.evaluate(async () => {
    const { createDesignScene } = await import('/src/scene.js');
    const container = document.createElement('div');
    container.style.cssText = 'position:fixed;inset:0;z-index:100000;background:#f0eee5;'; document.body.appendChild(container);
    globalThis.catalogRenderer = await createDesignScene(container, { interactive: false });
    if (typeof globalThis.catalogRenderer.captureFurniture !== 'function') throw new Error('The scene engine needs captureFurniture to generate catalog previews.');
  });
  try { await page.waitForFunction(() => globalThis.catalogRenderer?.getStats().rendering?.assetsReady, null, { timeout: 60_000 }); }
  catch (error) { throw new Error(`Catalog render assets did not initialize: ${JSON.stringify({ stats: await page.evaluate(() => globalThis.catalogRenderer?.getStats().rendering), warnings })}`, { cause: error }); }
  const directory = new URL('../public/catalog/', import.meta.url);
  await mkdir(directory, { recursive: true });
  for (const item of FURNITURE_CATALOG) {
    const data = await page.evaluate(async type => globalThis.catalogRenderer.captureFurniture(type, { width: 480, height: 360 }), item.type);
    if (typeof data !== 'string' || !data.startsWith('data:image/png;base64,')) throw new Error(`No PNG returned for ${item.type}`);
    await writeFile(new URL(`${item.type}.png`, directory), Buffer.from(data.split(',')[1], 'base64'));
  }
  await page.evaluate(() => globalThis.catalogRenderer.dispose());
  process.stdout.write(`Generated ${FURNITURE_CATALOG.length} actual 3D furniture previews in ${fileURLToPath(directory)}\n`);
} finally {
  await browser.close();
}
