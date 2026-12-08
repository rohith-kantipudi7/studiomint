import test from 'node:test';
import assert from 'node:assert/strict';
import { createTeamProjectRepository } from './project-repository.js';

const json = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json' } });

test('an explicit opened revision stays stale after a newer project-list refresh', async () => {
  const calls = [];
  const responses = [json({ id: 'room-1', revision: 2, scene: { objects: [] } }), json([{ id: 'room-1', revision: 3 }]), json({ error: 'Conflict' }, 409)];
  const repository = createTeamProjectRepository({ fetchImpl: async (path, options) => { calls.push({ path, options }); return responses.shift(); } });
  const opened = await repository.getProject('room-1');
  await repository.listProjects();
  await assert.rejects(repository.saveProject({ ...opened, name: 'My changes' }), error => error.status === 409 && /newer version/.test(error.message));
  assert.equal(JSON.parse(calls[2].options.body).revision, 2);
  assert.equal(calls[2].options.method, 'PUT');
});

test('existing documents cannot save without an expected revision', async () => {
  let called = false;
  const repository = createTeamProjectRepository({ fetchImpl: async () => { called = true; } });
  await assert.rejects(repository.saveProject({ id: 'room-1', scene: {} }), /Reopen this team project/);
  assert.equal(called, false);
});

test('duplicate creates a separate project with complete scene assets and no source identity', async () => {
  const source = { id: 'room-1', revision: 5, name: 'Kitchen', scene: { assets: [{ data: 'embedded-model' }] }, meta: { units: 'mm' } };
  const calls = [];
  const repository = createTeamProjectRepository({ fetchImpl: async (path, options) => { calls.push({ path, options }); return calls.length === 1 ? json(source) : json({ ...source, id: 'copy-1', revision: 1 }); } });
  const copied = await repository.duplicateProject('room-1');
  assert.equal(copied.id, 'copy-1'); assert.equal(calls[1].path, '/api/projects'); assert.equal(calls[1].options.method, 'POST');
  const document = JSON.parse(calls[1].options.body);
  assert.equal(document.id, undefined); assert.equal(document.revision, undefined); assert.deepEqual(document.scene.assets, source.scene.assets); assert.deepEqual(document.meta, source.meta);
});

test('delete uses the revision shown in the list and reports stale deletions', async () => {
  const calls = [];
  const repository = createTeamProjectRepository({ fetchImpl: async (path, options) => { calls.push({ path, options }); return calls.length === 1 ? json([{ id: 'room-1', revision: 4 }]) : json({ error: 'Changed' }, 409); } });
  await repository.listProjects();
  await assert.rejects(repository.deleteProject('room-1'), error => error.status === 409);
  assert.equal(calls[1].options.headers['If-Match'], '4');
});

test('session expiry calls recovery without redirecting or retrying a write', async () => {
  let recovered = 0, calls = 0;
  const repository = createTeamProjectRepository({ fetchImpl: async () => { calls++; return json({ error: 'Sign in' }, 401); }, onSessionExpired: () => recovered++ });
  await assert.rejects(repository.saveProject({ name: 'Open draft', scene: { assets: [] } }), error => error.status === 401 && /backup/.test(error.message));
  assert.equal(calls, 1); assert.equal(recovered, 1);
});
