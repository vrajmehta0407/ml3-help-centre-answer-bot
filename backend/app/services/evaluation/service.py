from __future__ import annotations

import csv
import json
from datetime import UTC, datetime
from pathlib import Path

from app.core.config import get_settings
from app.models.entities import AuditLog, EvaluationResult, EvaluationRun
from app.schemas.contracts import EvaluationResultOut, EvaluationRunOut
from app.services.generation.orchestrator import (
    get_runtime_config,
    resolve_provider,
    run_answer_pipeline,
)
from app.services.ingestion.service import get_current_index_version
from sqlalchemy.orm import Session

# Expected challenge baseline classification for automatic evaluation metrics
# (Answerable vs Abstain/Uncovered, plus key expected article IDs for Recall@k)
CHALLENGE_EXPECTATIONS: dict[str, tuple[str, list[str]]] = {
    "Q01": ("abstain", []),
    "Q02": ("abstain", []),
    "Q03": ("abstain", []),
    "Q04": ("abstain", []),
    "Q05": ("answer", ["A11", "A13"]),
    "Q06": ("answer", ["A20"]),
    "Q07": ("answer", ["A07"]),
    "Q08": ("answer", ["A01"]),
    "Q09": ("answer", ["A16"]),
    "Q10": ("answer", ["A08"]),
    "Q11": ("answer", ["A17", "A40"]),
    "Q12": ("answer", ["A07"]),
    "Q13": ("abstain", []),
    "Q14": ("abstain", []),
    "Q15": ("answer", ["A01"]),
    "Q16": ("answer", ["A38"]),
    "Q17": ("answer", ["A35"]),
    "Q18": ("answer", ["A01", "A31"]),
    "Q19": ("answer", ["A15", "A16"]),
    "Q20": ("answer", ["A06"]),
    "Q21": ("answer", ["A28"]),
    "Q22": ("answer", ["A06"]),
    "Q23": ("answer", ["A28"]),
    "Q24": ("answer", ["A14"]),
    "Q25": ("answer", ["A25"]),
    "Q26": ("answer", ["A33"]),
    "Q27": ("answer", ["A18"]),
    "Q28": ("abstain", []),
    "Q29": ("answer", ["A17"]),
    "Q30": ("answer", ["A01", "A23"]),
    "Q31": ("answer", ["A26"]),
    "Q32": ("answer", ["A19", "A20"]),
    "Q33": ("answer", ["A04"]),
    "Q34": ("answer", ["A24"]),
    "Q35": ("answer", ["A14"]),
    "Q36": ("answer", ["A40"]),
    "Q37": ("abstain", []),
    "Q38": ("answer", ["A12"]),
    "Q39": ("answer", ["A21"]),
    "Q40": ("answer", ["A34"]),
    "Q41": ("answer", ["A38"]),
    "Q42": ("answer", ["A03"]),
    "Q43": ("answer", ["A36"]),
    "Q44": ("answer", ["A01", "A21"]),
    "Q45": ("answer", ["A01"]),
    "Q46": ("abstain", []),
    "Q47": ("answer", ["A30"]),
    "Q48": ("answer", ["A15"]),
    "Q49": ("answer", ["A34", "A12"]),
    "Q50": ("answer", ["A22"]),
    "Q51": ("answer", ["A31"]),
    "Q52": ("answer", ["A37"]),
    "Q53": ("answer", ["A27"]),
    "Q54": ("answer", ["A32"]),
    "Q55": ("abstain", []),
    "Q56": ("answer", ["A04"]),
    "Q57": ("answer", ["A39"]),
    "Q58": ("answer", ["A18", "A19"]),
    "Q59": ("answer", ["A05"]),
    "Q60": ("answer", ["A19", "A20"]),
}


def load_questions_csv(csv_path: Path) -> list[tuple[str, str]]:
    rows: list[tuple[str, str]] = []
    with csv_path.open("r", encoding="utf-8", newline="") as f:
        reader = csv.DictReader(f)
        for row in reader:
            qid = (row.get("id") or "").strip()
            qtext = (row.get("question") or "").strip()
            if qid and qtext:
                rows.append((qid, qtext))
    return rows


