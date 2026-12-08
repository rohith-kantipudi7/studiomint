import { createServer } from 'vite';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { mkdtemp, rm } from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { createWorkspaceServer } from '../services/workspace/server.mjs';

const args = process.argv.slice(2), engine = args[0] === '--engine';
if (engine) args.shift();
const tempRoot = path.resolve(os.tmpdir());
let vite, service, dataDir, child;
try {
  const port = engine ? 5175 : 5173;
  let running = false;
  try { running = (await fetch(`http://127.0.0.1:${port}/`, { signal: AbortSignal.timeout(1500) })).ok; } catch { /* Start an owned local server below. */ }
  if (!running) {
    vite = await createServer({ configFile: engine ? 'vite.engine-test.config.js' : 'vite.config.js', server: { host: '127.0.0.1', port, strictPort: true } });
    await vite.listen();
  }
  if (!engine) {
    dataDir = await mkdtemp(path.join(tempRoot, 'studio-mint-workspace-e2e-'));
    service = await createWorkspaceServer({ dataDir });
    await new Promise((resolve, reject) => { service.once('error', reject); service.listen(5176, '127.0.0.1', resolve); });
  }
  const require = createRequire(import.meta.url);
  const cli = path.join(path.dirname(require.resolve('@playwright/test/package.json')), 'cli.js');
  child = spawn(process.execPath, [cli, 'test', ...(engine ? ['--config', 'playwright.engine.config.js'] : []), ...args], { stdio: 'inherit', shell: false });
  process.once('SIGINT', () => child?.kill('SIGINT'));
  process.once('SIGTERM', () => child?.kill('SIGTERM'));
  process.exitCode = await new Promise((resolve, reject) => { child.once('error', reject); child.once('exit', code => resolve(code ?? 1)); });
} finally {
  if (service) { service.closeAllConnections(); await new Promise(resolve => service.close(resolve)); }
  await vite?.close();
  if (dataDir) {
    const relative = path.relative(tempRoot, path.resolve(dataDir));
    if (!relative.startsWith('..') && !path.isAbsolute(relative) && relative.startsWith('studio-mint-workspace-e2e-')) await rm(dataDir, { recursive: true, force: true });
  }
}
