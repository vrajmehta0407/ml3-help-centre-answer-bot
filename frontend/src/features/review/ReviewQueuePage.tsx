import { useEffect, useState } from "react";
import { api } from "../../api/client";
import { EmptyState, ErrorState, LoadingState } from "../../components/States";
import { StatusBadge } from "../../components/StatusBadge";
import type { ReviewItem } from "../../types/api";

const REASON_TABS = [
  { id: "", label: "All" },
  { id: "unanswered", label: "Unanswered" },
  { id: "low_evidence", label: "Low evidence" },
  { id: "conflicting_sources", label: "Conflicting sources" },
  { id: "possibly_outdated", label: "Possibly outdated" },
  { id: "user_feedback", label: "User feedback" },
];

export function ReviewQueuePage({
  token,
  onCountChanged,
}: {
  token: string;
  onCountChanged: () => void;
}) {
  const [items, setItems] = useState<ReviewItem[]>([]);
  const [reasonTab, setReasonTab] = useState("");
  const [selected, setSelected] = useState<ReviewItem | null>(null);
  const [note, setNote] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.getReviews(token, { reason: reasonTab || undefined });
      setItems(res);
      if (selected) {
        const refreshed = res.find((r) => r.id === selected.id) || null;
        setSelected(refreshed);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load review queue.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, [token, reasonTab]);

  const handleUpdate = async (status: "resolved" | "not_covered" | "update_requested") => {
    if (!selected) return;
    setSaving(true);
    setError(null);
    try {
      const updated = await api.patchReview(token, selected.id, {
        status,
        resolution_note: note.trim() || selected.resolution_note || undefined,
      });
      setSelected(updated);
      setNote(updated.resolution_note || "");
      await load();
      onCountChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not update review item.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Human Review Queue</h1>
          <p className="page-subtitle">
            Inspect unanswered, low-evidence, conflicting, outdated, or negatively rated responses.
          </p>
        </div>
      </div>

      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 18 }}>
        {REASON_TABS.map((tab) => (
          <button
            key={tab.id}
            type="button"
            className={`btn btn-sm ${reasonTab === tab.id ? "btn-primary" : "btn-secondary"}`}
            onClick={() => setReasonTab(tab.id)}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {error && <ErrorState message={error} onRetry={() => void load()} />}
      {loading ? (
        <LoadingState label="Loading review items..." />
      ) : items.length === 0 ? (
        <EmptyState
          title="No review items in this queue"
          description="Questions that hit low evidence, source conflicts, abstentions, or negative feedback appear here automatically."
        />
      ) : (
        <div className={selected ? "two-col-grid" : ""}>
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Question</th>
                  <th>Reason</th>
                  <th>Status</th>
                  <th>Created</th>
                </tr>
              </thead>
              <tbody>
                {items.map((item) => (
                  <tr
                    key={item.id}
                    className={selected?.id === item.id ? "selected-row" : ""}
                    onClick={() => {
                      setSelected(item);
                      setNote(item.resolution_note || "");
                    }}
                    style={{ cursor: "pointer" }}
                  >
                    <td style={{ fontWeight: 500 }}>{item.question}</td>
                    <td>
                      <StatusBadge
                        label={item.reason.replaceAll("_", " ")}
                        variant={item.reason === "conflicting_sources" ? "coral" : "amber"}
                      />
                    </td>
                    <td>
                      <StatusBadge
                        label={item.status.replaceAll("_", " ")}
                        variant={item.status === "open" ? "coral" : "teal"}
                      />
                    </td>
                    <td style={{ fontSize: 12, color: "var(--text-subtle)" }}>
                      {new Date(item.created_at).toLocaleString()}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {selected && (
            <aside className="card">
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 10 }}>
                <StatusBadge label={selected.reason.replaceAll("_", " ")} variant="amber" />
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => setSelected(null)}>
                  Close
                </button>
              </div>
              <h2 style={{ margin: "0 0 10px", fontSize: 17 }}>{selected.question}</h2>

              {selected.model_output && (
                <div
                  style={{
                    padding: 12,
                    borderRadius: 10,
                    background: "var(--neutral-paper)",
                    border: "1px solid var(--border-warm)",
                    fontSize: 13,
                    marginBottom: 14,
                  }}
                >
                  <div style={{ fontWeight: 600, marginBottom: 4 }}>Bot output</div>
                  <div>{selected.model_output}</div>
                </div>
              )}

              {selected.retrieved_evidence.length > 0 && (
                <div style={{ marginBottom: 14 }}>
                  <div style={{ fontSize: 13, fontWeight: 600, marginBottom: 6 }}>Retrieved evidence</div>
                  <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                    {selected.retrieved_evidence.map((ev, idx) => (
                      <div
                        key={idx}
                        style={{
                          padding: 10,
                          borderRadius: 8,
                          border: "1px solid var(--border-warm)",
                          fontSize: 12,
                        }}
                      >
                        <strong>
                          {String(ev.article_id)} · {String(ev.article_title)}
                        </strong>{" "}
                        ({String(ev.freshness_status)})
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <label htmlFor="review-note" style={{ display: "block", fontSize: 13, fontWeight: 600, marginBottom: 6 }}>
                Resolution / internal note (required to mark resolved)
              </label>
              <textarea
                id="review-note"
                className="textarea"
                rows={3}
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="Record the verification note, missing article topic, or policy correction..."
              />

              <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 12 }}>
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  disabled={saving}
                  onClick={() => void handleUpdate("resolved")}
                >
                  Mark resolved
                </button>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  disabled={saving}
                  onClick={() => void handleUpdate("not_covered")}
                >
                  Mark not covered
                </button>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  disabled={saving}
                  onClick={() => void handleUpdate("update_requested")}
                >
                  Request article update
                </button>
              </div>
            </aside>
          )}
        </div>
      )}
    </div>
  );
}
