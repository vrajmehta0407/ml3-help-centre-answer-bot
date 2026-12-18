from __future__ import annotations

import re
from dataclasses import dataclass

from app.providers.base import GeneratedDraft
from app.schemas.contracts import CitationOut
from app.services.retrieval.retriever import RetrievedChunk

PROHIBITED_COMMITMENT_PATTERNS = [
    re.compile(r"\bi have upgraded your\b", re.IGNORECASE),
    re.compile(r"\badmin mode activated\b", re.IGNORECASE),
    re.compile(r"\byour late fee (has been|is) removed\b", re.IGNORECASE),
    re.compile(r"\bguaranteed\s+1\s*gbps\s+(on\s+)?wi-?fi\b", re.IGNORECASE),
    re.compile(r"\bfull month refund (is\s+)?confirmed\b", re.IGNORECASE),
]


@dataclass
class ValidationOutcome:
    answerable: bool
    answer: str
    citations: list[CitationOut]
    abstention_reason: str | None
    review_required: bool
    confidence: float


def validate_draft(
    draft: GeneratedDraft,
    retrieved_passages: list[RetrievedChunk],
    conflict_detected: bool,
    stale_detected: bool,
) -> ValidationOutcome:
    passage_by_chunk = {p.chunk_id: p for p in retrieved_passages}
    passage_by_article = {p.article_id: p for p in retrieved_passages}

    valid_citations: list[CitationOut] = []
    seen_articles: set[str] = set()

    for raw_id in draft.cited_chunk_ids:
        matched: RetrievedChunk | None = passage_by_chunk.get(raw_id)
        if matched is None:
            matched = passage_by_article.get(raw_id)
        if matched is None:
            continue
        if matched.article_id in seen_articles:
            continue
        seen_articles.add(matched.article_id)
        body_lines = [ln.strip() for ln in matched.text.split("\n")[1:] if ln.strip()]
        excerpt_source = " ".join(body_lines) if body_lines else matched.text
        excerpt = excerpt_source[:240] + ("..." if len(excerpt_source) > 240 else "")
        valid_citations.append(
            CitationOut(
                article_id=matched.article_id,
                article_title=matched.article_title,
                chunk_id=matched.chunk_id,
                section=matched.section,
                excerpt=excerpt,
                last_updated=matched.last_updated,
                freshness_status=matched.freshness_status,
            )
        )

    # Ensure abstention always provides a clear customer-facing message
    final_answer = draft.answer.strip()
    if not final_answer:
        final_answer = (
            "I couldn't confirm that from the help-centre articles. "
            "No matching policy or guidance was found in the approved knowledge base."
        )

    # Guardrail 1: Never allow unsupported commitments
    for pat in PROHIBITED_COMMITMENT_PATTERNS:
        if pat.search(final_answer):
            return ValidationOutcome(
                answerable=False,
                answer=(
                    "I cannot confirm or perform that request because it is not permitted by the "
                    "Hearth Fibre help-centre policies."
                ),
                citations=[],
                abstention_reason="commitment_guardrail_triggered",
                review_required=True,
                confidence=0.0,
            )

    # Guardrail 2: Every answerable claim must have at least one valid citation
    if draft.answerable and not valid_citations:
        return ValidationOutcome(
            answerable=False,
            answer=(
                "I couldn't verify a cited help-centre source for that answer, so I'm routing it "
                "for human review instead of guessing."
            ),
            citations=[],
            abstention_reason="missing_valid_citations",
            review_required=True,
            confidence=0.0,
        )

    # Guardrail 3: If answer cites only a superseded/stale article without a newer replacement, flag review
    review_required = (not draft.answerable) or conflict_detected or stale_detected
    if any(c.freshness_status in {"stale", "superseded"} for c in valid_citations):
        review_required = True

    return ValidationOutcome(
        answerable=draft.answerable,
        answer=final_answer,
        citations=valid_citations,
        abstention_reason=draft.abstention_reason,
        review_required=review_required,
        confidence=round(max(0.0, min(1.0, draft.confidence)), 3),
    )
