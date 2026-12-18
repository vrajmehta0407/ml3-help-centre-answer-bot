from __future__ import annotations

import pytest
from app.core.bootstrap import ensure_seed_users
from app.core.config import get_settings
from app.core.database import Base, get_db
from app.main import create_app
from app.services.retrieval.retriever import retriever_singleton
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool


@pytest.fixture(autouse=True)
def _force_local_provider_for_offline_tests(monkeypatch):
    monkeypatch.setenv("LLM_PROVIDER", "grounded_local")
    get_settings.cache_clear()
    yield
    get_settings.cache_clear()


@pytest.fixture()
def db_session():
    engine = create_engine(
        "sqlite:///:memory:",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
        future=True,
    )
    Base.metadata.create_all(bind=engine)
    TestingSessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine, future=True)
    session = TestingSessionLocal()
    retriever_singleton._records = []
    retriever_singleton._version_signature = ""
    ensure_seed_users(session)
    try:
        yield session
    finally:
        session.close()
        engine.dispose()


@pytest.fixture()
def client(db_session):
    app = create_app()

    def override_get_db():
        try:
            yield db_session
        finally:
            pass

    app.dependency_overrides[get_db] = override_get_db
    with TestClient(app) as test_client:
        yield test_client
