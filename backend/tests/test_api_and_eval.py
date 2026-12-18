from __future__ import annotations

from app.core.config import get_settings
from app.services.evaluation.service import run_evaluation
from app.services.ingestion.service import ingest_directory


def _login(client, email: str, password: str) -> str:
    resp = client.post("/api/v1/auth/login", json={"email": email, "password": password})
    assert resp.status_code == 200
    return resp.json()["access_token"]


def test_role_authorization_blocks_customer_from_admin_routes(client):
    settings = get_settings()
    # Unauthenticated request fails
    assert client.get("/api/v1/admin/articles").status_code == 401

    # Customer token fails with 403
    customer_token = _login(client, settings.customer_email, settings.customer_password)
    resp = client.get(
        "/api/v1/admin/articles",
        headers={"Authorization": f"Bearer {customer_token}"},
    )
    assert resp.status_code == 403

    # Admin token succeeds
    admin_token = _login(client, settings.admin_email, settings.admin_password)
    resp_ok = client.get(
        "/api/v1/admin/articles",
        headers={"Authorization": f"Bearer {admin_token}"},
    )
    assert resp_ok.status_code == 200


def test_chat_feedback_and_review_workflow(client, db_session):
    settings = get_settings()
    ingest_directory(db_session, settings.articles_dir)
    admin_token = _login(client, settings.admin_email, settings.admin_password)

    # Supported chat query
    chat_resp = client.post(
        "/api/v1/chat",
        json={"question": "How much is the 300 Mbps plan?", "session_id": "sess-1"},
    )
    assert chat_resp.status_code == 200
    data = chat_resp.json()
    assert data["answerable"] is True
    assert "899" in data["answer"]
    assert data["citations"][0]["article_id"] == "A01"

    # Feedback negative creates review item
    fb_resp = client.post(
        "/api/v1/feedback",
        json={"message_id": data["message_id"], "rating": "not_helpful", "reason": "Need GST total"},
    )
    assert fb_resp.status_code == 200
    assert fb_resp.json()["review_created"] is True

    # Review queue lists it
    rev_resp = client.get(
        "/api/v1/admin/reviews",
        headers={"Authorization": f"Bearer {admin_token}"},
    )
    assert rev_resp.status_code == 200
    assert len(rev_resp.json()) >= 1


def test_full_60_question_evaluation(db_session, tmp_path):
    settings = get_settings()
    ingest_directory(db_session, settings.articles_dir)
    out_csv = tmp_path / "answers.csv"

    eval_run = run_evaluation(
        db_session,
        questions_csv=settings.questions_csv,
        answers_csv=out_csv,
        actor_email="pytest",
    )
    m = eval_run.metrics
    assert m["total_questions"] == 60
    assert m["false_answers"] == 0
    assert m["false_abstentions"] == 0
    assert m["decision_accuracy_pct"] == 100.0
    assert m["retrieval_recall_at_k_pct"] >= 95.0
    assert out_csv.exists()


def test_analytics_charts_and_public_provider_mode(client, db_session):
    settings = get_settings()
    ingest_directory(db_session, settings.articles_dir)
    admin_token = _login(client, settings.admin_email, settings.admin_password)

    # Normal unauthenticated user can select grounded_local or openai_compat mode on /chat
    chat_resp = client.post(
        "/api/v1/chat",
        json={"question": "How much is the 300 Mbps plan?", "provider_mode": "grounded_local"},
    )
    assert chat_resp.status_code == 200
    assert chat_resp.json()["answerable"] is True

    analytics_resp = client.get(
        "/api/v1/admin/analytics",
        headers={"Authorization": f"Bearer {admin_token}"},
    )
    assert analytics_resp.status_code == 200
    charts = analytics_resp.json()["charts"]
    assert 8 <= len(charts) <= 20
