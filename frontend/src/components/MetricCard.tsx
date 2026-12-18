import type { ReactNode } from "react";

interface MetricCardProps {
  label: string;
  value: string | number;
  hint?: string;
  accent?: "indigo" | "teal" | "amber" | "coral";
  icon?: ReactNode;
}

export function MetricCard({ label, value, hint, accent = "indigo", icon }: MetricCardProps) {
  const accentColor =
    accent === "teal"
      ? "var(--brand-teal)"
      : accent === "amber"
        ? "var(--brand-amber)"
        : accent === "coral"
          ? "var(--brand-coral)"
          : "var(--brand-indigo)";

  return (
    <div className="card" style={{ borderTop: `3px solid ${accentColor}` }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
        <span className="kpi-label">{label}</span>
        {icon && <span style={{ color: accentColor }}>{icon}</span>}
      </div>
      <div className="kpi-value tabular-nums">{value}</div>
      {hint && <div style={{ fontSize: 12, color: "var(--text-muted)" }}>{hint}</div>}
    </div>
  );
}
