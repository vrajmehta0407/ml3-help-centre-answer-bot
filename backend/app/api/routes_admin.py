from __future__ import annotations

import csv
import io
import json
from collections import Counter
from typing import Any

from app.core.config import get_settings
from app.core.database import get_db
from app.core.security import require_admin_user
from app.models.entities import (
    AnswerCitation,
    AnswerRun,
    Article,
    ArticleVersion,
    AuditLog,
    Chunk,
    EvaluationResult,
    EvaluationRun,
    Feedback,
    ReviewItem,
    SystemConfig,
)
from app.schemas.contracts import (
    AnalyticsOverviewOut,
    ArticleOut,
    ArticlePatchRequest,
    EvaluationResultOut,
    EvaluationRunOut,
    IngestionReport,
    ReviewItemOut,
    ReviewPatchRequest,
    SettingsOut,
    SettingsPatchRequest,
)
from app.services.evaluation.service import run_evaluation
from app.services.generation.orchestrator import get_runtime_config, resolve_provider
from app.services.ingestion.chunker import chunk_article
from app.services.ingestion.parser import parse_markdown_article
from app.services.ingestion.service import (
    compute_freshness_status,
    detect_superseded_articles,
    ingest_directory,
    ingest_files,
)
from app.services.retrieval.retriever import retriever_singleton
from fastapi import APIRouter, Depends, File, HTTPException, Query, UploadFile, status
from fastapi.responses import Response
from sqlalchemy import func, select
from sqlalchemy.orm import Session

router = APIRouter(
    prefix="/admin",
    tags=["admin"],
    dependencies=[Depends(require_admin_user)],
)


def _article_to_out(db: Session, art: Article, include_raw: bool = False) -> ArticleOut:
    ver = db.get(ArticleVersion, art.current_version_id) if art.current_version_id else None
    chunk_count = (
        db.scalar(select(func.count(Chunk.id)).where(Chunk.article_version_id == ver.id)) if ver else 0
    ) or 0
    return ArticleOut(
        id=art.id,
        title=art.title,
        source_name=art.source_name,
        status=art.status,
        version_number=ver.version_number if ver else 0,
        source_date=ver.source_date if ver else None,
        freshness_status=ver.freshness_status if ver else "unknown",
        superseded_by=ver.superseded_by if ver else None,
        conflict_note=ver.conflict_note if ver else None,
        chunk_count=chunk_count,
        ingested_at=ver.ingested_at if ver else art.updated_at,
        raw_content=ver.raw_content if (ver and include_raw) else None,
    )


@router.get("/articles", response_model=list[ArticleOut])
def list_articles(
    q: str | None = Query(default=None),
    status_filter: str | None = Query(default=None, alias="status"),
    freshness: str | None = Query(default=None),
    db: Session = Depends(get_db),
) -> list[ArticleOut]:
    articles = db.scalars(select(Article).order_by(Article.id)).all()
    results: list[ArticleOut] = []
    for art in articles:
        out = _article_to_out(db, art, include_raw=False)
        if status_filter and out.status != status_filter:
            continue
        if freshness and out.freshness_status != freshness:
            continue
        if q:
            ql = q.lower()
            if ql not in out.id.lower() and ql not in out.title.lower() and ql not in out.source_name.lower():
                continue
        results.append(out)
    return results


@router.get("/articles/{article_id}", response_model=ArticleOut)
def get_article_detail(article_id: str, db: Session = Depends(get_db)) -> ArticleOut:
    art = db.get(Article, article_id)
    if art is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Article not found.")
    return _article_to_out(db, art, include_raw=True)


