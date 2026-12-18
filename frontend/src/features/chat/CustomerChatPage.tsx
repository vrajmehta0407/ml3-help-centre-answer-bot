import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Bell,
  Bookmark,
  CreditCard,
  ExternalLink,
  Home,
  KeyRound,
  ListChecks,
  MessageCircle,
  Mic,
  Paperclip,
  Pause,
  Play,
  Search,
  Send,
  Shield,
  ShieldAlert,
  Sparkles,
  SquarePen,
  ThumbsDown,
  ThumbsUp,
  Wifi,
  X,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { api } from "../../api/client";
import { OrbMascot } from "../../components/OrbMascot";
import { StatusBadge, freshnessBadgeProps } from "../../components/StatusBadge";
import type {
  ArticleRecord,
  ChallengeQuestion,
  ChatResponse,
  Citation,
  HealthStatus,
  RetrievedPassage,
  UserSession,
} from "../../types/api";

type AssistantView = "welcome" | "home" | "chat" | "questions";
type HistoryCategory = "All" | "Plans" | "Billing" | "Technical" | "Policies";

interface ChatTurn {
  id: string;
  role: "customer" | "assistant";
  content: string;
  timestamp: string;
  category: Exclude<HistoryCategory, "All">;
  response?: ChatResponse;
  feedbackSent?: "helpful" | "not_helpful";
  escalated?: boolean;
}

const TOPIC_CARDS: Array<{
  title: string;
  category: Exclude<HistoryCategory, "All">;
  prompt: string;
  bg: string;
  color: string;
  icon: typeof Wifi;
}> = [
  {
    title: "Plans & Speed",
    category: "Plans",
    prompt: "How much is the 300 Mbps plan?",
    bg: "#F0EEFF",
    color: "#6E5FF2",
    icon: Sparkles,
  },
  {
    title: "Billing & GST",
    category: "Billing",
    prompt: "How do I download my invoice?",
    bg: "#EEF6FF",
    color: "#3B82F6",
    icon: CreditCard,
  },
  {
    title: "Wi-Fi & Router",
    category: "Technical",
    prompt: "What does a blinking red LOS light mean?",
    bg: "#FFF3EC",
    color: "#F27C68",
    icon: Wifi,
  },
];

const WAVEFORM_BARS = [
  28, 45, 70, 38, 86, 62, 48, 92, 54, 76, 40, 88, 66, 35, 78, 95, 52, 68, 42, 84, 58, 44, 72, 36,
];

function classifyCategory(q: string): Exclude<HistoryCategory, "All"> {
  const ql = q.toLowerCase();
  if (ql.includes("plan") || ql.includes("mbps") || ql.includes("gbps") || ql.includes("prepay")) {
    return "Plans";
  }
  if (ql.includes("bill") || ql.includes("invoice") || ql.includes("gst") || ql.includes("refund") || ql.includes("late")) {
    return "Billing";
  }
  if (ql.includes("wi-fi") || ql.includes("wifi") || ql.includes("router") || ql.includes("slow") || ql.includes("los")) {
    return "Technical";
  }
  return "Policies";
}

interface CustomerChatPageProps {
  session?: UserSession | null;
  health?: HealthStatus | null;
  onOpenLogin?: () => void;
  onEnterAdmin?: () => void;
  initialView?: AssistantView;
}

