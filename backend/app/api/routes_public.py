from __future__ import annotations

import csv
import json

from app.core.config import get_settings
from app.core.database import get_db
from app.core.logging import request_id_ctx
from app.core.security import enforce_rate_limit, get_optional_user
from app.models.entities import (
    AnswerCitation,
    AnswerRun,
    Article,
    ArticleVersion,
    Chunk,
    Conversation,
    Feedback,
    Message,
    ReviewItem,
)
from app.providers.base import LLMProvider
from app.providers.external import OllamaProvider, OpenAICompatProvider
from app.providers.grounded_local import GroundedLocalProvider
from app.schemas.contracts import (
    ArticleOut,
    ChallengeQuestionOut,
    ChatRequest,
    ChatResponse,
    CitationOut,
    ConversationOut,
    FeedbackRequest,
    FeedbackResponse,
    HealthOut,
    MessageOut,
    ReviewEscalationRequest,
)
from app.services.generation.orchestrator import (
    get_runtime_config,
    process_chat_turn,
    resolve_provider,
)
from app.services.ingestion.service import get_current_index_version
from fastapi import APIRouter, Depends, HTTPException, Request, status
from sqlalchemy import func, select
from sqlalchemy.orm import Session

router = APIRouter(tags=["public"])


@router.get("/health", response_model=HealthOut)
def health(db: Session = Depends(get_db)) -> HealthOut:
    cfg = get_runtime_config(db)
    provider = resolve_provider(cfg.llm_provider)
    article_count = db.scalar(select(func.count(Article.id)).where(Article.status != "inactive")) or 0
    chunk_count = db.scalar(select(func.count(Chunk.id))) or 0
    return HealthOut(
        status="ok",
        database="connected",
        indexed_articles=article_count,
        indexed_chunks=chunk_count,
        index_version=get_current_index_version(db),
        llm_provider=cfg.llm_provider,
        model_id=provider.model_id,
        provider_reachable=provider.health_check(),
    )


def _resolve_user_provider_override(payload: ChatRequest) -> LLMProvider | None:
    custom_key = (payload.api_key or "").strip() or None
    custom_model = (payload.model_name or "").strip() or None
    if custom_key and payload.provider_mode in (None, "auto", "openai_compat"):
        return OpenAICompatProvider(api_key=custom_key, model=custom_model)
    if payload.provider_mode == "openai_compat":
        return OpenAICompatProvider(api_key=custom_key, model=custom_model)
    if payload.provider_mode == "grounded_local":
        return GroundedLocalProvider()
    if payload.provider_mode == "ollama":
        return OllamaProvider(model=custom_model)
    return None


@router.post("/chat", response_model=ChatResponse, dependencies=[Depends(enforce_rate_limit)])
def chat(
    payload: ChatRequest,
    request: Request,
    db: Session = Depends(get_db),
    user: dict | None = Depends(get_optional_user),
) -> ChatResponse:
    req_id = getattr(request.state, "request_id", request_id_ctx.get())
    user_id = user.get("sub") if user else None
    return process_chat_turn(
        db=db,
        question=payload.question,
        request_id=req_id,
        conversation_id=payload.conversation_id,
        session_id=payload.session_id,
        user_id=user_id,
        provider_override=_resolve_user_provider_override(payload),
    )


@router.get("/conversations/{conversation_id}", response_model=ConversationOut)
def get_conversation(conversation_id: str, db: Session = Depends(get_db)) -> ConversationOut:
    convo = db.get(Conversation, conversation_id)
    if convo is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Conversation not found.")

    messages_out: list[MessageOut] = []
    for msg in convo.messages:
        run = db.scalar(select(AnswerRun).where(AnswerRun.message_id == msg.id))
        cites_out: list[CitationOut] = []
        if run:
            cites = db.scalars(
                select(AnswerCitation).where(AnswerCitation.answer_run_id == run.id)
            ).all()
            for c in cites:
                cites_out.append(
                    CitationOut(
                        article_id=c.article_id,
                        article_title=c.article_title,
                        chunk_id=c.chunk_id,
                        section=c.section,
                        excerpt=c.excerpt,
                    )
                )
        messages_out.append(
            MessageOut(
                id=msg.id,
                role=msg.role,
                content=msg.content,
                request_id=msg.request_id,
                created_at=msg.created_at,
                answerable=run.answerable if run else None,
                citations=cites_out,
                confidence=run.confidence if run else None,
                review_required=run.review_required if run else None,
                abstention_reason=run.abstention_reason if run else None,
            )
        )

    return ConversationOut(
        id=convo.id,
        session_id=convo.session_id,
        created_at=convo.created_at,
        messages=messages_out,
    )


