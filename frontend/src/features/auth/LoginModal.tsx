import { Eye, EyeOff, X } from "lucide-react";
import { useState, type FormEvent } from "react";
import { api } from "../../api/client";
import type { UserSession } from "../../types/api";

interface LoginModalProps {
  onClose: () => void;
  onSuccess: (session: UserSession) => void;
}

export function LoginModal({ onClose, onSuccess }: LoginModalProps) {
  const [email, setEmail] = useState("admin@hearthfibre.local");
  const [password, setPassword] = useState("admin-demo-pass");
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!email.trim() || !password.trim()) {
      setError("Please enter both email and password.");
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const session = await api.login(email.trim(), password.trim());
      onSuccess(session);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Sign-in failed.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="login-title">
      <div className="modal-card" style={{ maxWidth: 440 }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 14 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <div className="brand-mark" aria-hidden="true">
              HF
            </div>
            <div>
              <h2 id="login-title" style={{ margin: 0, fontSize: 19 }}>
                Sign in to Workspace
              </h2>
              <p style={{ margin: 0, fontSize: 13, color: "var(--text-muted)" }}>
                Access Knowledge Base, Review Queue, and Evaluations
              </p>
            </div>
          </div>
          <button type="button" className="btn btn-ghost btn-sm" onClick={onClose} aria-label="Close sign in">
            <X size={18} />
          </button>
        </div>

        <form onSubmit={handleSubmit} style={{ display: "flex", flexDirection: "column", gap: 14 }}>
          <div>
            <label htmlFor="login-email" style={{ display: "block", fontSize: 13, fontWeight: 600, marginBottom: 6 }}>
              Email
            </label>
            <input
              id="login-email"
              type="email"
              className="input"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              autoComplete="username"
              required
            />
          </div>

          <div>
            <label htmlFor="login-pass" style={{ display: "block", fontSize: 13, fontWeight: 600, marginBottom: 6 }}>
              Password
            </label>
            <div style={{ position: "relative" }}>
              <input
                id="login-pass"
                type={showPassword ? "text" : "password"}
                className="input"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                autoComplete="current-password"
                style={{ paddingRight: 46 }}
                required
              />
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => setShowPassword((prev) => !prev)}
                aria-label={showPassword ? "Hide password" : "Show password"}
                style={{ position: "absolute", right: 4, top: 4, minHeight: 36 }}
              >
                {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
              </button>
            </div>
          </div>

          {error && (
            <div role="alert" style={{ color: "var(--error-red)", fontSize: 13, fontWeight: 500 }}>
              {error}
            </div>
          )}

          <div
            style={{
              padding: 10,
              borderRadius: 8,
              background: "var(--neutral-paper)",
              border: "1px solid var(--border-warm)",
              fontSize: 12,
              color: "var(--text-muted)",
              display: "flex",
              flexDirection: "column",
              gap: 8,
            }}
          >
            <div>
              Local dev accounts: <code>admin@hearthfibre.local</code> / <code>admin-demo-pass</code> or{" "}
              <code>customer@hearthfibre.local</code> / <code>customer-demo-pass</code>
            </div>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => {
                  setEmail("admin@hearthfibre.local");
                  setPassword("admin-demo-pass");
                  setError(null);
                }}
              >
                Fill Admin Demo
              </button>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => {
                  setEmail("customer@hearthfibre.local");
                  setPassword("customer-demo-pass");
                  setError(null);
                }}
              >
                Fill Customer Demo
              </button>
            </div>
          </div>

          <div style={{ display: "flex", gap: 10, justifyContent: "flex-end" }}>
            <button type="button" className="btn btn-secondary" onClick={onClose}>
              Cancel
            </button>
            <button type="submit" className="btn btn-primary" disabled={loading}>
              {loading ? "Signing in..." : "Sign in"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
