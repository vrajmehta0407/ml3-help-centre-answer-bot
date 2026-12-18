from __future__ import annotations

import json
import time
from dataclasses import dataclass

from app.core.config import get_settings
from app.models.entities import (
    AnswerCitation,
    AnswerRun,
    Conversation,
    Message,
    ReviewItem,
    SystemConfig,
)
from app.providers.base import LLMProvider, ProviderUnavailableError
from app.providers.external import OllamaProvider, OpenAICompatProvider
from app.providers.grounded_local import ABSTENTION_TEXT, GroundedLocalProvider
from app.schemas.contracts import ChatResponse, RetrievedPassageOut
from app.services.generation.prompt_builder import build_grounded_prompts
from app.services.generation.validator import ValidationOutcome, validate_draft
from app.services.ingestion.service import get_current_index_version
from app.services.retrieval.retriever import (
    RetrievedChunk,
    normalize_query,
    retriever_singleton,
)
from sqlalchemy.orm import Session


@dataclass
class RuntimePipelineConfig:
    llm_provider: str
    retrieval_top_k: int
    min_evidence_score: float
    stale_age_days: int
    prompt_version: str
    dataset_version: str


def get_runtime_config(db: Session) -> RuntimePipelineConfig:
    settings = get_settings()
    overrides: dict = {}
    cfg = db.get(SystemConfig, "pipeline_settings")
    if cfg:
        try:
            overrides = json.loads(cfg.value_json)
        except json.JSONDecodeError:
            overrides = {}

    return RuntimePipelineConfig(
        llm_provider=overrides.get("llm_provider", settings.llm_provider),
        retrieval_top_k=int(overrides.get("retrieval_top_k", settings.retrieval_top_k)),
        min_evidence_score=float(overrides.get("min_evidence_score", settings.min_evidence_score)),
        stale_age_days=int(overrides.get("stale_age_days", settings.stale_age_days)),
        prompt_version=settings.prompt_version,
        dataset_version=settings.dataset_version,
    )


def resolve_provider(provider_name: str) -> LLMProvider:
    if provider_name == "ollama":
        return OllamaProvider()
    if provider_name == "openai_compat":
        return OpenAICompatProvider()
    return GroundedLocalProvider()


def _determine_review_reason(
    outcome: ValidationOutcome,
    conflict_detected: bool,
    stale_detected: bool,
) -> str:
    if conflict_detected:
        return "conflicting_sources"
    if stale_detected:
        return "possibly_outdated"
    if outcome.abstention_reason in {"low_evidence", "no_evidence"}:
        return "low_evidence"
    return "unanswered"


def run_answer_pipeline(
    db: Session,
    question: str,
    request_id: str,
    provider_override: LLMProvider | None = None,
    enqueue_review: bool = True,
) -> tuple[ValidationOutcome, list[RetrievedChunk], bool, bool, int, int, str]:
    cfg = get_runtime_config(db)
    provider = provider_override or resolve_provider(cfg.llm_provider)
    clean_q = normalize_query(question)
    index_version = get_current_index_version(db)

    t_ret_start = time.perf_counter()
    retrieved = retriever_singleton.retrieve(
        db, clean_q, top_k=cfg.retrieval_top_k, index_version=index_version
    )
    retrieval_ms = int((time.perf_counter() - t_ret_start) * 1000)

    # Identify conflicting/superseded vs authoritative passages
    superseded_hits = [p for p in retrieved if p.freshness_status == "superseded" and p.score >= 0.20]
    conflict_detected = bool(superseded_hits)
    stale_detected = conflict_detected or any(
        p.freshness_status == "stale" and p.score >= 0.20 for p in retrieved
    )
    authoritative_passages = [p for p in retrieved if p.freshness_status != "superseded"]

    t_gen_start = time.perf_counter()
    if not retrieved:
        outcome = ValidationOutcome(
            answerable=False,
            answer="The knowledge base has no indexed articles yet. Please ingest help-centre articles first.",
            citations=[],
            abstention_reason="empty_knowledge_base",
            review_required=True,
            confidence=0.0,
        )
        generation_ms = int((time.perf_counter() - t_gen_start) * 1000)
        return outcome, retrieved, conflict_detected, stale_detected, retrieval_ms, generation_ms, provider.model_id

    top_score = authoritative_passages[0].score if authoritative_passages else retrieved[0].score
    if top_score < cfg.min_evidence_score:
        outcome = ValidationOutcome(
            answerable=False,
            answer=ABSTENTION_TEXT,
            citations=[],
            abstention_reason="low_evidence",
            review_required=True,
            confidence=round(top_score, 3),
        )
        generation_ms = int((time.perf_counter() - t_gen_start) * 1000)
        return outcome, retrieved, conflict_detected, stale_detected, retrieval_ms, generation_ms, provider.model_id

    passages_for_prompt = authoritative_passages if authoritative_passages else retrieved
    sys_prompt, user_prompt = build_grounded_prompts(clean_q, passages_for_prompt)

    try:
        draft = provider.generate(
            question=clean_q,
            passages=passages_for_prompt,
            system_prompt=sys_prompt,
            user_prompt=user_prompt,
        )
    except ProviderUnavailableError as exc:
        outcome = ValidationOutcome(
            answerable=False,
            answer=(
                "The answer model is currently unavailable, so I cannot generate a verified answer right now. "
                "Your question has been flagged for human support."
            ),
            citations=[],
            abstention_reason=f"provider_unavailable: {type(exc).__name__}",
            review_required=True,
            confidence=0.0,
        )
        generation_ms = int((time.perf_counter() - t_gen_start) * 1000)
        return outcome, retrieved, conflict_detected, stale_detected, retrieval_ms, generation_ms, provider.model_id

    outcome = validate_draft(
        draft=draft,
        retrieved_passages=passages_for_prompt,
        conflict_detected=conflict_detected,
        stale_detected=stale_detected,
    )
    generation_ms = int((time.perf_counter() - t_gen_start) * 1000)

    if enqueue_review and outcome.review_required:
        _maybe_enqueue_review(
            db=db,
            question=clean_q,
            answer_run_id=None,
            outcome=outcome,
            retrieved=retrieved,
            conflict_detected=conflict_detected,
            stale_detected=stale_detected,
        )

    return outcome, retrieved, conflict_detected, stale_detected, retrieval_ms, generation_ms, provider.model_id


