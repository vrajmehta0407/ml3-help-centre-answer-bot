import { useEffect, useState } from "react";
import { api } from "../../api/client";
import { MetricCard } from "../../components/MetricCard";
import { EmptyState, ErrorState, LoadingState } from "../../components/States";
import type { AnalyticsOverview } from "../../types/api";

export function AnalyticsPage({ token }: { token: string }) {
  const [data, setData] = useState<AnalyticsOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      setData(await api.getAnalytics(token));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load analytics.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, [token]);

  if (loading) return <LoadingState label="Loading analytics..." />;
  if (error) return <ErrorState message={error} onRetry={() => void load()} />;
  if (!data) return null;

  const hasData = data.total_chat_turns > 0 || data.total_questions_evaluated > 0;
  const reasons = Object.entries(data.review_reason_breakdown);

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Analytics &amp; Telemetry</h1>
          <p className="page-subtitle">
            Measured latency, feedback distribution, and review-flag triggers from real backend runs.
          </p>
        </div>
      </div>

      {!hasData ? (
        <EmptyState
          title="Insufficient activity for analytics yet"
          description="Send questions in Customer Chat or run the 60-question evaluation to generate real telemetry."
        />
      ) : (
        <>
          <div className="kpi-grid">
            <MetricCard label="Total Live Chat Turns" value={data.total_chat_turns} accent="indigo" />
            <MetricCard label="Average Chat Latency" value={`${data.avg_latency_ms} ms`} accent="teal" />
            <MetricCard label="Helpful Feedback" value={data.helpful_feedback_count} accent="teal" />
            <MetricCard label="Not Helpful Feedback" value={data.not_helpful_feedback_count} accent="coral" />
          </div>

          <div className="card">
            <h2 className="card-title">Review Queue Reasons</h2>
            {reasons.length === 0 ? (
              <p style={{ margin: 0, color: "var(--text-muted)", fontSize: 14 }}>No review items recorded yet.</p>
            ) : (
              <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
                {reasons.map(([reason, count]) => (
                  <div key={reason} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "8px 0", borderBottom: "1px solid var(--border-warm)" }}>
                    <span style={{ textTransform: "capitalize", fontWeight: 500 }}>
                      {reason.replaceAll("_", " ")}
                    </span>
                    <span className="tabular-nums" style={{ fontWeight: 700 }}>
                      {count}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}