@router.post("/articles/ingest", response_model=IngestionReport)
async def ingest_articles(
    files: list[UploadFile] | None = File(default=None),
    from_workspace: bool = Query(default=False),
    db: Session = Depends(get_db),
    admin: dict = Depends(require_admin_user),
) -> IngestionReport:
    cfg = get_runtime_config(db)
    if from_workspace or not files:
        settings = get_settings()
        report = ingest_directory(
            db,
            settings.articles_dir,
            actor_email=admin["email"],
            stale_age_days=cfg.stale_age_days,
        )
    else:
        payloads: list[tuple[str, bytes]] = []
        for f in files:
            payloads.append((f.filename or "unnamed.md", await f.read()))
        report = ingest_files(
            db,
            payloads,
            actor_email=admin["email"],
            stale_age_days=cfg.stale_age_days,
        )
    retriever_singleton.sync_from_db(db, index_version=report.index_version)
    return report


@router.post("/articles/{article_id}/reindex", response_model=ArticleOut)
def reindex_article(
    article_id: str,
    db: Session = Depends(get_db),
    admin: dict = Depends(require_admin_user),
) -> ArticleOut:
    art = db.get(Article, article_id)
    if art is None or not art.current_version_id:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Article not found.")
    ver = db.get(ArticleVersion, art.current_version_id)
    if ver is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Article version not found.")

    cfg = get_runtime_config(db)
    parsed = parse_markdown_article(ver.raw_content, art.source_name)
    # Remove existing chunks for this version and regenerate deterministically
    old_chunks = db.scalars(select(Chunk).where(Chunk.article_version_id == ver.id)).all()
    for ch in old_chunks:
        db.delete(ch)
    db.flush()

    for item in chunk_article(parsed, version_number=ver.version_number):
        db.add(
            Chunk(
                id=item.chunk_id,
                article_version_id=ver.id,
                article_id=item.article_id,
                chunk_index=item.chunk_index,
                text=item.text,
                section=item.section,
                page_number=item.page_number,
                embedding_ref=item.chunk_id,
            )
        )
    ver.freshness_status = compute_freshness_status(ver.source_date, cfg.stale_age_days)
    art.status = "indexed"
    detect_superseded_articles(db, cfg.stale_age_days)
    db.add(
        AuditLog(
            actor_email=admin["email"],
            action="article_reindexed",
            target_type="article",
            target_id=article_id,
        )
    )
    db.commit()
    retriever_singleton.sync_from_db(db)
    return _article_to_out(db, art, include_raw=True)


@router.patch("/articles/{article_id}", response_model=ArticleOut)
def patch_article(
    article_id: str,
    payload: ArticlePatchRequest,
    db: Session = Depends(get_db),
    admin: dict = Depends(require_admin_user),
) -> ArticleOut:
    art = db.get(Article, article_id)
    if art is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Article not found.")
    if payload.status is not None:
        art.status = payload.status
    if payload.freshness_status is not None and art.current_version_id:
        ver = db.get(ArticleVersion, art.current_version_id)
        if ver:
            ver.freshness_status = payload.freshness_status
    db.add(
        AuditLog(
            actor_email=admin["email"],
            action="article_updated",
            target_type="article",
            target_id=article_id,
            details_json=payload.model_dump_json(),
        )
    )
    db.commit()
    retriever_singleton.sync_from_db(db)
    return _article_to_out(db, art, include_raw=True)


def _review_to_out(item: ReviewItem) -> ReviewItemOut:
    try:
        evidence = json.loads(item.retrieved_evidence_json or "[]")
    except json.JSONDecodeError:
        evidence = []
    return ReviewItemOut(
        id=item.id,
        question=item.question,
        answer_run_id=item.answer_run_id,
        reason=item.reason,
        status=item.status,
        assigned_to=item.assigned_to,
        resolution_note=item.resolution_note,
        retrieved_evidence=evidence,
        model_output=item.model_output,
        created_at=item.created_at,
        updated_at=item.updated_at,
    )


@router.get("/reviews", response_model=list[ReviewItemOut])
def list_reviews(
    reason: str | None = Query(default=None),
    status_filter: str | None = Query(default=None, alias="status"),
    db: Session = Depends(get_db),
) -> list[ReviewItemOut]:
    stmt = select(ReviewItem).order_by(ReviewItem.created_at.desc())
    if reason:
        stmt = stmt.where(ReviewItem.reason == reason)
    if status_filter:
        stmt = stmt.where(ReviewItem.status == status_filter)
    items = db.scalars(stmt).all()
    return [_review_to_out(item) for item in items]


