import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, readFile, rm } from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { request as httpRequest } from 'node:http';
import { createWorkspaceServer } from './server.mjs';

const admin = { name: 'Studio Admin', email: 'admin@studio.test', password: 'a long studio passphrase' };
const draft = { name: 'Measured apartment', scene: { version: 2, room: { width: 8.4, depth: 6.5 }, objects: [], assets: [{ id: 'supplier-model', data: 'embedded-fixture' }] }, meta: { units: 'mm' }, thumbnail: 'data:image/png;base64,aGVsbG8=' };

function rawRequest(url, { method = 'GET', headers = {}, body } = {}) {
  return new Promise((resolve, reject) => {
    const request = httpRequest(url, { method, headers }, response => {
      const parts = []; response.on('data', chunk => parts.push(chunk)); response.on('end', () => resolve({ status: response.statusCode, headers: response.headers, body: Buffer.concat(parts).toString('utf8') }));
    });
    request.on('error', reject); if (body) request.write(body); request.end();
  });
}

async function fixture(t, options = {}) {
  const root = await mkdtemp(path.join(os.tmpdir(), 'studio-mint-service-'));
  const dataDir = path.join(root, 'private'), distDir = path.join(root, 'app');
  await mkdir(path.join(distDir, 'assets'), { recursive: true });
  await writeFile(path.join(distDir, 'index.html'), '<!doctype html><title>Internal</title><script src="/assets/editor.js"></script>');
  await writeFile(path.join(distDir, 'assets/editor.js'), 'window.privateEditor = true;');
  const server = await createWorkspaceServer({ dataDir, distDir, ...options });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const origin = `http://127.0.0.1:${server.address().port}`;
  t.after(async () => { server.closeAllConnections(); await new Promise(resolve => server.close(resolve)); await rm(root, { recursive: true, force: true }); });
  const client = () => {
    let cookie = '';
    return {
      get cookie() { return cookie; }, set cookie(value) { cookie = value; },
      async request(route, { method = 'GET', body, headers = {}, ownOrigin = origin, redirect = 'manual' } = {}) {
        const requestHeaders = { ...headers };
        if (cookie) requestHeaders.Cookie = cookie;
        if (method !== 'GET' && method !== 'HEAD' && ownOrigin !== null) requestHeaders.Origin = ownOrigin;
        if (body !== undefined) requestHeaders['Content-Type'] ||= 'application/json';
        const response = await fetch(`${origin}${route}`, { method, headers: requestHeaders, body: body === undefined ? undefined : requestHeaders['Content-Type'] === 'application/json' ? JSON.stringify(body) : body, redirect });
        if (response.headers.get('set-cookie')) cookie = response.headers.get('set-cookie').split(';')[0];
        return response;
      },
    };
  };
  return { root, dataDir, distDir, server, origin, client };
}

test('internal HTML, design assets and project APIs are inaccessible before sign-in; setup creates no default password', async t => {
  const f = await fixture(t), guest = f.client();
  let response = await guest.request('/'); assert.equal(response.status, 303); assert.match(response.headers.get('location'), /^\/login/);
  response = await guest.request('/assets/editor.js'); assert.equal(response.status, 303); assert.doesNotMatch(await response.text(), /privateEditor/);
  response = await guest.request('/api/projects'); assert.equal(response.status, 401);
  response = await guest.request('/api/session'); assert.deepEqual(await response.json(), { user: null, needsSetup: true });
  response = await guest.request('/login'); assert.match(await response.text(), /Create the first administrator/);
  response = await guest.request('/api/setup', { method: 'POST', body: admin }); assert.equal(response.status, 201);
  const first = await response.json(); assert.equal(first.user.role, 'admin'); assert.equal(first.user.email, admin.email); assert.equal(first.user.password, undefined);
  assert.match(response.headers.get('set-cookie'), /HttpOnly/); assert.match(response.headers.get('set-cookie'), /SameSite=Lax/);
  response = await guest.request('/assets/editor.js'); assert.equal(response.status, 200); assert.match(await response.text(), /privateEditor/);
  response = await guest.request('/api/setup', { method: 'POST', body: { ...admin, email: 'other@studio.test' } }); assert.equal(response.status, 409);
  const disk = JSON.parse(await readFile(path.join(f.dataDir, 'auth.json'), 'utf8'));
  assert.notEqual(disk.users[0].password.derived, admin.password); assert.doesNotMatch(JSON.stringify(disk), new RegExp(admin.password)); assert.ok(disk.sessions[0].tokenHash); assert.equal(disk.sessions[0].token, undefined);
});

