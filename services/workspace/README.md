# Studio Mint internal workspace service

This is a separate Node.js service for the team application. It serves **only `dist-workspace`** and an authenticated project/team API. It does not serve the public website build, source directory, or private data directory.

The public website and this service can be built, hosted, restarted, and access-controlled independently. Do not publish the internal build directly on an unprotected static host: this service must sit in front of every internal HTML, JS, model, texture, font, and API request.

## Run locally

Requires Node.js 22.12+; Node.js 24 is used for validation.

```powershell
npm run build:workspace
node services/workspace/server.mjs
```

Open `http://127.0.0.1:5174`. The first visit presents first-administrator setup. There is **no seeded account or default password**. After setup, administrators can create invitation links from the team workspace. The recipient uses a single-use invitation to create their own account. Invitations are not automatically emailed.

The service binds to the loopback interface by default. Binding it to a network interface is an explicit deployment decision. Local development is HTTP; production sessions must use HTTPS.

## Configuration

| Variable | Default | Purpose |
| --- | --- | --- |
| `STUDIO_HOST` | `127.0.0.1` | Service listening interface. Use `0.0.0.0` inside an isolated container or behind a controlled proxy. |
| `STUDIO_PORT` | `5174` | Listening port. |
| `WORKSPACE_DIST_DIR` | `<repository>/dist-workspace` | Internal application build directory. |
| `STUDIO_DATA_DIR` | `<repository>/.studio-data/workspace` | Private, writable authentication/project storage. Must be outside the served build. |
| `STUDIO_WORKSPACE_URL` | Local `localhost`/`127.0.0.1` origins at the listening port | The exact production origin, e.g. `https://team.studiomint.example`. Required when using a nonlocal hostname/proxy. No path/query or credentials. |
| `STUDIO_SETUP_TOKEN` | None | A long random one-time bootstrap secret required for first-admin creation through a remote hostname. Supply it via a secret/environment injection; do not commit it. It does not become an account password. Remove it after successful setup. |
| `NODE_ENV` | Unset | Set to `production` for Secure cookies. HTTPS origins also enable Secure cookies. |
| `STUDIO_PROJECT_REVISIONS` | `3` | Retained full scene revisions per live project, 1–20. Optimistic revision checks apply independently of retention. |

Session lifetime is eight hours. Pending invitations expire after 48 hours. Passwords require 12–1024 characters. Authentication and invitation state persist across restarts. Disabling a member immediately invalidates their sessions; an administrator cannot disable their own account.

## Deploy as an internal service

1. Build the public site and workspace separately. Keep their deployment artifacts separate.
2. Place this service on a dedicated internal hostname such as `team.studiomint.example`, distinct from the public website hostname. Cookies are host-scoped, not port-scoped; using separate hostnames provides stronger cookie isolation than separate ports.
3. Put TLS termination and, where appropriate, your private network/VPN or identity-aware proxy in front of it. Forward the public `Host` header; configure the exact `STUDIO_WORKSPACE_URL`. The service does not trust caller-provided forwarding headers to bypass origin or first-setup checks.
4. Set `NODE_ENV=production`; ensure users reach it by HTTPS. Keep its listening port private to the reverse proxy. Set a generous but finite proxy upload limit compatible with the 120 MiB project request limit.
5. Persist `STUDIO_DATA_DIR` on an access-controlled volume. Back up that entire directory, including authentication state and project manifests/revisions. Keep backups outside the static build and web root.
6. Run **one writer process per data directory**. This implementation serializes changes inside that process; it is not a distributed database. Horizontal scaling requires a transactional database/object-storage implementation.
7. Monitor disk space and failed authentication at the gateway. The built-in sign-in limit is eight failed attempts per remote socket IP per 15 minutes, so a reverse proxy makes that limit shared by its clients. Apply user/client-specific gateway limits if needed.

The service enforces authentication itself even when a private proxy is also used. It is not a substitute for an external enterprise SSO/MFA provider; an OIDC integration can be added later without making the editor public.

