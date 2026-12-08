import http from 'node:http';
import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash, randomBytes, randomUUID, scrypt as scryptCallback, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { createStore, safeUser, ServiceError } from './store.mjs';
import { authPage } from './pages.mjs';

const scrypt = promisify(scryptCallback);
const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const MAX_PROJECT_BYTES = 120 * 1024 * 1024;
const AUTH_LIMIT = 32 * 1024;
const hash = input => createHash('sha256').update(String(input)).digest('hex');
const isLoopback = address => ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(address);
const isLocalHostname = hostname => ['localhost', '127.0.0.1', '[::1]', '::1'].includes(hostname);
const normalizeEmail = value => String(value || '').trim().toLowerCase();
const safeNext = value => typeof value === 'string' && value.startsWith('/') && !value.startsWith('//') && !/[\\\x00-\x20\x7f]/.test(value) ? value : '/';
const cookieName = 'mint_team_session';
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.ico': 'image/x-icon', '.woff': 'font/woff', '.woff2': 'font/woff2', '.hdr': 'application/octet-stream', '.glb': 'model/gltf-binary', '.gltf': 'model/gltf+json', '.obj': 'text/plain', '.pdf': 'application/pdf', '.wasm': 'application/wasm' };

async function passwordHash(password) {
  const salt = randomBytes(16).toString('base64url');
  const derived = await scrypt(password, salt, 64, { N: 16384, r: 8, p: 1, maxmem: 64 * 1024 * 1024 });
  return { salt, derived: derived.toString('base64url') };
}
async function checkPassword(password, stored) {
  const actual = await scrypt(String(password), stored.salt, 64, { N: 16384, r: 8, p: 1, maxmem: 64 * 1024 * 1024 });
  const expected = Buffer.from(stored.derived, 'base64url');
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}
function validateIdentity(body) {
  const email = normalizeEmail(body.email), name = String(body.name || '').trim().slice(0, 80), password = String(body.password || '');
  if (!name || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) throw new ServiceError(400, 'Enter your name and a valid work email.', 'invalid_identity');
  if (password.length < 12 || password.length > 1024) throw new ServiceError(400, 'Choose a password between 12 and 1024 characters.', 'invalid_password');
  return { email, name, password };
}
async function bodyOf(request, limit) {
  const length = Number(request.headers['content-length']);
  if (Number.isFinite(length) && length > limit) throw new ServiceError(413, 'This request is too large.', 'request_too_large');
  const chunks = []; let bytes = 0;
  for await (const chunk of request) {
    bytes += chunk.length;
    if (bytes > limit) throw new ServiceError(413, 'This request is too large.', 'request_too_large');
    chunks.push(chunk);
  }
  const text = Buffer.concat(chunks).toString('utf8'), type = String(request.headers['content-type'] || '').split(';')[0];
  try {
    if (type === 'application/json') { const value = JSON.parse(text); if (value && typeof value === 'object' && !Array.isArray(value)) return value; }
    else if (type === 'application/x-www-form-urlencoded') return Object.fromEntries(new URLSearchParams(text));
    else throw new ServiceError(415, 'Send JSON or a form submission.', 'unsupported_content_type');
  } catch (error) { if (error instanceof ServiceError) throw error; throw new ServiceError(400, 'This request could not be read.', 'invalid_json'); }
  throw new ServiceError(400, 'Send a valid request object.', 'invalid_json');
}

