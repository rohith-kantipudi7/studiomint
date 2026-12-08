import re

import pytest
from fastapi.testclient import TestClient

from app.config import Settings
from app.main import create_app

ORIGIN = 'http://127.0.0.1:5173'
ADMIN = {'name': 'Asha Rao', 'email': 'asha@studiomint.in', 'password': 'correct horse battery'}


class Clock:
    def __init__(self):
        self.now = 1_800_000_000.0

    def __call__(self):
        return self.now


@pytest.fixture()
def env(tmp_path):
    clock = Clock()
    settings = Settings(data_dir=tmp_path / 'data', web_dist=tmp_path / 'dist')
    app = create_app(settings, clock=clock)
    with TestClient(app, client=('127.0.0.1', 50000), headers={'origin': ORIGIN}) as client:
        yield client, app, clock


def remote(app):
    return TestClient(app, client=('203.0.113.9', 50000), headers={'origin': ORIGIN})


def setup_admin(client):
    response = client.post('/api/setup', json=ADMIN)
    assert response.status_code == 201, response.text
    return response.json()['user']


def test_first_admin_setup_is_local_only_and_once(env):
    client, app, _ = env
    assert client.get('/api/session').json() == {'user': None, 'needsSetup': True}
    assert remote(app).post('/api/setup', json=ADMIN).json()['code'] == 'setup_token_required'
    user = setup_admin(client)
    assert user['role'] == 'admin' and 'password' not in user
    assert client.get('/api/session').json()['user']['email'] == ADMIN['email']
    assert client.post('/api/setup', json=ADMIN).status_code == 409


def test_session_cookie_is_http_only(env):
    client, _, _ = env
    response = client.post('/api/setup', json=ADMIN)
    cookie = response.headers['set-cookie']
    assert 'HttpOnly' in cookie and 'SameSite=lax' in cookie and 'Max-Age=28800' in cookie


def test_mutations_require_studio_origin(env):
    client, _, _ = env
    response = client.post('/api/setup', json=ADMIN, headers={'origin': 'https://evil.example'})
    assert response.status_code == 403 and response.json()['code'] == 'origin_mismatch'


def test_weak_password_rejected(env):
    client, _, _ = env
    assert client.post('/api/setup', json={**ADMIN, 'password': 'short'}).json()['code'] == 'invalid_password'


def test_login_logout_and_throttle(env):
    client, app, _ = env
    setup_admin(client)
    client.post('/api/logout')
    assert client.get('/api/session').json()['user'] is None
    assert client.post('/api/login', json={'email': 'ASHA@studiomint.in', 'password': ADMIN['password']}).status_code == 200
    other = remote(app)
    for _ in range(8):
        assert other.post('/api/login', json={'email': ADMIN['email'], 'password': 'wrong password!'}).status_code == 401
    assert other.post('/api/login', json={'email': ADMIN['email'], 'password': ADMIN['password']}).status_code == 429


def test_invitation_lifecycle_and_expiry(env):
    client, app, clock = env
    setup_admin(client)
    invite = client.post('/api/invites', json={'email': 'dev@studiomint.in', 'role': 'designer'}).json()
    token = re.search(r'token=([\w-]+)', invite['url']).group(1)
    assert invite['url'].startswith(f'{ORIGIN}/team/join?token=')
    member = remote(app)
    assert member.get(f'/api/invites/{token}').json() == {'email': 'dev@studiomint.in', 'role': 'designer'}
    mismatch = member.post('/api/invites/accept', json={'token': token, 'name': 'Dev', 'email': 'x@y.in', 'password': 'a long enough secret'})
    assert mismatch.json()['code'] == 'invitation_email_mismatch'
    joined = member.post('/api/invites/accept', json={'token': token, 'name': 'Dev', 'password': 'a long enough secret'})
    assert joined.status_code == 201 and joined.json()['user']['role'] == 'designer'
    assert member.get('/api/team').status_code == 403
    assert member.post('/api/invites/accept', json={'token': token, 'name': 'Dev', 'password': 'a long enough secret'}).status_code == 410
    late = client.post('/api/invites', json={}).json()
    clock.now += 49 * 3600
    late_token = late['url'].split('token=')[1]
    assert member.get(f'/api/invites/{late_token}').status_code == 410


def test_disabling_member_ends_their_sessions(env):
    client, app, _ = env
    setup_admin(client)
    token = client.post('/api/invites', json={}).json()['url'].split('token=')[1]
    member = remote(app)
    user = member.post('/api/invites/accept', json={'token': token, 'name': 'Dev', 'email': 'dev@studiomint.in', 'password': 'a long enough secret'}).json()['user']
    assert client.put(f'/api/team/{user["id"]}', json={'disabled': True}).status_code == 200
    assert member.get('/api/projects').status_code == 401
    me = client.get('/api/session').json()['user']
    assert client.put(f'/api/team/{me["id"]}', json={'disabled': True}).json()['code'] == 'self_disable'


def test_sessions_expire(env):
    client, _, clock = env
    setup_admin(client)
    clock.now += 8 * 3600 + 1
    assert client.get('/api/projects').status_code == 401


