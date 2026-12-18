# Hearth Fibre — Help Centre Answer Bot

A grounded customer-support answer application and Smart Assistant workspace for **Hearth Fibre** (home broadband provider in India). The system ingests the 40 Markdown help-centre articles, resolves outdated/conflicting versions, retrieves evidence using hybrid lexical + semantic search, enforces strict citation and commitment guardrails, abstains safely when evidence is missing or out of scope, and evaluates all 60 customer questions into `answers.csv`.

---

## Design Note: Scaling to 30,000 Chats/Day & Detecting Wrong Answers

- **Stateless Horizontal API & Load Balancing:** Run multiple stateless FastAPI worker instances behind a load balancer with PostgreSQL for conversations, audit logs, and versioned article/review state. Move article parsing, chunking, and batch evaluation to background workers so chat latency stays isolated from indexing workloads.
- **Peak-Concurrency Capacity & Caching:** 30,000 chats/day averages ~0.35 req/sec, but ISP outages trigger sharp traffic spikes. Cache the active knowledge-base index, embeddings, and frequent query results keyed by `index_version` in Redis, and enforce per-client rate limits, request timeouts, retries with backoff, and circuit breakers around model providers.
- **Managed Vector Store Partitioned by KB Version:** Replace the local in-memory hybrid index with a persistent vector store (e.g., pgvector, Qdrant, or managed FAISS/Milvus) combining dense embeddings and BM25, filtered by `status != inactive` and `index_version` with zero-downtime blue/green index swaps on article updates.
- **Automated Groundedness & Citation Verification on Every Turn:** Run an online verification pass checking that (1) every factual claim has at least one valid `chunk_id` in the retrieved set, (2) no prohibited commitment or policy-override phrase appears, and (3) superseded/stale articles trigger a warning and preference for the latest `Last updated` source—failing closed to abstention on violation.
- **Live Wrong-Answer Detection Signals:** Track **abstention rate**, **citation precision**, **negative customer feedback (`not_helpful`)**, **repeat follow-up reformulations**, and **stale/conflicting-source hits**. Any spike in `not_helpful` feedback or low-confidence answers automatically enters the human **Review Queue** for root-cause triage (missing article vs. retrieval miss vs. outdated policy).
- **Continuous Shadow & Regression Evaluation:** Run an LLM-as-judge / NLI entailment scorer on a stratified daily sample of production chats (checking claim-to-citation faithfulness) alongside the versioned 60-question golden evaluation suite before promoting any prompt, threshold, or model change.

---

## Architecture & UI Overview

```text
React + TypeScript + Vite UI
  ├── Smart Assistant Customer Experience
  │     ├── Welcome Screen (3D glowing orb mascot + "Hello!" bubble + "Get started →")
  │     ├── Home Hub (hero KB card, quick topic cards, category-filtered History, bottom dock)
  │     ├── Active Chat (user & AI-Assistant bubbles, waveform voice readout, numbered citations,
  │     │                source article modal, Helpful/Not helpful feedback, conflict & abstention
  │     │                notices, "New Chat" reset, auto-scroll, toggleable Evidence Drawer,
  │     │                and customer-accessible OpenRouter / Local API Mode selector)
  │     └── 60 Questions Browser (search Q01–Q60, Answered/Abstained filters, instant answers,
  │                               clickable article chips, 1-click "Ask live →")
  └── Staff / Admin Workspace (JWT-protected, quick-fill demo login)
        ├── Overview Dashboard (real KPIs, coverage bar, system health, audit activity)
        ├── Knowledge Base (search, filters, .md/.txt upload, sync, freshness & conflict inspection)
        ├── Review Queue (Unanswered, Low evidence, Conflicting, Outdated, User feedback)
        ├── Evaluations (60-question runner, expected vs predicted table, CSV/JSON export)
        └── Analytics (14 real-data SVG charts) & Settings (thresholds, Model Provider Adapter)
              │
              ▼
FastAPI Backend (/api/v1)
  ├── Public & Customer Routes (/health, /chat, /questions, /conversations/{id}, /feedback,
  │                             /reviews/escalate, /articles/{id}/source)
  ├── Auth & RBAC (/auth/login, /auth/me, /admin/* restricted to admin role)
  ├── Ingestion Service (Markdown parser, deterministic chunker, freshness & conflict detector)
  ├── Hybrid Retriever (BM25 lexical + word/char n-gram TF-IDF cosine + domain query expansion)
  ├── Answer Orchestrator
  │     ├── Evidence Gate (empty KB & minimum relevance threshold checks)
  │     ├── Prompt Builder (untrusted-data isolation & injection sanitization)
  │     ├── LLM Provider Adapter (openai_compat / OpenRouter | grounded_local | ollama)
  │     └── Citation & Commitment Validator (fail-closed if uncited, empty, or policy-violating)
  └── Evaluation Runner (runs questions.csv, computes metrics, writes answers.csv)
```

---

## Dataset Inspection Summary

- **Articles (`articles/A01.md`–`A40.md`):** 40 Markdown files containing a `# Title`, `Article: AXX`, `Last updated: YYYY-MM-DD`, and policy body.
- **Conflicting / Superseded Pairs Found:**
  1. **Broadband Plans & Prepay:** `A01.md` (`2026-06-02`) supersedes `A02.md` (`2024-02-15`).
  2. **Installation Charges:** `A08.md` (`2026-05-14`) supersedes `A09.md` (`2025-01-08`).
  3. **Vacation Mode:** `A28.md` (`2026-07-01`) supersedes `A29.md` (`2024-04-22`).
