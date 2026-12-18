from __future__ import annotations

from datetime import datetime
from typing import Any, Literal

from pydantic import BaseModel, Field


class LoginRequest(BaseModel):
    email: str
    password: str


class TokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    role: str
    email: str


class UserOut(BaseModel):
    email: str
    role: str


class CitationOut(BaseModel):
    article_id: str
    article_title: str
    chunk_id: str
    section: str | None = None
    excerpt: str
    last_updated: str | None = None
    freshness_status: str | None = None


class RetrievedPassageOut(BaseModel):
    chunk_id: str
    article_id: str
    article_title: str
    section: str | None = None
    text: str
    score: float
    last_updated: str | None = None
    freshness_status: str = "unknown"
    superseded_by: str | None = None


class ChatRequest(BaseModel):
    question: str = Field(..., min_length=1, max_length=2000)
    conversation_id: str | None = None
    session_id: str | None = None
    provider_mode: Literal["auto", "openai_compat", "grounded_local", "ollama"] | None = None
    api_key: str | None = Field(default=None, max_length=300)
    model_name: str | None = Field(default=None, max_length=120)


class ChatResponse(BaseModel):
    conversation_id: str
    message_id: str
    answerable: bool
    answer: str
    citations: list[CitationOut]
    retrieved_passages: list[RetrievedPassageOut] = Field(default_factory=list)
    confidence: float
    review_required: bool
    abstention_reason: str | None = None
    conflict_detected: bool = False
    stale_detected: bool = False
    request_id: str


class MessageOut(BaseModel):
    id: str
    role: str
    content: str
    request_id: str
    created_at: datetime
    answerable: bool | None = None
    citations: list[CitationOut] = Field(default_factory=list)
    confidence: float | None = None
    review_required: bool | None = None
    abstention_reason: str | None = None


class ConversationOut(BaseModel):
    id: str
    session_id: str
    created_at: datetime
    messages: list[MessageOut]


class FeedbackRequest(BaseModel):
    message_id: str
    rating: Literal["helpful", "not_helpful"]
    reason: str | None = Field(default=None, max_length=1000)


class FeedbackResponse(BaseModel):
    id: str
    message_id: str
    rating: str
    review_created: bool


class ReviewEscalationRequest(BaseModel):
    message_id: str
    note: str | None = Field(default=None, max_length=1000)


class ArticleOut(BaseModel):
    id: str
    title: str
    source_name: str
    status: str
    version_number: int
    source_date: str | None = None
    freshness_status: str
    superseded_by: str | None = None
    conflict_note: str | None = None
    chunk_count: int
    ingested_at: datetime
    raw_content: str | None = None


class ArticlePatchRequest(BaseModel):
    status: Literal["indexed", "inactive", "needs_review"] | None = None
    freshness_status: Literal["current", "stale", "superseded", "unknown"] | None = None


class IngestionFileResult(BaseModel):
    filename: str
    article_id: str | None = None
    status: Literal["processed", "skipped", "failed"]
    reason: str | None = None
    chunks_created: int = 0


class IngestionReport(BaseModel):
    processed: int
    skipped: int
    failed: int
    index_version: str
    results: list[IngestionFileResult]


class ReviewItemOut(BaseModel):
    id: str
    question: str
    answer_run_id: str | None = None
    reason: str
    status: str
    assigned_to: str | None = None
    resolution_note: str | None = None
    retrieved_evidence: list[dict[str, Any]] = Field(default_factory=list)
    model_output: str | None = None
    created_at: datetime
    updated_at: datetime


class ReviewPatchRequest(BaseModel):
    status: Literal["open", "resolved", "not_covered", "update_requested"] | None = None
    assigned_to: str | None = None
    resolution_note: str | None = Field(default=None, max_length=2000)


class EvaluationResultOut(BaseModel):
    id: str
    question_id: str
    question_text: str
    predicted_answer: str
    citations: list[str]
    answerable: bool
    expected_label: str | None = None
    confidence: float
    abstention_reason: str | None = None
    review_required: bool
    scores: dict[str, Any] = Field(default_factory=dict)


class EvaluationRunOut(BaseModel):
    id: str
    dataset_version: str
    model_id: str
    prompt_version: str
    index_version: str
    started_at: datetime
    completed_at: datetime | None = None
    metrics: dict[str, Any]
    results: list[EvaluationResultOut] = Field(default_factory=list)


class AnalyticsOverviewOut(BaseModel):
    indexed_articles: int
    stale_or_superseded_articles: int
    total_questions_evaluated: int
    evaluated_answered_count: int
    evaluated_abstained_count: int
    answer_coverage_pct: float
    questions_needing_review: int
    total_chat_turns: int
    chat_answered_count: int
    chat_abstained_count: int
    helpful_feedback_count: int
    not_helpful_feedback_count: int
    avg_latency_ms: float
    review_reason_breakdown: dict[str, int]
    recent_activity: list[dict[str, Any]]
    charts: dict[str, list[dict[str, Any]]] = Field(default_factory=dict)


class SettingsOut(BaseModel):
    llm_provider: str
    model_id: str
    retrieval_top_k: int
    min_evidence_score: float
    stale_age_days: int
    prompt_version: str
    dataset_version: str


class SettingsPatchRequest(BaseModel):
    llm_provider: Literal["grounded_local", "ollama", "openai_compat"] | None = None
    retrieval_top_k: int | None = Field(default=None, ge=1, le=20)
    min_evidence_score: float | None = Field(default=None, ge=0.05, le=0.95)
    stale_age_days: int | None = Field(default=None, ge=30, le=1825)


class HealthOut(BaseModel):
    status: str
    database: str
    indexed_articles: int
    indexed_chunks: int
    index_version: str
    llm_provider: str
    model_id: str
    provider_reachable: bool


class ChallengeQuestionOut(BaseModel):
    id: str
    question: str
    answer: str | None = None
    article_ids: list[str] = Field(default_factory=list)
    answerable: bool | None = None