def test_project_revisions_and_conflicts(env):
    client, _, _ = env
    setup_admin(client)
    assert client.post('/api/projects', json={'scene': []}).json()['code'] == 'invalid_project'
    created = client.post('/api/projects', json={'name': 'Courtyard', 'scene': {'room': {'width': 6}}, 'version': 3}).json()
    assert created['revision'] == 1 and created['updatedBy']['name'] == ADMIN['name']
    pid = created['id']
    assert client.get(f'/api/projects/{pid}').headers['etag'] == '"1"'
    saved = client.put(f'/api/projects/{pid}', json={'name': 'Courtyard', 'scene': {'room': {'width': 7}}, 'revision': 1}).json()
    assert saved['revision'] == 2 and saved['scene']['room']['width'] == 7
    stale = client.put(f'/api/projects/{pid}', json={'name': 'Courtyard', 'scene': {}, 'revision': 1})
    assert stale.status_code == 409 and stale.json()['code'] == 'revision_conflict'
    assert client.put(f'/api/projects/{pid}', json={'scene': {}}).status_code == 428
    assert [p['name'] for p in client.get('/api/projects').json()] == ['Courtyard']
    assert client.delete(f'/api/projects/{pid}', headers={'if-match': '"1"'}).status_code == 409
    assert client.delete(f'/api/projects/{pid}', headers={'if-match': '"2"'}).status_code == 200
    assert client.get(f'/api/projects/{pid}').status_code == 404


def test_workspaces_group_projects(env):
    client, _, _ = env
    assert client.get('/api/workspaces').status_code == 401
    setup_admin(client)
    library = client.get('/api/workspaces').json()
    assert [w['id'] for w in library] == ['studio']
    assert client.post('/api/workspaces', json={'name': '  '}).json()['code'] == 'invalid_workspace'
    villa = client.post('/api/workspaces', json={'name': 'Reddy villa', 'client': 'The Reddys', 'kind': 'architecture'}).json()
    assert villa['projects'] == 0 and villa['createdBy']['name'] == ADMIN['name']
    plan = client.post('/api/projects', json={'name': 'Ground floor', 'scene': {}, 'version': 4, 'workspaceId': villa['id']}).json()
    loose = client.post('/api/projects', json={'name': 'Mood study', 'scene': {}}).json()
    assert plan['workspaceId'] == villa['id'] and loose['workspaceId'] == 'studio'
    assert [p['name'] for p in client.get(f'/api/projects?workspace={villa["id"]}').json()] == ['Ground floor']
    assert client.post('/api/projects', json={'scene': {}, 'workspaceId': 'missing'}).status_code == 404
    assert client.delete(f'/api/workspaces/{villa["id"]}').json()['code'] == 'workspace_not_empty'
    assert client.put(f'/api/projects/{plan["id"]}/workspace', json={'workspaceId': 'studio'}).json()['workspaceId'] == 'studio'
    renamed = client.put(f'/api/workspaces/{villa["id"]}', json={'name': 'Reddy villa — phase 2', 'kind': 'architecture'}).json()
    assert renamed['name'] == 'Reddy villa — phase 2' and renamed['projects'] == 0
    assert client.delete(f'/api/workspaces/{villa["id"]}').status_code == 200
    assert client.delete('/api/workspaces/studio').json()['code'] == 'default_workspace'
    assert {w['id']: w['projects'] for w in client.get('/api/workspaces').json()} == {'studio': 2}


def test_projects_require_sign_in(env):
    client, _, _ = env
    assert client.get('/api/projects').status_code == 401


def test_public_enquiries_are_validated_throttled_and_private(env):
    client, app, _ = env
    visitor = remote(app)
    good = {'name': 'Meera', 'email': 'meera@example.com', 'vision': 'A calm two-bedroom home.', 'service': 'Interiors'}
    assert visitor.post('/api/enquiries', json={**good, 'email': 'nope'}).status_code == 400
    assert visitor.post('/api/enquiries', json={**good, 'company': 'bot'}).status_code == 201
    for _ in range(4):
        assert visitor.post('/api/enquiries', json=good).status_code == 201
    assert visitor.post('/api/enquiries', json=good).status_code == 429
    assert visitor.get('/api/enquiries').status_code == 401
    setup_admin(client)
    enquiries = client.get('/api/enquiries').json()
    assert len(enquiries) == 4 and enquiries[0]['status'] == 'new'
    assert client.put(f'/api/enquiries/{enquiries[0]["id"]}', json={'status': 'replied'}).status_code == 200


def test_oversized_requests_rejected(env):
    client, _, _ = env
    response = client.post('/api/login', content=b'{"x":"' + b'a' * 40_000 + b'"}', headers={'content-type': 'application/json'})
    assert response.status_code == 413


def test_security_headers(env):
    client, _, _ = env
    headers = client.get('/api/session').headers
    assert headers['x-frame-options'] == 'DENY' and headers['cache-control'] == 'private, no-store'
    assert "frame-ancestors 'none'" in headers['content-security-policy']


def test_spa_fallback_without_traversal(env, tmp_path):
    client, _, _ = env
    assert client.get('/').status_code == 503
    dist = tmp_path / 'dist'
    (dist / 'assets').mkdir(parents=True)
    (dist / 'index.html').write_text('<div id=root></div>')
    (dist / 'assets' / 'a.js').write_text('1')
    assert client.get('/studio').text == '<div id=root></div>'
    assert client.get('/assets/a.js').headers['cache-control'].endswith('immutable')
    assert client.get('/../data/db/studio.db').status_code in (404, 200)
    assert b'SQLite' not in client.get('/..%2Fdata%2Fdb%2Fstudio.db').content
