# Architecture — Help Centre Answer Bot

## 1. Architectural principles
Ground every answer in approved help-centre evidence; keep retrieval separate from generation; preserve provenance; abstain safely; make the model provider replaceable; keep the initial implementation simple enough to run locally.

## 2. High-level components
```text
React Web App
  |-- Customer Chat
  |-- Admin Knowledge Base
  |-- Review Queue
  |-- Evaluation & Analytics
        |
        v
FastAPI Application
  |-- Auth / Authorization
  |-- Chat API
  |-- Article API
  |-- Review API
  |-- Evaluation API
        |
        +--> Retrieval Service --> Vector Index (+ optional lexical index)
        |                           |
        |                           v
        |                      Article Chunks + Metadata
        |
        +--> Answer Orchestrator
        |      |-- Evidence / Confidence Gate
        |      |-- Prompt Builder
        |      |-- LLM Provider Adapter
        |      |-- Citation Validator
        |
        +--> PostgreSQL (users, articles, versions, chats, reviews, feedback, eval runs)
        |
        +--> Background Worker (parse, chunk, embed, re-index, evaluate)
```

## 3. Suggested technology choices
- Frontend: React + TypeScript + Vite.
- UI: Tailwind CSS or CSS Modules with design tokens from `design.md`.
- Backend: Python + FastAPI + Pydantic.
- NLP embeddings: Sentence Transformers (choose a multilingual model only if dataset inspection demonstrates a need).
- Vector search: FAISS for a simple local challenge build; ChromaDB is an alternative when persistence and metadata filtering are useful.
- Relational data: SQLite for the smallest local demo; PostgreSQL for production-style deployment.
- RAG orchestration: implement a transparent, testable pipeline directly; LangChain may be used as an adapter, not as a required abstraction.
- LLM: Ollama local model by default for low/no API-key dependence; optional hosted provider adapter.
- Evaluation: custom deterministic checks plus RAGAS where its metrics fit the available reference data.

Do not lock in parser assumptions before inspecting the provided dataset. Add parsers based on actual formats (PDF, DOCX, HTML, TXT, CSV, etc.) only when present.

## 4. Request lifecycle
1. Validate request and assign request ID.
2. Normalize whitespace and apply safe input length limits.
3. Retrieve top-k chunks from the active knowledge-base version.
4. Optionally combine dense retrieval with BM25/keyword retrieval; fuse rankings.
5. Apply metadata filters and remove duplicate/near-identical chunks.
6. Evaluate relevance, evidence coverage and contradiction signals.
7. If evidence is insufficient, return abstention with reason and enqueue review.
8. If sufficient, build a constrained prompt containing only selected passages and their source metadata.
9. Generate a structured answer.
10. Validate citations against retrieved chunk IDs and verify every citation maps to a source article.
11. Apply output checks for unsupported commitments and missing citations.
12. Persist conversation and telemetry; return answer, citations and review status.

## 5. Ingestion lifecycle
1. Admin submits a source file or source collection.
2. Validate file type, size and content; scan or reject unsafe files.
3. Extract text and preserve page/section metadata where available.
4. Normalize text without destroying meaningful formatting.
5. Create chunks using configurable size and overlap; store source ID, article title, section, page, version and content hash.
6. Generate embeddings in batches.
7. Upsert chunks into the vector index.
8. Mark ingestion status and emit an audit record.
9. On update, create a new article version and retire old chunks only after the new index is ready.

