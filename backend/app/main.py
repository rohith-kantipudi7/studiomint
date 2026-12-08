from __future__ import annotations

import ipaddress
import json
import re
import time
import uuid
from contextlib import asynccontextmanager
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Literal
from urllib.parse import urlsplit

from fastapi import Body, Depends, FastAPI, Header, Request, Response
from fastapi.exceptions import RequestValidationError
from fastapi.responses import FileResponse, HTMLResponse, JSONResponse
from pydantic import BaseModel, Field
from starlette.concurrency import run_in_threadpool

from .config import Settings
from .plans import PlanError, detect_walls
from .security import DUMMY_HASH, TOKEN_PATTERN, RateLimiter, check_password, hash_password, new_token, sha256
from .store import DEFAULT_WORKSPACE, ServiceError, Store, iso_now, safe_user

COOKIE = 'mint_team_session'
EMAIL = re.compile(r'^[^\s@]+@[^\s@]+\.[^\s@]+$')
THUMBNAIL = re.compile(r'^data:image/(?:png|jpeg|webp);base64,[A-Za-z0-9+/=\r\n]+$', re.I)
PROJECT_ID = re.compile(r'^[a-zA-Z0-9_-]{1,100}$')
PLAN_BYTES = 15 * 1024 * 1024
CSP = ("default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; "
       "font-src 'self' data:; connect-src 'self' blob: data:; worker-src 'self' blob:; object-src 'none'; "
       "base-uri 'self'; form-action 'self'; frame-ancestors 'none'")


class SetupBody(BaseModel):
    name: str = Field(max_length=200)
    email: str = Field(max_length=254)
    password: str = Field(max_length=1024)
    setupToken: str = Field('', max_length=256)


class LoginBody(BaseModel):
    email: str = Field(max_length=254)
    password: str = Field(max_length=1024)


class AcceptBody(BaseModel):
    token: str = Field(max_length=120)
    name: str = Field(max_length=200)
    password: str = Field(max_length=1024)
    email: str = Field('', max_length=254)


class InviteBody(BaseModel):
    email: str = Field('', max_length=254)
    role: Literal['admin', 'designer'] = 'designer'


class MemberUpdate(BaseModel):
    disabled: bool


class EnquiryBody(BaseModel):
    name: str = Field(max_length=200)
    email: str = Field(max_length=254)
    phone: str = Field('', max_length=40)
    vision: str = Field(max_length=4000)
    service: Literal['', 'Architecture', 'Interiors', 'Consultation'] = ''
    company: str = Field('', max_length=200)  # honeypot; people never see this field


class EnquiryStatus(BaseModel):
    status: Literal['new', 'replied', 'archived']


EVENT_NAMES = {'pageview', 'section_view', 'project_viewed', 'studio_open', 'design_created', 'design_discarded', 'plan_imported',
               'walls_traced', 'enquiry_sent', 'brief_downloaded', 'call_clicked', 'whatsapp_clicked'}


class EventBody(BaseModel):
    name: str = Field(max_length=40)
    path: str = Field('/', max_length=300)
    referrer: str = Field('', max_length=500)
    device: Literal['', 'mobile', 'tablet', 'desktop'] = ''
    props: dict[str, str | int | float | bool] = Field(default_factory=dict)


def clean_event(body: EventBody, own_host: str) -> dict:
    if body.name not in EVENT_NAMES:
        raise ServiceError(400, 'Unknown event.', 'invalid_event')
    path = body.path.split('?')[0].split('#')[0][:200]
    if not path.startswith('/'):
        path = '/'
    referrer = ''
    if body.referrer:
        host = urlsplit(body.referrer).hostname or ''
        referrer = '' if not host or host == own_host else host.removeprefix('www.')[:100]
    props = {str(k)[:30]: (v[:80] if isinstance(v, str) else v) for k, v in list(body.props.items())[:8]}
    return {'name': body.name, 'path': path, 'referrer': referrer, 'device': body.device, 'props': props}


