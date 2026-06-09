"""SQLAlchemy engine / session setup for the SQLite store.

The DB path comes from ``DATABASE_URL``. For SQLite we ensure the parent
directory exists so a fresh clone (or a fresh ``/data`` volume) just works.
"""
from __future__ import annotations

import os
from collections.abc import Iterator

from sqlalchemy import create_engine
from sqlalchemy.orm import DeclarativeBase, Session, sessionmaker

from config import settings


def _normalise_sqlite_url(url: str) -> str:
    """Make sure the SQLite directory exists before the engine opens it."""
    prefix = "sqlite:///"
    if url.startswith(prefix):
        # sqlite:////data/x.db -> /data/x.db ; sqlite:///./x.db -> ./x.db
        path = url[len(prefix) :]
        if path.startswith("/"):
            fs_path = path
        else:
            fs_path = path
        directory = os.path.dirname(fs_path)
        if directory:
            os.makedirs(directory, exist_ok=True)
    return url


DATABASE_URL = _normalise_sqlite_url(settings.database_url)

# check_same_thread=False is required because FastAPI may touch the session
# from different threads (e.g. the crew runner thread).
engine = create_engine(
    DATABASE_URL,
    connect_args={"check_same_thread": False} if DATABASE_URL.startswith("sqlite") else {},
    future=True,
)

SessionLocal = sessionmaker(bind=engine, autoflush=False, expire_on_commit=False, future=True)


class Base(DeclarativeBase):
    pass


def init_db() -> None:
    """Create all tables. Safe to call repeatedly."""
    import models  # noqa: F401  (register models on Base.metadata)

    Base.metadata.create_all(bind=engine)


def get_db() -> Iterator[Session]:
    """FastAPI dependency yielding a scoped session."""
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
