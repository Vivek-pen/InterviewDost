// @vitest-environment jsdom
import { fireEvent, render, screen, waitFor, cleanup } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import App from "./App";

const { apiMock } = vi.hoisted(() => ({
  apiMock: vi.fn<(path: string, init?: RequestInit) => Promise<unknown>>(),
}));

vi.mock("./api", () => ({
  api: apiMock,
  formData: vi.fn(),
}));

const interviewId = "practice-1";
const scoreReport = {
  overall_score: 82,
  technical_score: 86,
  problem_solving_score: 79,
  communication_score: 81,
  strengths: ["Explained the retry strategy clearly."],
  improvements: ["Compare the latency trade-offs."],
  summary: "A clear, practical answer with useful implementation detail.",
  score_basis: "role-based practice rubric with transcript-linked evidence; not a hiring prediction",
  feedback_evidence: [{
    dimension: "technical" as const,
    quote: "I use a queue with exponential backoff",
    observation: "The answer names a concrete reliability strategy.",
  }],
};
const savedHistory = {
  ats: [{
    id: "resume-1",
    created_at: "2026-12-21T10:00:00Z",
    role_title: "Backend Engineer",
    filename: "resume.pdf",
    ats_score: 74,
    keyword_score: 68,
    semantic_score: 81,
    experience_score: null,
    experience_note: "No explicit experience requirement was found.",
    required_experience_years: null,
    resume_experience_years: 2,
    structure_score: 80,
    matched_keywords: ["PostgreSQL", "Python"],
    missing_keywords: ["AWS"],
    summary: "**Strengths:** Improved PostgreSQL query indexing.\n\n**Next step:** Add load-test evidence.",
  }],
  interviews: [{
    id: interviewId,
    role_title: "Data Engineer",
    started_at: "2026-12-20T09:00:00Z",
    completed_at: "2026-12-20T09:15:00Z",
    status: "completed",
    overall_score: 82,
    score_report: scoreReport,
  }],
};
const savedInterview = {
  ...savedHistory.interviews[0],
  turns: [
    { speaker: "interviewer" as const, content: "How do you handle a failed job?" },
    { speaker: "candidate" as const, content: "I use a queue with exponential backoff." },
  ],
};

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  localStorage.clear();
  window.history.replaceState(null, "", "/");
  apiMock.mockImplementation(async (path) => {
    if (path === "/api/health") return { status: "ok", ai_configured: true, voice_configured: true, github_token_configured: false };
    if (path.startsWith("/api/dashboard/")) return {
      ats_count: 1, average_ats_score: 74, interview_count: 1,
      completed_interviews: 1, average_interview_score: 82,
    };
    if (path.startsWith("/api/history/")) return savedHistory;
    if (path === `/api/interviews/${interviewId}`) return savedInterview;
    throw new Error(`Unexpected API request: ${path}`);
  });
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("history details", () => {
  it("opens saved resume feedback and a practice transcript from their history cards", async () => {
    render(<App />);
    fireEvent.click(await screen.findByRole("button", { name: "My history" }));
    await screen.findByText(/Look how far/);

    const resumeCard = screen.getByRole("button", { name: "Open resume check for Backend Engineer" });
    expect(resumeCard.textContent).not.toContain("*");
    fireEvent.click(resumeCard);
    await screen.findByRole("heading", { name: "Resume feedback" });
    expect(screen.getByText("Semantic match · BERT")).toBeTruthy();
    expect(screen.getByText("81%")).toBeTruthy();
    expect(screen.getByText("Strengths:")).toBeTruthy();
    expect(screen.getByText("Improved PostgreSQL query indexing.")).toBeTruthy();
    expect(screen.getByText("AWS")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: /Back to history/ }));
    fireEvent.click(screen.getByRole("button", { name: /Practice sessions/ }));
    fireEvent.click(screen.getByRole("button", { name: "Open practice session for Data Engineer" }));

    await screen.findByRole("heading", { name: "Practice transcript" });
    expect(await screen.findAllByText(/I use a queue with exponential backoff/)).toHaveLength(2);
    expect(screen.getByText("A clear, practical answer with useful implementation detail.")).toBeTruthy();
    expect(screen.getByText("I use a queue with exponential backoff.")).toBeTruthy();
    await waitFor(() => expect(apiMock).toHaveBeenCalledWith(`/api/interviews/${interviewId}`));
  });
});
