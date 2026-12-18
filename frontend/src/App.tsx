import { useEffect, useState } from "react";
import { api } from "./api/client";
import { AppShell, type NavTab } from "./components/AppShell";
import { AnalyticsPage } from "./features/analytics/AnalyticsPage";
import { LoginModal } from "./features/auth/LoginModal";
import { CustomerChatPage } from "./features/chat/CustomerChatPage";
import { EvaluationsPage } from "./features/evaluations/EvaluationsPage";
import { KnowledgeBasePage } from "./features/knowledge-base/KnowledgeBasePage";
import { OverviewPage } from "./features/overview/OverviewPage";
import { ReviewQueuePage } from "./features/review/ReviewQueuePage";
import { SettingsPage } from "./features/settings/SettingsPage";
import type { HealthStatus, UserSession } from "./types/api";

const STORAGE_KEY = "hearth_fibre_session";

function loadStoredSession(): UserSession | null {
  try {
    if (typeof localStorage?.getItem !== "function") return null;
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? (JSON.parse(raw) as UserSession) : null;
  } catch {
    return null;
  }
}

function saveStoredSession(session: UserSession | null): void {
  try {
    if (session === null) {
      if (typeof localStorage?.removeItem === "function") {
        localStorage.removeItem(STORAGE_KEY);
      }
      return;
    }
    if (typeof localStorage?.setItem === "function") {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(session));
    }
  } catch {
    // Ignore storage unavailability (e.g. private mode or test environment)
  }
}

export function App() {
  const [session, setSession] = useState<UserSession | null>(() => loadStoredSession());
  const [activeTab, setActiveTab] = useState<NavTab>("chat");
  const [showLogin, setShowLogin] = useState(false);
  const [health, setHealth] = useState<HealthStatus | null>(null);
  const [openReviewCount, setOpenReviewCount] = useState(0);

  const refreshHealth = async () => {
    try {
      setHealth(await api.getHealth());
    } catch {
      setHealth(null);
    }
  };

  const refreshReviewCount = async (tok?: string) => {
    if (!tok) {
      setOpenReviewCount(0);
      return;
    }
    try {
      const items = await api.getReviews(tok, { status: "open" });
      setOpenReviewCount(items.length);
    } catch {
      setOpenReviewCount(0);
    }
  };

  useEffect(() => {
    void refreshHealth();
  }, []);

  useEffect(() => {
    if (session?.role === "admin") {
      void refreshReviewCount(session.accessToken);
    } else {
      setOpenReviewCount(0);
      setActiveTab("chat");
    }
  }, [session]);

  const handleLoginSuccess = (newSession: UserSession) => {
    saveStoredSession(newSession);
    setSession(newSession);
    if (newSession.role === "admin") {
      setActiveTab("overview");
    } else {
      setActiveTab("chat");
    }
  };

  const handleLogout = () => {
    saveStoredSession(null);
    setSession(null);
    setActiveTab("chat");
  };

  const adminToken = session?.role === "admin" ? session.accessToken : null;

  // Render the photo-matched Smart Assistant experience directly for Customer Chat
  if (activeTab === "chat" || !adminToken) {
    return (
      <>
        <CustomerChatPage
          session={session}
          health={health}
          onOpenLogin={() => setShowLogin(true)}
          onEnterAdmin={() => setActiveTab("overview")}
        />
        {showLogin && (
          <LoginModal onClose={() => setShowLogin(false)} onSuccess={handleLoginSuccess} />
        )}
      </>
    );
  }

  return (
    <AppShell
      activeTab={activeTab}
      onSelectTab={setActiveTab}
      session={session}
      onOpenLogin={() => setShowLogin(true)}
      onLogout={handleLogout}
      reviewBadgeCount={openReviewCount}
      health={health}
    >
      {activeTab === "overview" && (
        <OverviewPage token={adminToken} health={health} onNavigate={setActiveTab} />
      )}

      {activeTab === "knowledge" && <KnowledgeBasePage token={adminToken} />}

      {activeTab === "reviews" && (
        <ReviewQueuePage
          token={adminToken}
          onCountChanged={() => void refreshReviewCount(adminToken)}
        />
      )}

      {activeTab === "evaluations" && <EvaluationsPage token={adminToken} />}

      {activeTab === "analytics" && <AnalyticsPage token={adminToken} />}

      {activeTab === "settings" && (
        <SettingsPage
          token={adminToken}
          health={health}
          onSettingsSaved={() => void refreshHealth()}
        />
      )}

      {showLogin && (
        <LoginModal onClose={() => setShowLogin(false)} onSuccess={handleLoginSuccess} />
      )}
    </AppShell>
  );
}

export default App;