## API contract

All API responses are JSON. Errors use `{ "error": "Readable message", "code": "stable_code" }`. Browser mutation requests must originate from the same configured workspace origin. There is no permissive CORS policy. API clients outside a browser must explicitly send that exact `Origin` header as well as their authenticated session cookie.

| Method/path | Behavior |
| --- | --- |
| `GET /healthz` | Public minimal health state. |
| `GET /api/session` | `{user, needsSetup}`; `user:null` when signed out. No password/session hashes are returned. |
| `POST /api/setup` | First administrator only: `{name,email,password,setupToken?}`. Local setup requires a loopback connection and local hostname; remote setup requires the configured bootstrap token. |
| `POST /api/login` | `{email,password}`. Sets an opaque HttpOnly, SameSite=Lax session cookie. Secure in production/HTTPS. |
| `POST /api/logout` | Revokes the current persisted session and clears its cookie. |
| `GET /api/team` | Administrator-only `{users,invites}` with safe metadata. |
| `POST /api/invites` | Administrator-only `{email?, role:"designer"|"admin"}`; returns `{url,expiresAt}`. Share the link directly with its intended recipient. |
| `POST /api/invites/accept` | `{token,name,email?,password}`. Enforces any bound invitation email, consumes the token once, creates the account and signs it in. |
| `PUT /api/team/:id` | Administrator-only `{disabled:boolean}`; invalidates disabled member sessions. |
| `GET /api/projects` | Shared team project summaries, including `revision` and `updatedBy`; no scene payload. |
| `POST /api/projects` | Creates a project from `{name,scene,thumbnail?,meta?}`. Server assigns its ID and revision 1. |
| `GET /api/projects/:id` | Full Studio Mint version 2 document with `revision`, `updatedBy` and an ETag. |
| `PUT /api/projects/:id` | `{name,scene,thumbnail?,meta?,revision}`. Required loaded revision; stale writes return HTTP 409 without overwriting the newer scene. |
| `DELETE /api/projects/:id` | Required `If-Match: "revision"`. Stale deletes return 409; missing revision returns 428. |

Every signed-in team member can read/edit team projects. Administration is restricted to administrators. Project-specific ACLs and simultaneous geometry merging are not implemented. A conflicting editor keeps its own unsaved scene and must offer backup/new-project/reload choices rather than silently retrying over a colleague's revision.

## Storage and recovery

- Passwords use salted scrypt hashes; raw passwords are not stored.
- Only SHA-256 hashes of random session and invitation tokens are stored. Cookies/invitation links carry the raw opaque token.
- Authentication data lives in `auth.json`, written through an atomic replacement. File permissions are requested as owner-only where the OS supports them; configure the host volume ACLs as appropriate.
- Project saves write an immutable `revision-N.json` first, then atomically publish `current.json`. Readers therefore see a complete published revision. Recent older snapshots are retained according to `STUDIO_PROJECT_REVISIONS`.
- Deletion marks the manifest deleted; it does not immediately erase recovery snapshots. Deleted projects are inaccessible through the application API. A privileged operator can recover from backups or retained snapshots. There is no self-service recycle-bin UI yet.
- Project snapshots include the existing embedded model/plan data. This preserves portable projects but can use substantial disk space. Content-addressed external asset storage is a future optimization.
- There is no standalone password reset email flow. Another active administrator can disable access; account recovery currently requires a documented operator procedure and private storage backup. Do not casually edit hashes or seed a shared password.

## Validation

```powershell
node --test services/workspace/server.test.mjs
```

The focused service tests use temporary data/build folders and ephemeral ports. They verify authentication and static isolation, no default password, host/origin enforcement, invitation roles and single use/expiry, shared-project conflicts, persisted sessions/projects, logout/disable revocation, login rate limits, production cookies and bootstrap-token requirements. They do not create an account in the real workspace data directory.
