import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createWorkspaceServer } from '../services/workspace/server.mjs';

// Ephemeral test users/projects never enter the real team's data directory.
const temporaryRoot = path.resolve(os.tmpdir());
const dataDir = await mkdtemp(path.join(temporaryRoot, 'studio-mint-workspace-e2e-'));
const server = await createWorkspaceServer({ dataDir });
const port = Number(process.env.STUDIO_TEST_PORT || 5176);
server.listen(port, '127.0.0.1', () => console.log(`Isolated team test service: http://127.0.0.1:${port}`));
let stopping = false;
async function stop() {
  if (stopping) return; stopping = true;
  server.closeAllConnections(); await new Promise(resolve => server.close(resolve));
  const relative = path.relative(temporaryRoot, path.resolve(dataDir));
  if (!relative.startsWith('..') && !path.isAbsolute(relative) && relative.startsWith('studio-mint-workspace-e2e-')) await rm(dataDir, { recursive: true, force: true });
  process.exit(0);
}
process.on('SIGINT', stop); process.on('SIGTERM', stop);
