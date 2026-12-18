from __future__ import annotations

import sys
from pathlib import Path

ROOT_DIR = Path(__file__).resolve().parents[1]
BACKEND_DIR = ROOT_DIR / "backend"
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from app.core.bootstrap import ensure_seed_users
from app.core.config import get_settings
from app.core.database import Base, SessionLocal, engine
from app.services.evaluation.service import run_evaluation
from app.services.ingestion.service import ingest_directory


def main() -> None:
    settings = get_settings()
    Base.metadata.create_all(bind=engine)
    db = SessionLocal()
    try:
        ensure_seed_users(db)
        ingest_report = ingest_directory(db, settings.articles_dir, actor_email="cli-eval")
        print(
            f"Ingested articles: processed={ingest_report.processed}, "
            f"skipped={ingest_report.skipped}, failed={ingest_report.failed}, "
            f"index_version={ingest_report.index_version}"
        )

        eval_run = run_evaluation(
            db=db,
            questions_csv=settings.questions_csv,
            answers_csv=settings.answers_csv,
            actor_email="cli-eval",
        )
        m = eval_run.metrics
        print("\n=== Challenge Evaluation Summary ===")
        print(f"Total questions:      {m['total_questions']}")
        print(f"Answered questions:   {m['answered_count']}")
        print(f"Could not answer:     {m['abstained_count']}")
        print(f"Flagged for review:   {m['flagged_count']}")
        print(f"Answer coverage:      {m['coverage_pct']}%")
        print(f"Decision accuracy:    {m['decision_accuracy_pct']}%")
        print(f"False answers:        {m['false_answers']}")
        print(f"False abstentions:    {m['false_abstentions']}")
        print(f"Retrieval Recall@k:   {m['retrieval_recall_at_k_pct']}%")
        print(f"Avg latency (ms):     {m['avg_latency_ms']}")
        print(f"Output CSV written:   {settings.answers_csv}")

        mismatches = [
            r
            for r in eval_run.results
            if r.scores.get("decision_match") is False or r.scores.get("citation_match") is False
        ]
        if mismatches:
            print("\n=== Mismatches / Inspection Needed ===")
            for r in mismatches:
                print(
                    f"- {r.question_id}: answerable={r.answerable} (expected={r.expected_label}), "
                    f"cites={r.citations} (expected={r.scores.get('expected_articles')}), "
                    f"retrieved={r.scores.get('retrieved_article_ids')}"
                )
        else:
            print("\nAll 60 decision and expected-article checks matched.")
    finally:
        db.close()


if __name__ == "__main__":
    main()
