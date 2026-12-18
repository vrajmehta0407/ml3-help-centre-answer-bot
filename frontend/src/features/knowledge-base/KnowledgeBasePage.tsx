import { RefreshCw, Search, Upload } from "lucide-react";
import { useEffect, useState, type ChangeEvent } from "react";
import { api } from "../../api/client";
import { EmptyState, ErrorState, LoadingState } from "../../components/States";
import {
  StatusBadge,
  articleStatusBadgeProps,
  freshnessBadgeProps,
} from "../../components/StatusBadge";
import type { ArticleRecord, IngestionReport } from "../../types/api";

export function KnowledgeBasePage({ token }: { token: string }) {
  const [articles, setArticles] = useState<ArticleRecord[]>([]);
  const [selected, setSelected] = useState<ArticleRecord | null>(null);
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [freshnessFilter, setFreshnessFilter] = useState("");
  const [loading, setLoading] = useState(true);
  const [ingesting, setIngesting] = useState(false);
  const [report, setReport] = useState<IngestionReport | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const list = await api.getArticles(token, {
        q: query.trim() || undefined,
        status: statusFilter || undefined,
        freshness: freshnessFilter || undefined,
      });
      setArticles(list);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load articles.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, [token, statusFilter, freshnessFilter]);

  const handleSearch = () => {
    void load();
  };

  const handleWorkspaceIngest = async () => {
    setIngesting(true);
    setError(null);
    try {
      const res = await api.ingestWorkspace(token);
      setReport(res);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Workspace ingestion failed.");
    } finally {
      setIngesting(false);
    }
  };

  const handleFileUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;
    setIngesting(true);
    setError(null);
    try {
      const res = await api.uploadArticles(token, files);
      setReport(res);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "File upload failed.");
    } finally {
      setIngesting(false);
      e.target.value = "";
    }
  };

  const openDetail = async (id: string) => {
    try {
      const detail = await api.getArticleDetail(token, id);
      setSelected(detail);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load article detail.");
    }
  };

  const handleReindex = async (id: string) => {
    try {
      const updated = await api.reindexArticle(token, id);
      setSelected(updated);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Re-index failed.");
    }
  };

  const handleToggleStatus = async (art: ArticleRecord) => {
    const nextStatus = art.status === "inactive" ? "indexed" : "inactive";
    try {
      const updated = await api.patchArticle(token, art.id, { status: nextStatus });
      setSelected(updated);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Status update failed.");
    }
  };

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Knowledge Base</h1>
          <p className="page-subtitle">
            {articles.length} articles listed · inspect provenance, freshness, conflicts, and chunk counts.
          </p>
        </div>

        <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
          <label className="btn btn-secondary" style={{ cursor: "pointer" }}>
            <Upload size={15} aria-hidden="true" />
            <span>Upload .md / .txt</span>
            <input
              type="file"
              accept=".md,.txt"
              multiple
              onChange={(e) => void handleFileUpload(e)}
              style={{ display: "none" }}
            />
          </label>
          <button
            type="button"
            className="btn btn-primary"
            disabled={ingesting}
            onClick={() => void handleWorkspaceIngest()}
          >
            <RefreshCw size={15} aria-hidden="true" />
            <span>{ingesting ? "Syncing..." : "Sync workspace articles"}</span>
          </button>
        </div>
      </div>

      {report && (
        <div
          className="card"
          style={{
            marginBottom: 18,
            borderLeft: "4px solid var(--brand-teal)",
          }}
        >
          <div style={{ display: "flex", justifyContent: "space-between", flexWrap: "wrap", gap: 8 }}>
            <strong>
              Ingestion complete ({report.index_version}): {report.processed} processed, {report.skipped} skipped,{" "}
              {report.failed} failed
            </strong>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setReport(null)}>
              Dismiss
            </button>
          </div>
          {report.results.some((r) => r.status === "failed") && (
            <ul style={{ margin: "8px 0 0", paddingLeft: 18, fontSize: 13, color: "var(--error-red)" }}>
              {report.results
                .filter((r) => r.status === "failed")
                .map((r) => (
                  <li key={r.filename}>
                    {r.filename}: {r.reason}
                  </li>
                ))}
            </ul>
          )}
        </div>
      )}

      <div className="card" style={{ marginBottom: 18 }}>
        <div style={{ display: "flex", gap: 12, flexWrap: "wrap", alignItems: "center" }}>
          <div style={{ flex: "1 1 240px", display: "flex", gap: 8 }}>
            <input
              type="search"
              className="input"
              placeholder="Search by ID (A01) or title..."
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") handleSearch();
              }}
              aria-label="Search articles"
            />
            <button type="button" className="btn btn-secondary" onClick={handleSearch}>
              <Search size={15} aria-hidden="true" />
              <span>Search</span>
            </button>
          </div>

          <select
            className="select"
            style={{ width: 180 }}
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            aria-label="Filter by status"
          >
            <option value="">All statuses</option>
            <option value="indexed">Indexed</option>
            <option value="needs_review">Needs review</option>
            <option value="inactive">Inactive</option>
          </select>

          <select
            className="select"
            style={{ width: 190 }}
            value={freshnessFilter}
            onChange={(e) => setFreshnessFilter(e.target.value)}
            aria-label="Filter by freshness"
          >
            <option value="">All freshness</option>
            <option value="current">Current</option>
            <option value="superseded">Superseded</option>
            <option value="stale">Possibly outdated</option>
            <option value="unknown">Unknown</option>
          </select>
        </div>
      </div>

      {error && <ErrorState message={error} onRetry={() => void load()} />}
      {loading ? (
        <LoadingState label="Loading knowledge-base articles..." />
      ) : articles.length === 0 ? (
        <EmptyState
          title="No matching articles"
          description="Sync the workspace articles folder or adjust your search and filter criteria."
          action={
            <button type="button" className="btn btn-primary" onClick={() => void handleWorkspaceIngest()}>
              Sync workspace articles
            </button>
          }
        />
      ) : (
        <div className={selected ? "two-col-grid" : ""}>
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Article</th>
                  <th>Version</th>
                  <th>Freshness</th>
                  <th>Status</th>
                  <th>Updated</th>
                  <th>Chunks</th>
                </tr>
              </thead>
              <tbody>
                {articles.map((art) => (
                  <tr
                    key={art.id}
                    className={selected?.id === art.id ? "selected-row" : ""}
                    onClick={() => void openDetail(art.id)}
                    style={{ cursor: "pointer" }}
                  >
                    <td>
                      <div style={{ fontWeight: 600 }}>
                        {art.id} · {art.title}
                      </div>
                      <div style={{ fontSize: 12, color: "var(--text-subtle)" }}>{art.source_name}</div>
                    </td>
                    <td className="tabular-nums">v{art.version_number}</td>
                    <td>
                      <StatusBadge {...freshnessBadgeProps(art.freshness_status)} />
                    </td>
                    <td>
                      <StatusBadge {...articleStatusBadgeProps(art.status)} />
                    </td>
                    <td className="tabular-nums">{art.source_date || "—"}</td>
                    <td className="tabular-nums">{art.chunk_count}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {selected && (
            <aside className="card" aria-label="Article detail">
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 8 }}>
                <div>
                  <div style={{ fontSize: 12, fontWeight: 600, color: "var(--brand-indigo)" }}>
                    {selected.id} · v{selected.version_number}
                  </div>
                  <h2 style={{ margin: "4px 0 8px", fontSize: 18 }}>{selected.title}</h2>
                </div>
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => setSelected(null)}>
                  Close
                </button>
              </div>

              <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 12 }}>
                <StatusBadge {...articleStatusBadgeProps(selected.status)} />
                <StatusBadge {...freshnessBadgeProps(selected.freshness_status)} />
              </div>

              {selected.conflict_note && (
                <div className="conflict-notice" style={{ marginBottom: 12 }}>
                  {selected.conflict_note}
                </div>
              )}

              <div style={{ display: "flex", gap: 8, marginBottom: 14, flexWrap: "wrap" }}>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => void handleReindex(selected.id)}
                >
                  Re-index
                </button>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => void handleToggleStatus(selected)}
                >
                  {selected.status === "inactive" ? "Activate" : "Deactivate"}
                </button>
              </div>

              <pre
                style={{
                  margin: 0,
                  padding: 12,
                  borderRadius: 10,
                  background: "var(--neutral-paper)",
                  border: "1px solid var(--border-warm)",
                  whiteSpace: "pre-wrap",
                  fontFamily: "inherit",
                  fontSize: 13,
                  lineHeight: 1.55,
                  maxHeight: 380,
                  overflowY: "auto",
                }}
              >
                {selected.raw_content}
              </pre>
            </aside>
          )}
        </div>
      )}
    </div>
  );
}