export function CustomerChatPage({
  session,
  health,
  onOpenLogin,
  onEnterAdmin,
  initialView = "welcome",
}: CustomerChatPageProps) {
  const [view, setView] = useState<AssistantView>(initialView);
  const [turns, setTurns] = useState<ChatTurn[]>([]);
  const [input, setInput] = useState("");
  const [conversationId, setConversationId] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [historyFilter, setHistoryFilter] = useState<HistoryCategory>("All");
  const [showEvidenceDrawer, setShowEvidenceDrawer] = useState(false);
  const [selectedTurn, setSelectedTurn] = useState<ChatTurn | null>(null);
  const [sourceModal, setSourceModal] = useState<ArticleRecord | null>(null);
  const [sourceError, setSourceError] = useState<string | null>(null);
  const [speakingId, setSpeakingId] = useState<string | null>(null);
  const [challengeQuestions, setChallengeQuestions] = useState<ChallengeQuestion[]>([]);
  const [qSearch, setQSearch] = useState("");
  const [qFilter, setQFilter] = useState<"all" | "answered" | "abstained">("all");
  const [providerMode, setProviderMode] = useState<"auto" | "openai_compat" | "grounded_local">("auto");
  const [customApiKey, setCustomApiKey] = useState("");
  const [customModel, setCustomModel] = useState("openai/gpt-4o-mini");
  const [showApiModal, setShowApiModal] = useState(false);
  const chatEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (view === "chat") {
      chatEndRef.current?.scrollIntoView?.({ behavior: "smooth" });
    }
  }, [turns.length, loading, view]);

  const startNewChat = () => {
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      window.speechSynthesis.cancel();
    }
    setSpeakingId(null);
    setTurns([]);
    setConversationId(null);
    setSelectedTurn(null);
    setError(null);
    setInput("");
    setView("chat");
  };

  useEffect(() => {
    let active = true;
    api
      .getChallengeQuestions()
      .then((list) => {
        if (active && Array.isArray(list)) setChallengeQuestions(list);
      })
      .catch(() => {
        // Ignore when running isolated component tests without backend
      });
    return () => {
      active = false;
    };
  }, []);

  const filteredChallengeQuestions = useMemo(() => {
    const ql = qSearch.trim().toLowerCase();
    return challengeQuestions.filter((item) => {
      if (qFilter === "answered" && !item.answerable) return false;
      if (qFilter === "abstained" && item.answerable) return false;
      if (!ql) return true;
      return (
        item.id.toLowerCase().includes(ql) ||
        item.question.toLowerCase().includes(ql) ||
        (item.answer || "").toLowerCase().includes(ql)
      );
    });
  }, [challengeQuestions, qSearch, qFilter]);

  const displayName = useMemo(() => {
    if (!session?.email) return "Customer";
    const prefix = session.email.split("@")[0];
    return prefix.charAt(0).toUpperCase() + prefix.slice(1);
  }, [session]);

  const sendQuestion = async (rawQuestion: string) => {
    const q = rawQuestion.trim();
    if (!q || loading) return;

    const nowLabel = new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
    const category = classifyCategory(q);
    const userTurn: ChatTurn = {
      id: `user-${Date.now()}`,
      role: "customer",
      content: q,
      timestamp: nowLabel,
      category,
    };

    setView("chat");
    setTurns((prev) => [...prev, userTurn]);
    setInput("");
    setError(null);
    setLoading(true);

    try {
      const res = await api.sendChat(
        q,
        conversationId,
        "web-chat",
        session?.accessToken,
        providerMode !== "auto" || customApiKey.trim()
          ? {
              providerMode,
              apiKey: customApiKey.trim() || null,
              modelName: customModel.trim() || null,
            }
          : undefined
      );
      setConversationId(res.conversation_id);
      const botTurn: ChatTurn = {
        id: res.message_id,
        role: "assistant",
        content: res.answer,
        timestamp: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
        category,
        response: res,
      };
      setTurns((prev) => [...prev, botTurn]);
      setSelectedTurn(botTurn);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to reach the answer service.");
    } finally {
      setLoading(false);
    }
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter") {
      e.preventDefault();
      void sendQuestion(input);
    }
  };

  const handleFeedback = async (turn: ChatTurn, rating: "helpful" | "not_helpful") => {
    if (!turn.response || turn.feedbackSent) return;
    try {
      await api.sendFeedback(turn.response.message_id, rating);
      setTurns((prev) =>
        prev.map((t) => (t.id === turn.id ? { ...t, feedbackSent: rating } : t))
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not record feedback.");
    }
  };

  const handleEscalate = async (turn: ChatTurn) => {
    if (!turn.response || turn.escalated) return;
    try {
      await api.escalateReview(turn.response.message_id, "Requested by customer in chat");
      setTurns((prev) => prev.map((t) => (t.id === turn.id ? { ...t, escalated: true } : t)));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not send for human review.");
    }
  };

  const openSource = async (articleId: string) => {
    setSourceError(null);
    try {
      const art = await api.getPublicArticle(articleId);
      setSourceModal(art);
    } catch (err) {
      setSourceError(err instanceof Error ? err.message : "Failed to load source article.");
    }
  };

  const toggleSpeak = (turn: ChatTurn) => {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
    if (speakingId === turn.id) {
      window.speechSynthesis.cancel();
      setSpeakingId(null);
      return;
    }
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(turn.content);
    utter.onend = () => setSpeakingId(null);
    utter.onerror = () => setSpeakingId(null);
    setSpeakingId(turn.id);
    window.speechSynthesis.speak(utter);
  };

  const historyQuestions = useMemo(() => {
    const pairs: Array<{ question: string; category: Exclude<HistoryCategory, "All">; answer?: string }> = [];
    for (let i = 0; i < turns.length; i++) {
      if (turns[i].role === "customer") {
        const next = turns[i + 1];
        pairs.push({
          question: turns[i].content,
          category: turns[i].category,
          answer: next?.role === "assistant" ? next.content : undefined,
        });
      }
    }
    const reversed = pairs.reverse();
    if (historyFilter === "All") return reversed;
    return reversed.filter((p) => p.category === historyFilter);
  }, [turns, historyFilter]);

  const activeResponse = selectedTurn?.response;
  const chatHeaderTitle = useMemo(() => {
    const lastCustomer = [...turns].reverse().find((t) => t.role === "customer");
    if (!lastCustomer) return "Hearth Fibre Support";
    return lastCustomer.category + " Help";
  }, [turns]);

  return (
    <div className="assistant-stage">
      {/* Subtle studio header bar to switch screens or open Staff Console */}
      <div className="assistant-stage-top">
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <div className="brand-mark" aria-hidden="true">
            HF
          </div>
          <div>
            <div style={{ fontWeight: 700, fontSize: 15, color: "var(--neutral-ink)" }}>
              Hearth Fibre Smart Assistant
            </div>
            <div style={{ fontSize: 12, color: "var(--text-muted)" }}>
              {health
                ? `${health.indexed_articles} articles indexed · Grounded citations`
                : "Grounded Help Centre"}
            </div>
          </div>
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
          <div
            style={{
              display: "inline-flex",
              background: "var(--surface-white)",
              border: "1px solid var(--border-warm)",
              borderRadius: 999,
              padding: 3,
              gap: 2,
            }}
            role="tablist"
            aria-label="Assistant screens"
          >
            {(
              [
                { id: "welcome", label: "Welcome" },
                { id: "home", label: "Home" },
                { id: "chat", label: "Chat" },
                { id: "questions", label: "60 Questions" },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={view === tab.id}
                className={`filter-pill ${view === tab.id ? "active" : ""}`}
                style={{ border: "none" }}
                onClick={() => setView(tab.id)}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <button type="button" className="btn btn-secondary btn-sm" onClick={startNewChat}>
            <SquarePen size={14} aria-hidden="true" />
            <span>New Chat</span>
          </button>

          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => setShowApiModal(true)}
            title="Switch between OpenRouter API mode and Local Grounded mode"
          >
            <KeyRound size={14} aria-hidden="true" />
            <span>
              {providerMode === "grounded_local"
                ? "Mode: Local"
                : providerMode === "openai_compat" || health?.llm_provider === "openai_compat"
                  ? "Mode: OpenRouter API"
                  : "API Mode"}
            </span>
          </button>

          {session?.role === "admin" && onEnterAdmin ? (
            <button type="button" className="btn btn-primary btn-sm" onClick={onEnterAdmin}>
              <Shield size={14} aria-hidden="true" />
              <span>Staff Workspace</span>
            </button>
          ) : onOpenLogin ? (
            <button type="button" className="btn btn-secondary btn-sm" onClick={onOpenLogin}>
              <Shield size={14} aria-hidden="true" />
              <span>Staff Sign in</span>
            </button>
          ) : null}
        </div>
      </div>

      <div className="assistant-workspace-grid">
        <div className="phone-frame">
          {/* SCREEN 1: WELCOME (Center Phone from Photo) */}
          {view === "welcome" && (
            <div className="welcome-screen">
              <div style={{ marginTop: 12 }}>
                <h1 className="welcome-title">
                  Your <span className="welcome-title-accent">Smart</span>
                  <br />
                  <span className="welcome-title-accent">Assistant</span> for
                  <br />
                  Hearth Fibre
                </h1>
              </div>

              <div style={{ padding: "24px 0" }}>
                <OrbMascot size="lg" withHelloBubble />
              </div>

              <div style={{ width: "100%", display: "flex", flexDirection: "column", alignItems: "center", gap: 20 }}>
                <p className="welcome-subtitle">
                  Get instant grounded help and cited answers from our 40 help-centre articles
                </p>
                <button
                  type="button"
                  className="get-started-btn"
                  onClick={() => setView("home")}
                >
                  <span>Get started</span>
                  <ArrowRight size={17} aria-hidden="true" />
                </button>
              </div>
            </div>
          )}

          {/* SCREEN 2: HOME HUB (Left Phone from Photo) */}
          {view === "home" && (
            <>
              <div className="home-screen">
                <header className="home-header">
                  <div>
                    <h1 style={{ margin: 0, fontSize: 23, fontWeight: 700, fontFamily: "var(--font-display)" }}>
                      Hi, {displayName}
                    </h1>
                    <p style={{ margin: "2px 0 0", fontSize: 13, color: "var(--text-muted)" }}>
                      How may I help you today?
                    </p>
                  </div>
                  <button
                    type="button"
                    className="circle-icon-btn"
                    aria-label={session?.role === "admin" ? "Open Staff Workspace" : "Staff Sign in"}
                    onClick={() => {
                      if (session?.role === "admin" && onEnterAdmin) onEnterAdmin();
                      else if (onOpenLogin) onOpenLogin();
                    }}
                  >
                    <Bell size={18} />
                  </button>
                </header>

                <div className="hero-promo-card">
                  <OrbMascot size="md" />
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div className="hero-pill-tag">
                      <Sparkles size={11} aria-hidden="true" />
                      <span>{health ? `${health.indexed_articles} articles live` : "Grounded KB"}</span>
                    </div>
                    <h2 className="hero-card-title">
                      Get verified answers with exact citations
                    </h2>
                    <button
                      type="button"
                      className="hero-cta-pill"
                      onClick={() => setView("chat")}
                    >
                      Ask now
                    </button>
                  </div>
                </div>

                <div className="topic-grid">
                  {TOPIC_CARDS.map((card) => {
                    const Icon = card.icon;
                    return (
                      <button
                        key={card.title}
                        type="button"
                        className="topic-card"
                        onClick={() => void sendQuestion(card.prompt)}
                      >
                        <div
                          className="topic-icon-box"
                          style={{ background: card.bg, color: card.color }}
                        >
                          <Icon size={17} aria-hidden="true" />
                        </div>
                        <span style={{ fontSize: 12, fontWeight: 600, color: "var(--neutral-ink)" }}>
                          {card.title}
                        </span>
                      </button>
                    );
                  })}
                </div>

                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 10 }}>
                  <h3 style={{ margin: 0, fontSize: 16, fontWeight: 700 }}>History</h3>
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    style={{ minHeight: 28, padding: "0 6px" }}
                    onClick={() => setView("questions")}
                  >
                    All 60 Qs
                  </button>
                </div>

                <div className="history-pills">
                  {(["All", "Plans", "Billing", "Technical", "Policies"] as const).map((cat) => (
                    <button
                      key={cat}
                      type="button"
                      className={`filter-pill ${historyFilter === cat ? "active" : ""}`}
                      onClick={() => setHistoryFilter(cat)}
                    >
                      {cat}
                    </button>
                  ))}
                </div>

                {historyQuestions.length === 0 ? (
                  <button
                    type="button"
                    className="history-item-card"
                    onClick={() =>
                      void sendQuestion(
                        "My mother is 62 and on the Plus plan. What would she pay per month before tax with the discount?"
                      )
                    }
                  >
                    <div style={{ fontSize: 13, fontWeight: 600, color: "var(--neutral-ink)", marginBottom: 2 }}>
                      Try: Senior Citizen Plus Plan Discount
                    </div>
                    <div style={{ fontSize: 12, color: "var(--text-muted)" }}>
                      &ldquo;My mother is 62 and on the Plus plan. What would she pay per month before tax?&rdquo;
                    </div>
                  </button>
                ) : (
                  historyQuestions.slice(0, 4).map((item, idx) => (
                    <button
                      key={idx}
                      type="button"
                      className="history-item-card"
                      onClick={() => setView("chat")}
                    >
                      <div style={{ fontSize: 13, fontWeight: 600, color: "var(--neutral-ink)", marginBottom: 2 }}>
                        {item.question}
                      </div>
                      {item.answer && (
                        <div
                          style={{
                            fontSize: 12,
                            color: "var(--text-muted)",
                            overflow: "hidden",
                            textOverflow: "ellipsis",
                            whiteSpace: "nowrap",
                          }}
                        >
                          {item.answer}
                        </div>
                      )}
                    </button>
                  ))
                )}
              </div>

              <div className="phone-bottom-area">
                <div className="pill-composer">
                  <Paperclip size={16} color="#8B8D9F" aria-hidden="true" />
                  <input
                    type="text"
                    className="pill-composer-input"
                    placeholder="Message"
                    aria-label="Ask a support question"
                    value={input}
                    onChange={(e) => setInput(e.target.value)}
                    onKeyDown={handleKeyDown}
                  />
                  <button
                    type="button"
                    className="purple-send-btn"
                    aria-label="Send"
                    disabled={!input.trim() || loading}
                    onClick={() => void sendQuestion(input)}
                  >
                    <Send size={16} aria-hidden="true" />
                  </button>
                </div>

                <nav className="bottom-dock" aria-label="Assistant dock">
                  <button type="button" className="dock-btn active" onClick={() => setView("home")}>
                    <Home size={18} aria-hidden="true" />
                    <span>Home</span>
                  </button>
                  <button type="button" className="dock-btn" onClick={() => setView("chat")}>
                    <MessageCircle size={18} aria-hidden="true" />
                    <span>Chat</span>
                  </button>
                  <button
                    type="button"
                    className="dock-orb-btn"
                    aria-label="Open Assistant Chat"
                    onClick={() => setView("chat")}
                  >
                    <OrbMascot size="sm" />
                  </button>
                  <button
                    type="button"
                    className="dock-btn"
                    onClick={() => setView("questions")}
                  >
                    <ListChecks size={18} aria-hidden="true" />
                    <span>60 Qs</span>
                  </button>
                  <button
                    type="button"
                    className="dock-btn"
                    onClick={() => {
                      if (session?.role === "admin" && onEnterAdmin) onEnterAdmin();
                      else if (onOpenLogin) onOpenLogin();
                    }}
                  >
                    <Shield size={18} aria-hidden="true" />
                    <span>Admin</span>
                  </button>
                </nav>
              </div>
            </>
          )}

          {/* SCREEN 4: ALL 60 QUESTIONS & FAST ANSWERS */}
          {view === "questions" && (
            <>
              <div className="chat-topbar">
                <button
                  type="button"
                  className="circle-icon-btn"
                  style={{ width: 38, height: 38 }}
                  aria-label="Back to home"
                  onClick={() => setView("home")}
                >
                  <ArrowLeft size={17} />
                </button>
                <div className="chat-topbar-title">All 60 Questions &amp; Answers</div>
                <span className="badge badge-indigo tabular-nums">{filteredChallengeQuestions.length}</span>
              </div>

              <div className="home-screen">
                <div className="pill-composer" style={{ marginBottom: 12 }}>
                  <Search size={15} color="#8B8D9F" aria-hidden="true" />
                  <input
                    type="search"
                    className="pill-composer-input"
                    placeholder="Search Q01–Q60, prices, IPv6, refund..."
                    aria-label="Search all 60 questions"
                    value={qSearch}
                    onChange={(e) => setQSearch(e.target.value)}
                  />
                </div>

                <div className="history-pills">
                  <button
                    type="button"
                    className={`filter-pill ${qFilter === "all" ? "active" : ""}`}
                    onClick={() => setQFilter("all")}
                  >
                    All ({challengeQuestions.length})
                  </button>
                  <button
                    type="button"
                    className={`filter-pill ${qFilter === "answered" ? "active" : ""}`}
                    onClick={() => setQFilter("answered")}
                  >
                    Answered ({challengeQuestions.filter((q) => q.answerable).length})
                  </button>
                  <button
                    type="button"
                    className={`filter-pill ${qFilter === "abstained" ? "active" : ""}`}
                    onClick={() => setQFilter("abstained")}
                  >
                    Abstained ({challengeQuestions.filter((q) => !q.answerable).length})
                  </button>
                </div>

                {filteredChallengeQuestions.length === 0 ? (
                  <div style={{ padding: 16, textAlign: "center", color: "var(--text-muted)", fontSize: 13 }}>
                    No questions match your search.
                  </div>
                ) : (
                  filteredChallengeQuestions.map((item) => (
                    <div
                      key={item.id}
                      className="history-item-card"
                      style={{ cursor: "default" }}
                    >
                      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, marginBottom: 6 }}>
                        <span className="badge badge-indigo tabular-nums">{item.id}</span>
                        <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                          <StatusBadge
                            label={item.answerable ? "Cited" : "Abstained"}
                            variant={item.answerable ? "teal" : "amber"}
                          />
                          <button
                            type="button"
                            className="hero-cta-pill"
                            onClick={() => void sendQuestion(item.question)}
                          >
                            Ask live →
                          </button>
                        </div>
                      </div>

                      <div style={{ fontSize: 13, fontWeight: 700, color: "var(--neutral-ink)", marginBottom: 6 }}>
                        {item.question}
                      </div>

                      {item.answer && (
                        <div style={{ fontSize: 12, color: "var(--text-muted)", lineHeight: 1.5, marginBottom: 8 }}>
                          {item.answer}
                        </div>
                      )}

                      {item.article_ids.length > 0 && (
                        <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                          {item.article_ids.map((aid) => (
                            <button
                              key={aid}
                              type="button"
                              className="citation-chip"
                              onClick={() => void openSource(aid)}
                            >
                              <span>{aid}</span>
                              <ExternalLink size={11} aria-hidden="true" />
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  ))
                )}
              </div>
            </>
          )}

          {/* SCREEN 3: ACTIVE CHAT (Right Phone from Photo) */}
          {view === "chat" && (
            <>
              <div className="chat-topbar">
                <button
                  type="button"
                  className="circle-icon-btn"
                  style={{ width: 38, height: 38 }}
                  aria-label="Back to home"
                  onClick={() => setView("home")}
                >
                  <ArrowLeft size={17} />
                </button>
                <div className="chat-topbar-title">{chatHeaderTitle}</div>
                <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                  <button
                    type="button"
                    className="circle-icon-btn"
                    style={{ width: 38, height: 38 }}
                    aria-label="Start new chat"
                    title="New chat"
                    onClick={startNewChat}
                  >
                    <SquarePen size={16} />
                  </button>
                  <button
                    type="button"
                    className="amber-bookmark-btn"
                    aria-label="Toggle evidence and sources"
                    onClick={() => setShowEvidenceDrawer((prev) => !prev)}
                  >
                    <Bookmark size={17} />
                  </button>
                </div>
              </div>

              <div className="chat-scroll-area" aria-live="polite">
                {turns.length === 0 && (
                  <div style={{ margin: "auto", textAlign: "center", padding: "16px 8px" }}>
                    <div style={{ marginBottom: 12 }}>
                      <OrbMascot size="md" />
                    </div>
                    <h2 style={{ margin: "0 0 6px", fontSize: 18 }}>Ask Hearth Fibre Assistant</h2>
                    <p style={{ margin: "0 0 14px", fontSize: 13, color: "var(--text-muted)" }}>
                      Every answer cites the exact article(s) used or abstains when not covered.
                    </p>
                    <div style={{ display: "flex", flexWrap: "wrap", gap: 6, justifyContent: "center" }}>
                      {[
                        "How much is the 300 Mbps plan?",
                        "Is vacation mode free?",
                        "Do you support IPv6?",
                      ].map((q) => (
                        <button
                          key={q}
                          type="button"
                          className="citation-chip"
                          onClick={() => void sendQuestion(q)}
                        >
                          {q}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {turns.map((turn) => {
                  if (turn.role === "customer") {
                    return (
                      <div key={turn.id} className="chat-user-bubble">
                        {turn.content}
                      </div>
                    );
                  }

                  const res = turn.response;
                  const isPlaying = speakingId === turn.id;
                  return (
                    <div
                      key={turn.id}
                      className="chat-bot-block"
                      onClick={() => setSelectedTurn(turn)}
                    >
                      <div className="chat-bot-meta">
                        <OrbMascot size="sm" />
                        <div>
                          <div style={{ fontSize: 11, color: "var(--text-subtle)", lineHeight: 1.1 }}>
                            {turn.timestamp}
                          </div>
                          <div style={{ fontSize: 13, fontWeight: 700, color: "var(--neutral-ink)" }}>
                            AI-Assistant
                          </div>
                        </div>
                        {res && (
                          <div style={{ marginLeft: "auto" }}>
                            {res.conflict_detected ? (
                              <StatusBadge label="Conflict flagged" variant="coral" />
                            ) : res.answerable ? (
                              <StatusBadge label="Cited" variant="teal" />
                            ) : (
                              <StatusBadge label="Abstained" variant="amber" />
                            )}
                          </div>
                        )}
                      </div>

                      <div className="chat-bot-text">{turn.content}</div>

                      {/* Waveform bar matching the right phone in the photo */}
                      <div className="waveform-pill">
                        <button
                          type="button"
                          className="circle-icon-btn"
                          style={{ width: 30, height: 30 }}
                          aria-label={isPlaying ? "Pause voice readout" : "Play voice readout"}
                          onClick={(e) => {
                            e.stopPropagation();
                            toggleSpeak(turn);
                          }}
                        >
                          {isPlaying ? <Pause size={13} /> : <Play size={13} />}
                        </button>
                        <div className="waveform-bars" aria-hidden="true">
                          {WAVEFORM_BARS.map((h, i) => (
                            <span
                              key={i}
                              className="waveform-bar"
                              style={{ height: `${h}%` }}
                            />
                          ))}
                        </div>
                        <span className="tabular-nums" style={{ fontSize: 11, color: "var(--text-subtle)" }}>
                          {res ? `${Math.round(res.confidence * 100)}%` : "KB"}
                        </span>
                      </div>

                      {res && !res.answerable && (
                        <div className="abstention-notice">
                          <div>
                            I couldn&apos;t confirm that from the help-centre articles. To avoid giving an inaccurate answer, this has been flagged.
                          </div>
                          <div>
                            <button
                              type="button"
                              className="btn btn-secondary btn-sm"
                              disabled={Boolean(turn.escalated)}
                              onClick={(e) => {
                                e.stopPropagation();
                                void handleEscalate(turn);
                              }}
                            >
                              {turn.escalated ? "Sent for human review" : "Send for human review"}
                            </button>
                          </div>
                        </div>
                      )}

                      {res && res.conflict_detected && (
                        <div className="conflict-notice">
                          <div style={{ display: "flex", alignItems: "center", gap: 6, fontWeight: 600 }}>
                            <AlertTriangle size={14} aria-hidden="true" />
                            <span>Older conflicting article detected &amp; flagged</span>
                          </div>
                        </div>
                      )}

                      {res && res.citations.length > 0 && (
                        <div style={{ marginTop: 10, display: "flex", flexWrap: "wrap", gap: 6 }}>
                          {res.citations.map((cit: Citation, idx: number) => (
                            <button
                              key={cit.chunk_id}
                              type="button"
                              className="citation-chip"
                              onClick={(e) => {
                                e.stopPropagation();
                                void openSource(cit.article_id);
                              }}
                            >
                              <span style={{ color: "var(--brand-purple)" }}>[{idx + 1}]</span>
                              <span>
                                {cit.article_id}: {cit.article_title}
                              </span>
                              <ExternalLink size={11} aria-hidden="true" />
                            </button>
                          ))}
                        </div>
                      )}

                      {res && (
                        <div style={{ marginTop: 8, display: "flex", alignItems: "center", gap: 6 }}>
                          <button
                            type="button"
                            className="btn btn-ghost btn-sm"
                            disabled={Boolean(turn.feedbackSent)}
                            onClick={(e) => {
                              e.stopPropagation();
                              void handleFeedback(turn, "helpful");
                            }}
                            aria-label="Mark answer helpful"
                            style={{
                              color: turn.feedbackSent === "helpful" ? "var(--brand-teal)" : undefined,
                            }}
                          >
                            <ThumbsUp size={13} aria-hidden="true" />
                            <span>Helpful</span>
                          </button>
                          <button
                            type="button"
                            className="btn btn-ghost btn-sm"
                            disabled={Boolean(turn.feedbackSent)}
                            onClick={(e) => {
                              e.stopPropagation();
                              void handleFeedback(turn, "not_helpful");
                            }}
                            aria-label="Mark answer not helpful"
                            style={{
                              color: turn.feedbackSent === "not_helpful" ? "var(--brand-coral)" : undefined,
                            }}
                          >
                            <ThumbsDown size={13} aria-hidden="true" />
                            <span>Not helpful</span>
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}

                {loading && (
                  <div className="chat-bot-block">
                    <div className="chat-bot-meta">
                      <OrbMascot size="sm" />
                      <span style={{ fontSize: 13, color: "var(--text-muted)" }}>
                        Searching help-centre articles...
                      </span>
                    </div>
                  </div>
                )}
                <div ref={chatEndRef} />
              </div>

              {error && (
                <div
                  role="alert"
                  style={{
                    padding: "10px 16px",
                    background: "var(--error-soft)",
                    color: "var(--error-red)",
                    fontSize: 13,
                    borderTop: "1px solid #ebc4c4",
                  }}
                >
                  {error}
                </div>
              )}

              <div className="phone-bottom-area">
                <div className="pill-composer">
                  <input
                    type="text"
                    className="pill-composer-input"
                    placeholder="Message"
                    aria-label="Ask about Hearth Fibre"
                    value={input}
                    onChange={(e) => setInput(e.target.value)}
                    onKeyDown={handleKeyDown}
                    disabled={loading}
                  />
                  <span
                    className="badge badge-indigo tabular-nums"
                    style={{ fontSize: 11, padding: "2px 8px" }}
                  >
                    {health ? `${health.indexed_articles} KB` : "KB"}
                  </span>
                  <button
                    type="button"
                    className="purple-send-btn"
                    aria-label="Send"
                    disabled={loading || !input.trim()}
                    onClick={() => void sendQuestion(input)}
                  >
                    {input.trim() ? <Send size={16} aria-hidden="true" /> : <Mic size={16} aria-hidden="true" />}
                  </button>
                </div>
              </div>
            </>
          )}
        </div>

        {/* Optional Evidence & Sources Drawer (toggled by the amber bookmark button) */}
        {showEvidenceDrawer && (
          <aside className="evidence-drawer-card" aria-label="Evidence and Sources">
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8 }}>
              <h2 style={{ margin: 0, fontSize: 16, fontWeight: 700 }}>Evidence &amp; Sources</h2>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => setShowEvidenceDrawer(false)}
                aria-label="Close evidence drawer"
              >
                <X size={16} />
              </button>
            </div>
            <p style={{ margin: "0 0 14px", fontSize: 13, color: "var(--text-muted)" }}>
              Retrieved passages, relevance scores, and article freshness for the selected response.
            </p>

            {sourceError && (
              <div style={{ color: "var(--error-red)", fontSize: 13, marginBottom: 10 }}>
                {sourceError}
              </div>
            )}

            {!activeResponse ? (
              <div
                style={{
                  padding: 14,
                  borderRadius: 12,
                  background: "var(--surface-subtle)",
                  border: "1px solid var(--border-warm)",
                  fontSize: 13,
                  color: "var(--text-muted)",
                }}
              >
                Ask a question in Chat to inspect retrieved source chunks and conflict warnings here.
              </div>
            ) : (
              <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                {activeResponse.retrieved_passages.map((p: RetrievedPassage) => {
                  const badge = freshnessBadgeProps(p.freshness_status);
                  return (
                    <div
                      key={p.chunk_id}
                      style={{
                        padding: 12,
                        borderRadius: 14,
                        border: "1px solid var(--border-warm)",
                        background: "var(--surface-subtle)",
                      }}
                    >
                      <div style={{ display: "flex", justifyContent: "space-between", gap: 8, marginBottom: 6 }}>
                        <strong style={{ fontSize: 13 }}>
                          {p.article_id} · {p.article_title}
                        </strong>
                        <span className="tabular-nums" style={{ fontSize: 12, color: "var(--text-muted)" }}>
                          {p.score.toFixed(2)}
                        </span>
                      </div>
                      <div style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 8, flexWrap: "wrap" }}>
                        <StatusBadge label={badge.label} variant={badge.variant} />
                        {p.last_updated && (
                          <span style={{ fontSize: 12, color: "var(--text-subtle)" }}>
                            Updated {p.last_updated}
                          </span>
                        )}
                      </div>
                      <p style={{ margin: "0 0 8px", fontSize: 13, color: "var(--text-muted)" }}>
                        {p.text}
                      </p>
                      {p.superseded_by && (
                        <div style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12, color: "#a93b2e" }}>
                          <ShieldAlert size={13} aria-hidden="true" />
                          <span>Superseded by {p.superseded_by}</span>
                        </div>
                      )}
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        style={{ marginTop: 8 }}
                        onClick={() => void openSource(p.article_id)}
                      >
                        Open source
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </aside>
        )}
      </div>

      {sourceModal && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="source-modal-title"
        >
          <div className="modal-card">
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 12 }}>
              <div>
                <div style={{ fontSize: 12, fontWeight: 600, color: "var(--brand-purple)" }}>
                  Article {sourceModal.id} · Version {sourceModal.version_number}
                </div>
                <h2 id="source-modal-title" style={{ margin: "4px 0 8px", fontSize: 21 }}>
                  {sourceModal.title}
                </h2>
                <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                  <StatusBadge {...freshnessBadgeProps(sourceModal.freshness_status)} />
                  {sourceModal.source_date && (
                    <span className="badge badge-muted">Last updated: {sourceModal.source_date}</span>
                  )}
                </div>
              </div>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => setSourceModal(null)}
                aria-label="Close source article"
              >
                <X size={18} />
              </button>
            </div>

            {sourceModal.conflict_note && (
              <div className="conflict-notice" style={{ marginTop: 14 }}>
                {sourceModal.conflict_note}
              </div>
            )}

            <pre
              style={{
                marginTop: 16,
                padding: 16,
                borderRadius: 12,
                background: "var(--neutral-paper)",
                border: "1px solid var(--border-warm)",
                whiteSpace: "pre-wrap",
                fontFamily: "inherit",
                fontSize: 14,
                lineHeight: 1.6,
              }}
            >
              {sourceModal.raw_content}
            </pre>
          </div>
        </div>
      )}

      {showApiModal && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="api-mode-title"
        >
          <div className="modal-card" style={{ maxWidth: 460 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12 }}>
              <h2 id="api-mode-title" style={{ margin: 0, fontSize: 19 }}>
                AI Provider &amp; OpenRouter Mode
              </h2>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => setShowApiModal(false)}
                aria-label="Close API mode settings"
              >
                <X size={18} />
              </button>
            </div>
            <p style={{ margin: "0 0 14px", fontSize: 13, color: "var(--text-muted)" }}>
              Any customer can choose between OpenRouter API mode (using the configured OpenRouter key or your own key) and offline Local Grounded mode.
            </p>

            <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
              <div>
                <label htmlFor="user-provider-mode" style={{ display: "block", fontSize: 13, fontWeight: 600, marginBottom: 6 }}>
                  Mode
                </label>
                <select
                  id="user-provider-mode"
                  className="select"
                  value={providerMode}
                  onChange={(e) =>
                    setProviderMode(e.target.value as "auto" | "openai_compat" | "grounded_local")
                  }
                >
                  <option value="auto">Server Default ({health?.llm_provider || "OpenRouter"})</option>
                  <option value="openai_compat">OpenRouter API (openai_compat)</option>
                  <option value="grounded_local">Local Grounded (Zero-Key Offline)</option>
                </select>
              </div>

              {(providerMode === "openai_compat" || providerMode === "auto") && (
                <>
                  <div>
                    <label htmlFor="user-openrouter-key" style={{ display: "block", fontSize: 13, fontWeight: 600, marginBottom: 6 }}>
                      Custom OpenRouter API Key (Optional)
                    </label>
                    <input
                      id="user-openrouter-key"
                      type="password"
                      className="input"
                      placeholder="Leave blank to use server OpenRouter key"
                      value={customApiKey}
                      onChange={(e) => setCustomApiKey(e.target.value)}
                    />
                  </div>
                  <div>
                    <label htmlFor="user-openrouter-model" style={{ display: "block", fontSize: 13, fontWeight: 600, marginBottom: 6 }}>
                      OpenRouter Model
                    </label>
                    <input
                      id="user-openrouter-model"
                      type="text"
                      className="input"
                      value={customModel}
                      onChange={(e) => setCustomModel(e.target.value)}
                    />
                  </div>
                </>
              )}

              <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 6 }}>
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={() => setShowApiModal(false)}
                >
                  Apply Mode
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