def normalize_phone(value: str) -> str:
    value = value.strip()
    if not value:
        return ''
    digits = re.sub(r'\D', '', value)
    if not re.fullmatch(r'[+\d\s().-]{7,25}', value) or not 7 <= len(digits) <= 15:
        raise ServiceError(400, 'Check the phone number — or leave it blank.', 'invalid_phone')
    return value


class WorkspaceBody(BaseModel):
    name: str = Field(max_length=200)
    client: str = Field('', max_length=200)
    kind: Literal['residential', 'commercial', 'architecture', 'hospitality', 'other'] = 'residential'
    description: str = Field('', max_length=1000)

    def clean(self) -> dict:
        name = self.name.strip()[:80]
        if not name:
            raise ServiceError(400, 'Give the workspace a name.', 'invalid_workspace')
        return {'name': name, 'client': self.client.strip()[:80], 'kind': self.kind, 'description': self.description.strip()[:400]}


class MoveBody(BaseModel):
    workspaceId: str = Field(max_length=100)


def normalize_email(value: str) -> str:
    return value.strip().lower()


def validate_identity(name: str, email: str, password: str) -> tuple[str, str, str]:
    name, email = name.strip()[:80], normalize_email(email)
    if not name or not EMAIL.match(email):
        raise ServiceError(400, 'Enter your name and a valid work email.', 'invalid_identity')
    if not 12 <= len(password) <= 1024:
        raise ServiceError(400, 'Choose a password between 12 and 1024 characters.', 'invalid_password')
    return name, email, password


def validate_project(body: dict[str, Any]) -> dict:
    if not isinstance(body.get('scene'), dict):
        raise ServiceError(400, 'Choose a valid Studio Mint scene.', 'invalid_project')
    if body.get('format', 'studio-mint-project') != 'studio-mint-project':
        raise ServiceError(400, 'This is not a Studio Mint project.', 'invalid_project')
    if body.get('version', 3) not in (2, 3, 4):
        raise ServiceError(400, 'This Studio Mint project version is not supported.', 'invalid_project')
    meta = body.get('meta') if isinstance(body.get('meta'), dict) else {}
    if len(json.dumps(meta)) > 1_000_000:
        raise ServiceError(413, 'Project metadata is too large.', 'project_too_large')
    thumbnail = body.get('thumbnail') if isinstance(body.get('thumbnail'), str) and THUMBNAIL.match(body['thumbnail']) else ''
    if len(thumbnail) > 5_000_000:
        raise ServiceError(413, 'Use a smaller project thumbnail.', 'project_too_large')
    name = body.get('name').strip()[:80] if isinstance(body.get('name'), str) and body['name'].strip() else 'Untitled space'
    return {'name': name, 'scene': body['scene'], 'meta': meta, 'thumbnail': thumbnail}


