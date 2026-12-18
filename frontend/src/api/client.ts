import type {
  AnalyticsOverview,
  ArticleRecord,
  ChallengeQuestion,
  ChatResponse,
  EvaluationRun,
  HealthStatus,
  IngestionReport,
  PipelineSettings,
  ReviewItem,
  UserSession,
} from "../types/api";

const API_BASE =
  (import.meta as unknown as { env?: Record<string, string> }).env?.VITE_API_BASE_URL ||
  "/api/v1";

async function request<T>(
  path: string,
  options: RequestInit = {},
  token?: string | null
): Promise<T> {
  const headers = new Headers(options.headers);
  if (token) {
    headers.set("Authorization", `Bearer ${token}`);
  }
  if (!(options.body instanceof FormData) && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }

  const resp = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers,
  });

  if (!resp.ok) {
    let detail = `Request failed (${resp.status})`;
    try {
      const err = await resp.json();
      if (err?.detail) detail = String(err.detail);
    } catch {
      // ignore non-JSON error
    }
    throw new Error(detail);
  }
  return resp.json() as Promise<T>;
}

export const api = {
  getHealth: () => request<HealthStatus>("/health"),

  login: async (email: string, password: string): Promise<UserSession> => {
    const res = await request<{
      access_token: string;
      role: "customer" | "admin";
      email: string;
    }>("/auth/login", {
      method: "POST",
      body: JSON.stringify({ email, password }),
    });
    return {
      email: res.email,
      role: res.role,
      accessToken: res.access_token,
    };
  },

  sendChat: (
    question: string,
    conversationId?: string | null,
    sessionId?: string | null,
    token?: string | null,
    options?: {
      providerMode?: "auto" | "openai_compat" | "grounded_local" | "ollama";
      apiKey?: string | null;
      modelName?: string | null;
    }
  ) =>
    request<ChatResponse>(
      "/chat",
      {
        method: "POST",
        body: JSON.stringify({
          question,
          conversation_id: conversationId || null,
          session_id: sessionId || null,
          provider_mode: options?.providerMode || "auto",
          api_key: options?.apiKey || null,
          model_name: options?.modelName || null,
        }),
      },
      token
    ),

  sendFeedback: (messageId: string, rating: "helpful" | "not_helpful", reason?: string) =>
    request<{ id: string; review_created: boolean }>("/feedback", {
      method: "POST",
      body: JSON.stringify({ message_id: messageId, rating, reason: reason || null }),
    }),

  escalateReview: (messageId: string, note?: string) =>
    request<{ review_id: string; status: string }>("/reviews/escalate", {
      method: "POST",
      body: JSON.stringify({ message_id: messageId, note: note || null }),
    }),

  getPublicArticle: (articleId: string) =>
    request<ArticleRecord>(`/articles/${encodeURIComponent(articleId)}/source`),

  getChallengeQuestions: () => request<ChallengeQuestion[]>("/questions"),

  // Admin endpoints
  getArticles: (token: string, params?: { q?: string; status?: string; freshness?: string }) => {
    const sp = new URLSearchParams();
    if (params?.q) sp.set("q", params.q);
    if (params?.status) sp.set("status", params.status);
    if (params?.freshness) sp.set("freshness", params.freshness);
    const qs = sp.toString() ? `?${sp.toString()}` : "";
    return request<ArticleRecord[]>(`/admin/articles${qs}`, {}, token);
  },

  getArticleDetail: (token: string, articleId: string) =>
    request<ArticleRecord>(`/admin/articles/${encodeURIComponent(articleId)}`, {}, token),

  ingestWorkspace: (token: string) =>
    request<IngestionReport>("/admin/articles/ingest?from_workspace=true", { method: "POST" }, token),

  uploadArticles: (token: string, files: FileList) => {
    const fd = new FormData();
    Array.from(files).forEach((f) => fd.append("files", f));
    return request<IngestionReport>("/admin/articles/ingest", { method: "POST", body: fd }, token);
  },

  reindexArticle: (token: string, articleId: string) =>
    request<ArticleRecord>(`/admin/articles/${encodeURIComponent(articleId)}/reindex`, { method: "POST" }, token),

  patchArticle: (token: string, articleId: string, payload: { status?: string; freshness_status?: string }) =>
    request<ArticleRecord>(
      `/admin/articles/${encodeURIComponent(articleId)}`,
      { method: "PATCH", body: JSON.stringify(payload) },
      token
    ),

  getReviews: (token: string, params?: { reason?: string; status?: string }) => {
    const sp = new URLSearchParams();
    if (params?.reason) sp.set("reason", params.reason);
    if (params?.status) sp.set("status", params.status);
    const qs = sp.toString() ? `?${sp.toString()}` : "";
    return request<ReviewItem[]>(`/admin/reviews${qs}`, {}, token);
  },

  patchReview: (
    token: string,
    reviewId: string,
    payload: { status?: string; resolution_note?: string; assigned_to?: string }
  ) =>
    request<ReviewItem>(
      `/admin/reviews/${encodeURIComponent(reviewId)}`,
      { method: "PATCH", body: JSON.stringify(payload) },
      token
    ),

  listEvaluations: (token: string) => request<EvaluationRun[]>("/admin/evaluations", {}, token),

  getEvaluation: (token: string, runId: string) =>
    request<EvaluationRun>(`/admin/evaluations/${encodeURIComponent(runId)}`, {}, token),

  runEvaluation: (token: string) =>
    request<EvaluationRun>("/admin/evaluations", { method: "POST" }, token),

  exportEvaluationUrl: (runId: string, format: "csv" | "json") =>
    `${API_BASE}/admin/evaluations/${encodeURIComponent(runId)}/export?format=${format}`,

  getAnalytics: (token: string) => request<AnalyticsOverview>("/admin/analytics", {}, token),

  getSettings: (token: string) => request<PipelineSettings>("/admin/settings", {}, token),

  patchSettings: (token: string, payload: Partial<PipelineSettings>) =>
    request<PipelineSettings>(
      "/admin/settings",
      { method: "PATCH", body: JSON.stringify(payload) },
      token
    ),
};