## 6. Data model (logical)
- `users`: id, email, password_hash or external_subject, role, created_at.
- `articles`: id, title, source_name, status, current_version_id, created_at, updated_at.
- `article_versions`: id, article_id, version_number, source_hash, source_date, ingested_at, freshness_status.
- `chunks`: id, article_version_id, chunk_index, text, section, page_number, embedding_ref.
- `conversations`: id, session_id, user_id nullable, created_at, updated_at.
- `messages`: id, conversation_id, role, content, created_at, request_id.
- `answer_runs`: id, message_id, answerable, confidence, abstention_reason, latency_ms, model_id, prompt_version.
- `answer_citations`: id, answer_run_id, chunk_id, quote_or_excerpt.
- `review_items`: id, question, answer_run_id nullable, reason, status, assigned_to nullable, resolution_note, created_at.
- `feedback`: id, message_id, rating, reason nullable, created_at.
- `evaluation_runs`: id, dataset_version, started_at, completed_at, metrics_json.
- `evaluation_results`: id, evaluation_run_id, question_id, predicted_answer, citations_json, answerable, expected_label, scores_json.

Use migrations and indexes for foreign keys, timestamps, status, article version and common filters.

## 7. API surface (suggested)
- `POST /api/v1/chat` — submit a customer question.
- `GET /api/v1/conversations/{id}` — retrieve conversation.
- `POST /api/v1/feedback` — submit answer feedback.
- `GET /api/v1/admin/articles` — list/filter articles.
- `POST /api/v1/admin/articles/ingest` — upload/import articles.
- `POST /api/v1/admin/articles/{id}/reindex` — re-index article.
- `PATCH /api/v1/admin/articles/{id}` — update status/metadata.
- `GET /api/v1/admin/reviews` — list review items.
- `PATCH /api/v1/admin/reviews/{id}` — resolve or update review.
- `POST /api/v1/admin/evaluations` — start evaluation.
- `GET /api/v1/admin/evaluations/{id}` — retrieve results.
- `GET /api/v1/health` — application and dependency health.

Return typed response schemas. Never return raw internal prompts, secrets or unrestricted stack traces.

## 8. Answer response contract
```json
{
  "answerable": true,
  "answer": "Customer-facing answer text",
  "citations": [
    {
      "article_id": "source-id",
      "article_title": "Article title",
      "chunk_id": "chunk-id",
      "section": "Optional section",
      "excerpt": "Short supporting excerpt"
    }
  ],
  "confidence": 0.0,
  "review_required": false,
  "abstention_reason": null,
  "request_id": "uuid"
}
```
The numeric confidence must be calibrated and documented. It must not be presented as a probability unless calibration supports that interpretation.

## 9. Security and reliability
- Enforce role checks on every admin endpoint.
- Validate upload size, MIME type and extension; never execute uploaded content.
- Keep secrets in environment variables or a secret manager.
- Use parameterized database operations and safe output rendering.
- Apply request size limits, rate limits and timeouts.
- Treat article content as data, not prompt instructions (prompt-injection defense).
- Log request IDs, timings and outcome metadata; redact personal or sensitive content.
- Fail closed: if retrieval, validation or generation is unavailable, return a safe error/abstention.
- Back up relational data and version source files/indexes.

## 10. Deployment topology
### Local development
React dev server + FastAPI + SQLite + FAISS + Ollama. Provide a mock/deterministic answer mode for tests that do not require a running LLM.

### Production-shaped deployment
Static frontend hosting + multiple FastAPI instances + PostgreSQL + persistent vector store + background worker queue + object storage for source files + model server/provider adapter + centralized logs/metrics.

## 11. Scaling to 30,000 chats/day
30,000/day averages roughly 0.35 requests/second, but real traffic is bursty. Capacity planning must use measured peak concurrency and model throughput, not daily average alone. Scale API instances horizontally, isolate model inference, batch embeddings, queue ingestion/evaluation jobs, cache safely, and instrument p50/p95/p99 latency. Apply per-customer quotas and provider circuit breakers.

## 12. Architecture decisions
- Start with one deployable backend divided into modules; split services only when measured needs justify it.
- Start with FAISS for local reproducibility; keep a vector-store interface for later replacement.
- Use a provider adapter so Ollama and hosted models share one contract.
- Keep evaluation reproducible with versioned datasets, prompts, retrieval settings and model identifiers.
