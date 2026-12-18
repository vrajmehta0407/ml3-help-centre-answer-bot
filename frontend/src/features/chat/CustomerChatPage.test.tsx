import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { CustomerChatPage } from "./CustomerChatPage";

describe("CustomerChatPage", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it("navigates welcome -> home -> chat and handles citations, abstention, and errors", async () => {
    const fetchMock = vi.spyOn(globalThis, "fetch");

    render(<CustomerChatPage />);

    // 1. Welcome screen matches Smart Assistant entry
    expect(screen.getByText(/Hello!/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Get started/i }));

    // 2. Home hub screen
    expect(screen.getByText(/How may I help you today\?/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Ask now/i }));

    // 3. Chat screen: supported answer with citation
    fetchMock.mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          conversation_id: "conv-1",
          message_id: "msg-1",
          answerable: true,
          answer: "The Plus plan (300 Mbps) costs Rs 899 per month before 18% GST.",
          citations: [
            {
              article_id: "A01",
              article_title: "Broadband plans and prices",
              chunk_id: "A01_v1_c0",
              excerpt: "Plus: 300 Mbps, Rs 899 per month",
              last_updated: "2026-06-02",
              freshness_status: "current",
            },
          ],
          retrieved_passages: [],
          confidence: 0.9,
          review_required: false,
          abstention_reason: null,
          conflict_detected: false,
          stale_detected: false,
          request_id: "req-1",
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      )
    );

    const input = screen.getByPlaceholderText("Message");
    fireEvent.change(input, { target: { value: "How much is the 300 Mbps plan?" } });
    fireEvent.click(screen.getByRole("button", { name: /^Send$/i }));

    await waitFor(() => {
      expect(screen.getByText(/Rs 899 per month/i)).toBeInTheDocument();
    });
    expect(screen.getByText(/A01: Broadband plans and prices/i)).toBeInTheDocument();

    // 4. Abstention state
    fetchMock.mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          conversation_id: "conv-1",
          message_id: "msg-2",
          answerable: false,
          answer: "I couldn't confirm that from the help-centre articles.",
          citations: [],
          retrieved_passages: [],
          confidence: 0.0,
          review_required: true,
          abstention_reason: "not_covered_in_articles",
          conflict_detected: false,
          stale_detected: false,
          request_id: "req-2",
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      )
    );

    fireEvent.change(input, { target: { value: "Do you support IPv6?" } });
    fireEvent.click(screen.getByRole("button", { name: /^Send$/i }));

    await waitFor(() => {
      expect(screen.getByRole("button", { name: /Send for human review/i })).toBeInTheDocument();
    });

    // 5. Error state
    fetchMock.mockResolvedValueOnce(
      new Response(JSON.stringify({ detail: "Service unavailable" }), {
        status: 503,
        headers: { "Content-Type": "application/json" },
      })
    );

    fireEvent.change(input, { target: { value: "Test error" } });
    fireEvent.click(screen.getByRole("button", { name: /^Send$/i }));

    await waitFor(() => {
      expect(screen.getByRole("alert")).toHaveTextContent(/Service unavailable/i);
    });

    // 6. New Chat resets thread cleanly
    fireEvent.click(screen.getByRole("button", { name: /Start new chat/i }));
    expect(screen.getByText(/Ask Hearth Fibre Assistant/i)).toBeInTheDocument();
  });
});