test('origin and host enforcement block cross-site mutations and unconfigured hosts', async t => {
  const f = await fixture(t), user = f.client();
  let response = await user.request('/api/setup', { method: 'POST', body: admin, ownOrigin: 'https://outside.test' }); assert.equal(response.status, 403);
  response = await user.request('/api/setup', { method: 'POST', body: admin, ownOrigin: null }); assert.equal(response.status, 403);
  response = await user.request('/api/setup', { method: 'POST', body: admin }); assert.equal(response.status, 201);
  response = await user.request('/api/projects', { method: 'POST', body: draft, ownOrigin: 'https://outside.test' }); assert.equal(response.status, 403);
  response = await rawRequest(`${f.origin}/api/session`, { headers: { Host: 'attacker.test' } }); assert.equal(response.status, 421);
  response = await user.request('/api/projects'); assert.deepEqual(await response.json(), []);
});

test('post-login destinations reject protocol-relative and control-character redirects', async t => {
  const f = await fixture(t), user = f.client();
  await user.request('/api/setup', { method: 'POST', body: admin });
  for (const next of ['//outside.test', '/\t/outside.test', '/\n/outside.test', '/\\outside.test']) {
    const body = new URLSearchParams({ ...admin, next }).toString();
    const response = await user.request('/api/login', { method: 'POST', body, headers: { 'Content-Type': 'application/x-www-form-urlencoded' } });
    assert.equal(response.status, 303); assert.equal(response.headers.get('location'), '/');
  }
  const response = await user.request('/api/login', { method: 'POST', body: new URLSearchParams({ ...admin, next: '/?project=studio-123' }).toString(), headers: { 'Content-Type': 'application/x-www-form-urlencoded' } });
  assert.equal(response.headers.get('location'), '/?project=studio-123');
});

test('team invites are single-use, enforce roles and support shared revision-safe project writes', async t => {
  const f = await fixture(t), owner = f.client(), designer = f.client();
  await owner.request('/api/setup', { method: 'POST', body: admin });
  let response = await owner.request('/api/invites', { method: 'POST', body: { email: 'designer@studio.test', role: 'designer' } });
  assert.equal(response.status, 201); const invite = await response.json(), token = new URL(invite.url).searchParams.get('token');
  response = await designer.request('/api/invites/accept', { method: 'POST', body: { token, name: 'Team Designer', email: 'designer@studio.test', password: 'another long passphrase' } }); assert.equal(response.status, 201);
  response = await f.client().request('/api/invites/accept', { method: 'POST', body: { token, name: 'Duplicate', email: 'designer@studio.test', password: 'another long passphrase' } }); assert.equal(response.status, 410);
  response = await designer.request('/api/team'); assert.equal(response.status, 403);
  response = await designer.request('/api/invites', { method: 'POST', body: { email: 'third@studio.test', role: 'admin' } }); assert.equal(response.status, 403);
  response = await owner.request('/api/projects', { method: 'POST', body: draft }); assert.equal(response.status, 201); const project = await response.json(); assert.equal(project.revision, 1); assert.equal(project.version, 2);
  response = await designer.request(`/api/projects/${project.id}`); assert.deepEqual((await response.json()).scene.assets, draft.scene.assets);
  response = await designer.request(`/api/projects/${project.id}`, { method: 'PUT', body: { ...draft, name: 'Designer revision', revision: 1 } }); assert.equal(response.status, 200); assert.equal((await response.json()).revision, 2);
  response = await owner.request(`/api/projects/${project.id}`, { method: 'PUT', body: { ...draft, name: 'Stale owner revision', revision: 1 } }); assert.equal(response.status, 409); assert.equal((await response.json()).code, 'revision_conflict');
  response = await owner.request('/api/projects'); const summaries = await response.json(); assert.equal(summaries[0].name, 'Designer revision'); assert.equal(summaries[0].scene, undefined); assert.equal(summaries[0].revision, 2);
  response = await owner.request(`/api/projects/${project.id}`, { method: 'DELETE', headers: { 'If-Match': '1' } }); assert.equal(response.status, 409);
  response = await owner.request(`/api/projects/${project.id}`, { method: 'DELETE' }); assert.equal(response.status, 428);
  response = await owner.request(`/api/projects/${project.id}`, { method: 'DELETE', headers: { 'If-Match': '2' } }); assert.equal(response.status, 200);
  response = await designer.request(`/api/projects/${project.id}`); assert.equal(response.status, 404);
});

