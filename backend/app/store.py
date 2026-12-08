from __future__ import annotations

import hashlib
import json
import secrets
import sqlite3
import threading
import uuid
from datetime import date, datetime, timedelta, timezone
from pathlib import Path
from typing import Any

EVENT_RETENTION_DAYS = 400

SCHEMA = """
CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY, name TEXT NOT NULL, email TEXT NOT NULL UNIQUE, role TEXT NOT NULL,
  password TEXT NOT NULL, disabled INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id), created_at REAL NOT NULL, expires_at REAL NOT NULL
);
CREATE TABLE IF NOT EXISTS invites (
  id TEXT PRIMARY KEY, token_hash TEXT NOT NULL UNIQUE, email TEXT NOT NULL DEFAULT '', role TEXT NOT NULL,
  created_at REAL NOT NULL, expires_at REAL NOT NULL, invited_by TEXT NOT NULL, used_at REAL, used_by TEXT
);
CREATE TABLE IF NOT EXISTS projects (
  id TEXT PRIMARY KEY, name TEXT NOT NULL, created_at TEXT NOT NULL, updated_at TEXT NOT NULL,
  thumbnail TEXT NOT NULL DEFAULT '', meta TEXT NOT NULL DEFAULT '{}', revision INTEGER NOT NULL,
  updated_by TEXT NOT NULL DEFAULT '{}', deleted_at TEXT
);
CREATE TABLE IF NOT EXISTS project_revisions (
  project_id TEXT NOT NULL REFERENCES projects(id), revision INTEGER NOT NULL, scene TEXT NOT NULL,
  PRIMARY KEY (project_id, revision)
);
CREATE TABLE IF NOT EXISTS enquiries (
  id TEXT PRIMARY KEY, name TEXT NOT NULL, email TEXT NOT NULL, service TEXT NOT NULL DEFAULT '',
  vision TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'new', created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS workspaces (
  id TEXT PRIMARY KEY, name TEXT NOT NULL, client TEXT NOT NULL DEFAULT '', kind TEXT NOT NULL DEFAULT 'residential',
  description TEXT NOT NULL DEFAULT '', created_at TEXT NOT NULL, created_by TEXT NOT NULL DEFAULT '{}', deleted_at TEXT
);
CREATE TABLE IF NOT EXISTS events (
  id INTEGER PRIMARY KEY AUTOINCREMENT, at TEXT NOT NULL, day TEXT NOT NULL, name TEXT NOT NULL, path TEXT NOT NULL DEFAULT '',
  referrer TEXT NOT NULL DEFAULT '', visitor TEXT NOT NULL, device TEXT NOT NULL DEFAULT '', props TEXT NOT NULL DEFAULT '{}'
);
CREATE INDEX IF NOT EXISTS events_day ON events(day, name);
CREATE TABLE IF NOT EXISTS salts (day TEXT PRIMARY KEY, value TEXT NOT NULL);
"""
WORKSPACE_KINDS = ('residential', 'commercial', 'architecture', 'hospitality', 'other')
DEFAULT_WORKSPACE = 'studio'


def iso_now() -> str:
    return datetime.now(timezone.utc).isoformat(timespec='milliseconds').replace('+00:00', 'Z')


class ServiceError(Exception):
    def __init__(self, status: int, message: str, code: str = 'request_failed'):
        super().__init__(message)
        self.status, self.message, self.code = status, message, code


def safe_user(row: sqlite3.Row | None) -> dict | None:
    if row is None:
        return None
    return {'id': row['id'], 'name': row['name'], 'email': row['email'], 'role': row['role'],
            'disabled': bool(row['disabled']), 'createdAt': row['created_at']}


def project_summary(row: sqlite3.Row) -> dict:
    return {'id': row['id'], 'name': row['name'], 'createdAt': row['created_at'], 'updatedAt': row['updated_at'],
            'thumbnail': row['thumbnail'], 'meta': json.loads(row['meta']), 'revision': row['revision'],
            'updatedBy': json.loads(row['updated_by']), 'workspaceId': row['workspace_id']}


