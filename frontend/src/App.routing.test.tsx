// @vitest-environment jsdom
import { act } from "react";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import App from "./App";

const { apiMock } = vi.hoisted(() => ({
  apiMock: vi.fn<(path: string, init?: RequestInit) => Promise<unknown>>(),
}));

vi.mock("./api", () => ({
  api: apiMock,
  formData: vi.fn(),
}));

const directInterview = {
  id: "practice-route-1",
  role_title: "Backend Engineer",
  status: "in_progress",
  started_at: "2026-12-23T00:00:00Z",
  turns: [{ speaker: "interviewer", content: "How would you design a reliable queue?" }],
};

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  localStorage.clear();
  window.history.replaceState(null, "", "/");
  apiMock.mockImplementation(async (path) => {
    if (path === "/api/health") return { status: "ok", ai_configured: true, voice_configured: false, github_token_configured: false };
    if (path.startsWith("/api/dashboard/")) return {
      ats_count: 0, average_ats_score: null, interview_count: 0,
      completed_interviews: 0, average_interview_score: null,
    };
    if (path.startsWith("/api/history/")) return { ats: [], interviews: [] };
    if (path === "/api/interviews/practice-route-1") return directInterview;
    throw new Error(`Unexpected API request: ${path}`);
  });
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  window.history.replaceState(null, "", "/");
});

describe("application routes", () => {
  it("updates the URL for navigation and follows browser history changes", async () => {
    render(<App />);
    expect(screen.queryByText("Local demo")).toBeNull();
    expect(screen.queryByText("API connected")).toBeNull();
    expect(screen.queryByText(/AI READY|AI KEY OPTIONAL/)).toBeNull();

    fireEvent.click(await screen.findByRole("button", { name: "Resume studio" }));
    expect(window.location.pathname).toBe("/resume");
    expect(await screen.findByRole("heading", { name: "Make your experience easy to see." })).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "GitHub insights" }));
    expect(window.location.pathname).toBe("/github");
    expect(await screen.findByRole("heading", { name: "Let your work speak." })).toBeTruthy();

    act(() => window.history.back());
    await waitFor(() => expect(window.location.pathname).toBe("/resume"));
    expect(await screen.findByRole("heading", { name: "Make your experience easy to see." })).toBeTruthy();
  });

  it("opens a practice session from its direct URL", async () => {
    window.history.replaceState(null, "", "/interview/practice-route-1");
    render(<App />);

    expect(await screen.findByText("How would you design a reliable queue?")).toBeTruthy();
    expect(window.location.pathname).toBe("/interview/practice-route-1");
  });
});
