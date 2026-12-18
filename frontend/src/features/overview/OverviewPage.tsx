import { BookMarked, CheckCircle2, ClipboardCheck, FlaskConical } from "lucide-react";
import { useEffect, useState } from "react";
import { api } from "../../api/client";
import type { NavTab } from "../../components/AppShell";
import { MetricCard } from "../../components/MetricCard";
import { EmptyState, ErrorState, LoadingState } from "../../components/States";
import { StatusBadge } from "../../components/StatusBadge";
import type { AnalyticsOverview, HealthStatus } from "../../types/api";

export function OverviewPage({
  token,
  health,
  onNavigate,
}: {
  token: string;
  health: HealthStatus | null;
  onNavigate: (tab: NavTab) => void;
}) {
  const [data, setData] = useState<AnalyticsOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.getAnalytics(token);
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load overview metrics.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, [token]);

  if (loading) return <LoadingState label="Loading operational overview..." />;
  if (error) return <ErrorState message={error} onRetry={() => void load()} />;
  if (!data) return null;

  const evalTotal = data.total_questions_evaluated;

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Operational Overview</h1>
          <p className="page-subtitle">
            Live knowledge-base status, evaluation coverage, and items awaiting human review.
          </p>
        </div>
        <div style={{ display: "flex", gap: 10 }}>
          <button type="button" className="btn btn-secondary" onClick={() => onNavigate("knowledge")}>
            Manage articles
          </button>
          <button type="button" className="btn btn-primary" onClick={() => onNavigate("evaluations")}>
            View evaluations
          </button>
        </div>
      </div>

      <div className="kpi-grid">
        <MetricCard
          label="Indexed Articles"
          value={data.indexed_articles}
          hint={`${data.stale_or_superseded_articles} stale or superseded`}
          accent="teal"
          icon={<BookMarked size={18} aria-hidden="true" />}
        />
        <MetricCard
          label="Questions Evaluated"
          value={data.total_questions_evaluated}
          hint={
            evalTotal > 0
              ? `${data.evaluated_answered_count} answered · ${data.evaluated_abstained_count} abstained`
              : "No evaluation run yet"
          }
          accent="indigo"
          icon={<FlaskConical size={18} aria-hidden="true" />}
        />
        <MetricCard
          label="Answer Coverage"
          value={evalTotal > 0 ? `${data.answer_coverage_pct}%` : "—"}
          hint="Proportion answered with verified citations"
          accent="teal"
          icon={<CheckCircle2 size={18} aria-hidden="true" />}
        />
        <MetricCard
          label="Questions Needing Review"
          value={data.questions_needing_review}
          hint="Open items in Review Queue"
          accent="coral"
          icon={<ClipboardCheck size={18} aria-hidden="true" />}
        />
      </div>

      {data.indexed_articles === 0 ? (
        <EmptyState
          title="No articles indexed yet"
          description="Ingest the 40 Hearth Fibre help-centre articles in the Knowledge Base tab, then run the 60-question evaluation."
          action={
            <button type="button" className="btn btn-primary" onClick={() => onNavigate("knowledge")}>
              Go to Knowledge Base
            </button>
          }
        />
      ) : (
        <div className="two-col-grid">
          <div className="card">
            <h2 className="card-title">Answer vs. Abstention Breakdown</h2>
            {evalTotal === 0 && data.total_chat_turns === 0 ? (
              <p style={{ color: "var(--text-muted)", fontSize: 14, margin: 0 }}>
                Run an evaluation or test questions in Customer Chat to populate live answer distribution.
              </p>
            ) : (
              <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
                {evalTotal > 0 && (
                  <div>
                    <div style={{ display: "flex", justifyContent: "space-between", fontSize: 13, marginBottom: 6 }}>
                      <span>Latest Challenge Evaluation ({evalTotal} questions)</span>
                      <span className="tabular-nums">
                        {data.evaluated_answered_count} answered / {data.evaluated_abstained_count} abstained
                      </span>
                    </div>
                    <div
                      style={{
                        height: 12,
                        borderRadius: 999,
                        background: "var(--brand-amber-soft)",
                        overflow: "hidden",
                        border: "1px solid var(--border-warm)",
                      }}
                    >
                      <div
                        style={{
                          width: `${data.answer_coverage_pct}%`,
                          height: "100%",
                          background: "var(--brand-teal)",
                        }}
                      />
                    </div>
                  </div>
                )}

                <div>
                  <div style={{ display: "flex", justifyContent: "space-between", fontSize: 13, marginBottom: 6 }}>
                    <span>Live Customer Chat ({data.total_chat_turns} turns)</span>
                    <span className="tabular-nums">
                      {data.chat_answered_count} answered / {data.chat_abstained_count} abstained
                    </span>
                  </div>
                </div>
              </div>
            )}

            <h3 className="card-title" style={{ marginTop: 24 }}>
              Recent Audit Activity
            </h3>
            {data.recent_activity.length === 0 ? (
              <p style={{ color: "var(--text-muted)", fontSize: 13, margin: 0 }}>No activity recorded yet.</p>
            ) : (
              <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                {data.recent_activity.slice(0, 6).map((act) => (
                  <div
                    key={act.id}
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      gap: 12,
                      padding: "8px 0",
                      borderBottom: "1px solid var(--border-warm)",
                      fontSize: 13,
                    }}
                  >
                    <span>
                      <strong>{act.action}</strong> · {act.target}
                    </span>
                    <span style={{ color: "var(--text-subtle)" }}>{act.actor}</span>
                  </div>
                ))}
              </div>
            )}
          </div>

          <aside className="card">
            <h2 className="card-title">System Health</h2>
            <div style={{ display: "flex", flexDirection: "column", gap: 10, fontSize: 13 }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <span style={{ color: "var(--text-muted)" }}>Vector / Hybrid Index</span>
                <StatusBadge label={health?.index_version || "Ready"} variant="teal" />
              </div>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <span style={{ color: "var(--text-muted)" }}>Model Adapter</span>
                <StatusBadge
                  label={health?.model_id || "grounded-local"}
                  variant={health?.provider_reachable ? "teal" : "amber"}
                />
              </div>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <span style={{ color: "var(--text-muted)" }}>Open Reviews</span>
                <StatusBadge
                  label={`${data.questions_needing_review} open`}
                  variant={data.questions_needing_review > 0 ? "coral" : "teal"}
                />
              </div>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <span style={{ color: "var(--text-muted)" }}>Stale / Superseded</span>
                <StatusBadge
                  label={`${data.stale_or_superseded_articles} articles`}
                  variant={data.stale_or_superseded_articles > 0 ? "amber" : "teal"}
                />
              </div>
            </div>
          </aside>
        </div>
      )}
    </div>
  );
}
