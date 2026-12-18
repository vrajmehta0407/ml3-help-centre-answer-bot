from __future__ import annotations

import pytest
from app.core.config import get_settings
from app.models.entities import Article, ArticleVersion
from app.services.ingestion.chunker import chunk_article
from app.services.ingestion.parser import ArticleParseError, parse_markdown_article
from app.services.ingestion.service import ingest_directory, ingest_files
from app.services.retrieval.retriever import HybridRetriever


def test_parse_all_40_challenge_articles():
    articles_dir = get_settings().articles_dir
    files = sorted(articles_dir.glob("*.md"))
    assert len(files) == 40
    for path in files:
        parsed = parse_markdown_article(path.read_text(encoding="utf-8"), path.name)
        assert parsed.article_id == path.stem
        assert parsed.title
        assert parsed.last_updated is not None
        assert parsed.body


def test_parse_errors_and_missing_date_freshness():
    with pytest.raises(ArticleParseError):
        parse_markdown_article("   \n  ", "empty.md")

    parsed = parse_markdown_article("# Temporary Notice\n\nService maintenance tonight.", "T01.md")
    assert parsed.article_id == "T01"
    assert parsed.last_updated is None


def test_chunk_metadata_and_deterministic_provenance():
    raw = (
        "# Test Guide\n\nArticle: T99\nLast updated: 2026-06-01\n\n"
        "## Section One\n\n" + ("Detailed policy text. " * 50)
    )
    parsed = parse_markdown_article(raw, "T99.md")
    chunks_a = chunk_article(parsed, version_number=2, max_chars=300, overlap_chars=50)
    chunks_b = chunk_article(parsed, version_number=2, max_chars=300, overlap_chars=50)
    assert len(chunks_a) > 1
    assert [c.chunk_id for c in chunks_a] == [c.chunk_id for c in chunks_b]
    assert chunks_a[0].chunk_id == "T99_v2_c0"
    assert chunks_a[0].article_id == "T99"
    assert chunks_a[0].section == "Section One"


def test_ingest_detects_superseded_and_unknown_freshness(db_session):
    settings = get_settings()
    report = ingest_directory(db_session, settings.articles_dir)
    assert report.processed == 40
    assert report.failed == 0

    # Verify known outdated/superseded pairs
    for old_id, new_id in [("A02", "A01"), ("A09", "A08"), ("A29", "A28")]:
        art = db_session.get(Article, old_id)
        assert art is not None
        ver = db_session.get(ArticleVersion, art.current_version_id)
        assert ver is not None
        assert ver.freshness_status == "superseded"
        assert ver.superseded_by == new_id

    # Upload an article without Last updated metadata -> freshness_status == unknown
    extra_report = ingest_files(
        db_session,
        [("A99.md", b"# Undated Policy\n\nArticle: A99\n\nSome guidance without a date.")],
    )
    assert extra_report.processed == 1
    art99 = db_session.get(Article, "A99")
    ver99 = db_session.get(ArticleVersion, art99.current_version_id)
    assert ver99.freshness_status == "unknown"


def test_retrieval_relevance_and_empty_index(db_session):
    retriever = HybridRetriever()
    # Empty index returns []
    assert retriever.retrieve(db_session, "What is the price of 300 Mbps?") == []

    ingest_directory(db_session, get_settings().articles_dir)
    hits_plan = retriever.retrieve(db_session, "How much is the 300 Mbps plan?")
    assert hits_plan
    assert hits_plan[0].article_id == "A01"

    hits_grievance = retriever.retrieve(db_session, "What is the email of the grievance officer?")
    assert hits_grievance
    assert hits_grievance[0].article_id == "A16"

    hits_vac = retriever.retrieve(db_session, "Is vacation mode free?")
    assert hits_vac
    assert hits_vac[0].article_id == "A28"