def create_app(settings: Settings | None = None, clock=time.time) -> FastAPI:
    settings = settings or Settings()
    store = Store(settings.data_dir / 'db', settings.max_revisions)
    login_limiter = RateLimiter(8, 15 * 60)
    enquiry_limiter = RateLimiter(5, 60 * 60)
    plan_limiter = RateLimiter(30, 60 * 60)
    event_limiter = RateLimiter(600, 60 * 60)

    @asynccontextmanager
    async def lifespan(_app):
        yield
        store.close()

    app = FastAPI(title='Studio Mint API', docs_url=None, redoc_url=None, openapi_url=None, lifespan=lifespan)
    app.state.store, app.state.settings = store, settings

    @app.middleware('http')
    async def guard(request: Request, call_next):
        path = request.url.path
        if path.startswith('/api/'):
            limit = settings.max_project_bytes if path.startswith('/api/projects') else PLAN_BYTES if path.startswith('/api/plans') else settings.max_small_bytes
            length = request.headers.get('content-length')
            if length and (not length.isdigit() or int(length) > limit):
                return error_response(ServiceError(413, 'This request is too large.', 'request_too_large'))
            if request.method not in ('GET', 'HEAD', 'OPTIONS'):
                # Browsers always send Origin on mutations; cross-site pages cannot forge it.
                if request.headers.get('origin', '').rstrip('/') not in settings.allowed_origins:
                    return error_response(ServiceError(403, 'Open this action from Studio Mint.', 'origin_mismatch'))
        response = await call_next(request)
        response.headers.setdefault('X-Content-Type-Options', 'nosniff')
        response.headers.setdefault('Referrer-Policy', 'strict-origin-when-cross-origin')
        response.headers.setdefault('X-Frame-Options', 'DENY')
        response.headers.setdefault('Content-Security-Policy', CSP)
        if path.startswith('/api/'):
            response.headers['Cache-Control'] = 'private, no-store'
        if settings.secure_cookies:
            response.headers.setdefault('Strict-Transport-Security', 'max-age=31536000')
        return response

    def error_response(error: ServiceError) -> JSONResponse:
        return JSONResponse({'error': error.message, 'code': error.code}, status_code=error.status)

    @app.exception_handler(ServiceError)
    async def service_error(_request: Request, error: ServiceError):
        return error_response(error)

    @app.exception_handler(RequestValidationError)
    async def validation_error(_request: Request, _error: RequestValidationError):
        return error_response(ServiceError(400, 'Check the details and try again.', 'invalid_request'))

    def client_key(request: Request) -> str:
        return request.client.host if request.client else 'unknown'

    def session_token(request: Request) -> str | None:
        value = request.cookies.get(COOKIE)
        return value if value and re.match(TOKEN_PATTERN, value) else None

    def current_user(request: Request):
        token = session_token(request)
        return store.user_for_session(sha256(token), clock()) if token else None

    def require_user(request: Request):
        user = current_user(request)
        if user is None:
            raise ServiceError(401, 'Sign in to your team workspace.', 'sign_in_required')
        return user

    def require_admin(user=Depends(require_user)):
        if user['role'] != 'admin':
            raise ServiceError(403, 'Only studio administrators can manage the team.', 'admin_required')
        return user

    def set_cookie(response: Response, token: str) -> None:
        response.set_cookie(COOKIE, token, max_age=settings.session_seconds, path='/', httponly=True,
                            samesite='lax', secure=settings.secure_cookies)

    def start_session(db, request: Request, response: Response, user_id: str) -> None:
        token, old = new_token(), session_token(request)
        store.create_session(db, user_id, sha256(token), clock(), settings.session_seconds, sha256(old) if old else None)
        set_cookie(response, token)

    def find_invite(db, token: str):
        if not isinstance(token, str) or not re.match(TOKEN_PATTERN, token):
            return None
        return db.execute('SELECT * FROM invites WHERE token_hash = ? AND expires_at > ? AND used_at IS NULL',
                          (sha256(token), clock())).fetchone()

    # Session and onboarding
    @app.get('/api/healthz')
    def healthz():
        return {'status': 'ok'}

    @app.get('/api/session')
    def session(request: Request):
        return {'user': safe_user(current_user(request)), 'needsSetup': store.user_count() == 0}

    @app.post('/api/setup', status_code=201)
    def setup(body: SetupBody, request: Request, response: Response):
        if store.user_count():
            raise ServiceError(409, 'This studio is already set up. Sign in or request an invitation.', 'already_configured')
        local = not settings.production and is_loopback(client_key(request))
        if not local and (not settings.setup_token or sha256(body.setupToken) != sha256(settings.setup_token)):
            raise ServiceError(403, 'Remote first-time setup requires the administrator setup token.', 'setup_token_required')
        name, email, password = validate_identity(body.name, body.email, body.password)
        secret = hash_password(password)
        with store.tx() as db:
            if db.execute('SELECT 1 FROM users').fetchone():
                raise ServiceError(409, 'This studio is already set up. Sign in or request an invitation.', 'already_configured')
            user_id = str(uuid.uuid4())
            db.execute('INSERT INTO users VALUES (?, ?, ?, ?, ?, 0, ?)', (user_id, name, email, 'admin', secret, iso_now()))
            start_session(db, request, response, user_id)
        return {'user': safe_user(store.one('SELECT * FROM users WHERE id = ?', user_id))}

    @app.post('/api/login')
    def login(body: LoginBody, request: Request, response: Response):
        key = client_key(request)
        if not login_limiter.hit(key):
            raise ServiceError(429, 'Too many sign-in attempts. Try again in 15 minutes.', 'rate_limited')
        user = store.one('SELECT * FROM users WHERE email = ?', normalize_email(body.email))
        verified = check_password(body.password, user['password'] if user else DUMMY_HASH)
        if not verified or user is None or user['disabled']:
            raise ServiceError(401, 'Your email or password did not match.', 'invalid_credentials')
        with store.tx() as db:
            start_session(db, request, response, user['id'])
        login_limiter.reset(key)
        return {'user': safe_user(user)}

    @app.get('/api/invites/{token}')
    def invite_preview(token: str):
        with store.lock:
            invite = find_invite(store.db, token)
        if invite is None:
            raise ServiceError(410, 'This invitation expired or has already been used.', 'invalid_invitation')
        return {'email': invite['email'], 'role': invite['role']}

    @app.post('/api/invites/accept', status_code=201)
    def accept_invite(body: AcceptBody, request: Request, response: Response):
        with store.lock:
            preview = find_invite(store.db, body.token)
        if preview is None:
            raise ServiceError(410, 'This invitation expired or has already been used.', 'invalid_invitation')
        if preview['email'] and body.email and normalize_email(body.email) != preview['email']:
            raise ServiceError(400, 'Use the email address on your invitation.', 'invitation_email_mismatch')
        name, email, password = validate_identity(body.name, preview['email'] or body.email, body.password)
        secret = hash_password(password)
        with store.tx() as db:
            invite = find_invite(db, body.token)
            if invite is None:
                raise ServiceError(410, 'This invitation expired or has already been used.', 'invalid_invitation')
            if db.execute('SELECT 1 FROM users WHERE email = ?', (email,)).fetchone():
                raise ServiceError(409, 'This email already has a team account. Sign in instead.', 'email_exists')
            user_id = str(uuid.uuid4())
            db.execute('INSERT INTO users VALUES (?, ?, ?, ?, ?, 0, ?)', (user_id, name, email, invite['role'], secret, iso_now()))
            db.execute('UPDATE invites SET used_at = ?, used_by = ? WHERE id = ?', (clock(), user_id, invite['id']))
            start_session(db, request, response, user_id)
        return {'user': safe_user(store.one('SELECT * FROM users WHERE id = ?', user_id))}

    @app.post('/api/logout')
    def logout(request: Request, response: Response, _user=Depends(require_user)):
        with store.tx() as db:
            db.execute('DELETE FROM sessions WHERE token_hash = ?', (sha256(session_token(request) or ''),))
        response.delete_cookie(COOKIE, path='/', httponly=True, samesite='lax', secure=settings.secure_cookies)
        return {'ok': True}

    # Team administration
    @app.get('/api/team')
    def team(_admin=Depends(require_admin)):
        users = [safe_user(row) for row in store.all('SELECT * FROM users ORDER BY created_at')]
        invites = [{'id': r['id'], 'email': r['email'], 'role': r['role'], 'createdAt': r['created_at'], 'expiresAt': r['expires_at']}
                   for r in store.all('SELECT * FROM invites WHERE used_at IS NULL AND expires_at > ?', clock())]
        return {'users': users, 'invites': invites}

    @app.post('/api/invites', status_code=201)
    def create_invite(body: InviteBody, request: Request, admin=Depends(require_admin)):
        email = normalize_email(body.email)
        if email and not EMAIL.match(email):
            raise ServiceError(400, 'Choose a valid team role and invitation email.', 'invalid_invitation')
        token, now = new_token(), clock()
        with store.tx() as db:
            if email and db.execute('SELECT 1 FROM users WHERE email = ?', (email,)).fetchone():
                raise ServiceError(409, 'This email already has a team account.', 'email_exists')
            db.execute('DELETE FROM invites WHERE expires_at <= ?', (now,))
            db.execute('INSERT INTO invites VALUES (?, ?, ?, ?, ?, ?, ?, NULL, NULL)',
                       (str(uuid.uuid4()), sha256(token), email, body.role, now, now + settings.invite_seconds, admin['id']))
        origin = request.headers['origin'].rstrip('/')
        return {'url': f'{origin}/team/join?token={token}', 'expiresAt': now + settings.invite_seconds}

    @app.put('/api/team/{member_id}')
    def update_member(member_id: str, body: MemberUpdate, admin=Depends(require_admin)):
        if member_id == admin['id']:
            raise ServiceError(400, 'You cannot disable your own administrator account.', 'self_disable')
        with store.tx() as db:
            if db.execute('UPDATE users SET disabled = ? WHERE id = ?', (int(body.disabled), member_id)).rowcount == 0:
                raise ServiceError(404, 'This member could not be found.', 'member_not_found')
            if body.disabled:
                db.execute('DELETE FROM sessions WHERE user_id = ?', (member_id,))
        return {'user': safe_user(store.one('SELECT * FROM users WHERE id = ?', member_id))}

    # Workspaces group a client's or a building's projects.
    @app.get('/api/workspaces')
    def list_workspaces(_user=Depends(require_user)):
        return store.list_workspaces()

    @app.post('/api/workspaces', status_code=201)
    def create_workspace(body: WorkspaceBody, user=Depends(require_user)):
        return store.create_workspace(body.clean(), user)

    @app.put('/api/workspaces/{wid}')
    def update_workspace(wid: str, body: WorkspaceBody, _user=Depends(require_user)):
        return store.update_workspace(project_id(wid), body.clean())

    @app.delete('/api/workspaces/{wid}')
    def delete_workspace(wid: str, _user=Depends(require_user)):
        store.delete_workspace(project_id(wid))
        return {'ok': True}

    # Projects
    def project_id(value: str) -> str:
        if not PROJECT_ID.match(value):
            raise ServiceError(400, 'Choose a valid project.', 'invalid_project_id')
        return value

    @app.get('/api/projects')
    def list_projects(workspace: str = '', _user=Depends(require_user)):
        return store.list_projects(project_id(workspace) if workspace else None)

    @app.post('/api/projects', status_code=201)
    def create_project(body: dict[str, Any] = Body(...), user=Depends(require_user)):
        workspace = body.get('workspaceId') if isinstance(body.get('workspaceId'), str) and body.get('workspaceId') else DEFAULT_WORKSPACE
        return store.create_project(validate_project(body), user, project_id(workspace))

    @app.put('/api/projects/{pid}/workspace')
    def move_project(pid: str, body: MoveBody, _user=Depends(require_user)):
        return store.move_project(project_id(pid), project_id(body.workspaceId))

    @app.get('/api/projects/{pid}')
    def get_project(pid: str, response: Response, _user=Depends(require_user)):
        project = store.get_project(project_id(pid))
        response.headers['ETag'] = f'"{project["revision"]}"'
        return project

    @app.put('/api/projects/{pid}')
    def update_project(pid: str, body: dict[str, Any] = Body(...), user=Depends(require_user)):
        return store.update_project(project_id(pid), body.get('revision'), validate_project(body), user)

    @app.delete('/api/projects/{pid}')
    def delete_project(pid: str, if_match: str = Header('', alias='if-match'), _user=Depends(require_user)):
        match = re.match(r'^"?(\d+)"?$', if_match)
        store.delete_project(project_id(pid), int(match.group(1)) if match else None)
        return {'ok': True}

    # Public enquiries
    @app.post('/api/enquiries', status_code=201)
    def create_enquiry(body: EnquiryBody, request: Request):
        if body.company:
            return {'ok': True}
        if not enquiry_limiter.hit(client_key(request)):
            raise ServiceError(429, 'Thank you — we already have your note. Please try again a little later.', 'rate_limited')
        name, email, vision = body.name.strip()[:80], normalize_email(body.email), body.vision.strip()[:2000]
        if not name or not EMAIL.match(email) or len(email) > 120 or not vision:
            raise ServiceError(400, 'Add your name, a valid email and a few words about your space.', 'invalid_enquiry')
        store.create_enquiry(name, email, body.service, vision, normalize_phone(body.phone))
        return {'ok': True}

    @app.get('/api/enquiries')
    def list_enquiries(_user=Depends(require_user)):
        return store.list_enquiries()

    @app.put('/api/enquiries/{enquiry_id}')
    def update_enquiry(enquiry_id: str, body: EnquiryStatus, _user=Depends(require_user)):
        store.set_enquiry_status(enquiry_id, body.status)
        return {'ok': True}

    # First-party analytics: honours Do Not Track / Global Privacy Control and never stores addresses.
    @app.post('/api/events', status_code=204)
    def record_event(body: EventBody, request: Request):
        if request.headers.get('dnt') == '1' or request.headers.get('sec-gpc') == '1':
            return Response(status_code=204)
        if not event_limiter.hit(client_key(request)):
            return Response(status_code=204)
        event = clean_event(body, urlsplit(request.headers.get('origin', '')).hostname or '')
        fingerprint = f"{client_key(request)}|{request.headers.get('user-agent', '')[:300]}"
        store.record_event(today(), event['name'], event['path'], event['referrer'], fingerprint, event['device'], event['props'])
        return Response(status_code=204)

    @app.get('/api/analytics')
    def analytics(days: int = 30, _user=Depends(require_user)):
        return store.analytics(today(), min(max(days, 1), 365))

    def today() -> str:
        return datetime.fromtimestamp(clock(), timezone.utc).date().isoformat()

    # Plan tracing is open to guests designing in their browser; it stores nothing.
    @app.post('/api/plans/detect')
    async def detect_plan(request: Request):
        if request.headers.get('content-type', '').split(';')[0] not in ('image/png', 'image/jpeg', 'image/webp'):
            raise ServiceError(415, 'Send a PNG, JPG or WebP plan image.', 'unsupported_content_type')
        if not plan_limiter.hit(client_key(request)):
            raise ServiceError(429, 'Plenty of plans traced for now. Try again in a little while.', 'rate_limited')
        data = bytearray()
        async for chunk in request.stream():
            data.extend(chunk)
            if len(data) > PLAN_BYTES:
                raise ServiceError(413, 'This plan image is too large.', 'request_too_large')
        try:
            return await run_in_threadpool(detect_walls, bytes(data))
        except PlanError as error:
            raise ServiceError(400, str(error), 'invalid_plan') from error

    @app.api_route('/api/{rest:path}', methods=['GET', 'POST', 'PUT', 'DELETE'])
    def api_not_found(rest: str):
        raise ServiceError(404, 'This endpoint was not found.', 'not_found')

    # Built web app (production). Vite serves it during development.
    @app.get('/{rest:path}', include_in_schema=False)
    def web(rest: str):
        root = settings.web_dist
        index = root / 'index.html'
        if not index.is_file():
            return HTMLResponse('<!doctype html><title>Studio Mint</title><p>Build the web app with <code>npm run build</code> in <code>web/</code>.</p>', 503)
        target = (root / rest).resolve()
        if rest and target.is_file() and root in target.parents and not any(part.startswith('.') for part in Path(rest).parts):
            immutable = rest.startswith('assets/')
            return FileResponse(target, headers={'Cache-Control': 'public, max-age=31536000, immutable' if immutable else 'public, max-age=3600'})
        if Path(rest).suffix:
            return JSONResponse({'error': 'This file was not found.', 'code': 'not_found'}, 404)
        return FileResponse(index, headers={'Cache-Control': 'no-cache'})

    return app


def is_loopback(host: str) -> bool:
    try:
        return ipaddress.ip_address(host).is_loopback
    except ValueError:
        return False