@router.patch("/reviews/{review_id}", response_model=ReviewItemOut)
def patch_review(
    review_id: str,
    payload: ReviewPatchRequest,
    db: Session = Depends(get_db),
    admin: dict = Depends(require_admin_user),
) -> ReviewItemOut:
    item = db.get(ReviewItem, review_id)
    if item is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Review item not found.")

    if payload.status is not None:
        # Enforce recorded resolution note when resolving an item
        if payload.status == "resolved" and not (payload.resolution_note or item.resolution_note):
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail="Please provide a resolution note before marking a review item resolved.",
            )
        item.status = payload.status
    if payload.assigned_to is not None:
        item.assigned_to = payload.assigned_to
    if payload.resolution_note is not None:
        item.resolution_note = payload.resolution_note

    db.add(
        AuditLog(
            actor_email=admin["email"],
            action="review_updated",
            target_type="review_item",
            target_id=review_id,
            details_json=payload.model_dump_json(),
        )
    )
    db.commit()
    db.refresh(item)
    return _review_to_out(item)


def _eval_run_to_out(db: Session, run: EvaluationRun, include_results: bool = True) -> EvaluationRunOut:
    try:
        metrics = json.loads(run.metrics_json or "{}")
    except json.JSONDecodeError:
        metrics = {}
    results_out: list[EvaluationResultOut] = []
    if include_results:
        rows = db.scalars(
            select(EvaluationResult)
            .where(EvaluationResult.evaluation_run_id == run.id)
            .order_by(EvaluationResult.question_id)
        ).all()
        for r in rows:
            results_out.append(
                EvaluationResultOut(
                    id=r.id,
                    question_id=r.question_id,
                    question_text=r.question_text,
                    predicted_answer=r.predicted_answer,
                    citations=json.loads(r.citations_json or "[]"),
                    answerable=r.answerable,
                    expected_label=r.expected_label,
                    confidence=r.confidence,
                    abstention_reason=r.abstention_reason,
                    review_required=r.review_required,
                    scores=json.loads(r.scores_json or "{}"),
                )
            )
    return EvaluationRunOut(
        id=run.id,
        dataset_version=run.dataset_version,
        model_id=run.model_id,
        prompt_version=run.prompt_version,
        index_version=run.index_version,
        started_at=run.started_at,
        completed_at=run.completed_at,
        metrics=metrics,
        results=results_out,
    )


@router.post("/evaluations", response_model=EvaluationRunOut)
def trigger_evaluation(
    db: Session = Depends(get_db),
    admin: dict = Depends(require_admin_user),
) -> EvaluationRunOut:
    return run_evaluation(db=db, actor_email=admin["email"])


@router.get("/evaluations", response_model=list[EvaluationRunOut])
def list_evaluations(db: Session = Depends(get_db)) -> list[EvaluationRunOut]:
    runs = db.scalars(select(EvaluationRun).order_by(EvaluationRun.started_at.desc())).all()
    return [_eval_run_to_out(db, r, include_results=False) for r in runs]


@router.get("/evaluations/{run_id}", response_model=EvaluationRunOut)
def get_evaluation(run_id: str, db: Session = Depends(get_db)) -> EvaluationRunOut:
    run = db.get(EvaluationRun, run_id)
    if run is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Evaluation run not found.")
    return _eval_run_to_out(db, run, include_results=True)