@router.post("/feedback", response_model=FeedbackResponse)
def submit_feedback(payload: FeedbackRequest, db: Session = Depends(get_db)) -> FeedbackResponse:
    msg = db.get(Message, payload.message_id)
    if msg is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Message not found.")

    fb = Feedback(message_id=payload.message_id, rating=payload.rating, reason=payload.reason)
    db.add(fb)
    review_created = False

    if payload.rating == "not_helpful":
        run = db.scalar(select(AnswerRun).where(AnswerRun.message_id == msg.id))
        prev_user_msg = db.scalar(
            select(Message)
            .where(Message.conversation_id == msg.conversation_id)
            .where(Message.role == "customer")
            .where(Message.created_at <= msg.created_at)
            .order_by(Message.created_at.desc())
        )
        db.add(
            ReviewItem(
                question=prev_user_msg.content if prev_user_msg else msg.content,
                answer_run_id=run.id if run else None,
                reason="user_feedback",
                status="open",
                resolution_note=payload.reason,
                retrieved_evidence_json=json.dumps([]),
                model_output=msg.content,
            )
        )
        review_created = True

    db.commit()
    return FeedbackResponse(
        id=fb.id,
        message_id=payload.message_id,
        rating=payload.rating,
        review_created=review_created,
    )


@router.post("/reviews/escalate")
def escalate_to_review(payload: ReviewEscalationRequest, db: Session = Depends(get_db)) -> dict:
    msg = db.get(Message, payload.message_id)
    if msg is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Message not found.")
    run = db.scalar(select(AnswerRun).where(AnswerRun.message_id == msg.id))
    prev_user_msg = db.scalar(
        select(Message)
        .where(Message.conversation_id == msg.conversation_id)
        .where(Message.role == "customer")
        .where(Message.created_at <= msg.created_at)
        .order_by(Message.created_at.desc())
    )
    existing = (
        db.scalar(select(ReviewItem).where(ReviewItem.answer_run_id == run.id)) if run else None
    )
    if existing:
        if payload.note:
            existing.resolution_note = payload.note
        db.commit()
        return {"review_id": existing.id, "status": existing.status, "already_queued": True}

    item = ReviewItem(
        question=prev_user_msg.content if prev_user_msg else msg.content,
        answer_run_id=run.id if run else None,
        reason="unanswered",
        status="open",
        resolution_note=payload.note,
        retrieved_evidence_json=json.dumps([]),
        model_output=msg.content,
    )
    db.add(item)
    db.commit()
    return {"review_id": item.id, "status": item.status, "already_queued": False}


@router.get("/articles/{article_id}/source", response_model=ArticleOut)
def get_public_article_source(article_id: str, db: Session = Depends(get_db)) -> ArticleOut:
    art = db.get(Article, article_id)
    if art is None or art.status == "inactive" or not art.current_version_id:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Article not found.")
    ver = db.get(ArticleVersion, art.current_version_id)
    if ver is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Article version not found.")
    chunk_count = db.scalar(
        select(func.count(Chunk.id)).where(Chunk.article_version_id == ver.id)
    ) or 0
    return ArticleOut(
        id=art.id,
        title=art.title,
        source_name=art.source_name,
        status=art.status,
        version_number=ver.version_number,
        source_date=ver.source_date,
        freshness_status=ver.freshness_status,
        superseded_by=ver.superseded_by,
        conflict_note=ver.conflict_note,
        chunk_count=chunk_count,
        ingested_at=ver.ingested_at,
        raw_content=ver.raw_content,
    )


@router.get("/questions", response_model=list[ChallengeQuestionOut])
def list_challenge_questions() -> list[ChallengeQuestionOut]:
    settings = get_settings()
    if not settings.questions_csv.exists():
        return []

    answer_map: dict[str, tuple[str, list[str]]] = {}
    if settings.answers_csv.exists():
        with settings.answers_csv.open("r", encoding="utf-8", newline="") as f:
            for row in csv.DictReader(f):
                qid = (row.get("id") or "").strip()
                ans_text = (row.get("answer") or "").strip()
                raw_ids = (row.get("article_ids") or "").strip()
                cites = [x.strip() for x in raw_ids.split(";") if x.strip()]
                if qid:
                    answer_map[qid] = (ans_text, cites)

    out: list[ChallengeQuestionOut] = []
    with settings.questions_csv.open("r", encoding="utf-8", newline="") as f:
        for row in csv.DictReader(f):
            qid = (row.get("id") or "").strip()
            qtext = (row.get("question") or "").strip()
            if not qid or not qtext:
                continue
            ans_entry = answer_map.get(qid)
            out.append(
                ChallengeQuestionOut(
                    id=qid,
                    question=qtext,
                    answer=ans_entry[0] if ans_entry else None,
                    article_ids=ans_entry[1] if ans_entry else [],
                    answerable=bool(ans_entry[1]) if ans_entry else None,
                )
            )
    return out
