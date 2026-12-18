import {
  BarChart3,
  BookMarked,
  CheckSquare,
  FlaskConical,
  LayoutDashboard,
  LogIn,
  LogOut,
  Menu,
  MessageSquare,
  Settings,
  X,
} from "lucide-react";
import { useState, type ReactNode } from "react";
import type { HealthStatus, UserSession } from "../types/api";
import { StatusBadge } from "./StatusBadge";

export type NavTab =
  | "overview"
  | "chat"
  | "knowledge"
  | "reviews"
  | "evaluations"
  | "analytics"
  | "settings";

interface AppShellProps {
  activeTab: NavTab;
  onSelectTab: (tab: NavTab) => void;
  session: UserSession | null;
  onOpenLogin: () => void;
  onLogout: () => void;
  reviewBadgeCount: number;
  health: HealthStatus | null;
  children: ReactNode;
}

const TAB_LABELS: Record<NavTab, string> = {
  overview: "Overview",
  chat: "Customer Chat",
  knowledge: "Knowledge Base",
  reviews: "Review Queue",
  evaluations: "Evaluations",
  analytics: "Analytics",
  settings: "Settings",
};

export function AppShell({
  activeTab,
  onSelectTab,
  session,
  onOpenLogin,
  onLogout,
  reviewBadgeCount,
  health,
  children,
}: AppShellProps) {
  const [mobileOpen, setMobileOpen] = useState(false);

  const isAdmin = session?.role === "admin";

  const navItems: Array<{
    id: NavTab;
    label: string;
    icon: typeof MessageSquare;
    adminOnly?: boolean;
    badge?: number;
  }> = [
    { id: "overview", label: "Overview", icon: LayoutDashboard, adminOnly: true },
    { id: "chat", label: "Customer Chat", icon: MessageSquare },
    { id: "knowledge", label: "Knowledge Base", icon: BookMarked, adminOnly: true },
    {
      id: "reviews",
      label: "Review Queue",
      icon: CheckSquare,
      adminOnly: true,
      badge: reviewBadgeCount,
    },
    { id: "evaluations", label: "Evaluations", icon: FlaskConical, adminOnly: true },
    { id: "analytics", label: "Analytics", icon: BarChart3, adminOnly: true },
    { id: "settings", label: "Settings", icon: Settings, adminOnly: true },
  ];

  const handleSelect = (tab: NavTab) => {
    onSelectTab(tab);
    setMobileOpen(false);
  };

  return (
    <div className="app-shell">
      <aside className={`sidebar ${mobileOpen ? "open" : ""}`} aria-label="Primary navigation">
        <div>
          <div className="sidebar-brand">
            <div className="brand-mark" aria-hidden="true">
              HF
            </div>
            <div>
              <div className="brand-title">Hearth Fibre</div>
              <div className="brand-subtitle">Help Centre Workspace</div>
            </div>
            <button
              type="button"
              className="mobile-menu-btn"
              style={{ marginLeft: "auto" }}
              onClick={() => setMobileOpen(false)}
              aria-label="Close navigation menu"
            >
              <X size={18} />
            </button>
          </div>

          <div className="nav-section-label">Workspace</div>
          <nav className="nav-list">
            {navItems
              .filter((item) => !item.adminOnly || isAdmin)
              .map((item) => {
                const Icon = item.icon;
                const isActive = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    className={`nav-item ${isActive ? "active" : ""}`}
                    onClick={() => handleSelect(item.id)}
                    aria-current={isActive ? "page" : undefined}
                  >
                    <span className="nav-item-left">
                      <Icon size={17} aria-hidden="true" />
                      <span>{item.label}</span>
                    </span>
                    {typeof item.badge === "number" && item.badge > 0 && (
                      <span className="nav-badge">{item.badge}</span>
                    )}
                  </button>
                );
              })}
          </nav>

          {!isAdmin && (
            <div
              style={{
                marginTop: 18,
                padding: 12,
                borderRadius: 10,
                background: "var(--neutral-paper)",
                border: "1px solid var(--border-warm)",
                fontSize: 12,
                color: "var(--text-muted)",
              }}
            >
              Staff tools (Knowledge Base, Review Queue, Evaluations) require an administrator sign-in.
            </div>
          )}
        </div>

        <div className="sidebar-footer">
          {session ? (
            <>
              <div style={{ padding: "4px 8px" }}>
                <div style={{ fontSize: 13, fontWeight: 600, color: "var(--neutral-ink)" }}>
                  {session.email}
                </div>
                <div style={{ fontSize: 12, color: "var(--text-muted)", textTransform: "capitalize" }}>
                  Role: {session.role}
                </div>
              </div>
              <button type="button" className="btn btn-secondary btn-sm" onClick={onLogout}>
                <LogOut size={15} aria-hidden="true" />
                <span>Sign out</span>
              </button>
            </>
          ) : (
            <button type="button" className="btn btn-primary btn-sm" onClick={onOpenLogin}>
              <LogIn size={15} aria-hidden="true" />
              <span>Admin / Staff Sign in</span>
            </button>
          )}
        </div>
      </aside>

      <div className="main-column">
        <header className="topbar">
          <div className="topbar-left">
            <button
              type="button"
              className="mobile-menu-btn"
              onClick={() => setMobileOpen(true)}
              aria-label="Open navigation menu"
            >
              <Menu size={18} />
            </button>
            <div style={{ fontSize: 14, fontWeight: 600, color: "var(--neutral-ink)" }}>
              {TAB_LABELS[activeTab]}
            </div>
          </div>

          <div className="topbar-right">
            {health ? (
              <StatusBadge
                label={`${health.indexed_articles} articles · ${health.model_id}`}
                variant={health.provider_reachable ? "teal" : "amber"}
              />
            ) : (
              <StatusBadge label="Checking service..." variant="muted" />
            )}
            {!session && (
              <button type="button" className="btn btn-secondary btn-sm" onClick={onOpenLogin}>
                <LogIn size={14} aria-hidden="true" />
                <span>Sign in</span>
              </button>
            )}
          </div>
        </header>

        <main className="page-content">{children}</main>
      </div>
    </div>
  );
}
