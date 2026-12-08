from __future__ import annotations

import os
from dataclasses import dataclass, field
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parents[2]


def _origins(value: str) -> list[str]:
    return [item.strip().rstrip('/') for item in value.split(',') if item.strip()]


@dataclass
class Settings:
    data_dir: Path = field(default_factory=lambda: Path(os.environ.get('STUDIO_DATA_DIR', REPO_ROOT / '.studio-data' / 'api')))
    web_dist: Path = field(default_factory=lambda: Path(os.environ.get('STUDIO_WEB_DIST', REPO_ROOT / 'web' / 'dist')))
    allowed_origins: list[str] = field(default_factory=lambda: _origins(os.environ.get(
        'STUDIO_ALLOWED_ORIGINS',
        'http://127.0.0.1:5173,http://localhost:5173,http://127.0.0.1:8000,http://localhost:8000',
    )))
    production: bool = field(default_factory=lambda: os.environ.get('STUDIO_ENV') == 'production')
    setup_token: str = field(default_factory=lambda: os.environ.get('STUDIO_SETUP_TOKEN', ''))
    session_seconds: int = 8 * 60 * 60
    invite_seconds: int = 48 * 60 * 60
    max_revisions: int = field(default_factory=lambda: int(os.environ.get('STUDIO_PROJECT_REVISIONS', '5')))
    max_project_bytes: int = 120 * 1024 * 1024
    max_small_bytes: int = 32 * 1024

    def __post_init__(self) -> None:
        if not 1 <= self.max_revisions <= 20:
            raise ValueError('STUDIO_PROJECT_REVISIONS must be from 1 to 20.')
        self.data_dir = Path(self.data_dir).resolve()
        self.web_dist = Path(self.web_dist).resolve()
        if self.data_dir == self.web_dist or self.web_dist in self.data_dir.parents:
            raise ValueError('Studio data must live outside the served web build.')

    @property
    def secure_cookies(self) -> bool:
        return self.production or any(origin.startswith('https://') for origin in self.allowed_origins)
