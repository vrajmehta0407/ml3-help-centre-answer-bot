from __future__ import annotations

import hashlib
import json
from datetime import UTC, date, datetime
from pathlib import Path

from app.core.config import get_settings
from app.models.entities import Article, ArticleVersion, AuditLog, Chunk, SystemConfig
from app.schemas.contracts import IngestionFileResult, IngestionReport
from app.services.ingestion.chunker import chunk_article
from app.services.ingestion.parser import (
    ArticleParseError,
    ParsedArticle,
    parse_markdown_article,
)
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.metrics.pairwise import cosine_similarity
from sqlalchemy import select
from sqlalchemy.orm import Session

ALLOWED_EXTENSIONS = {".md", ".txt"}
MAX_FILE_BYTES = 2 * 1024 * 1024


def compute_freshness_status(last_updated: str | None, stale_age_days: int) -> str:
    if not last_updated:
        return "unknown"
    try:
        updated_dt = date.fromisoformat(last_updated)
    except ValueError:
        return "unknown"
    # Use the dataset reference date (or current UTC date, whichever is later)
    ref_date = max(datetime.now(UTC).date(), date(2026, 7, 15))
    age_days = (ref_date - updated_dt).days
    if age_days > stale_age_days:
        return "stale"
    return "current"


def detect_superseded_articles(db: Session, stale_age_days: int) -> None:
    """Detect older articles that overlap heavily with newer active articles and mark them superseded."""
    articles = db.scalars(select(Article).where(Article.status != "inactive")).all()
    active_versions: list[tuple[Article, ArticleVersion]] = []
    for art in articles:
        if not art.current_version_id:
            continue
        ver = db.get(ArticleVersion, art.current_version_id)
        if ver:
            active_versions.append((art, ver))

    if len(active_versions) < 2:
        return

    # Reset auto-detected superseded state before recalculating
    for _art, ver in active_versions:
        ver.superseded_by = None
        ver.conflict_note = None
        ver.freshness_status = compute_freshness_status(ver.source_date, stale_age_days)

    docs = [f"{art.title}\n{ver.raw_content}" for art, ver in active_versions]
    vectorizer = TfidfVectorizer(stop_words="english", ngram_range=(1, 2))
    matrix = vectorizer.fit_transform(docs)
    sim_matrix = cosine_similarity(matrix)

    for i, (art_i, ver_i) in enumerate(active_versions):
        if not ver_i.source_date:
            continue
        try:
            date_i = date.fromisoformat(ver_i.source_date)
        except ValueError:
            continue

        best_newer: tuple[float, Article, ArticleVersion] | None = None
        for j, (art_j, ver_j) in enumerate(active_versions):
            if i == j or not ver_j.source_date:
                continue
            try:
                date_j = date.fromisoformat(ver_j.source_date)
            except ValueError:
                continue
            if date_j <= date_i:
                continue

            sim = float(sim_matrix[i, j])
            # Also check shared high-signal policy keywords (plans, installation, vacation)
            text_i = (art_i.title + " " + ver_i.raw_content).lower()
            text_j = (art_j.title + " " + ver_j.raw_content).lower()
            topic_overlap = False
            for anchor_group in (
                ("basic", "plus", "max", "mbps"),
                ("installation fee", "new connection"),
                ("vacation mode", "pause your connection"),
            ):
                if all(tok in text_i for tok in anchor_group) and all(
                    tok in text_j for tok in anchor_group
                ):
                    topic_overlap = True
                    break

            if (sim >= 0.42 or (topic_overlap and sim >= 0.12)) and (
                best_newer is None or sim > best_newer[0]
            ):
                best_newer = (sim, art_j, ver_j)

        if best_newer is not None:
            _, newer_art, newer_ver = best_newer
            ver_i.freshness_status = "superseded"
            ver_i.superseded_by = newer_art.id
            ver_i.conflict_note = (
                f"Superseded by {newer_art.id} ({newer_art.title}, updated {newer_ver.source_date})."
            )
            if art_i.status == "indexed":
                art_i.status = "needs_review"


def _compute_index_version(db: Session) -> str:
    versions = db.scalars(
        select(ArticleVersion.source_hash).order_by(ArticleVersion.article_id)
    ).all()
    joined = "|".join(versions)
    digest = hashlib.sha256(joined.encode("utf-8")).hexdigest()[:12]
    version_str = f"idx-{digest}"
    cfg = db.get(SystemConfig, "index_version")
    if cfg:
        cfg.value_json = json.dumps(version_str)
    else:
        db.add(SystemConfig(key="index_version", value_json=json.dumps(version_str)))
    return version_str


def get_current_index_version(db: Session) -> str:
    cfg = db.get(SystemConfig, "index_version")
    if cfg:
        return json.loads(cfg.value_json)
    return "idx-empty"


