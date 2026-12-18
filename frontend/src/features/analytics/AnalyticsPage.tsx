import { useEffect, useState } from "react";
import { api } from "../../api/client";
import { MetricCard } from "../../components/MetricCard";
import {
  BarChartCard,
  DonutChartCard,
  LineTrendCard,
  VerticalColumnChartCard,
} from "../../components/MetricChart";
import { EmptyState, ErrorState, LoadingState } from "../../components/States";
import type { AnalyticsOverview, ChartDatum } from "../../types/api";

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

  const charts = data.charts || {};
  const series = (key: string): ChartDatum[] => charts[key] || [];
  const hasData =
    data.indexed_articles > 0 || data.total_chat_turns > 0 || data.total_questions_evaluated > 0;

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Analytics &amp; Telemetry</h1>
          <p className="page-subtitle">
            14 real-data charts covering knowledge-base freshness, evaluation accuracy, live chat latency, and review signals.
          </p>
        </div>
        <button type="button" className="btn btn-secondary btn-sm" onClick={() => void load()}>
          Refresh metrics
        </button>
      </div>

      {!hasData ? (
        <EmptyState
          title="Insufficient activity for analytics yet"
          description="Ingest articles, send questions in Customer Chat, or run the 60-question evaluation to generate real telemetry."
        />
      ) : (
        <>
          <div className="kpi-grid">
            <MetricCard label="Total Live Chat Turns" value={data.total_chat_turns} accent="indigo" />
            <MetricCard label="Average Chat Latency" value={`${data.avg_latency_ms} ms`} accent="teal" />
            <MetricCard label="Helpful Feedback" value={data.helpful_feedback_count} accent="teal" />
            <MetricCard label="Not Helpful Feedback" value={data.not_helpful_feedback_count} accent="coral" />
          </div>

          <div className="analytics-charts-grid">
            {/* 1 */}
            <DonutChartCard
              title="1. Knowledge Base Freshness"
              subtitle="Active & superseded article health"
              data={series("article_freshness")}
            />
            {/* 2 */}
            <DonutChartCard
              title="2. Article Indexing Status"
              subtitle="Indexed vs. flagged for review"
              data={series("article_status")}
            />
            {/* 3 */}
            <VerticalColumnChartCard
              title="3. Articles by Update Year"
              subtitle="Source document date distribution"
              data={series("article_years")}
            />
            {/* 4 */}
            <DonutChartCard
              title="4. Evaluation Outcomes (60 Qs)"
              subtitle="Answered vs. safely abstained"
              data={series("eval_outcomes")}
            />
            {/* 5 */}
            <BarChartCard
              title="5. Evaluation Decision Matrix"
              subtitle="Correct vs. false decisions"
              data={series("eval_accuracy_matrix")}
            />
            {/* 6 */}
            <VerticalColumnChartCard
              title="6. Evaluation Citation Depth"
              subtitle="Citations per evaluated question"
              data={series("eval_citation_depth")}
            />
            {/* 7 */}
            <VerticalColumnChartCard
              title="7. Evaluation Latency Buckets"
              subtitle="Retrieval + generation time (60 Qs)"
              data={series("eval_latency_buckets")}
            />
            {/* 8 */}
            <BarChartCard
              title="8. Top Cited Articles"
              subtitle="Most referenced policies across runs"
              data={series("top_cited_articles")}
            />
            {/* 9 */}
            <DonutChartCard
              title="9. Live Chat Outcomes"
              subtitle="Answered, abstained, and flagged turns"
              data={series("chat_outcomes")}
            />
            {/* 10 */}
            <VerticalColumnChartCard
              title="10. Live Chat Confidence"
              subtitle="Calibrated confidence distribution"
              data={series("chat_confidence_buckets")}
            />
            {/* 11 */}
            <LineTrendCard
              title="11. Live Chat Latency Trend"
              subtitle="Recent turn response latency"
              data={series("chat_latency_trend")}
            />
            {/* 12 */}
            <BarChartCard
              title="12. Models Used in Chat"
              subtitle="OpenRouter vs. local grounded runs"
              data={series("chat_models")}
            />
            {/* 13 */}
            <BarChartCard
              title="13. Review Queue Reasons"
              subtitle="Why items entered human review"
              data={series("review_reasons")}
            />
            {/* 14 */}
            <DonutChartCard
              title="14. Review & Feedback State"
              subtitle="Queue status across all flagged items"
              data={
                series("review_statuses").length > 0
                  ? series("review_statuses")
                  : series("feedback_distribution")
              }
            />
          </div>
        </>
      )}
    </div>
  );
}
