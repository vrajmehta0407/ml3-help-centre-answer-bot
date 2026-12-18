import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import App from "./App";

describe("App admin login flow", () => {
  beforeEach(() => {
    if (typeof localStorage?.clear === "function") {
      localStorage.clear();
    }
    vi.restoreAllMocks();
  });

  it("allows signing in as admin and opens Operational Overview", async () => {
    const fetchMock = vi.spyOn(globalThis, "fetch");
    fetchMock.mockImplementation(async (input) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url.endsWith("/health")) {
        return new Response(
          JSON.stringify({
            status: "ok",
            database: "connected",
            indexed_articles: 40,
            indexed_chunks: 40,
            index_version: "idx-test",
            llm_provider: "openai_compat",
            model_id: "openai_compat:openai/gpt-4o-mini",
            provider_reachable: true,
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      }
      if (url.endsWith("/questions")) {
        return new Response(JSON.stringify([]), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }
      if (url.endsWith("/auth/login")) {
        return new Response(
          JSON.stringify({
            access_token: "tok-admin",
            token_type: "bearer",
            role: "admin",
            email: "admin@hearthfibre.local",
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      }
      if (url.includes("/admin/reviews")) {
        return new Response(JSON.stringify([]), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }
      if (url.endsWith("/admin/analytics")) {
        return new Response(
          JSON.stringify({
            indexed_articles: 40,
            stale_or_superseded_articles: 3,
            total_questions_evaluated: 60,
            evaluated_answered_count: 50,
            evaluated_abstained_count: 10,
            answer_coverage_pct: 83.33,
            questions_needing_review: 0,
            total_chat_turns: 0,
            chat_answered_count: 0,
            chat_abstained_count: 0,
            helpful_feedback_count: 0,
            not_helpful_feedback_count: 0,
            avg_latency_ms: 0,
            review_reason_breakdown: {},
            recent_activity: [],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      }
      return new Response(JSON.stringify({}), { status: 200 });
    });

    render(<App />);

    fireEvent.click(screen.getByRole("button", { name: /Staff Sign in/i }));
    const passInput = screen.getByLabelText("Password");
    fireEvent.change(passInput, { target: { value: "admin-demo-pass" } });
    fireEvent.click(screen.getByRole("button", { name: /^Sign in$/i }));

    await waitFor(() => {
      expect(screen.getByText(/Operational Overview/i)).toBeInTheDocument();
    });
  });
});
