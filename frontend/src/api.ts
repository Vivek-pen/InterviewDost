export const API_URL = import.meta.env.VITE_API_URL || "http://127.0.0.1:8000";

export interface DashboardData {
  ats_count: number;
  average_ats_score: number | null;
  interview_count: number;
  completed_interviews: number;
  average_interview_score: number | null;
}

export interface AtsReport {
  id: string;
  role_title: string;
  filename: string;
  ats_score: number;
  keyword_score: number;
  skill_score: number;
  semantic_score: number;
  experience_score: number | null;
  experience_note: string;
  required_experience_years: number | null;
  resume_experience_years: number | null;
  structure_score: number;
  matched_keywords: string[];
  missing_keywords: string[];
  summary: string;
  industry: string;
  ai_generated: boolean;
}

export interface InterviewTurn {
  speaker: "interviewer" | "candidate";
  content: string;
  created_at?: string;
}

export interface ScoreReport {
  overall_score: number;
  technical_score: number;
  problem_solving_score: number;
  communication_score: number;
  strengths: string[];
  improvements: string[];
  summary: string;
  evaluation_mode?: "ai_rubric" | "local_evidence_checklist";
  score_basis?: string;
  feedback_evidence?: {
    dimension: "technical" | "problem_solving" | "communication";
    quote: string;
    observation: string;
  }[];
}

export interface InterviewData {
  id: string;
  role_title: string;
  status: string;
  started_at: string;
  completed_at?: string | null;
  overall_score?: number | null;
  score_report?: ScoreReport | null;
  turns: InterviewTurn[];
}

export type SavedAtsReport = Pick<
  AtsReport,
  "id" | "role_title" | "filename" | "ats_score" | "keyword_score" |
  "matched_keywords" | "missing_keywords" | "summary"
> & {
  created_at: string;
  semantic_score: number | null;
  experience_score: number | null;
  experience_note: string | null;
  required_experience_years: number | null;
  resume_experience_years: number | null;
  structure_score: number | null;
};

export interface HistoryData {
  ats: SavedAtsReport[];
  interviews: Omit<InterviewData, "turns">[];
}

export async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${API_URL}${path}`, init);
  if (!response.ok) {
    let detail = `Request failed (${response.status})`;
    try {
      const body = await response.json() as { detail?: string };
      if (body.detail) detail = body.detail;
    } catch {
      // Retain the HTTP status when the server does not return JSON.
    }
    throw new Error(detail);
  }
  return response.json() as Promise<T>;
}

export function formData(fields: Record<string, string>, file?: File | null, fileKey = "resume"): FormData {
  const data = new FormData();
  Object.entries(fields).forEach(([key, value]) => data.set(key, value));
  if (file) data.set(fileKey, file);
  return data;
}