test('sessions and projects survive service restart and logout revokes the persisted session', async t => {
  const f = await fixture(t), owner = f.client();
  await owner.request('/api/setup', { method: 'POST', body: admin });
  const response = await owner.request('/api/projects', { method: 'POST', body: draft }), project = await response.json(), cookie = owner.cookie;
  f.server.closeAllConnections(); await new Promise(resolve => f.server.close(resolve));
  const restarted = await createWorkspaceServer({ dataDir: f.dataDir, distDir: f.distDir });
  await new Promise(resolve => restarted.listen(0, '127.0.0.1', resolve));
  t.after(async () => { restarted.closeAllConnections(); await new Promise(resolve => restarted.close(resolve)); });
  const origin = `http://127.0.0.1:${restarted.address().port}`;
  let result = await fetch(`${origin}/api/projects/${project.id}`, { headers: { Cookie: cookie } }); assert.equal(result.status, 200); assert.deepEqual((await result.json()).scene, draft.scene);
  result = await fetch(`${origin}/api/logout`, { method: 'POST', headers: { Cookie: cookie, Origin: origin } }); assert.equal(result.status, 200);
  result = await fetch(`${origin}/api/projects`, { headers: { Cookie: cookie } }); assert.equal(result.status, 401);
});

test('expired invitations and disabled members lose access; login attempts are limited', async t => {
  let timestamp = Date.now(); const f = await fixture(t, { now: () => timestamp, inviteMs: 1000 }), owner = f.client(), member = f.client();
  await owner.request('/api/setup', { method: 'POST', body: admin });
  let response = await owner.request('/api/invites', { method: 'POST', body: { role: 'designer' } }); let invite = await response.json(), token = new URL(invite.url).searchParams.get('token');
  timestamp += 1001;
  response = await member.request('/api/invites/accept', { method: 'POST', body: { token, name: 'Expired', email: 'expired@studio.test', password: 'long expired password' } }); assert.equal(response.status, 410);
  response = await owner.request('/api/invites', { method: 'POST', body: { email: 'member@studio.test' } }); invite = await response.json(); token = new URL(invite.url).searchParams.get('token');
  response = await member.request('/api/invites/accept', { method: 'POST', body: { token, name: 'Member', email: 'member@studio.test', password: 'long member password' } }); const joined = await response.json();
  response = await owner.request(`/api/team/${joined.user.id}`, { method: 'PUT', body: { disabled: true } }); assert.equal(response.status, 200);
  response = await member.request('/api/projects'); assert.equal(response.status, 401);
  const attacker = f.client();
  for (let index = 0; index < 8; index++) { response = await attacker.request('/api/login', { method: 'POST', body: { email: 'missing@studio.test', password: 'invalid password' } }); assert.equal(response.status, 401); }
  response = await attacker.request('/api/login', { method: 'POST', body: admin }); assert.equal(response.status, 429);
});

test('remote setup requires its configured token, production cookies are secure, and data cannot be served as an app folder', async t => {
  const f = await fixture(t, { publicUrl: 'https://team.studio.test', secureCookies: true, setupToken: 'a-private-setup-token' });
  const call = body => rawRequest(`${f.origin}/api/setup`, { method: 'POST', headers: { Host: 'team.studio.test', Origin: 'https://team.studio.test', 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  let response = await call(admin); assert.equal(response.status, 403);
  response = await call({ ...admin, setupToken: 'a-private-setup-token' }); assert.equal(response.status, 201); assert.match(response.headers['set-cookie'][0], /; Secure/);
  await assert.rejects(() => createWorkspaceServer({ dataDir: path.join(f.distDir, 'private'), distDir: f.distDir }), /outside/);
});
