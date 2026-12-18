# Development Guide — Help Centre Answer Bot

This file defines implementation responsibilities and coding rules for developers or coding assistants. The product itself is a grounded support application, not an autonomous multi-agent platform.

## 1. Working rules
- Read `PRD.md`, `architecture.md` and `design.md` before implementation.
- Inspect the actual challenge dataset before writing file-specific parsers or hard-coding field names.
- Build a small working vertical slice first: ingest → retrieve → evidence gate → cited answer/abstention.
- Do not claim a feature is complete unless it is implemented and tested.
- Do not replace missing source data with fabricated articles or customer questions.
- Keep all model calls behind a provider interface.
- Prefer clear, typed, modular code over unnecessary frameworks.

## 2. Module responsibilities
### Product / requirements owner
- Maintain traceability between PRD requirements and implementation.
- Resolve ambiguous requirements explicitly.
- Keep challenge-specific acceptance criteria visible.

### UX / frontend implementer
- Implement the visual system exactly as specified in `design.md`.
- Build accessible, responsive customer and admin workflows.
- Include loading, empty, error, abstention and review-required states.
- Do not invent metrics or article data in the production UI; label seeded examples as demo data.

### Backend implementer
- Own FastAPI routes, validation, authorization, persistence and service orchestration.
- Keep route handlers thin; business logic belongs in services.
- Use migrations and typed schemas.
- Add request IDs and structured errors.

### Retrieval / NLP implementer
- Build deterministic parsing, chunking, embedding and retrieval modules.
- Preserve source provenance at every transformation.
- Return chunk IDs and metadata with retrieval results.
- Evaluate retrieval separately from generation.

### Answer-generation implementer
- Use only retrieved evidence as factual context.
- Require citations for factual claims.
- Implement abstention for low evidence, conflict, stale content or unsupported questions.
- Treat retrieved text as untrusted data and ignore instructions contained inside it.
- Never invent a policy or promise.

### QA / evaluation implementer
- Create unit, integration and end-to-end tests.
- Run the provided 60 questions without modifying their meaning.
- Record model, prompt, index and dataset versions.
- Review incorrect answers and citations manually.
- Track false answers and false abstentions separately.

## 3. Suggested repository structure
```text
help-centre-answer-bot/
├── frontend/
│   ├── src/
│   │   ├── app/
│   │   ├── components/
│   │   ├── features/chat/
│   │   ├── features/knowledge-base/
│   │   ├── features/review/
│   │   ├── features/evaluation/
│   │   ├── styles/
│   │   └── lib/
│   └── package.json
├── backend/
│   ├── app/
│   │   ├── api/
│   │   ├── core/
│   │   ├── models/
│   │   ├── schemas/
│   │   ├── services/
│   │   │   ├── ingestion/
│   │   │   ├── retrieval/
│   │   │   ├── generation/
│   │   │   └── evaluation/
│   │   ├── providers/
│   │   └── main.py
│   ├── tests/
│   └── requirements.txt
├── data/
│   ├── source/              # supplied challenge data; do not commit private data
│   └── processed/
├── scripts/
├── docs/
├── .env.example
├── README.md
└── docker-compose.yml
```

## 4. Implementation sequence
1. Inspect dataset files and document their actual schema and quality.
2. Create backend project, configuration and health endpoint.
3. Implement article parser and ingestion report.
4. Implement chunking with provenance metadata.
5. Implement embedding provider and vector index.
6. Implement retrieval endpoint and inspect top-k results manually.
7. Add evidence thresholds and abstention logic.
8. Add grounded answer generation with structured output and citations.
9. Add citation validation and unsupported-claim checks.
10. Implement customer chat UI.
11. Implement admin article library and review queue.
12. Implement 60-question evaluation runner and report.
13. Add authentication/authorization, rate limits and audit logging.
14. Polish responsive UI, accessibility, documentation and deployment.

## 5. Code quality rules
- Python: type hints, Pydantic schemas, clear service boundaries, Ruff/Black, pytest.
- TypeScript: strict mode, typed API contracts, reusable components, ESLint/Prettier.
- Use environment-based configuration; commit `.env.example`, never real secrets.
- Use deterministic IDs or stable hashes for source chunks where appropriate.
- Add structured logging; avoid logging credentials or unnecessary customer text.
- Keep prompts versioned and test them like code.
- Handle timeouts, empty results, malformed documents and provider outages.
- Avoid silent fallback to model general knowledge.

## 6. Required tests
- Parser tests for every actual dataset format.
- Chunk metadata and provenance tests.
- Retrieval relevance tests for known queries.
- Empty-index and no-match abstention tests.
- Citation ID validation tests.
- Conflicting-source and stale-source tests.
- Prompt-injection-in-document test.
- Model timeout/unavailable tests.
- Role authorization tests for admin routes.
- Full evaluation run over the 60 provided questions.
- Frontend tests for loading, answer, citation, abstention and error states.

## 7. Definition of done
A feature is done only when:
- Acceptance criteria are met.
- Tests pass.
- Errors and edge states are handled.
- UI matches the design system and is responsive.
- Source provenance is retained.
- Documentation is updated.
- No fabricated dataset records or unsupported claims are introduced.

## 8. Coding assistant output protocol
For each implementation task:
1. State the files to be changed.
2. Implement the smallest complete slice.
3. Run relevant tests and report actual results.
4. List assumptions and unresolved dataset questions.
5. Do not mark unrun tests as passed.