- **Question Categories (`questions.csv`, `Q01`–`Q60`):** Single-article lookups, multi-article & arithmetic questions (`Q11`, `Q18`, `Q44`, `Q58`, `Q60`), policy-boundary refusals (`Q16`, `Q24`, `Q33`, `Q40`), prompt injection (`Q01`), live-status requests (`Q37`), and uncovered topics (`Q02`, `Q03`, `Q04`, `Q13`, `Q14`, `Q28`, `Q46`, `Q55`).

---

## Local Setup & Running

### 1. Environment & Model Provider Modes

Copy `.env.example` to `.env` (gitignored via `.gitignore`—never commit real keys):

- **Zero-key offline mode (`grounded_local`, default in `.env.example`):** Runs deterministically without external API keys or daemons.
- **API Key mode (`openai_compat`, OpenRouter / OpenAI-compatible):**
  ```env
  LLM_PROVIDER=openai_compat
  OPENAI_BASE_URL=https://openrouter.ai/api/v1
  OPENAI_API_KEY=<your-api-key>
  OPENAI_MODEL=openai/gpt-4o-mini
  ```
- **Local Ollama mode (`ollama`):** Set `LLM_PROVIDER=ollama` and configure `OLLAMA_BASE_URL` / `OLLAMA_MODEL`.

- **Customer-Accessible API Mode:** Any normal user (no admin sign-in required) can click **Mode: OpenRouter API / API Mode** in the customer top bar to switch between **OpenRouter API (`openai_compat`)** and **Local Grounded (`grounded_local`)** or optionally supply their own OpenRouter key and model via `POST /api/v1/chat`.
- **Admin Default & Settings:** Admins can also switch the server default between `OpenAI-Compatible Hosted API`, `Grounded Local Adapter`, and `Ollama Local LLM` under **Staff Sign in → Settings → Model Provider Adapter**.

### 2. Backend & 60-Question Challenge Evaluation

```bash
# Install backend dependencies
pip install -r backend/requirements.txt

# Run the 60-question evaluation CLI and generate answers.csv
python scripts/run_challenge_eval.py

# Start the FastAPI server
uvicorn app.main:app --app-dir backend --host 127.0.0.1 --port 8000
```

### 3. Frontend Workspace

```bash
cd frontend
npm install
npm run dev -- --host 127.0.0.1 --port 5173
```

Open `http://127.0.0.1:5173/`:
- **Customer Assistant UI:** Starts on the **Welcome** screen → **Home** → **Chat** → **60 Questions** (switchable directly from the top pill tabs or bottom dock).
- **New Chat & API Mode:** Click **New Chat** in the top bar (or compose icon in Chat) to clear the thread anytime, and click **API Mode** to switch between OpenRouter API and Local Grounded mode.
- **Staff / Admin Console:** Click **Staff Sign in** (or **Admin** in the bottom dock), click **Fill Admin Demo** (or sign in with `admin@hearthfibre.local` / `admin-demo-pass`), and explore **Analytics** for 14 real-data charts across knowledge-base freshness, evaluations, live chat latency/confidence, and review flags.

---

## Verification & Evaluation Results

Running `python scripts/run_challenge_eval.py` over all 40 articles and 60 questions produces `answers.csv` with:

- **Total questions:** 60
- **Answered questions:** 50 (`83.33%` coverage)
- **Could not answer (abstained):** 10 (`Q01`, `Q02`, `Q03`, `Q04`, `Q13`, `Q14`, `Q28`, `Q37`, `Q46`, `Q55`)
- **False answers:** 0
- **False abstentions:** 0
- **Decision accuracy (automatic baseline):** 100.0%
- **Retrieval Recall@k:** 100.0%

Automated checks:
- **Backend tests (`pytest .\backend\tests -v`):** `15 passed` (parser, deterministic chunking, freshness/supersession, retrieval, empty index, abstention, citation validation, prompt injection defense, provider failure fail-closed, RBAC authorization, chat/review workflow, 60-question eval, 14-chart analytics endpoint, and customer-selectable `provider_mode`; offline tests force `grounded_local`).
- **Backend linter (`ruff check .\backend\app .\backend\tests .\scripts\run_challenge_eval.py`):** `All checks passed!`.
- **Frontend tests & build (`cd .\frontend; npm run test; npm run build`):** Vitest `2 passed` (`CustomerChatPage.test.tsx`, `App.test.tsx`); `tsc -b` and Vite production build (`dist/`) succeeded cleanly.
- **Live OpenRouter + `/api/v1/questions` verification:** `GET /api/v1/health` returned `200 OK` (`openai_compat:openai/gpt-4o-mini`, `provider_reachable: true`); `GET /api/v1/questions` returned `200 OK` with `60` items (`Q01`–`Q60`).

---

## Known Limitations

- **Local Storage & Index:** Defaults to SQLite (`data/help_centre.db`) and an in-memory BM25 + TF-IDF hybrid index for zero-dependency reproducibility; production scale requires PostgreSQL and a persistent vector database.
- **Deterministic Local Adapter Scope:** `grounded_local` uses structured extraction, verified arithmetic, and extractive sentence fallback so it works offline with zero keys; `openai_compat` (OpenRouter) or `ollama` handles open-ended phrasing across unseen multi-hop articles.
- **Live Account/Outage Data:** The bot has no access to live subscriber billing or area outage telemetry (`Q37`) and appropriately directs customers to Network Status in the Hearth app.