export async function createWorkspaceServer(options = {}) {
  const dataDir = path.resolve(options.dataDir || process.env.STUDIO_DATA_DIR || path.join(repoRoot, '.studio-data/workspace'));
  const distDir = path.resolve(options.distDir || process.env.WORKSPACE_DIST_DIR || path.join(repoRoot, 'dist-workspace'));
  const dataRelative = path.relative(distDir, dataDir);
  if (!path.isAbsolute(dataRelative) && dataRelative !== '..' && !dataRelative.startsWith(`..${path.sep}`)) throw new Error('Workspace data must be outside its served build directory.');
  const publicUrl = options.publicUrl || process.env.STUDIO_WORKSPACE_URL || '';
  const configuredUrl = publicUrl ? new URL(publicUrl) : null;
  if (configuredUrl && !['http:', 'https:'].includes(configuredUrl.protocol)) throw new Error('STUDIO_WORKSPACE_URL must be an http or https origin.');
  if (configuredUrl && (configuredUrl.pathname !== '/' || configuredUrl.search || configuredUrl.hash || configuredUrl.username || configuredUrl.password)) throw new Error('STUDIO_WORKSPACE_URL must contain only the service origin.');
  const production = options.production ?? process.env.NODE_ENV === 'production';
  const secureCookies = options.secureCookies ?? (production || configuredUrl?.protocol === 'https:');
  const setupToken = options.setupToken ?? process.env.STUDIO_SETUP_TOKEN ?? '';
  const now = options.now || (() => Date.now());
  const sessionMs = options.sessionMs || 8 * 60 * 60 * 1000;
  const inviteMs = options.inviteMs || 48 * 60 * 60 * 1000;
  const maxRevisions = Number(options.maxRevisions || process.env.STUDIO_PROJECT_REVISIONS || 3);
  if (!Number.isInteger(maxRevisions) || maxRevisions < 1 || maxRevisions > 20) throw new Error('STUDIO_PROJECT_REVISIONS must be an integer from 1 to 20.');
  const store = await createStore(dataDir, { maxRevisions });
  const dummyPassword = await passwordHash(randomBytes(32).toString('hex'));
  const attempts = new Map();

  function baseHeaders(response) {
    response.setHeader('X-Content-Type-Options', 'nosniff');
    response.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    response.setHeader('X-Frame-Options', 'DENY');
    response.setHeader('Cache-Control', 'private, no-store');
    response.setHeader('X-Robots-Tag', 'noindex, nofollow');
    response.setHeader('Content-Security-Policy', "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; connect-src 'self' blob: data:; worker-src 'self' blob:; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'");
    if (secureCookies) response.setHeader('Strict-Transport-Security', 'max-age=31536000');
  }
  function json(response, status, value) {
    response.statusCode = status; response.setHeader('Content-Type', 'application/json; charset=utf-8'); response.end(JSON.stringify(value));
  }
  function html(response, status, text) {
    response.statusCode = status; response.setHeader('Content-Type', 'text/html; charset=utf-8'); response.end(text);
  }
  function redirect(response, location) { response.statusCode = 303; response.setHeader('Location', location); response.end(); }
  function cookie(response, value, maxAge = Math.floor(sessionMs / 1000)) {
    response.setHeader('Set-Cookie', `${cookieName}=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${secureCookies ? '; Secure' : ''}`);
  }
  function allowedOrigins() {
    if (configuredUrl) return [configuredUrl.origin];
    const port = server.address()?.port || Number(options.port || process.env.STUDIO_PORT || 5174);
    return [`http://localhost:${port}`, `http://127.0.0.1:${port}`, `http://[::1]:${port}`];
  }
  function requestOrigin(request) {
    const host = String(request.headers.host || '').toLowerCase();
    const origins = allowedOrigins();
    const origin = origins.find(value => new URL(value).host.toLowerCase() === host);
    if (!origin) throw new ServiceError(421, 'Use the configured workspace address.', 'invalid_host');
    return origin;
  }
  function protectMutation(request, origin) {
    // Browsers cannot forge the Origin header. No permissive CORS is enabled.
    if (request.headers.origin !== origin || request.headers['sec-fetch-site'] === 'cross-site') throw new ServiceError(403, 'Open this action from the team workspace.', 'origin_mismatch');
  }
  function sessionToken(request) {
    const pair = String(request.headers.cookie || '').split(';').map(part => part.trim()).find(part => part.startsWith(`${cookieName}=`));
    const value = pair?.slice(cookieName.length + 1);
    return value && /^[A-Za-z0-9_-]{40,100}$/.test(value) ? value : null;
  }
  function currentUser(request) {
    const token = sessionToken(request); if (!token) return null;
    const session = store.auth.sessions.find(entry => entry.tokenHash === hash(token) && entry.expiresAt > now());
    const user = session && store.auth.users.find(entry => entry.id === session.userId && !entry.disabled);
    return user || null;
  }
  function requireUser(request, admin = false) {
    const user = currentUser(request);
    if (!user) throw new ServiceError(401, 'Sign in to your team workspace.', 'sign_in_required');
    if (admin && user.role !== 'admin') throw new ServiceError(403, 'Only studio administrators can manage the team.', 'admin_required');
    return user;
  }
  function newSession(auth, user, request) {
    const token = randomBytes(32).toString('base64url'), old = sessionToken(request);
    auth.sessions = auth.sessions.filter(entry => entry.expiresAt > now() && entry.tokenHash !== (old ? hash(old) : '')).slice(-199);
    auth.sessions.push({ id: randomUUID(), userId: user.id, tokenHash: hash(token), createdAt: now(), expiresAt: now() + sessionMs });
    return token;
  }
  function invitation(token, includeUsed = false) {
    if (typeof token !== 'string' || !/^[A-Za-z0-9_-]{40,100}$/.test(token)) return null;
    return store.auth.invites.find(entry => entry.tokenHash === hash(token) && entry.expiresAt > now() && (includeUsed || !entry.usedAt)) || null;
  }
  function isForm(request) { return String(request.headers['content-type'] || '').startsWith('application/x-www-form-urlencoded'); }
  function authSuccess(request, response, user, token, status, next) {
    cookie(response, token);
    if (isForm(request)) redirect(response, safeNext(next));
    else json(response, status, { user: safeUser(user) });
  }
  function ensureLoginRate(request) {
    const key = request.socket.remoteAddress || 'unknown', attempt = attempts.get(key);
    if (attempt && attempt.until > now() && attempt.count >= 8) throw new ServiceError(429, 'Too many sign-in attempts. Try again in 15 minutes.', 'rate_limited');
    if (!attempt || attempt.until <= now()) attempts.set(key, { count: 0, until: now() + 15 * 60 * 1000 });
    // Reserve the attempt before asynchronous hashing so parallel requests cannot bypass the limit.
    attempts.get(key).count += 1;
    if (attempts.size > 1000) attempts.delete(attempts.keys().next().value);
    return key;
  }
  async function staticFile(request, response, pathname) {
    let decoded;
    try { decoded = decodeURIComponent(pathname); } catch { throw new ServiceError(400, 'Invalid file address.', 'invalid_path'); }
    if (decoded.includes('\\') || decoded.split('/').some(segment => segment.startsWith('.'))) throw new ServiceError(404, 'This file was not found.', 'not_found');
    let target = path.resolve(distDir, `.${decoded}`), relative = path.relative(distDir, target);
    if (relative.startsWith(`..${path.sep}`) || path.isAbsolute(relative)) throw new ServiceError(404, 'This file was not found.', 'not_found');
    let info = await stat(target).catch(() => null);
    if (info?.isDirectory()) { target = path.join(target, 'index.html'); info = await stat(target).catch(() => null); }
    if (!info && !path.extname(decoded)) { target = path.join(distDir, 'index.html'); info = await stat(target).catch(() => null); }
    if (!info?.isFile()) {
      if (decoded === '/' || decoded === '/index.html') { html(response, 503, '<!doctype html><title>Studio Mint workspace</title><p>The internal workspace build is not ready. Run npm run build:workspace, then reload.</p>'); return; }
      throw new ServiceError(404, 'This file was not found.', 'not_found');
    }
    response.statusCode = 200; response.setHeader('Content-Type', MIME[path.extname(target)] || 'application/octet-stream'); response.setHeader('Content-Length', info.size);
    if (request.method === 'HEAD') { response.end(); return; }
    createReadStream(target).on('error', () => response.destroy()).pipe(response);
  }

  const server = http.createServer(async (request, response) => {
    baseHeaders(response);
    let pathname = '/', body, routeOrigin = '', mode = 'login';
    try {
      const url = new URL(request.url, 'http://workspace.invalid'); pathname = url.pathname;
      if (pathname === '/healthz' && request.method === 'GET') { json(response, 200, { status: 'ok' }); return; }
      routeOrigin = requestOrigin(request);
      if (!['GET', 'HEAD', 'POST', 'PUT', 'DELETE'].includes(request.method)) { response.setHeader('Allow', 'GET, HEAD, POST, PUT, DELETE'); throw new ServiceError(405, 'This method is not supported.', 'method_not_allowed'); }
      if (!['GET', 'HEAD'].includes(request.method)) protectMutation(request, routeOrigin);

      if (pathname === '/api/session' && request.method === 'GET') { json(response, 200, { user: safeUser(currentUser(request)), needsSetup: store.auth.users.length === 0 }); return; }
      if (pathname === '/login' && ['GET', 'HEAD'].includes(request.method)) {
        if (currentUser(request)) { redirect(response, safeNext(url.searchParams.get('next'))); return; }
        html(response, 200, authPage({ needsSetup: store.auth.users.length === 0, next: safeNext(url.searchParams.get('next')) })); return;
      }
      if (pathname === '/join' && ['GET', 'HEAD'].includes(request.method)) {
        const token = url.searchParams.get('token') || '', invite = invitation(token);
        html(response, invite ? 200 : 410, authPage({ mode: 'join', token, invite: invite ? { email: invite.email, role: invite.role } : false })); return;
      }
      if (pathname === '/api/setup' && request.method === 'POST') {
        mode = 'setup'; body = await bodyOf(request, AUTH_LIMIT);
        if (store.auth.users.length) throw new ServiceError(409, 'This studio is already set up. Sign in or request an invitation.', 'already_configured');
        const local = isLoopback(request.socket.remoteAddress) && isLocalHostname(new URL(routeOrigin).hostname);
        if (!local && (!setupToken || hash(body.setupToken || '') !== hash(setupToken))) throw new ServiceError(403, 'Remote first-time setup requires the administrator setup token.', 'setup_token_required');
        const identity = validateIdentity(body), secret = await passwordHash(identity.password);
        const result = await store.authChange(auth => {
          if (auth.users.length) throw new ServiceError(409, 'This studio is already set up. Sign in or request an invitation.', 'already_configured');
          const user = { id: randomUUID(), name: identity.name, email: identity.email, role: 'admin', password: secret, disabled: false, createdAt: new Date(now()).toISOString() };
          auth.users.push(user); return { user, token: newSession(auth, user, request) };
        });
        authSuccess(request, response, result.user, result.token, 201, body.next); return;
      }
      if (pathname === '/api/login' && request.method === 'POST') {
        body = await bodyOf(request, AUTH_LIMIT); const key = ensureLoginRate(request), email = normalizeEmail(body.email), password = String(body.password || '');
        if (password.length > 1024) throw new ServiceError(400, 'Check your sign-in details.', 'invalid_credentials');
        const user = store.auth.users.find(entry => entry.email === email);
        const verified = await checkPassword(password, user?.password || dummyPassword);
        if (!verified || !user || user.disabled) throw new ServiceError(401, 'Your email or password did not match.', 'invalid_credentials');
        const token = await store.authChange(auth => {
          const current = auth.users.find(entry => entry.id === user.id && !entry.disabled);
          if (!current) throw new ServiceError(401, 'Your email or password did not match.', 'invalid_credentials');
          return newSession(auth, current, request);
        });
        attempts.delete(key); authSuccess(request, response, user, token, 200, body.next); return;
      }
      if (pathname === '/api/invites/accept' && request.method === 'POST') {
        mode = 'join'; body = await bodyOf(request, AUTH_LIMIT); const found = invitation(body.token);
        if (!found) throw new ServiceError(410, 'This invitation expired or has already been used.', 'invalid_invitation');
        const identity = validateIdentity({ ...body, email: found.email || body.email });
        if (found.email && body.email && normalizeEmail(body.email) !== found.email) throw new ServiceError(400, 'Use the email address on your invitation.', 'invitation_email_mismatch');
        const secret = await passwordHash(identity.password);
        const result = await store.authChange(auth => {
          const invite = invitation(body.token);
          if (!invite) throw new ServiceError(410, 'This invitation expired or has already been used.', 'invalid_invitation');
          if (auth.users.some(entry => entry.email === identity.email)) throw new ServiceError(409, 'This email already has a team account. Sign in instead.', 'email_exists');
          const user = { id: randomUUID(), name: identity.name, email: identity.email, role: invite.role, password: secret, disabled: false, createdAt: new Date(now()).toISOString() };
          auth.users.push(user); invite.usedAt = now(); invite.usedBy = user.id; return { user, token: newSession(auth, user, request) };
        });
        authSuccess(request, response, result.user, result.token, 201, '/'); return;
      }

      if (pathname.startsWith('/api/')) {
        const user = requireUser(request);
        if (pathname === '/api/logout' && request.method === 'POST') {
          const token = sessionToken(request); await store.authChange(auth => { auth.sessions = auth.sessions.filter(entry => entry.tokenHash !== hash(token)); }); cookie(response, '', 0); json(response, 200, { ok: true }); return;
        }
        if (pathname === '/api/team' && request.method === 'GET') {
          requireUser(request, true);
          json(response, 200, { users: store.auth.users.map(safeUser), invites: store.auth.invites.filter(entry => !entry.usedAt && entry.expiresAt > now()).map(({ id, email, role, createdAt, expiresAt }) => ({ id, email, role, createdAt, expiresAt })) }); return;
        }
        if (pathname === '/api/invites' && request.method === 'POST') {
          requireUser(request, true); body = await bodyOf(request, AUTH_LIMIT);
          const role = body.role || 'designer', email = normalizeEmail(body.email);
          if (!['admin', 'designer'].includes(role) || email && (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254)) throw new ServiceError(400, 'Choose a valid team role and invitation email.', 'invalid_invitation');
          const token = randomBytes(32).toString('base64url'), invite = { id: randomUUID(), email, role, tokenHash: hash(token), createdAt: now(), expiresAt: now() + inviteMs, invitedBy: user.id };
          await store.authChange(auth => {
            if (email && auth.users.some(entry => entry.email === email)) throw new ServiceError(409, 'This email already has a team account.', 'email_exists');
            auth.invites = auth.invites.filter(entry => entry.expiresAt > now() && !entry.usedAt); auth.invites.push(invite);
          });
          json(response, 201, { url: `${routeOrigin}/join?token=${token}`, expiresAt: new Date(invite.expiresAt).toISOString() }); return;
        }
        const teamMember = /^\/api\/team\/([a-zA-Z0-9_-]+)$/.exec(pathname);
        if (teamMember && request.method === 'PUT') {
          requireUser(request, true); body = await bodyOf(request, AUTH_LIMIT);
          if (typeof body.disabled !== 'boolean') throw new ServiceError(400, 'Choose whether this member is active.', 'invalid_member_update');
          if (teamMember[1] === user.id) throw new ServiceError(400, 'You cannot disable your own administrator account.', 'self_disable');
          const member = await store.authChange(auth => {
            const found = auth.users.find(entry => entry.id === teamMember[1]);
            if (!found) throw new ServiceError(404, 'This member could not be found.', 'member_not_found');
            found.disabled = body.disabled; if (body.disabled) auth.sessions = auth.sessions.filter(entry => entry.userId !== found.id); return safeUser(found);
          });
          json(response, 200, { user: member }); return;
        }
        if (pathname === '/api/projects' && request.method === 'GET') { json(response, 200, await store.listProjects()); return; }
        if (pathname === '/api/projects' && request.method === 'POST') { body = await bodyOf(request, MAX_PROJECT_BYTES); json(response, 201, await store.createProject(body, user)); return; }
        const project = /^\/api\/projects\/([a-zA-Z0-9_-]{1,100})$/.exec(pathname);
        if (project && request.method === 'GET') { const value = await store.getProject(project[1]); response.setHeader('ETag', `"${value.revision}"`); json(response, 200, value); return; }
        if (project && request.method === 'PUT') { body = await bodyOf(request, MAX_PROJECT_BYTES); json(response, 200, await store.updateProject(project[1], body, user)); return; }
        if (project && request.method === 'DELETE') {
          const match = /^"?(\d+)"?$/.exec(String(request.headers['if-match'] || ''));
          await store.deleteProject(project[1], match ? Number(match[1]) : undefined); json(response, 200, { ok: true }); return;
        }
        throw new ServiceError(404, 'This workspace endpoint was not found.', 'not_found');
      }
      if (!['GET', 'HEAD'].includes(request.method)) throw new ServiceError(405, 'This method is not supported here.', 'method_not_allowed');
      if (!currentUser(request)) { redirect(response, `/login?next=${encodeURIComponent(safeNext(request.url))}`); return; }
      await staticFile(request, response, pathname);
    } catch (error) {
      request.resume();
      const status = error.status || (['ENOSPC', 'EDQUOT'].includes(error.code) ? 507 : 500);
      const message = error.status ? error.message : status === 507 ? 'Workspace storage is full. Download a backup and contact your administrator.' : 'The workspace could not complete this request.';
      const code = error.status ? error.code : status === 507 ? 'storage_full' : 'internal_error';
      if (!error.status) console.error(`Workspace request failed (${code}):`, error.code || error.name);
      if (response.headersSent) { response.destroy(); return; }
      if (isForm(request) && ['/api/login', '/api/setup', '/api/invites/accept'].includes(pathname)) {
        const invite = mode === 'join' ? invitation(body?.token) : undefined;
        html(response, status, authPage({ mode, message, next: safeNext(body?.next), token: body?.token || '', invite: mode === 'join' ? invite ? { email: invite.email } : false : undefined }));
      } else json(response, status, { error: message, code });
    }
  });
  server.headersTimeout = 15_000; server.requestTimeout = 120_000; server.keepAliveTimeout = 5_000; server.maxRequestsPerSocket = 100;
  server.workspace = { dataDir, distDir };
  return server;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const port = Number(process.env.STUDIO_PORT || 5174), host = process.env.STUDIO_HOST || '127.0.0.1';
  const server = await createWorkspaceServer();
  server.listen(port, host, () => console.log(`Studio Mint team workspace: ${process.env.STUDIO_WORKSPACE_URL || `http://${host}:${port}`}\nPrivate data: ${server.workspace.dataDir}`));
  const shutdown = () => { server.close(() => process.exit(0)); setTimeout(() => process.exit(1), 10_000).unref(); };
  process.on('SIGINT', shutdown); process.on('SIGTERM', shutdown);
}
