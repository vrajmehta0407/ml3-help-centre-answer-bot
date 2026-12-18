import { Download, Play } from "lucide-react";
import { useEffect, useState } from "react";
import { api } from "../../api/client";
import { MetricCard } from "../../components/MetricCard";
import { EmptyState, ErrorState, LoadingState } from "../../components/States";
import { StatusBadge } from "../../components/StatusBadge";
import type { EvaluationResult, EvaluationRun } from "../../types/api";

export function EvaluationsPage({ token }: { token: string }) {
  const [runs, setRuns] = useState<EvaluationRun[]>([]);
  const [activeRun, setActiveRun] = useState<EvaluationRun | null>(null);
  const [selectedRow, setSelectedRow] = useState<EvaluationResult | null>(null);
  const [loading, setLoading] = useState(true);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadRuns = async () => {
    setLoading(true);
    setError(null);
    try {
      const list = await api.listEvaluations(token);
      setRuns(list);
      if (list.length > 0) {
        const full = await api.getEvaluation(token, list[0].id);
        setActiveRun(full);
      } else {
        setActiveRun(null);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load evaluation runs.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadRuns();
  }, [token]);

  const handleRunEval = async () => {
    setRunning(true);
    setError(null);
    try {
      const created = await api.runEvaluation(token);
      setActiveRun(created);
      const list = await api.listEvaluations(token);
      setRuns(list);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Evaluation failed.");
    } finally {
      setRunning(false);
    }
  };

  const handleSelectRun = async (id: string) => {
    try {
      const full = await api.getEvaluation(token, id);
      setActiveRun(full);
      setSelectedRow(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load selected run.");
    }
  };

  const downloadWithToken = async (runId: string, format: "csv" | "json") => {
    try {
      const resp = await fetch(api.exportEvaluationUrl(runId, format), {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!resp.ok) throw new Error("Export failed");
      const blob = await resp.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = format === "csv" ? `answers-${runId.slice(0, 8)}.csv` : `evaluation-${runId.slice(0, 8)}.json`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Export failed.");
    }
  };

  const m = activeRun?.metrics || {};

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">60-Question Evaluation</h1>
          <p className="page-subtitle">
            Reproducible evaluation against the challenge dataset with model, prompt, and index provenance.
          </p>
        </div>

        <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
          {activeRun && (
            <>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => void downloadWithToken(activeRun.id, "csv")}
              >
                <Download size={15} aria-hidden="true" />
                <span>Export CSV</span>
              </button>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => void downloadWithToken(activeRun.id, "json")}
              >
                <Download size={15} aria-hidden="true" />
                <span>Export JSON</span>
              </button>
            </>
          )}
          <button
            type="button"
            className="btn btn-primary"
            disabled={running}
            onClick={() => void handleRunEval()}
          >
            <Play size={15} aria-hidden="true" />
            <span>{running ? "Running 60 questions..." : "Run 60-Question Evaluation"}</span>
          </button>
        </div>
      </div>

      {error && <ErrorState message={error} onRetry={() => void loadRuns()} />}

      {loading ? (
        <LoadingState label="Loading evaluation runs..." />
      ) : !activeRun ? (
        <EmptyState
          title="No evaluation runs yet"
          description="Run the 60-question evaluation to measure answered count, abstentions, false answers, retrieval recall, and generate answers.csv."
          action={
            <button type="button" className="btn btn-primary" onClick={() => void handleRunEval()}>
              Run 60-Question Evaluation
            </button>
          }
        />
      ) : (
        <>
          <div className="card" style={{ marginBottom: 18, display: "flex", gap: 14, flexWrap: "wrap", alignItems: "center", justifyContent: "space-between" }}>
            <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
              <label htmlFor="eval-run-select" style={{ fontSize: 13, fontWeight: 600 }}>
                Evaluation run:
              </label>
              <select
                id="eval-run-select"
                className="select"
                style={{ width: 280 }}
                value={activeRun.id}
                onChange={(e) => void handleSelectRun(e.target.value)}
              >
                {runs.map((r) => (
                  <option key={r.id} value={r.id}>
                    {new Date(r.started_at).toLocaleString()} · {r.model_id}
                  </option>
                ))}
              </select>
            </div>
            <div style={{ fontSize: 12, color: "var(--text-muted)" }}>
              Dataset: <strong>{activeRun.dataset_version}</strong> · Prompt:{" "}
              <strong>{activeRun.prompt_version}</strong> · Index: <strong>{activeRun.index_version}</strong>
            </div>
          </div>

          <div className="kpi-grid">
            <MetricCard label="Total Questions" value={m.total_questions ?? 0} accent="indigo" />
            <MetricCard
              label="Answered (Cited)"
              value={m.answered_count ?? 0}
              hint={`${m.coverage_pct ?? 0}% coverage`}
              accent="teal"
            />
            <MetricCard
              label="Abstained (Safe)"
              value={m.abstained_count ?? 0}
              hint={`False answers: ${m.false_answers ?? 0} · False abstentions: ${m.false_abstentions ?? 0}`}
              accent="amber"
            />
            <MetricCard
              label="Retrieval Recall@k"
              value={`${m.retrieval_recall_at_k_pct ?? 0}%`}
              hint={`Decision accuracy: ${m.decision_accuracy_pct ?? 0}% (auto baseline)`}
              accent="indigo"
            />
          </div>

          <div className={selectedRow ? "two-col-grid" : ""}>
            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>ID</th>
                    <th>Question</th>
                    <th>Expected</th>
                    <th>Predicted</th>
                    <th>Citations</th>
                  </tr>
                </thead>
                <tbody>
                  {activeRun.results.map((r) => (
                    <tr
                      key={r.id}
                      className={selectedRow?.id === r.id ? "selected-row" : ""}
                      onClick={() => setSelectedRow(r)}
                      style={{ cursor: "pointer" }}
                    >
                      <td className="tabular-nums" style={{ fontWeight: 600 }}>
                        {r.question_id}
                      </td>
                      <td>{r.question_text}</td>
                      <td>
                        <StatusBadge
                          label={r.expected_label || "unknown"}
                          variant={r.expected_label === "answer" ? "teal" : "amber"}
                        />
                      </td>
                      <td>
                        <StatusBadge
                          label={r.answerable ? "answered" : "abstained"}
                          variant={r.answerable ? "teal" : "amber"}
                        />
                      </td>
                      <td>{r.citations.length > 0 ? r.citations.join("; ") : "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {selectedRow && (
              <aside className="card">
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8 }}>
                  <strong>{selectedRow.question_id} Detail</strong>
                  <button type="button" className="btn btn-ghost btn-sm" onClick={() => setSelectedRow(null)}>
                    Close
                  </button>
                </div>
                <p style={{ fontWeight: 600, marginTop: 4 }}>{selectedRow.question_text}</p>
                <div
                  style={{
                    padding: 12,
                    borderRadius: 10,
                    background: "var(--neutral-paper)",
                    border: "1px solid var(--border-warm)",
                    fontSize: 13,
                    marginBottom: 12,
                  }}
                >
                  {selectedRow.predicted_answer}
                </div>
                <div style={{ fontSize: 13, display: "flex", flexDirection: "column", gap: 6 }}>
                  <div>
                    <strong>Cited articles:</strong>{" "}
                    {selectedRow.citations.length > 0 ? selectedRow.citations.join(", ") : "None"}
                  </div>
                  <div>
                    <strong>Expected articles:</strong>{" "}
                    {Array.isArray(selectedRow.scores.expected_articles) &&
                    selectedRow.scores.expected_articles.length > 0
                      ? (selectedRow.scores.expected_articles as string[]).join(", ")
                      : "None (Abstain)"}
                  </div>
                  <div>
                    <strong>Abstention reason:</strong> {selectedRow.abstention_reason || "—"}
                  </div>
                  <div>
                    <strong>Confidence:</strong> {Math.round(selectedRow.confidence * 100)}%
                  </div>
                </div>
              </aside>
            )}
          </div>
        </>
      )}
    </div>
  );
}