def _maybe_enqueue_review(
    db: Session,
    question: str,
    answer_run_id: str | None,
    outcome: ValidationOutcome,
    retrieved: list[RetrievedChunk],
    conflict_detected: bool,
    stale_detected: bool,
) -> None:
    reason = _determine_review_reason(outcome, conflict_detected, stale_detected)
    evidence_payload = [
        {
            "chunk_id": p.chunk_id,
            "article_id": p.article_id,
            "article_title": p.article_title,
            "score": p.score,
            "last_updated": p.last_updated,
            "freshness_status": p.freshness_status,
            "superseded_by": p.superseded_by,
            "excerpt": p.text[:220],
        }
        for p in retrieved[:4]
    ]
    db.add(
        ReviewItem(
            question=question,
            answer_run_id=answer_run_id,
            reason=reason,
            status="open",
            retrieved_evidence_json=json.dumps(evidence_payload),
            model_output=outcome.answer,
        )
    )


def process_chat_turn(
    db: Session,
    question: str,
    request_id: str,
    conversation_id: str | None = None,
    session_id: str | None = None,
    user_id: str | None = None,
    provider_override: LLMProvider | None = None,
) -> ChatResponse:
    cfg = get_runtime_config(db)
    convo = db.get(Conversation, conversation_id) if conversation_id else None
    if convo is None:
        convo = Conversation(session_id=session_id or request_id, user_id=user_id)
        db.add(convo)
        db.flush()

    customer_msg = Message(
        conversation_id=convo.id,
        role="customer",
        content=question.strip(),
        request_id=request_id,
    )
    db.add(customer_msg)

    (
        outcome,
        retrieved,
        conflict_detected,
        stale_detected,
        retrieval_ms,
        generation_ms,
        model_id,
    ) = run_answer_pipeline(
        db=db,
        question=question,
        request_id=request_id,
        provider_override=provider_override,
        enqueue_review=False,
    )

    assistant_msg = Message(
        conversation_id=convo.id,
        role="assistant",
        content=outcome.answer,
        request_id=request_id,
    )
    db.add(assistant_msg)
    db.flush()

    answer_run = AnswerRun(
        message_id=assistant_msg.id,
        answerable=outcome.answerable,
        confidence=outcome.confidence,
        abstention_reason=outcome.abstention_reason,
        review_required=outcome.review_required,
        latency_ms=retrieval_ms + generation_ms,
        retrieval_latency_ms=retrieval_ms,
        generation_latency_ms=generation_ms,
        model_id=model_id,
        prompt_version=cfg.prompt_version,
    )
    db.add(answer_run)
    db.flush()

    for cit in outcome.citations:
        db.add(
            AnswerCitation(
                answer_run_id=answer_run.id,
                article_id=cit.article_id,
                article_title=cit.article_title,
                chunk_id=cit.chunk_id,
                section=cit.section,
                excerpt=cit.excerpt,
            )
        )

    if outcome.review_required:
        _maybe_enqueue_review(
            db=db,
            question=question.strip(),
            answer_run_id=answer_run.id,
            outcome=outcome,
            retrieved=retrieved,
            conflict_detected=conflict_detected,
            stale_detected=stale_detected,
        )

    db.commit()

    passages_out = [
        RetrievedPassageOut(
            chunk_id=p.chunk_id,
            article_id=p.article_id,
            article_title=p.article_title,
            section=p.section,
            text=p.text,
            score=p.score,
            last_updated=p.last_updated,
            freshness_status=p.freshness_status,
            superseded_by=p.superseded_by,
        )
        for p in retrieved
    ]

    return ChatResponse(
        conversation_id=convo.id,
        message_id=assistant_msg.id,
        answerable=outcome.answerable,
        answer=outcome.answer,
        citations=outcome.citations,
        retrieved_passages=passages_out,
        confidence=outcome.confidence,
        review_required=outcome.review_required,
        abstention_reason=outcome.abstention_reason,
        conflict_detected=conflict_detected,
        stale_detected=stale_detected,
        request_id=request_id,
    )
