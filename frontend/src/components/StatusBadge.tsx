import { AlertTriangle, CheckCircle2, Clock, Info, XCircle } from "lucide-react";

type Variant = "teal" | "indigo" | "amber" | "coral" | "red" | "muted";

interface StatusBadgeProps {
  label: string;
  variant: Variant;
}

export function StatusBadge({ label, variant }: StatusBadgeProps) {
  const Icon =
    variant === "teal"
      ? CheckCircle2
      : variant === "amber" || variant === "coral"
        ? AlertTriangle
        : variant === "red"
          ? XCircle
          : variant === "indigo"
            ? Clock
            : Info;

  return (
    <span className={`badge badge-${variant}`}>
      <Icon size={13} aria-hidden="true" />
      <span>{label}</span>
    </span>
  );
}

export function freshnessBadgeProps(freshness: string): { label: string; variant: Variant } {
  switch (freshness) {
    case "current":
      return { label: "Current", variant: "teal" };
    case "superseded":
      return { label: "Superseded", variant: "coral" };
    case "stale":
      return { label: "Possibly outdated", variant: "amber" };
    default:
      return { label: "Unknown freshness", variant: "muted" };
  }
}

export function articleStatusBadgeProps(status: string): { label: string; variant: Variant } {
  switch (status) {
    case "indexed":
      return { label: "Indexed", variant: "teal" };
    case "processing":
      return { label: "Processing", variant: "indigo" };
    case "needs_review":
      return { label: "Needs review", variant: "amber" };
    case "failed":
      return { label: "Failed", variant: "red" };
    default:
      return { label: "Inactive", variant: "muted" };
  }
}
