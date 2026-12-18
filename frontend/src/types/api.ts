export interface UserSession {
  email: string;
  role: "customer" | "admin";
  accessToken: string;
}

export interface Citation {
  article_id: string;
  article_title: string;
  chunk_id: string;
  section?: string | null;
  excerpt: string;
  last_updated?: string | null;
  freshness_status?: string | null;
}

export interface RetrievedPassage {
  chunk_id: string;
  article_id: string;
  article_title: string;
  section?: string | null;
  text: string;
  score: number;
  last_updated?: string | null;
  freshness_status: string;
  superseded_by?: string | null;
}

export interface ChatResponse {
  conversation_id: string;
  message_id: string;
  answerable: boolean;
  answer: string;
  citations: Citation[];
  retrieved_passages: RetrievedPassage[];
  confidence: number;
  review_required: boolean;
  abstention_reason?: string | null;
  conflict_detected: boolean;
  stale_detected: boolean;
  request_id: string;
}

export interface ArticleRecord {
  id: string;
  title: string;
  source_name: string;
  status: string;
  version_number: number;
  source_date?: string | null;
  freshness_status: string;
  superseded_by?: string | null;
  conflict_note?: string | null;
  chunk_count: number;
  ingested_at: string;
  raw_content?: string | null;
}

export interface IngestionReport {
  processed: number;
  skipped: number;
  failed: number;
  index_version: string;
  results: Array<{
    filename: string;
    article_id?: string | null;
    status: string;
    reason?: string | null;
    chunks_created: number;
  }>;
}

export interface ReviewItem {
  id: string;
  question: string;
  answer_run_id?: string | null;
  reason: string;
  status: string;
  assigned_to?: string | null;
  resolution_note?: string | null;
  retrieved_evidence: Array<Record<string, unknown>>;
  model_output?: string | null;
  created_at: string;
  updated_at: string;
}

export interface EvaluationResult {
  id: string;
  question_id: string;
  question_text: string;
  predicted_answer: string;
  citations: string[];
  answerable: boolean;
  expected_label?: string | null;
  confidence: number;
  abstention_reason?: string | null;
  review_required: boolean;
  scores: Record<string, unknown>;
}

export interface EvaluationRun {
  id: string;
  dataset_version: string;
  model_id: string;
  prompt_version: string;
  index_version: string;
  started_at: string;
  completed_at?: string | null;
  metrics: Record<string, number>;
  results: EvaluationResult[];
}

export interface ChartDatum {
  label: string;
  value: number;
  tone?: "indigo" | "teal" | "amber" | "coral" | "muted";
}

export interface AnalyticsOverview {
  indexed_articles: number;
  stale_or_superseded_articles: number;
  total_questions_evaluated: number;
  evaluated_answered_count: number;
  evaluated_abstained_count: number;
  answer_coverage_pct: number;
  questions_needing_review: number;
  total_chat_turns: number;
  chat_answered_count: number;
  chat_abstained_count: number;
  helpful_feedback_count: number;
  not_helpful_feedback_count: number;
  avg_latency_ms: number;
  review_reason_breakdown: Record<string, number>;
  recent_activity: Array<{
    id: string;
    actor: string;
    action: string;
    target: string;
    created_at: string;
  }>;
  charts?: Record<string, ChartDatum[]>;
}

export interface PipelineSettings {
  llm_provider: "grounded_local" | "ollama" | "openai_compat";
  model_id: string;
  retrieval_top_k: number;
  min_evidence_score: number;
  stale_age_days: number;
  prompt_version: string;
  dataset_version: string;
}

export interface HealthStatus {
  status: string;
  database: string;
  indexed_articles: number;
  indexed_chunks: number;
  index_version: string;
  llm_provider: string;
  model_id: string;
  provider_reachable: boolean;
}

export interface ChallengeQuestion {
  id: string;
  question: string;
  answer?: string | null;
  article_ids: string[];
  answerable?: boolean | null;
}