@router.get("/evaluations/{run_id}/export")
def export_evaluation(
    run_id: str,
    export_format: str = Query(default="csv", alias="format"),
    db: Session = Depends(get_db),
) -> Response:
    run = db.get(EvaluationRun, run_id)
    if run is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Evaluation run not found.")
    out = _eval_run_to_out(db, run, include_results=True)

    if export_format == "json":
        return Response(
            content=out.model_dump_json(indent=2),
            media_type="application/json",
            headers={"Content-Disposition": f'attachment; filename="evaluation-{run_id[:8]}.json"'},
        )

    buf = io.StringIO()
    writer = csv.writer(buf)
    writer.writerow(["id", "answer", "article_ids"])
    for r in out.results:
        cites = ";".join(r.citations) if r.answerable else ""
        writer.writerow([r.question_id, r.predicted_answer, cites])
    return Response(
        content=buf.getvalue(),
        media_type="text/csv",
        headers={"Content-Disposition": f'attachment; filename="answers-{run_id[:8]}.csv"'},
    )


@router.get("/analytics", response_model=AnalyticsOverviewOut)
def get_analytics(db: Session = Depends(get_db)) -> AnalyticsOverviewOut:
    all_articles = db.scalars(select(Article)).all()
    active_articles = [a for a in all_articles if a.status != "inactive"]
    indexed_articles = len(active_articles)
    stale_count = 0
    freshness_counts: Counter[str] = Counter()
    status_counts: Counter[str] = Counter()
    year_counts: Counter[str] = Counter()
    for art in all_articles:
        status_counts[art.status] += 1
        if art.current_version_id:
            ver = db.get(ArticleVersion, art.current_version_id)
            if ver:
                freshness_counts[ver.freshness_status] += 1
                year_label = ver.source_date[:4] if ver.source_date else "Unknown"
                year_counts[year_label] += 1
                if art.status != "inactive" and ver.freshness_status in {"stale", "superseded"}:
                    stale_count += 1

    latest_eval = db.scalar(
        select(EvaluationRun).order_by(EvaluationRun.started_at.desc()).limit(1)
    )
    eval_total = 0
    eval_ans = 0
    eval_abs = 0
    eval_flagged = 0
    coverage = 0.0
    eval_false_ans = 0
    eval_false_abs = 0
    eval_cite_depth: Counter[str] = Counter()
    eval_latency_buckets: Counter[str] = Counter()
    cited_article_counts: Counter[str] = Counter()

    if latest_eval:
        m = json.loads(latest_eval.metrics_json or "{}")
        eval_total = int(m.get("total_questions", 0))
        eval_ans = int(m.get("answered_count", 0))
        eval_abs = int(m.get("abstained_count", 0))
        eval_flagged = int(m.get("flagged_count", 0))
        coverage = float(m.get("coverage_pct", 0.0))
        eval_false_ans = int(m.get("false_answers", 0))
        eval_false_abs = int(m.get("false_abstentions", 0))

        eval_rows = db.scalars(
            select(EvaluationResult).where(EvaluationResult.evaluation_run_id == latest_eval.id)
        ).all()
        for er in eval_rows:
            cites = json.loads(er.citations_json or "[]")
            if not er.answerable or len(cites) == 0:
                eval_cite_depth["0 citations"] += 1
            elif len(cites) == 1:
                eval_cite_depth["1 citation"] += 1
            else:
                eval_cite_depth["2+ citations"] += 1
            for aid in cites:
                cited_article_counts[aid] += 1
            sc = json.loads(er.scores_json or "{}")
            lat = int(sc.get("retrieval_ms", 0)) + int(sc.get("generation_ms", 0))
            if lat < 5:
                eval_latency_buckets["< 5 ms"] += 1
            elif lat < 15:
                eval_latency_buckets["5–15 ms"] += 1
            elif lat < 50:
                eval_latency_buckets["15–50 ms"] += 1
            else:
                eval_latency_buckets["50+ ms"] += 1

    open_reviews = (
        db.scalar(select(func.count(ReviewItem.id)).where(ReviewItem.status == "open")) or 0
    )
    runs = db.scalars(select(AnswerRun).order_by(AnswerRun.created_at)).all()
    chat_total = len(runs)
    chat_ans = sum(1 for r in runs if r.answerable)
    chat_abs = chat_total - chat_ans
    chat_flagged = sum(1 for r in runs if r.review_required)
    avg_lat = round(sum(r.latency_ms for r in runs) / chat_total, 2) if chat_total else 0.0

    conf_buckets: Counter[str] = Counter()
    model_counts: Counter[str] = Counter()
    for r in runs:
        pct = r.confidence * 100.0
        if pct <= 25:
            conf_buckets["0–25%"] += 1
        elif pct <= 50:
            conf_buckets["26–50%"] += 1
        elif pct <= 75:
            conf_buckets["51–75%"] += 1
        else:
            conf_buckets["76–100%"] += 1
        model_counts[r.model_id] += 1

    chat_citations = db.scalars(select(AnswerCitation.article_id)).all()
    for aid in chat_citations:
        cited_article_counts[aid] += 1

    helpful = db.scalar(select(func.count(Feedback.id)).where(Feedback.rating == "helpful")) or 0
    not_helpful = (
        db.scalar(select(func.count(Feedback.id)).where(Feedback.rating == "not_helpful")) or 0
    )

    all_reviews = db.scalars(select(ReviewItem)).all()
    breakdown: dict[str, int] = {}
    review_status_counts: Counter[str] = Counter()
    for rev in all_reviews:
        breakdown[rev.reason] = breakdown.get(rev.reason, 0) + 1
        review_status_counts[rev.status] += 1

    audits = db.scalars(select(AuditLog).order_by(AuditLog.created_at.desc()).limit(12)).all()
    recent_activity: list[dict[str, Any]] = [
        {
            "id": a.id,
            "actor": a.actor_email,
            "action": a.action,
            "target": f"{a.target_type}:{a.target_id}",
            "created_at": a.created_at.isoformat(),
        }
        for a in audits
    ]

    charts: dict[str, list[dict[str, Any]]] = {
        "article_freshness": [
            {"label": "Current", "value": freshness_counts.get("current", 0), "tone": "teal"},
            {"label": "Superseded", "value": freshness_counts.get("superseded", 0), "tone": "coral"},
            {"label": "Stale", "value": freshness_counts.get("stale", 0), "tone": "amber"},
            {"label": "Unknown", "value": freshness_counts.get("unknown", 0), "tone": "muted"},
        ],
        "article_status": [
            {"label": "Indexed", "value": status_counts.get("indexed", 0), "tone": "teal"},
            {"label": "Needs Review", "value": status_counts.get("needs_review", 0), "tone": "amber"},
            {"label": "Inactive", "value": status_counts.get("inactive", 0), "tone": "muted"},
        ],
        "article_years": [
            {"label": yr, "value": cnt, "tone": "indigo"}
            for yr, cnt in sorted(year_counts.items())
        ],
        "eval_outcomes": [
            {"label": "Answered", "value": eval_ans, "tone": "teal"},
            {"label": "Abstained", "value": eval_abs, "tone": "amber"},
            {"label": "Flagged", "value": eval_flagged, "tone": "coral"},
        ],
        "eval_accuracy_matrix": [
            {"label": "Correct Answer", "value": max(0, eval_ans - eval_false_ans), "tone": "teal"},
            {"label": "Correct Abstain", "value": max(0, eval_abs - eval_false_abs), "tone": "indigo"},
            {"label": "False Answer", "value": eval_false_ans, "tone": "coral"},
            {"label": "False Abstain", "value": eval_false_abs, "tone": "amber"},
        ],
        "eval_citation_depth": [
            {"label": "0 citations", "value": eval_cite_depth.get("0 citations", 0), "tone": "amber"},
            {"label": "1 citation", "value": eval_cite_depth.get("1 citation", 0), "tone": "indigo"},
            {"label": "2+ citations", "value": eval_cite_depth.get("2+ citations", 0), "tone": "teal"},
        ],
        "eval_latency_buckets": [
            {"label": k, "value": eval_latency_buckets.get(k, 0), "tone": "indigo"}
            for k in ("< 5 ms", "5–15 ms", "15–50 ms", "50+ ms")
        ],
        "top_cited_articles": [
            {"label": aid, "value": cnt, "tone": "indigo"}
            for aid, cnt in cited_article_counts.most_common(8)
        ],
        "chat_outcomes": [
            {"label": "Answered", "value": chat_ans, "tone": "teal"},
            {"label": "Abstained", "value": chat_abs, "tone": "amber"},
            {"label": "Flagged", "value": chat_flagged, "tone": "coral"},
        ],
        "chat_confidence_buckets": [
            {"label": k, "value": conf_buckets.get(k, 0), "tone": "indigo"}
            for k in ("0–25%", "26–50%", "51–75%", "76–100%")
        ],
        "chat_latency_trend": [
            {"label": f"#{idx + 1}", "value": r.latency_ms, "tone": "indigo"}
            for idx, r in enumerate(runs[-14:])
        ],
        "chat_models": [
            {"label": mid, "value": cnt, "tone": "teal"}
            for mid, cnt in model_counts.most_common(5)
        ],
        "review_reasons": [
            {"label": k.replace("_", " "), "value": v, "tone": "coral"}
            for k, v in breakdown.items()
        ],
        "review_statuses": [
            {"label": k.replace("_", " "), "value": v, "tone": "amber" if k == "open" else "teal"}
            for k, v in review_status_counts.items()
        ],
        "feedback_distribution": [
            {"label": "Helpful", "value": helpful, "tone": "teal"},
            {"label": "Not Helpful", "value": not_helpful, "tone": "coral"},
        ],
    }

    return AnalyticsOverviewOut(
        indexed_articles=indexed_articles,
        stale_or_superseded_articles=stale_count,
        total_questions_evaluated=eval_total,
        evaluated_answered_count=eval_ans,
        evaluated_abstained_count=eval_abs,
        answer_coverage_pct=coverage,
        questions_needing_review=open_reviews,
        total_chat_turns=chat_total,
        chat_answered_count=chat_ans,
        chat_abstained_count=chat_abs,
        helpful_feedback_count=helpful,
        not_helpful_feedback_count=not_helpful,
        avg_latency_ms=avg_lat,
        review_reason_breakdown=breakdown,
        recent_activity=recent_activity,
        charts=charts,
    )


