import { useEffect, useState, type FormEvent } from "react";
import { api } from "../../api/client";
import { ErrorState, LoadingState } from "../../components/States";
import { StatusBadge } from "../../components/StatusBadge";
import type { HealthStatus, PipelineSettings } from "../../types/api";

export function SettingsPage({
  token,
  health,
  onSettingsSaved,
}: {
  token: string;
  health: HealthStatus | null;
  onSettingsSaved: () => void;
}) {
  const [settings, setSettings] = useState<PipelineSettings | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      setSettings(await api.getSettings(token));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load settings.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, [token]);

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    if (!settings) return;
    setSaving(true);
    setSavedNotice(false);
    setError(null);
    try {
      const updated = await api.patchSettings(token, {
        llm_provider: settings.llm_provider,
        retrieval_top_k: settings.retrieval_top_k,
        min_evidence_score: settings.min_evidence_score,
        stale_age_days: settings.stale_age_days,
      });
      setSettings(updated);
      setSavedNotice(true);
      onSettingsSaved();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save settings.");
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <LoadingState label="Loading pipeline settings..." />;
  if (error) return <ErrorState message={error} onRetry={() => void load()} />;
  if (!settings) return null;

  return (
    <div style={{ maxWidth: 820 }}>
      <div className="page-header">
        <div>
          <h1 className="page-title">Settings &amp; System Health</h1>
          <p className="page-subtitle">
            Auditable model provider, retrieval, and evidence threshold settings. Re-run evaluation after threshold edits.
          </p>
        </div>
      </div>

      <form className="card" onSubmit={(e) => void handleSave(e)} style={{ display: "flex", flexDirection: "column", gap: 16 }}>
        <div>
          <label htmlFor="set-provider" style={{ display: "block", fontSize: 13, fontWeight: 600, marginBottom: 6 }}>
            Model Provider Adapter
          </label>
          <select
            id="set-provider"
            className="select"
            value={settings.llm_provider}
            onChange={(e) =>
              setSettings({
                ...settings,
                llm_provider: e.target.value as PipelineSettings["llm_provider"],
              })
            }
          >
            <option value="grounded_local">Grounded Local Adapter (zero-key deterministic)</option>
            <option value="ollama">Ollama Local LLM</option>
            <option value="openai_compat">OpenAI-Compatible Hosted API</option>
          </select>
        </div>

        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: 14 }}>
          <div>
            <label htmlFor="set-topk" style={{ display: "block", fontSize: 13, fontWeight: 600, marginBottom: 6 }}>
              Retrieval Top-K (Advanced)
            </label>
            <input
              id="set-topk"
              type="number"
              min={1}
              max={20}
              className="input"
              value={settings.retrieval_top_k}
              onChange={(e) =>
                setSettings({ ...settings, retrieval_top_k: Number(e.target.value) })
              }
            />
          </div>

          <div>
            <label htmlFor="set-thresh" style={{ display: "block", fontSize: 13, fontWeight: 600, marginBottom: 6 }}>
              Min Evidence Threshold (Advanced)
            </label>
            <input
              id="set-thresh"
              type="number"
              step="0.01"
              min={0.05}
              max={0.95}
              className="input"
              value={settings.min_evidence_score}
              onChange={(e) =>
                setSettings({ ...settings, min_evidence_score: Number(e.target.value) })
              }
            />
          </div>

          <div>
            <label htmlFor="set-stale" style={{ display: "block", fontSize: 13, fontWeight: 600, marginBottom: 6 }}>
              Stale Article Age (Days)
            </label>
            <input
              id="set-stale"
              type="number"
              min={30}
              max={1825}
              className="input"
              value={settings.stale_age_days}
              onChange={(e) =>
                setSettings({ ...settings, stale_age_days: Number(e.target.value) })
              }
            />
          </div>
        </div>

        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 10 }}>
          <div style={{ fontSize: 12, color: "var(--text-muted)" }}>
            Prompt version: <strong>{settings.prompt_version}</strong> · Dataset:{" "}
            <strong>{settings.dataset_version}</strong>
          </div>
          <button type="submit" className="btn btn-primary" disabled={saving}>
            {saving ? "Saving..." : "Save settings"}
          </button>
        </div>

        {savedNotice && (
          <div style={{ color: "var(--brand-teal)", fontSize: 13, fontWeight: 600 }}>
            Settings saved and audited. Consider re-running the 60-question evaluation.
          </div>
        )}
      </form>

      {health && (
        <div className="card" style={{ marginTop: 18 }}>
          <h2 className="card-title">Live Connectivity</h2>
          <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
            <StatusBadge label={`Database: ${health.database}`} variant="teal" />
            <StatusBadge label={`Chunks: ${health.indexed_chunks}`} variant="indigo" />
            <StatusBadge
              label={health.provider_reachable ? "Provider reachable" : "Provider unreachable"}
              variant={health.provider_reachable ? "teal" : "amber"}
            />
          </div>
        </div>
      )}
    </div>
  );
}