def workspace_summary(row: sqlite3.Row) -> dict:
    return {'id': row['id'], 'name': row['name'], 'client': row['client'], 'kind': row['kind'], 'description': row['description'],
            'createdAt': row['created_at'], 'createdBy': json.loads(row['created_by']),
            'projects': row['projects'], 'updatedAt': row['updated_at'] or row['created_at'], 'cover': row['cover'] or ''}


class Store:
    """Single-process SQLite store; one lock serialises writers so revision checks are atomic."""

    def __init__(self, data_dir: Path, max_revisions: int = 5):
        data_dir.mkdir(parents=True, exist_ok=True)
        self.max_revisions = max_revisions
        self.lock = threading.RLock()
        self.db = sqlite3.connect(data_dir / 'studio.db', check_same_thread=False, isolation_level=None)
        self.db.row_factory = sqlite3.Row
        self.db.execute('PRAGMA journal_mode=WAL')
        self.db.execute('PRAGMA foreign_keys=ON')
        self.db.executescript(SCHEMA)
        columns = {row['name'] for row in self.db.execute('PRAGMA table_info(projects)')}
        if 'workspace_id' not in columns:
            self.db.execute('ALTER TABLE projects ADD COLUMN workspace_id TEXT')
        if 'phone' not in {row['name'] for row in self.db.execute('PRAGMA table_info(enquiries)')}:
            self.db.execute("ALTER TABLE enquiries ADD COLUMN phone TEXT NOT NULL DEFAULT ''")
        if not self.db.execute('SELECT 1 FROM workspaces WHERE id = ?', (DEFAULT_WORKSPACE,)).fetchone():
            self.db.execute('INSERT INTO workspaces (id, name, kind, description, created_at) VALUES (?, ?, ?, ?, ?)',
                            (DEFAULT_WORKSPACE, 'Studio library', 'other', 'Concepts, references and work in progress.', iso_now()))
        self.db.execute('UPDATE projects SET workspace_id = ? WHERE workspace_id IS NULL', (DEFAULT_WORKSPACE,))

    def close(self) -> None:
        self.db.close()

    def tx(self):
        store = self

        class _Tx:
            def __enter__(self):
                store.lock.acquire()
                store.db.execute('BEGIN IMMEDIATE')
                return store.db

            def __exit__(self, exc_type, exc, tb):
                try:
                    store.db.execute('ROLLBACK' if exc_type else 'COMMIT')
                finally:
                    store.lock.release()
                return False

        return _Tx()

    def one(self, sql: str, *args) -> sqlite3.Row | None:
        with self.lock:
            return self.db.execute(sql, args).fetchone()

    def all(self, sql: str, *args) -> list[sqlite3.Row]:
        with self.lock:
            return self.db.execute(sql, args).fetchall()

    # Users and sessions
    def user_count(self) -> int:
        return self.one('SELECT COUNT(*) AS n FROM users')['n']

    def user_for_session(self, token_hash: str, now: float) -> sqlite3.Row | None:
        return self.one('SELECT u.* FROM sessions s JOIN users u ON u.id = s.user_id '
                        'WHERE s.token_hash = ? AND s.expires_at > ? AND u.disabled = 0', token_hash, now)

    def create_session(self, db: sqlite3.Connection, user_id: str, token_hash: str, now: float, ttl: int,
                       replaces: str | None = None) -> None:
        db.execute('DELETE FROM sessions WHERE expires_at <= ? OR token_hash = ?', (now, replaces or ''))
        db.execute('INSERT INTO sessions VALUES (?, ?, ?, ?)', (token_hash, user_id, now, now + ttl))

    # Workspaces
    def list_workspaces(self) -> list[dict]:
        rows = self.all(
            'SELECT w.*, COUNT(p.id) AS projects, MAX(p.updated_at) AS updated_at, '
            '(SELECT thumbnail FROM projects q WHERE q.workspace_id = w.id AND q.deleted_at IS NULL ORDER BY q.updated_at DESC LIMIT 1) AS cover '
            'FROM workspaces w LEFT JOIN projects p ON p.workspace_id = w.id AND p.deleted_at IS NULL '
            'WHERE w.deleted_at IS NULL GROUP BY w.id ORDER BY (w.id = ?) DESC, COALESCE(MAX(p.updated_at), w.created_at) DESC', DEFAULT_WORKSPACE)
        return [workspace_summary(row) for row in rows]

    def require_workspace(self, db: sqlite3.Connection, workspace_id: str) -> None:
        if not db.execute('SELECT 1 FROM workspaces WHERE id = ? AND deleted_at IS NULL', (workspace_id,)).fetchone():
            raise ServiceError(404, 'This workspace could not be found.', 'workspace_not_found')

    def create_workspace(self, fields: dict, actor: sqlite3.Row) -> dict:
        workspace_id = str(uuid.uuid4())
        with self.tx() as db:
            db.execute('INSERT INTO workspaces (id, name, client, kind, description, created_at, created_by) VALUES (?, ?, ?, ?, ?, ?, ?)',
                       (workspace_id, fields['name'], fields['client'], fields['kind'], fields['description'], iso_now(),
                        json.dumps({'id': actor['id'], 'name': actor['name']})))
        return next(w for w in self.list_workspaces() if w['id'] == workspace_id)

    def update_workspace(self, workspace_id: str, fields: dict) -> dict:
        with self.tx() as db:
            self.require_workspace(db, workspace_id)
            db.execute('UPDATE workspaces SET name = ?, client = ?, kind = ?, description = ? WHERE id = ?',
                       (fields['name'], fields['client'], fields['kind'], fields['description'], workspace_id))
        return next(w for w in self.list_workspaces() if w['id'] == workspace_id)

    def delete_workspace(self, workspace_id: str) -> None:
        if workspace_id == DEFAULT_WORKSPACE:
            raise ServiceError(400, 'The studio library always stays.', 'default_workspace')
        with self.tx() as db:
            self.require_workspace(db, workspace_id)
            if db.execute('SELECT 1 FROM projects WHERE workspace_id = ? AND deleted_at IS NULL', (workspace_id,)).fetchone():
                raise ServiceError(409, 'Move or delete this workspace’s projects first.', 'workspace_not_empty')
            db.execute('UPDATE workspaces SET deleted_at = ? WHERE id = ?', (iso_now(), workspace_id))

    # Projects
    def list_projects(self, workspace_id: str | None = None) -> list[dict]:
        if workspace_id:
            rows = self.all('SELECT * FROM projects WHERE deleted_at IS NULL AND workspace_id = ? ORDER BY updated_at DESC', workspace_id)
        else:
            rows = self.all('SELECT * FROM projects WHERE deleted_at IS NULL ORDER BY updated_at DESC')
        return [project_summary(row) for row in rows]

    def move_project(self, project_id: str, workspace_id: str) -> dict:
        with self.tx() as db:
            self.require_workspace(db, workspace_id)
            if db.execute('UPDATE projects SET workspace_id = ? WHERE id = ? AND deleted_at IS NULL', (workspace_id, project_id)).rowcount == 0:
                raise ServiceError(404, 'This team project could not be found.', 'project_not_found')
        return project_summary(self.one('SELECT * FROM projects WHERE id = ?', project_id))

    def get_project(self, project_id: str) -> dict:
        row = self.one('SELECT * FROM projects WHERE id = ? AND deleted_at IS NULL', project_id)
        if row is None:
            raise ServiceError(404, 'This team project could not be found.', 'project_not_found')
        scene = self.one('SELECT scene FROM project_revisions WHERE project_id = ? AND revision = ?', project_id, row['revision'])
        return {'format': 'studio-mint-project', 'version': 3, **project_summary(row), 'scene': json.loads(scene['scene'])}

    def _publish(self, db: sqlite3.Connection, project_id: str, revision: int, scene: Any) -> None:
        db.execute('INSERT INTO project_revisions VALUES (?, ?, ?)', (project_id, revision, json.dumps(scene)))
        db.execute('DELETE FROM project_revisions WHERE project_id = ? AND revision <= ?',
                   (project_id, revision - self.max_revisions))

    def create_project(self, clean: dict, actor: sqlite3.Row, workspace_id: str = DEFAULT_WORKSPACE) -> dict:
        project_id, now = str(uuid.uuid4()), iso_now()
        with self.tx() as db:
            self.require_workspace(db, workspace_id)
            db.execute('INSERT INTO projects (id, name, created_at, updated_at, thumbnail, meta, revision, updated_by, deleted_at, workspace_id) '
                       'VALUES (?, ?, ?, ?, ?, ?, 1, ?, NULL, ?)',
                       (project_id, clean['name'], now, now, clean['thumbnail'], json.dumps(clean['meta']),
                        json.dumps({'id': actor['id'], 'name': actor['name']}), workspace_id))
            self._publish(db, project_id, 1, clean['scene'])
        return self.get_project(project_id)

    def update_project(self, project_id: str, revision: Any, clean: dict, actor: sqlite3.Row) -> dict:
        if not isinstance(revision, int) or isinstance(revision, bool):
            raise ServiceError(428, 'Reload the current project revision before saving.', 'revision_required')
        with self.tx() as db:
            row = db.execute('SELECT * FROM projects WHERE id = ? AND deleted_at IS NULL', (project_id,)).fetchone()
            if row is None:
                raise ServiceError(404, 'This team project could not be found.', 'project_not_found')
            if row['revision'] != revision:
                raise ServiceError(409, 'Another team member saved this project. Your scene is still open; download a backup, '
                                        'then reload or save it as a new project.', 'revision_conflict')
            next_revision = revision + 1
            db.execute('UPDATE projects SET name = ?, updated_at = ?, thumbnail = ?, meta = ?, revision = ?, updated_by = ? WHERE id = ?',
                       (clean['name'], iso_now(), clean['thumbnail'] or row['thumbnail'], json.dumps(clean['meta']),
                        next_revision, json.dumps({'id': actor['id'], 'name': actor['name']}), project_id))
            self._publish(db, project_id, next_revision, clean['scene'])
        return self.get_project(project_id)

    def delete_project(self, project_id: str, revision: int | None) -> None:
        with self.tx() as db:
            row = db.execute('SELECT revision FROM projects WHERE id = ? AND deleted_at IS NULL', (project_id,)).fetchone()
            if row is None:
                raise ServiceError(404, 'This team project could not be found.', 'project_not_found')
            if revision is not None and revision != row['revision']:
                raise ServiceError(409, 'This project changed after you opened it. Reload before deleting it.', 'revision_conflict')
            db.execute('UPDATE projects SET deleted_at = ? WHERE id = ?', (iso_now(), project_id))

    # Enquiries
    def create_enquiry(self, name: str, email: str, service: str, vision: str, phone: str = '') -> dict:
        enquiry = {'id': str(uuid.uuid4()), 'name': name, 'email': email, 'service': service, 'vision': vision,
                   'status': 'new', 'createdAt': iso_now(), 'phone': phone}
        with self.tx() as db:
            db.execute('INSERT INTO enquiries (id, name, email, service, vision, status, created_at, phone) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
                       tuple(enquiry.values()))
        return enquiry

    def list_enquiries(self) -> list[dict]:
        return [{'id': r['id'], 'name': r['name'], 'email': r['email'], 'phone': r['phone'], 'service': r['service'], 'vision': r['vision'],
                 'status': r['status'], 'createdAt': r['created_at']}
                for r in self.all('SELECT * FROM enquiries ORDER BY created_at DESC LIMIT 500')]

    def set_enquiry_status(self, enquiry_id: str, status: str) -> None:
        with self.tx() as db:
            if db.execute('UPDATE enquiries SET status = ? WHERE id = ?', (status, enquiry_id)).rowcount == 0:
                raise ServiceError(404, 'This enquiry could not be found.', 'enquiry_not_found')

    # Analytics: no cookies, no stored addresses. Visitors are a hash with a salt that is discarded daily.
    def day_salt(self, db: sqlite3.Connection, day: str) -> str:
        row = db.execute('SELECT value FROM salts WHERE day = ?', (day,)).fetchone()
        if row:
            return row['value']
        value = secrets.token_hex(16)
        db.execute('DELETE FROM salts WHERE day < ?', (day,))
        db.execute('INSERT INTO salts VALUES (?, ?)', (day, value))
        db.execute('DELETE FROM events WHERE day < ?', ((date.fromisoformat(day) - timedelta(days=EVENT_RETENTION_DAYS)).isoformat(),))
        return value

    def record_event(self, day: str, name: str, path: str, referrer: str, fingerprint: str, device: str, props: dict) -> None:
        with self.tx() as db:
            visitor = hashlib.sha256(f'{self.day_salt(db, day)}:{fingerprint}'.encode()).hexdigest()[:20]
            db.execute('INSERT INTO events (at, day, name, path, referrer, visitor, device, props) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
                       (iso_now(), day, name, path, referrer, visitor, device, json.dumps(props)))

    def analytics(self, today: str, days: int) -> dict:
        start = (date.fromisoformat(today) - timedelta(days=days - 1)).isoformat()
        q = lambda sql, *args: self.all(sql, start, *args)  # noqa: E731
        daily = {row['day']: dict(row) for row in q(
            "SELECT day, COUNT(DISTINCT visitor) AS visitors, SUM(name = 'pageview') AS pageviews FROM events WHERE day >= ? GROUP BY day")}
        series = []
        for offset in range(days):
            day = (date.fromisoformat(start) + timedelta(days=offset)).isoformat()
            entry = daily.get(day, {})
            series.append({'day': day, 'visitors': entry.get('visitors', 0) or 0, 'pageviews': entry.get('pageviews', 0) or 0})
        counts = {row['name']: row['n'] for row in q('SELECT name, COUNT(*) AS n FROM events WHERE day >= ? GROUP BY name')}
        top = lambda sql: [{'label': row['label'], 'count': row['n']} for row in q(sql)]  # noqa: E731
        enquiries = self.one('SELECT COUNT(*) AS n FROM enquiries WHERE substr(created_at, 1, 10) >= ?', start)['n']
        visitors = sum(entry['visitors'] for entry in series)
        return {
            'from': start, 'to': today, 'days': days, 'series': series,
            'totals': {'visitors': visitors, 'pageviews': counts.get('pageview', 0), 'enquiries': enquiries,
                       'conversion': round(enquiries / visitors * 100, 1) if visitors else 0,
                       'studioOpens': counts.get('studio_open', 0), 'designs': counts.get('design_created', 0),
                       'calls': counts.get('call_clicked', 0) + counts.get('whatsapp_clicked', 0), 'briefs': counts.get('brief_downloaded', 0)},
            'pages': top("SELECT path AS label, COUNT(*) AS n FROM events WHERE day >= ? AND name = 'pageview' GROUP BY path ORDER BY n DESC LIMIT 8"),
            'referrers': top("SELECT CASE referrer WHEN '' THEN 'Direct' ELSE referrer END AS label, COUNT(DISTINCT visitor || day) AS n FROM events WHERE day >= ? AND name = 'pageview' GROUP BY label ORDER BY n DESC LIMIT 8"),
            'sections': top("SELECT json_extract(props, '$.section') AS label, COUNT(DISTINCT visitor || day) AS n FROM events WHERE day >= ? AND name = 'section_view' GROUP BY label ORDER BY n DESC"),
            'templates': top("SELECT json_extract(props, '$.template') AS label, COUNT(*) AS n FROM events WHERE day >= ? AND name = 'design_created' GROUP BY label ORDER BY n DESC LIMIT 8"),
            'devices': top("SELECT CASE device WHEN '' THEN 'Unknown' ELSE device END AS label, COUNT(DISTINCT visitor || day) AS n FROM events WHERE day >= ? GROUP BY label ORDER BY n DESC"),
            'events': [{'label': name, 'count': n} for name, n in sorted(counts.items(), key=lambda pair: -pair[1])],
        }
