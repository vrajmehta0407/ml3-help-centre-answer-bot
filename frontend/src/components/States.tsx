import { AlertCircle, BookOpen } from "lucide-react";
import type { ReactNode } from "react";

export function EmptyState({
  title,
  description,
  action,
}: {
  title: string;
  description: string;
  action?: ReactNode;
}) {
  return (
    <div
      className="card"
      style={{
        textAlign: "center",
        padding: "40px 24px",
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        gap: 10,
      }}
    >
      <div
        style={{
          width: 48,
          height: 48,
          borderRadius: 12,
          background: "var(--brand-indigo-soft)",
          color: "var(--brand-indigo)",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        <BookOpen size={22} aria-hidden="true" />
      </div>
      <h3 style={{ margin: "6px 0 0", fontSize: 17 }}>{title}</h3>
      <p style={{ margin: 0, maxWidth: 460, color: "var(--text-muted)", fontSize: 14 }}>
        {description}
      </p>
      {action && <div style={{ marginTop: 8 }}>{action}</div>}
    </div>
  );
}

export function ErrorState({
  message,
  onRetry,
}: {
  message: string;
  onRetry?: () => void;
}) {
  return (
    <div
      className="card"
      role="alert"
      style={{
        borderColor: "#ebc4c4",
        background: "var(--error-soft)",
        color: "var(--error-red)",
        display: "flex",
        alignItems: "center",
        justifyContent: "space-between",
        gap: 16,
        flexWrap: "wrap",
      }}
    >
      <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
        <AlertCircle size={18} aria-hidden="true" />
        <span style={{ fontSize: 14, fontWeight: 500 }}>{message}</span>
      </div>
      {onRetry && (
        <button type="button" className="btn btn-secondary btn-sm" onClick={onRetry}>
          Retry
        </button>
      )}
    </div>
  );
}

export function LoadingState({ label = "Loading workspace data..." }: { label?: string }) {
  return (
    <div className="card" aria-busy="true" aria-live="polite" style={{ padding: 28 }}>
      <p style={{ margin: 0, color: "var(--text-muted)", fontSize: 14 }}>{label}</p>
    </div>
  );
}