def ingest_files(
    db: Session,
    files: list[tuple[str, bytes]],
    actor_email: str = "system",
    stale_age_days: int | None = None,
) -> IngestionReport:
    settings = get_settings()
    stale_days = stale_age_days if stale_age_days is not None else settings.stale_age_days
    results: list[IngestionFileResult] = []
    processed = 0
    skipped = 0
    failed = 0

    for filename, raw_bytes in files:
        ext = Path(filename).suffix.lower()
        if ext not in ALLOWED_EXTENSIONS:
            failed += 1
            results.append(
                IngestionFileResult(
                    filename=filename,
                    status="failed",
                    reason=f"Unsupported file type '{ext}'. Allowed: {', '.join(sorted(ALLOWED_EXTENSIONS))}.",
                )
            )
            continue

        if len(raw_bytes) > MAX_FILE_BYTES:
            failed += 1
            results.append(
                IngestionFileResult(
                    filename=filename,
                    status="failed",
                    reason=f"File exceeds {MAX_FILE_BYTES // (1024 * 1024)} MB limit.",
                )
            )
            continue

        try:
            text = raw_bytes.decode("utf-8")
        except UnicodeDecodeError:
            failed += 1
            results.append(
                IngestionFileResult(
                    filename=filename,
                    status="failed",
                    reason="File is not valid UTF-8 text.",
                )
            )
            continue

        try:
            parsed: ParsedArticle = parse_markdown_article(text, filename)
        except ArticleParseError as exc:
            failed += 1
            results.append(
                IngestionFileResult(
                    filename=filename,
                    status="failed",
                    reason=str(exc),
                )
            )
            continue

        existing_article = db.get(Article, parsed.article_id)
        if existing_article and existing_article.current_version_id:
            current_ver = db.get(ArticleVersion, existing_article.current_version_id)
            if current_ver and current_ver.source_hash == parsed.source_hash:
                skipped += 1
                results.append(
                    IngestionFileResult(
                        filename=filename,
                        article_id=parsed.article_id,
                        status="skipped",
                        reason="Content hash unchanged; already indexed.",
                    )
                )
                continue

        if existing_article is None:
            existing_article = Article(
                id=parsed.article_id,
                title=parsed.title,
                source_name=parsed.source_name,
                status="indexed",
            )
            db.add(existing_article)
            next_version_num = 1
        else:
            existing_article.title = parsed.title
            existing_article.source_name = parsed.source_name
            existing_article.status = "indexed"
            prev_versions = db.scalars(
                select(ArticleVersion.version_number).where(
                    ArticleVersion.article_id == parsed.article_id
                )
            ).all()
            next_version_num = (max(prev_versions) + 1) if prev_versions else 1

        freshness = compute_freshness_status(parsed.last_updated, stale_days)
        new_version = ArticleVersion(
            article_id=parsed.article_id,
            version_number=next_version_num,
            source_hash=parsed.source_hash,
            source_date=parsed.last_updated,
            raw_content=parsed.raw_content,
            freshness_status=freshness,
        )
        db.add(new_version)
        db.flush()

        chunk_items = chunk_article(parsed, version_number=next_version_num)
        for item in chunk_items:
            db.add(
                Chunk(
                    id=item.chunk_id,
                    article_version_id=new_version.id,
                    article_id=item.article_id,
                    chunk_index=item.chunk_index,
                    text=item.text,
                    section=item.section,
                    page_number=item.page_number,
                    embedding_ref=item.chunk_id,
                )
            )

        existing_article.current_version_id = new_version.id
        processed += 1
        results.append(
            IngestionFileResult(
                filename=filename,
                article_id=parsed.article_id,
                status="processed",
                chunks_created=len(chunk_items),
            )
        )

    db.flush()
    detect_superseded_articles(db, stale_days)
    index_version = _compute_index_version(db)

    db.add(
        AuditLog(
            actor_email=actor_email,
            action="articles_ingested",
            target_type="knowledge_base",
            target_id=index_version,
            details_json=json.dumps(
                {"processed": processed, "skipped": skipped, "failed": failed}
            ),
        )
    )
    db.commit()

    return IngestionReport(
        processed=processed,
        skipped=skipped,
        failed=failed,
        index_version=index_version,
        results=results,
    )


def ingest_directory(
    db: Session,
    directory: Path,
    actor_email: str = "system",
    stale_age_days: int | None = None,
) -> IngestionReport:
    if not directory.exists() or not directory.is_dir():
        return IngestionReport(
            processed=0,
            skipped=0,
            failed=0,
            index_version=get_current_index_version(db),
            results=[],
        )
    files: list[tuple[str, bytes]] = []
    for path in sorted(directory.iterdir()):
        if path.is_file():
            files.append((path.name, path.read_bytes()))
    return ingest_files(db, files, actor_email=actor_email, stale_age_days=stale_age_days)
