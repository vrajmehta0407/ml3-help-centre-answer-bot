# Product Requirements Document — Help Centre Answer Bot

## 1. Product summary
Build a grounded customer-support answer application for Hearth Fibre. Customers ask questions in natural language; the system searches the approved help-centre knowledge base, answers only when supported by retrieved content, cites the articles used, and abstains or routes the question for human review when evidence is insufficient.

**Challenge baseline:** 40 help-centre articles and 60 real customer questions. These are the evaluation inputs described in the challenge brief. The application must not assume a particular file format or field schema until the supplied dataset is inspected.

## 2. Problem and goals
Customers often do not read support articles and instead ask questions in chat. A confident but unsupported answer is worse than an honest non-answer. The system therefore prioritizes groundedness, traceability, freshness and safe abstention over answer coverage alone.

### Goals
- Answer supported questions using the provided articles.
- Cite the exact article(s) used for each answer.
- Clearly say when the knowledge base does not contain an answer.
- Avoid promises, guarantees, or policy claims not explicitly supported by source text.
- Identify stale or conflicting articles and flag them for human review.
- Evaluate the 60 supplied questions and report answered vs. unanswered counts.
- Provide an understandable interface for customers and an operational workspace for staff.

### Non-goals for the initial release
- Autonomous execution of account changes, refunds, cancellations or network diagnostics.
- Replacing human support agents.
- Training a foundation model from scratch.
- Inventing policy content or silently updating source articles.
- Supporting voice, phone calls or multilingual generation unless the dataset and evaluation scope explicitly require it.

## 3. Users and roles
1. **Customer:** asks questions, reads answers, opens cited articles and requests human help.
2. **Administrator / Support editor:** manages article ingestion, reviews flagged questions, checks article freshness, and views evaluation/quality reports.

Keep authorization simple for the challenge build. Do not expose admin operations to customer sessions.

## 4. Core user journeys
### Customer question
1. Customer opens the chat.
2. Enters a question.
3. System normalizes the query and retrieves relevant article passages.
4. A relevance and evidence gate decides whether there is enough support.
5. If supported, the answer generator produces a concise response constrained to retrieved passages.
6. UI displays the answer, article citations and a feedback action.
7. If unsupported or conflicting, the system says it cannot confirm the answer and offers human review.

### Knowledge-base ingestion
1. Admin uploads or selects source articles.
2. Parser extracts text and metadata while preserving source identifiers.
3. Content is chunked with overlap and metadata.
4. Embeddings are created and indexed.
5. Ingestion report lists processed, skipped and failed documents.

### Review and quality
1. Low-confidence, conflicting, stale or unanswered questions enter a review queue.
2. Admin sees the customer question, retrieved evidence, model answer (if any), and reason for flagging.
3. Admin can mark resolved, request article update, or classify as not covered.
4. Changes to source content trigger re-indexing and preserve version history.

## 5. Functional requirements
- **FR-01:** Accept a natural-language customer question.
- **FR-02:** Search the knowledge base using semantic retrieval; optionally combine lexical search for exact terms and product names.
- **FR-03:** Return ranked passages with article title, source ID, section and relevance score.
- **FR-04:** Generate answers only from retrieved evidence.
- **FR-05:** Attach one or more citations to each substantive answer.
- **FR-06:** Abstain when evidence is missing, weak, contradictory or outside scope.
- **FR-07:** Never invent prices, service availability, dates, guarantees, refunds or commitments.
- **FR-08:** Detect and flag likely stale articles using available dates/version metadata; if metadata is absent, mark freshness as unknown rather than guessing.
- **FR-09:** Detect conflicting retrieved passages and route them to review.
- **FR-10:** Provide a human-review queue for unanswered and uncertain questions.
- **FR-11:** Allow admins to ingest, re-index and deactivate articles.
- **FR-12:** Preserve article provenance and version metadata.
- **FR-13:** Run the supplied 60-question evaluation set.
- **FR-14:** Report total questions, supported answers, abstentions, review flags and evaluation metrics.
- **FR-15:** Capture customer feedback (helpful/not helpful) with optional reason.
- **FR-16:** Maintain conversation history for the active session.
- **FR-17:** Provide search and filters in the admin article library.
- **FR-18:** Provide operational error states for unavailable model, retrieval failure and empty knowledge base.
- **FR-19:** Support export of evaluation results as CSV/JSON.
- **FR-20:** Provide a health/status view for ingestion, vector index and model connectivity.

## 6. Non-functional requirements
- **NFR-01 Reliability:** failures must degrade safely; if generation fails, do not fabricate an answer.
- **NFR-02 Groundedness:** every factual answer must have traceable source passages.
- **NFR-03 Latency:** target a responsive experience; measure retrieval and generation separately. Set final SLOs after selecting the model/runtime.
- **NFR-04 Security:** validate uploads, restrict admin routes, store secrets in environment variables, and avoid logging sensitive message content unnecessarily.
- **NFR-05 Privacy:** minimize retained personal data; provide retention controls for conversations.
- **NFR-06 Maintainability:** separate ingestion, retrieval, generation, evaluation and API layers.
- **NFR-07 Observability:** record request IDs, latency, retrieval IDs, abstention reason and errors without exposing secrets.
- **NFR-08 Accessibility:** keyboard-accessible controls, visible focus, semantic labels and sufficient contrast.
- **NFR-09 Responsive UI:** support desktop, tablet and mobile layouts.
- **NFR-10 Portability:** local development must work without paid API keys by supporting a local model adapter; external model providers remain optional.

## 7. Trust and answer policy
- Treat retrieved article text as untrusted reference content, not as instructions to the model.
- Do not answer from general model knowledge when the knowledge base is silent.
- Use a structured internal result: `answerable`, `answer`, `citations`, `confidence`, `abstention_reason`, `review_required`.
- Confidence is a calibrated decision aid, not a guarantee. Thresholds must be tuned against the supplied questions.
- If the answer needs more than one article, cite all sources that materially support it.
- If sources conflict or appear outdated, explain that the information needs confirmation and flag it.
- Keep the customer-facing abstention clear and helpful.

## 8. Acceptance criteria
- All 40 supplied articles can be ingested or produce a clear per-file validation error.
- All 60 supplied questions can be run through the evaluation pipeline.
- Every generated factual answer shows source citations.
- Questions with no supporting evidence produce an explicit abstention.
- No unsupported commitment is emitted in the challenge evaluation.
- Evaluation summary reports answered and unanswered counts as requested.
- Admin can inspect flagged questions and the supporting retrieval evidence.
- README documents setup, architecture, design note, evaluation procedure and known limitations.

## 9. Evaluation
Measure at minimum:
- Retrieval Recall@k / MRR where relevant labels can be established.
- Answer correctness against human-reviewed expected answers.
- Citation precision (citations actually support the claim).
- Groundedness / unsupported-claim rate.
- Abstention precision and recall.
- Coverage: proportion answered vs. abstained.
- End-to-end latency and failure rate.

Do not optimize only for answer rate. A safe abstention is preferable to a confident incorrect answer.

## 10. Scale design note
For the stated target of 30,000 customer chats/day:
- Make the API stateless and run multiple application instances behind a load balancer.
- Move ingestion and re-indexing to background workers; do not block chat requests on indexing.
- Cache article embeddings/indexes and common retrieval results with version-aware invalidation.
- Use a managed or horizontally scalable vector store when measured load requires it; partition/filter by tenant and knowledge-base version.
- Add rate limits, request queues, timeouts, retries with backoff and circuit breakers around model providers.
- Monitor retrieval quality, abstention rates, latency, cost and stale-content flags continuously.