@router.get("/settings", response_model=SettingsOut)
def get_pipeline_settings(db: Session = Depends(get_db)) -> SettingsOut:
    cfg = get_runtime_config(db)
    provider = resolve_provider(cfg.llm_provider)
    return SettingsOut(
        llm_provider=cfg.llm_provider,
        model_id=provider.model_id,
        retrieval_top_k=cfg.retrieval_top_k,
        min_evidence_score=cfg.min_evidence_score,
        stale_age_days=cfg.stale_age_days,
        prompt_version=cfg.prompt_version,
        dataset_version=cfg.dataset_version,
    )


@router.patch("/settings", response_model=SettingsOut)
def update_pipeline_settings(
    payload: SettingsPatchRequest,
    db: Session = Depends(get_db),
    admin: dict = Depends(require_admin_user),
) -> SettingsOut:
    cfg = get_runtime_config(db)
    new_vals = {
        "llm_provider": payload.llm_provider or cfg.llm_provider,
        "retrieval_top_k": payload.retrieval_top_k if payload.retrieval_top_k is not None else cfg.retrieval_top_k,
        "min_evidence_score": (
            payload.min_evidence_score if payload.min_evidence_score is not None else cfg.min_evidence_score
        ),
        "stale_age_days": payload.stale_age_days if payload.stale_age_days is not None else cfg.stale_age_days,
    }
    row = db.get(SystemConfig, "pipeline_settings")
    if row:
        row.value_json = json.dumps(new_vals)
    else:
        db.add(SystemConfig(key="pipeline_settings", value_json=json.dumps(new_vals)))

    if payload.stale_age_days is not None:
        detect_superseded_articles(db, new_vals["stale_age_days"])

    db.add(
        AuditLog(
            actor_email=admin["email"],
            action="settings_updated",
            target_type="pipeline_settings",
            target_id="global",
            details_json=json.dumps(new_vals),
        )
    )
    db.commit()
    return get_pipeline_settings(db)
