from __future__ import annotations

from app.core.config import get_settings
from app.core.security import hash_password
from app.models.entities import Article, User
from app.services.ingestion.service import ingest_directory
from sqlalchemy import func, select
from sqlalchemy.orm import Session


def ensure_seed_users(db: Session) -> None:
    settings = get_settings()
    for email, password, role in (
        (settings.admin_email, settings.admin_password, "admin"),
        (settings.customer_email, settings.customer_password, "customer"),
    ):
        existing = db.scalar(select(User).where(User.email == email))
        if existing is None:
            db.add(
                User(
                    email=email,
                    password_hash=hash_password(password),
                    role=role,
                )
            )
    db.commit()


def ensure_initial_articles(db: Session) -> None:
    settings = get_settings()
    count = db.scalar(select(func.count(Article.id))) or 0
    if count == 0 and settings.articles_dir.exists():
        ingest_directory(db, settings.articles_dir, actor_email="system-bootstrap")