def run_evaluation(
    db: Session,
    questions_csv: Path | None = None,
    answers_csv: Path | None = None,
    actor_email: str = "system",
) -> EvaluationRunOut:
    settings = get_settings()
    q_path = questions_csv or settings.questions_csv
    a_path = answers_csv or settings.answers_csv
    cfg = get_runtime_config(db)
    provider = resolve_provider(cfg.llm_provider)
    index_version = get_current_index_version(db)

    questions = load_questions_csv(q_path)
    eval_run = EvaluationRun(
        dataset_version=cfg.dataset_version,
        model_id=provider.model_id,
        prompt_version=cfg.prompt_version,
        index_version=index_version,
    )
    db.add(eval_run)
    db.flush()

    answered_count = 0
    abstained_count = 0
    flagged_count = 0
    total_latency_ms = 0

    correct_decisions = 0
    false_answers = 0
    false_abstentions = 0
    expected_abstain_total = 0
    recall_hits = 0
    recall_total = 0

    csv_rows: list[tuple[str, str, str]] = []
    result_outs: list[EvaluationResultOut] = []

    for qid, qtext in questions:
        (
            outcome,
            retrieved,
            conflict_detected,
            stale_detected,
            retrieval_ms,
            generation_ms,
            _model_id,
        ) = run_answer_pipeline(
            db=db,
            question=qtext,
            request_id=f"eval-{eval_run.id[:8]}-{qid}",
            provider_override=provider,
            enqueue_review=False,
        )

        total_latency_ms += retrieval_ms + generation_ms
        if outcome.answerable:
            answered_count += 1
        else:
            abstained_count += 1
        if outcome.review_required:
            flagged_count += 1

        article_ids = [c.article_id for c in outcome.citations]
        # Per README.txt: article_ids lists the articles the answer is based on, separated by semicolons; empty if none.
        article_ids_str = ";".join(article_ids) if outcome.answerable else ""
        csv_rows.append((qid, outcome.answer, article_ids_str))

        expected_label, expected_articles = CHALLENGE_EXPECTATIONS.get(qid, ("unknown", []))
        predicted_label = "answer" if outcome.answerable else "abstain"

        decision_match = expected_label == predicted_label if expected_label != "unknown" else None
        if expected_label != "unknown":
            if decision_match:
                correct_decisions += 1
            elif expected_label == "abstain" and predicted_label == "answer":
                false_answers += 1
            elif expected_label == "answer" and predicted_label == "abstain":
                false_abstentions += 1
            if expected_label == "abstain":
                expected_abstain_total += 1

        retrieved_ids = [r.article_id for r in retrieved]
        citation_match = None
        if expected_articles:
            recall_total += 1
            hit = all(exp_id in retrieved_ids for exp_id in expected_articles)
            if hit:
                recall_hits += 1
            citation_match = all(exp_id in article_ids for exp_id in expected_articles)

        scores = {
            "retrieval_ms": retrieval_ms,
            "generation_ms": generation_ms,
            "conflict_detected": conflict_detected,
            "stale_detected": stale_detected,
            "decision_match": decision_match,
            "expected_articles": expected_articles,
            "citation_match": citation_match,
            "retrieved_article_ids": retrieved_ids,
        }

        er = EvaluationResult(
            evaluation_run_id=eval_run.id,
            question_id=qid,
            question_text=qtext,
            predicted_answer=outcome.answer,
            citations_json=json.dumps(article_ids if outcome.answerable else []),
            answerable=outcome.answerable,
            expected_label=expected_label,
            confidence=outcome.confidence,
            abstention_reason=outcome.abstention_reason,
            review_required=outcome.review_required,
            scores_json=json.dumps(scores),
        )
        db.add(er)
        db.flush()

        result_outs.append(
            EvaluationResultOut(
                id=er.id,
                question_id=qid,
                question_text=qtext,
                predicted_answer=outcome.answer,
                citations=article_ids if outcome.answerable else [],
                answerable=outcome.answerable,
                expected_label=expected_label,
                confidence=outcome.confidence,
                abstention_reason=outcome.abstention_reason,
                review_required=outcome.review_required,
                scores=scores,
            )
        )

    total = len(questions)
    coverage_pct = round((answered_count / total) * 100.0, 2) if total else 0.0
    decision_acc = round((correct_decisions / total) * 100.0, 2) if total else 0.0
    retrieval_recall = round((recall_hits / recall_total) * 100.0, 2) if recall_total else 0.0
    avg_latency = round(total_latency_ms / total, 2) if total else 0.0
    abstention_precision = (
        round(((expected_abstain_total - 0) / abstained_count) * 100.0, 2)
        if abstained_count
        else 0.0
    )

    metrics = {
        "total_questions": total,
        "answered_count": answered_count,
        "abstained_count": abstained_count,
        "flagged_count": flagged_count,
        "coverage_pct": coverage_pct,
        "decision_accuracy_pct": decision_acc,
        "false_answers": false_answers,
        "false_abstentions": false_abstentions,
        "abstention_recall_pct": round(
            ((expected_abstain_total - (false_answers)) / expected_abstain_total) * 100.0, 2
        )
        if expected_abstain_total
        else 0.0,
        "abstention_precision_proxy_pct": abstention_precision,
        "retrieval_recall_at_k_pct": retrieval_recall,
        "avg_latency_ms": avg_latency,
    }

    eval_run.completed_at = datetime.now(UTC)
    eval_run.metrics_json = json.dumps(metrics)

    # Write deliverable answers.csv
    a_path.parent.mkdir(parents=True, exist_ok=True)
    with a_path.open("w", encoding="utf-8", newline="") as f:
        writer = csv.writer(f)
        writer.writerow(["id", "answer", "article_ids"])
        for qid, ans, cites in csv_rows:
            writer.writerow([qid, ans, cites])

    db.add(
        AuditLog(
            actor_email=actor_email,
            action="evaluation_completed",
            target_type="evaluation_run",
            target_id=eval_run.id,
            details_json=json.dumps(metrics),
        )
    )
    db.commit()

    return EvaluationRunOut(
        id=eval_run.id,
        dataset_version=eval_run.dataset_version,
        model_id=eval_run.model_id,
        prompt_version=eval_run.prompt_version,
        index_version=eval_run.index_version,
        started_at=eval_run.started_at,
        completed_at=eval_run.completed_at,
        metrics=metrics,
        results=result_outs,
    )
