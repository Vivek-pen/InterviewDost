import { useEffect, useMemo, useState, type CSSProperties, type FormEvent } from "react";
import {
  Activity, ArrowDownToLine, ArrowLeft, ArrowRight, BarChart3, CheckCircle2,
  ChevronDown, ChevronRight, CircleHelp, FileCheck2, FileText, Github, History, Home, LayoutDashboard,
  LoaderCircle, Menu, Mic2, Moon, Search, ShieldCheck, Sparkles, Sun, Upload, X,
} from "lucide-react";
import { api, formData, type AtsReport, type DashboardData, type HistoryData, type InterviewData } from "./api";
import { FormattedText } from "./components/FormattedText";
import { InterviewRoom } from "./components/InterviewRoom";

type Page = "home" | "resume" | "github" | "interview" | "history";
type AppRoute = { page: Page; interviewId: string };
type Health = { status: string; ai_configured: boolean; voice_configured: boolean; github_token_configured: boolean };
type GitHubData = {
  profile: {
    username: string; name: string | null; bio: string | null; avatar_url: string | null; location: string | null;
    html_url: string; public_repos: number; followers: number; following: number; stargazers_total: number;
    fork_total: number; language_counts: Record<string, number>;
    repos: { name: string; description: string | null; language: string | null; stars: number; forks: number; updated_at: string; html_url: string }[];
  };
  insights: string; ai_generated: boolean;
};
type BulkResumeResult = {
  candidate_id?: string;
  filename: string;
  semantic_score?: number;
  rank?: number;
  error?: string;
};

const navigation: { id: Page; label: string; icon: typeof Home; group: string }[] = [
  { id: "home", label: "Overview", icon: Home, group: "WORKSPACE" },
  { id: "resume", label: "Resume studio", icon: FileText, group: "WORKSPACE" },
  { id: "github", label: "GitHub insights", icon: Github, group: "WORKSPACE" },
  { id: "interview", label: "Voice interview", icon: Mic2, group: "PRACTICE" },
  { id: "history", label: "My history", icon: History, group: "PRACTICE" },
];

function routeFromPath(pathname: string): AppRoute | null {
  const path = pathname.replace(/\/+$/, "") || "/";
  if (path === "/") return { page: "home", interviewId: "" };

  const segments = path.split("/").filter(Boolean);
  if (segments.length === 2 && segments[0] === "interview") {
    try {
      return { page: "interview", interviewId: decodeURIComponent(segments[1]) };
    } catch {
      return null;
    }
  }
  if (segments.length !== 1) return null;
  const page = segments[0] as Page;
  return navigation.some((item) => item.id === page)
    ? { page, interviewId: "" }
    : null;
}

function initialRoute(): AppRoute {
  const route = routeFromPath(window.location.pathname);
  if (route) return route;
  window.history.replaceState(null, "", "/");
  return { page: "home", interviewId: "" };
}

function getUserName() {
  return localStorage.getItem("interviewdost-demo-name") || "Demo User";
}

function userId(name: string) {
  return `demo:${name.trim().toLowerCase().replace(/[^a-z0-9_-]+/g, "-") || "default"}`;
}

function ErrorMessage({ children }: { children: string }) {
  return <div className="alert alert-error"><CircleHelp size={17} />{children}</div>;
}

function ScoreRing({ score, label }: { score: number | null; label: string }) {
  const value = score ?? 0;
  return <div className="score-ring" style={{ "--score": `${value}%` } as CSSProperties}>
    <div><b>{score === null ? "—" : Math.round(score)}</b><span>{label}</span></div>
  </div>;
}

function Dashboard({ summary, history, onNavigate, name }: {
  summary: DashboardData | null; history: HistoryData | null; onNavigate: (page: Page) => void; name: string;
}) {
  const completed = history?.interviews.filter((item) => item.status === "completed") ?? [];
  const recentAts = history?.ats.slice(0, 4) ?? [];
  const activity = useMemo(() => completed.slice(0, 7).reverse(), [completed]);
  return <div className="page-shell">
    <section className="dashboard-heading">
      <div className="dashboard-title"><p className="eyebrow">YOUR CAREER STUDIO</p><h1><span>InterviewDost</span><br />Dashboard</h1>
        <p>Welcome back, {name.split(" ")[0]}. Here’s your progress and what to work on next.</p></div>
      <div className="dashboard-heading-actions">
        <button className="button button-primary btn btn-primary" onClick={() => onNavigate("interview")}><Mic2 size={16} /> Start an interview <ArrowRight size={15} /></button>
      </div>
    </section>
    <div className="section-title"><div><p className="eyebrow">YOUR PROGRESS</p><h2>Performance at a glance</h2></div><span className="fresh-label"><span /> ALL-TIME SNAPSHOT</span></div>
    <div className="metric-grid">
      <article className="metric-card card"><div className="metric-icon mint"><FileCheck2 size={18} /></div><p>RESUME CHECKS</p><b>{summary?.ats_count ?? "—"}</b><span>Resume analyses saved</span></article>
      <article className="metric-card card"><div className="metric-icon peach"><Activity size={18} /></div><p>INTERVIEWS</p><b>{summary?.interview_count ?? "—"}</b><span>{summary?.completed_interviews ?? 0} completed sessions</span></article>
      <article className="metric-card card"><div className="metric-icon lavender"><BarChart3 size={18} /></div><p>AVG. RESUME MATCH</p><b>{summary?.average_ats_score === null || summary?.average_ats_score === undefined ? "—" : `${summary.average_ats_score}`}<small>{summary?.average_ats_score == null ? "" : "/100"}</small></b><span>Based on your saved checks</span></article>
      <article className="metric-card card"><div className="metric-icon yellow"><Sparkles size={18} /></div><p>AVG. INTERVIEW SCORE</p><b>{summary?.average_interview_score === null || summary?.average_interview_score === undefined ? "—" : `${summary.average_interview_score}`}<small>{summary?.average_interview_score == null ? "" : "/100"}</small></b><span>Keep practicing to improve</span></article>
    </div>
    <div className="dashboard-lower">
      <section className="panel card progress-panel"><div className="panel-heading"><div><p className="eyebrow">PRACTICE MAKES PROGRESS</p><h3>Interview scores</h3></div><span className="quiet-tag badge badge-outline">{completed.length} SESSIONS</span></div>
        {activity.length ? <div className="bar-chart">{activity.map((item, index) => <div className="bar-column" key={item.id}>
          <div className="bar-track"><div className="bar-fill" style={{ height: `${Math.max(8, item.overall_score ?? 0)}%`, animationDelay: `${index * 70}ms` }} /></div>
          <span>{new Date(item.started_at).toLocaleDateString(undefined, { month: "short", day: "numeric" })}</span>
        </div>)}</div> : <div className="chart-empty"><div className="chart-placeholder"><span /><span /><span /><span /><span /></div><p>Your interview score trend will show up here.</p><button className="text-button" onClick={() => onNavigate("interview")}>Try your first practice <ArrowRight size={14} /></button></div>}
      </section>
      <div className="dashboard-side-stack">
        <section className="panel card recent-panel"><div className="panel-heading"><div><p className="eyebrow">RECENT ACTIVITY</p><h3>Latest resume checks</h3></div><button className="icon-link btn btn-ghost btn-square btn-sm" onClick={() => onNavigate("history")} aria-label="View history"><ChevronRight size={18} /></button></div>
          {recentAts.length ? recentAts.map((item) => <div className="recent-item" key={item.id}><div className="recent-icon"><FileText size={17} /></div><div className="recent-info"><b>{item.role_title}</b><span>{item.filename} · {new Date(item.created_at).toLocaleDateString()}</span></div><strong>{item.ats_score}<small>/100</small></strong></div>)
            : <div className="empty-card"><FileCheck2 size={24} /><p>No resume checks yet</p><button className="text-button" onClick={() => onNavigate("resume")}>Check a resume <ArrowRight size={14} /></button></div>}
        </section>
        <section className="panel card dashboard-tools"><div className="panel-heading"><div><p className="eyebrow">KEEP YOUR MOMENTUM</p><h3>Explore your tools</h3></div></div>
          <div className="quick-actions"><button onClick={() => onNavigate("resume")}><span className="quick-icon mint"><FileText size={19} /></span><span><b>Check a resume</b><small>See how it matches a role</small></span><ArrowRight size={16} /></button>
            <button onClick={() => onNavigate("github")}><span className="quick-icon yellow"><Github size={19} /></span><span><b>Explore a GitHub profile</b><small>Find portfolio strengths</small></span><ArrowRight size={16} /></button></div>
        </section>
      </div>
    </div>
  </div>;
}

function ResumeStudio({ uid, onSaved }: { uid: string; onSaved: () => void }) {
  const [role, setRole] = useState("");
  const [jd, setJd] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [report, setReport] = useState<AtsReport | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [bulkFiles, setBulkFiles] = useState<File[]>([]);
  const [bulkResults, setBulkResults] = useState<BulkResumeResult[]>([]);

  async function analyze(event: FormEvent) {
    event.preventDefault();
    if (!file || !jd.trim()) { setError("Choose a PDF resume and add the job description."); return; }
    setBusy(true); setError(""); setReport(null);
    try {
      const result = await api<AtsReport>("/api/ats/analyze", { method: "POST", body: formData({ user_id: uid, role_title: role || "Untitled role", job_description: jd }, file) });
      setReport(result); onSaved();
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Resume analysis failed."); }
    finally { setBusy(false); }
  }

  async function compareBulk() {
    if (!bulkFiles.length || !jd.trim()) { setError("Choose PDFs and add a job description before comparing."); return; }
    setBusy(true); setError("");
    try {
      const data = new FormData(); data.set("job_description", jd);
      bulkFiles.forEach((item) => data.append("files", item));
      const result = await api<{ results: BulkResumeResult[] }>("/api/ats/bulk", { method: "POST", body: data });
      setBulkResults(result.results);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Bulk comparison failed."); }
    finally { setBusy(false); }
  }

  return <div className="page-shell">
    <div className="page-heading"><div><p className="eyebrow">RESUME STUDIO</p><h1>Make your experience easy to see.</h1><p>A practical match check, clear gaps, and advice grounded in the role you want.</p></div><span className="heading-stamp"><FileCheck2 size={21} /> ATS CHECK</span></div>
    <div className="studio-grid">
      <form className="panel card form-panel" onSubmit={(event) => void analyze(event)}>
        <div className="panel-heading"><div><p className="eyebrow">01 / ADD YOUR DETAILS</p><h3>Resume match check</h3></div><span className="step-badge">01</span></div>
        <label className="field-label">ROLE TITLE <span>OPTIONAL</span><input className="input" value={role} onChange={(e) => setRole(e.target.value)} placeholder="e.g. Product designer" /></label>
        <label className="field-label">JOB DESCRIPTION<textarea className="textarea" value={jd} onChange={(e) => setJd(e.target.value)} rows={7} placeholder="Paste the role requirements here…" /></label>
        <label className="upload-zone"><input type="file" accept=".pdf,application/pdf" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
          <span className="upload-symbol"><Upload size={19} /></span><b>{file?.name ?? "Drop your resume here"}</b><small>PDF only · maximum 8 MB</small></label>
        <button className="button button-dark button-wide btn btn-primary" disabled={busy}>{busy ? <><LoaderCircle className="spin" size={16} /> Reviewing your resume…</> : <><Sparkles size={16} /> Check my resume <ArrowRight size={15} /></>}</button>
      </form>
      <div className="studio-aside"><div className="aside-note card"><p className="eyebrow">A THOUGHTFUL FIRST PASS</p><h3>Good work deserves to be found.</h3><p>We look for relevant language and familiar resume sections. Use the result as a guide—not a hiring prediction.</p>
          <div className="check-list"><span><CheckCircle2 size={16} /> Local Sentence-BERT fit</span><span><CheckCircle2 size={16} /> Skill and experience evidence</span><span><CheckCircle2 size={16} /> Resume structure</span></div>
          <div className="aside-foot"><ShieldCheck size={15} /> Sentence-BERT scoring runs locally. If AI suggestions are enabled, resume text and the job description are sent to the configured OpenRouter provider.</div></div>
        <div className="aside-tip"><div className="tip-icon"><Sparkles size={17} /></div><div><p className="eyebrow">SMALL TIP</p><p>Show the result of your work—not only the responsibilities you had.</p></div></div>
      </div>
    </div>
    {error && <ErrorMessage>{error}</ErrorMessage>}
    {report && <section className="panel card report-panel"><div className="report-head"><div><p className="eyebrow">YOUR RESUME REVIEW</p><h2>{report.role_title} <span>· {report.filename}</span></h2></div><ScoreRing score={report.ats_score} label="MATCH" /></div>
      <div className="report-metrics">
        <div><span>Skill / keyword match</span><b>{report.skill_score}%</b></div>
        <div><span>Semantic match · BERT</span><b>{report.semantic_score}%</b></div>
        <div><span>Experience fit</span><b>{report.experience_score === null ? "Not scored" : `${report.experience_score}%`}</b></div>
        <div><span>Resume structure</span><b>{report.structure_score}%</b></div>
        <div><span>Industry signal</span><b>{report.industry}</b></div>
      </div>
      <p className="experience-note">{report.experience_note}</p>
      <div className="keyword-columns"><div><h3><span className="keyword-dot matched" /> Already showing up</h3><div className="keyword-list">{report.matched_keywords.map((item) => <span className="keyword keyword-match" key={item}>{item}</span>)}</div></div>
        <div><h3><span className="keyword-dot missing" /> Could be more visible</h3><div className="keyword-list">{report.missing_keywords.map((item) => <span className="keyword keyword-missing" key={item}>{item}</span>)}</div></div></div>
      <div className="report-summary"><Sparkles size={17} /><div><b>Thoughtful next steps</b><FormattedText content={report.summary} /></div></div>
      {report.ai_generated && <span className="quiet-tag badge badge-outline">AI-ASSISTED REVIEW</span>}
    </section>}
    <section className="panel card bulk-panel"><div className="panel-heading"><div><p className="eyebrow">COMPARE A SHORTLIST</p><h3>Bulk resume compare</h3><p>Compare up to 20 PDF resumes against the job description above.</p></div><span className="step-badge"><ArrowDownToLine size={17} /></span></div>
      <p className="bulk-explainer">Sentence-BERT compares resume and job-description meaning locally on this machine. Resume text is not sent to an external AI provider for bulk ranking. The model is downloaded and cached on first use; ranking is semantic relevance, not a hiring prediction.</p>
      <div className="bulk-row"><label className="upload-button"><Upload size={16} /> Choose resumes<input type="file" accept=".pdf,application/pdf" multiple onChange={(e) => { setBulkFiles(Array.from(e.target.files ?? [])); setBulkResults([]); }} /></label><span>{bulkFiles.length ? `${bulkFiles.length} file(s) selected` : "No files selected"}</span><button className="button button-outline btn btn-outline" disabled={busy} onClick={() => void compareBulk()}>{busy ? "Comparing by meaning…" : "Compare resumes"}</button></div>
      {bulkResults.map((item) => item.error
        ? <div className="bulk-result bulk-result-error" key={item.filename}><FileText size={15} /><b>{item.filename}</b><span>{item.error}</span></div>
        : <article className="bulk-result bulk-result-card" key={item.candidate_id || item.filename}>
          <div className="bulk-result-head"><span className="bulk-rank">#{item.rank}</span><b>{item.filename}</b><span className="bulk-fit-score">Semantic match <strong>{item.semantic_score}/100</strong></span></div>
        </article>)}
    </section>
  </div>;
}

function GitHubStudio({ uid }: { uid: string }) {
  const [username, setUsername] = useState("");
  const [jd, setJd] = useState("");
  const [resumeText, setResumeText] = useState("");
  const [data, setData] = useState<GitHubData | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function analyze(event: FormEvent) {
    event.preventDefault(); setBusy(true); setError(""); setData(null);
    try { setData(await api<GitHubData>("/api/github/analyze", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ username, user_id: uid, resume_text: resumeText, job_description: jd }) })); }
    catch (cause) { setError(cause instanceof Error ? cause.message : "GitHub analysis failed."); }
    finally { setBusy(false); }
  }
  const profile = data?.profile;
  return <div className="page-shell"><div className="page-heading"><div><p className="eyebrow">PORTFOLIO REVIEW</p><h1>Let your work speak.</h1><p>Explore a public GitHub profile and connect projects to the next role.</p></div><span className="heading-stamp"><Github size={21} /> GITHUB</span></div>
    {error && <ErrorMessage>{error}</ErrorMessage>}
    {profile && data && <section className="github-results">
      <div className="panel card profile-card">
        <div className="profile-heading">{profile.avatar_url && <img src={profile.avatar_url} alt="" />}<div><p className="eyebrow">PROFILE SNAPSHOT</p><h2>{profile.name || profile.username}</h2><a href={profile.html_url} target="_blank" rel="noreferrer">@{profile.username} <ArrowRight size={13} /></a>{profile.bio && <p>{profile.bio}</p>}</div></div>
        <div className="profile-stats"><div><b>{profile.public_repos}</b><span>Repositories</span></div><div><b>{profile.followers}</b><span>Followers</span></div><div><b>{profile.stargazers_total}</b><span>Stars earned</span></div><div><b>{profile.fork_total}</b><span>Forks</span></div></div>
        <div className="language-row"><b>Languages</b>{Object.entries(profile.language_counts).slice(0, 8).map(([lang, count]) => <span key={lang}>{lang} <small>{count}</small></span>)}</div>
      </div>
      <section className="panel card insight-panel">
        <div className="insight-heading"><div className="insight-mark"><Sparkles size={18} /></div><div><p className="eyebrow">PORTFOLIO NOTES</p><h3>What stands out</h3></div>{!data.ai_generated && <span className="quiet-tag badge badge-outline">GENERAL REVIEW</span>}</div>
        <FormattedText content={data.insights} className="insight-content formatted-text" />
      </section>
      <section className="github-projects">
        <div className="projects-heading"><div><p className="eyebrow">PUBLIC REPOSITORIES</p><h3>Selected projects</h3></div><span>Showing {Math.min(profile.repos.length, 6)} of {profile.repos.length}</span></div>
        {profile.repos.length
          ? <div className="repo-grid">{profile.repos.slice(0, 6).map((repo) => <a className="panel card repo-card" href={repo.html_url} target="_blank" rel="noreferrer" key={repo.name}><div><Github size={17} /><span>↗</span></div><h3>{repo.name}</h3><p>{repo.description || "No description yet."}</p><footer><span>{repo.language || "Other"}</span><span>★ {repo.stars}</span><span>⑂ {repo.forks}</span></footer></a>)}</div>
          : <div className="panel card projects-empty">No public repositories were found for this profile.</div>}
      </section>
    </section>}
    <div className="studio-grid github-grid"><form className="panel card form-panel" onSubmit={(event) => void analyze(event)}><div className="panel-heading"><div><p className="eyebrow">PUBLIC PROFILE</p><h3>What have you been building?</h3></div><span className="step-badge">GH</span></div>
      <label className="field-label">GITHUB USERNAME<input className="input" value={username} onChange={(e) => setUsername(e.target.value)} required placeholder="e.g. octocat" /></label>
      <label className="field-label">TARGET JOB DESCRIPTION <span>OPTIONAL</span><textarea className="textarea" rows={4} value={jd} onChange={(e) => setJd(e.target.value)} placeholder="Add a role to make this review more specific…" /></label>
      <label className="field-label">RESUME TEXT <span>OPTIONAL</span><textarea className="textarea" rows={4} value={resumeText} onChange={(e) => setResumeText(e.target.value)} placeholder="Paste a resume summary to compare with the projects…" /></label>
      <button className="button button-dark button-wide btn btn-primary" disabled={busy}>{busy ? <><LoaderCircle className="spin" size={16} /> Exploring profile…</> : <><Search size={16} /> Explore profile <ArrowRight size={15} /></>}</button>
      <p className="form-footnote">Only public profile and repository metadata is read. A GitHub token is optional.</p></form>
      <div className="studio-aside"><div className="aside-note github-note card"><Github size={35} /><p className="eyebrow">BEYOND THE README</p><h3>A portfolio is more than a pinboard.</h3><p>Review projects, languages, and public activity for details worth bringing into an interview.</p><div className="aside-foot"><ShieldCheck size={15} /> Read-only public profile lookup.</div></div></div></div>
  </div>;
}

type HistorySelection =
  | { kind: "resume"; item: HistoryData["ats"][number] }
  | { kind: "interview"; item: HistoryData["interviews"][number]; detail?: InterviewData };

function HistoryPage({ history, busy, onClear, onRefresh }: { history: HistoryData | null; busy: boolean; onClear: () => void; onRefresh: () => void }) {
  const [tab, setTab] = useState<"ats" | "interviews">("ats");
  const [selection, setSelection] = useState<HistorySelection | null>(null);
  const [detailBusy, setDetailBusy] = useState(false);
  const [detailError, setDetailError] = useState("");

  async function openInterview(item: HistoryData["interviews"][number]) {
    setSelection({ kind: "interview", item });
    setDetailBusy(true);
    setDetailError("");
    try {
      const detail = await api<InterviewData>(`/api/interviews/${encodeURIComponent(item.id)}`);
      setSelection((current) => current?.kind === "interview" && current.item.id === item.id
        ? { ...current, detail }
        : current);
    } catch (cause) {
      setDetailError(cause instanceof Error ? cause.message : "Could not load this practice session.");
    } finally {
      setDetailBusy(false);
    }
  }

  function closeDetails() {
    setSelection(null);
    setDetailError("");
    setDetailBusy(false);
  }

  if (selection?.kind === "resume") {
    const item = selection.item;
    return <div className="page-shell">
      <div className="history-detail-toolbar">
        <button className="history-back-button" onClick={closeDetails}><ArrowLeft size={16} /> Back to history</button>
        <span>Saved {new Date(item.created_at).toLocaleString()}</span>
      </div>
      <section className="panel card history-detail-hero">
        <div><p className="eyebrow">SAVED RESUME CHECK</p><h1>{item.role_title}</h1><p>{item.filename}</p></div>
        <ScoreRing score={item.ats_score} label="MATCH" />
      </section>
      <div className="history-detail-metrics">
        <article><span>Skill / keyword match</span><b>{item.keyword_score}%</b></article>
        <article><span>Semantic match · BERT</span><b>{item.semantic_score === null ? "—" : `${item.semantic_score}%`}</b></article>
        <article><span>Experience fit</span><b>{item.experience_score === null ? "Not scored" : `${item.experience_score}%`}</b></article>
        <article><span>Resume structure</span><b>{item.structure_score === null ? "—" : `${item.structure_score}%`}</b></article>
        <article><span>Keywords matched</span><b>{item.matched_keywords.length}</b></article>
        <article><span>Could be more visible</span><b>{item.missing_keywords.length}</b></article>
      </div>
      {item.experience_note && <p className="experience-note">{item.experience_note}</p>}
      <section className="panel card history-detail-section">
        <p className="eyebrow">INSIGHTS</p><h2>Resume feedback</h2>
        {item.summary ? <FormattedText content={item.summary} className="history-insight-text formatted-text" /> : <p>No saved feedback is available for this check.</p>}
      </section>
      <div className="keyword-columns history-detail-keywords">
        <section className="panel card">
          <h3><span className="keyword-dot matched" /> Already showing up</h3>
          <div className="keyword-list">{item.matched_keywords.length
            ? item.matched_keywords.map((keyword) => <span className="keyword keyword-match" key={keyword}>{keyword}</span>)
            : <span className="keyword-empty">No matched keywords were saved.</span>}</div>
        </section>
        <section className="panel card">
          <h3><span className="keyword-dot missing" /> Could be more visible</h3>
          <div className="keyword-list">{item.missing_keywords.length
            ? item.missing_keywords.map((keyword) => <span className="keyword keyword-missing" key={keyword}>{keyword}</span>)
            : <span className="keyword-empty">No missing keywords were saved.</span>}</div>
        </section>
      </div>
    </div>;
  }

  if (selection?.kind === "interview") {
    const item = selection.detail;
    return <div className="page-shell">
      <div className="history-detail-toolbar">
        <button className="history-back-button" onClick={closeDetails}><ArrowLeft size={16} /> Back to history</button>
        <span>{new Date(selection.item.started_at).toLocaleString()} · {selection.item.status.replace("_", " ")}</span>
      </div>
      {detailBusy
        ? <div className="empty-state"><LoaderCircle className="spin" />Loading your practice session…</div>
        : detailError
          ? <ErrorMessage>{detailError}</ErrorMessage>
          : item && <>
            <section className="panel card history-detail-hero">
              <div><p className="eyebrow">SAVED PRACTICE SESSION</p><h1>{item.role_title}</h1>
                <p>{item.status === "completed" ? "Completed interview" : "Interview in progress"}</p></div>
              <ScoreRing score={item.overall_score ?? null} label="SCORE" />
            </section>
            {item.score_report
              ? <section className="panel card history-detail-section">
                <p className="eyebrow">INTERVIEW SCORECARD</p><h2>Feedback to revisit</h2>
                <FormattedText content={item.score_report.summary} className="history-insight-text formatted-text" />
                {item.score_report.score_basis && <p className="muted">{item.score_report.score_basis}</p>}
                <div className="score-details history-score-details">{[
                  ["Overall", item.score_report.overall_score],
                  ["Technical", item.score_report.technical_score],
                  ["Problem solving", item.score_report.problem_solving_score],
                  ["Communication", item.score_report.communication_score],
                ].map(([label, score]) => <div key={String(label)}><span>{label}</span><b>{score}/100</b></div>)}</div>
                <div className="history-feedback-grid">
                  <div><h3>Strengths</h3>{item.score_report.strengths.map((entry, index) => <FormattedText content={entry} className="history-insight-text formatted-text" key={`strength-${index}`} />)}</div>
                  <div><h3>Next to improve</h3>{item.score_report.improvements.map((entry, index) => <FormattedText content={entry} className="history-insight-text formatted-text" key={`improvement-${index}`} />)}</div>
                </div>
                {!!item.score_report.feedback_evidence?.length && <div className="history-feedback-evidence">
                  <h3>Evidence from your answers</h3>
                  {item.score_report.feedback_evidence.map((entry, index) => <blockquote key={`${entry.dimension}-${index}`}>
                    <b>{entry.dimension.replace("_", " ")}</b><p>“{entry.quote}”</p><span>{entry.observation}</span>
                  </blockquote>)}
                </div>}
              </section>
              : <div className="panel card history-detail-section"><p>This session has no completed scorecard yet. Its conversation is available below.</p></div>}
            <section className="panel card history-detail-section">
              <div className="history-transcript-heading"><div><p className="eyebrow">YOUR CONVERSATION</p><h2>Practice transcript</h2></div><span>{item.turns.length} turns</span></div>
              {item.turns.length
                ? <div className="history-transcript">{item.turns.map((turn, index) => <article className={`chat-turn ${turn.speaker === "candidate" ? "candidate" : "interviewer"}`} key={`${index}-${turn.speaker}`}>
                  <span className="turn-avatar">{turn.speaker === "interviewer" ? <Sparkles size={16} /> : "Y"}</span>
                  <div><label>{turn.speaker === "interviewer" ? "INTERVIEWER" : "YOU"}</label><p>{turn.content}</p></div>
                </article>)}</div>
                : <div className="empty-state">No conversation turns were saved.</div>}
            </section>
          </>}
      {detailError && <button className="button button-outline btn btn-outline" onClick={() => void openInterview(selection.item)}>Try again</button>}
    </div>;
  }

  const summaryPreview = (content: string) => content
    .replace(/#{1,6}\s+/g, "")
    .replace(/\*\*([^*]+)\*\*/g, "$1")
    .replace(/__([^_]+)__/g, "$1")
    .replace(/\*([^*]+)\*/g, "$1")
    .replace(/_([^_]+)_/g, "$1")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/^\s*(?:[-*+]|\d+[.)])\s+/gm, "")
    .replace(/\s+/g, " ")
    .trim();

  return <div className="page-shell"><div className="page-heading"><div><p className="eyebrow">YOUR JOURNEY</p><h1>Look how far you’ve come.</h1><p>Your resume checks and practice sessions, saved on this device.</p></div><button className="button button-outline btn btn-outline" onClick={onRefresh}><Activity size={15} /> Refresh history</button></div>
    <div className="history-tabs tabs tabs-border"><button className={`tab ${tab === "ats" ? "active tab-active" : ""}`} onClick={() => setTab("ats")}><FileText size={15} /> Resume checks <span className="badge badge-ghost">{history?.ats.length ?? 0}</span></button><button className={`tab ${tab === "interviews" ? "active tab-active" : ""}`} onClick={() => setTab("interviews")}><Mic2 size={15} /> Practice sessions <span className="badge badge-ghost">{history?.interviews.length ?? 0}</span></button></div>
    <div className="history-list">{tab === "ats" ? history?.ats.map((item) => <button type="button" className="panel history-card history-card-button" key={item.id} onClick={() => setSelection({ kind: "resume", item })} aria-label={`Open resume check for ${item.role_title}`}>
      <div className="history-icon"><FileCheck2 size={18} /></div><div className="history-copy"><b>{item.role_title}</b><span>{item.filename} · {new Date(item.created_at).toLocaleString()}</span><p>{summaryPreview(item.summary)}</p></div><ScoreRing score={item.ats_score} label="MATCH" /><span className="history-open-label">Open <ArrowRight size={14} /></span>
    </button>)
      : history?.interviews.map((item) => <button type="button" className="panel history-card history-card-button" key={item.id} onClick={() => void openInterview(item)} aria-label={`Open practice session for ${item.role_title}`}>
        <div className="history-icon peach"><Mic2 size={18} /></div><div className="history-copy"><b>{item.role_title}</b><span>{new Date(item.started_at).toLocaleString()} · {item.status.replace("_", " ")}</span><p>{item.score_report?.summary ? summaryPreview(item.score_report.summary) : "Interview in progress"}</p></div><ScoreRing score={item.overall_score ?? null} label="SCORE" /><span className="history-open-label">Open <ArrowRight size={14} /></span>
      </button>)}
      {!busy && !(tab === "ats" ? history?.ats.length : history?.interviews.length) && <div className="empty-state"><History size={28} /><p>Nothing here just yet.</p><span>Activity you save will appear in this space.</span></div>}
      {busy && <div className="empty-state"><LoaderCircle className="spin" /></div>}</div>
    <div className="danger-zone"><div><b>Clear your local demo history</b><p>This removes saved reports and interviews for this profile from the local database.</p></div><button className="button button-danger btn btn-error btn-outline" onClick={onClear}>Clear history</button></div>
  </div>;
}

function NewInterview({ uid, onStarted }: { uid: string; onStarted: (id: string) => void }) {
  const [role, setRole] = useState("");
  const [jd, setJd] = useState("");
  const [github, setGithub] = useState("");
  const [resume, setResume] = useState<File | null>(null);
  const [resumeText, setResumeText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function start(event: FormEvent) {
    event.preventDefault(); setError("");
    if (!role.trim() || (!jd.trim() && !resume && !resumeText.trim() && !github.trim())) { setError("Add a role and at least one source of context."); return; }
    setBusy(true);
    try {
      const payload = formData({ user_id: uid, role_title: role, job_description: jd, github_username: github, resume_text: resumeText }, resume);
      const result = await api<{ id: string }>("/api/interviews", { method: "POST", body: payload });
      onStarted(result.id);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Could not start this interview."); }
    finally { setBusy(false); }
  }
  return <div className="page-shell"><div className="page-heading"><div><p className="eyebrow">VOICE INTERVIEW PRACTICE</p><h1>Let’s get you ready.</h1><p>Share a little context and the interview will meet you where you are.</p></div><span className="heading-stamp"><Mic2 size={21} /> PRACTICE</span></div>
    <div className="studio-grid"><form className="panel card form-panel" onSubmit={(event) => void start(event)}><div className="panel-heading"><div><p className="eyebrow">MAKE IT YOURS</p><h3>Set up your practice</h3></div><span className="step-badge"><Sparkles size={17} /></span></div>
      <label className="field-label">ROLE YOU’RE PRACTICING FOR<input className="input" required value={role} onChange={(e) => setRole(e.target.value)} placeholder="e.g. Backend Engineer" /></label>
      <label className="field-label">JOB DESCRIPTION <span>OPTIONAL</span><textarea className="textarea" value={jd} onChange={(e) => setJd(e.target.value)} rows={5} placeholder="The more context you share, the more specific the questions…" /></label>
      <label className="upload-zone"><input type="file" accept=".pdf,application/pdf" onChange={(e) => setResume(e.target.files?.[0] ?? null)} /><span className="upload-symbol"><Upload size={19} /></span><b>{resume?.name ?? "Add your resume"}</b><small>PDF · Optional</small></label>
      <label className="field-label">OR PASTE A SHORT RESUME SUMMARY <span>OPTIONAL</span><textarea className="textarea" value={resumeText} onChange={(e) => setResumeText(e.target.value)} rows={3} placeholder="Your recent experience or a project you’re proud of…" /></label>
      <label className="field-label">GITHUB USERNAME <span>OPTIONAL</span><input className="input" value={github} onChange={(e) => setGithub(e.target.value)} placeholder="Public portfolio context" /></label>
      <button className="button button-dark button-wide btn btn-primary" disabled={busy}>{busy ? <><LoaderCircle className="spin" size={16} /> Preparing your first question…</> : <><Sparkles size={16} /> Start practice <ArrowRight size={15} /></>}</button>
      <p className="form-footnote">A live voice key is optional. You can always type your answers instead.</p></form>
      <div className="studio-aside"><div className="aside-note interview-note"><div className="voice-orb mini"><div><Activity size={23} /></div></div><p className="eyebrow">A CONVERSATION, NOT A QUIZ</p><h3>One answer changes what comes next.</h3><p>Your follow-up questions use what you actually say, along with your resume and the role context.</p><div className="check-list"><span><CheckCircle2 size={16} /> Live speech or typed answers</span><span><CheckCircle2 size={16} /> Answer-aware follow-ups</span><span><CheckCircle2 size={16} /> Actionable scorecard</span></div></div></div></div>
    {error && <ErrorMessage>{error}</ErrorMessage>}
  </div>;
}

export default function App() {
  const [route, setRoute] = useState<AppRoute>(initialRoute);
  const [name, setName] = useState(getUserName);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [darkMode, setDarkMode] = useState(() => localStorage.getItem("interviewdost-theme") === "dark");
  const [summary, setSummary] = useState<DashboardData | null>(null);
  const [history, setHistory] = useState<HistoryData | null>(null);
  const [historyBusy, setHistoryBusy] = useState(false);
  const [health, setHealth] = useState<Health | null>(null);
  const [globalError, setGlobalError] = useState("");
  const { page, interviewId } = route;
  const uid = userId(name);

  async function refresh() {
    setHistoryBusy(true);
    try {
      const [dashboard, savedHistory] = await Promise.all([
        api<DashboardData>(`/api/dashboard/${encodeURIComponent(uid)}`),
        api<HistoryData>(`/api/history/${encodeURIComponent(uid)}`),
      ]);
      setSummary(dashboard); setHistory(savedHistory); setGlobalError("");
    } catch (cause) { setGlobalError(cause instanceof Error ? cause.message : "Could not load the demo API."); }
    finally { setHistoryBusy(false); }
  }

  async function retryConnection() {
    setGlobalError("");
    try {
      setHealth(await api<Health>("/api/health"));
      await refresh();
    } catch (cause) {
      setHealth(null);
      setGlobalError(cause instanceof Error ? cause.message : "Could not connect to the local API.");
    }
  }

  useEffect(() => {
    void api<Health>("/api/health").then(setHealth).catch((cause: Error) => setGlobalError(cause.message));
  }, []);
  useEffect(() => {
    function syncRoute() {
      const current = routeFromPath(window.location.pathname);
      if (current) {
        setRoute(current);
      } else {
        window.history.replaceState(null, "", "/");
        setRoute({ page: "home", interviewId: "" });
      }
      setMobileOpen(false);
    }
    window.addEventListener("popstate", syncRoute);
    return () => window.removeEventListener("popstate", syncRoute);
  }, []);
  useEffect(() => { void refresh(); }, [uid]);
  useEffect(() => { localStorage.setItem("interviewdost-demo-name", name); }, [name]);
  useEffect(() => {
    document.documentElement.dataset.theme = darkMode ? "career-studio-dark" : "career-studio";
    localStorage.setItem("interviewdost-theme", darkMode ? "dark" : "light");
  }, [darkMode]);

  function navigateToPath(path: string, nextRoute: AppRoute) {
    if (window.location.pathname !== path) window.history.pushState(null, "", path);
    setRoute(nextRoute);
    setMobileOpen(false);
    setGlobalError("");
  }
  function navigate(next: Page) {
    navigateToPath(next === "home" ? "/" : `/${next}`, { page: next, interviewId: "" });
  }
  function startInterview(id: string) {
    navigateToPath(`/interview/${encodeURIComponent(id)}`, { page: "interview", interviewId: id });
  }
  function toggleSidebar() {
    if (window.matchMedia("(max-width: 780px)").matches) {
      setMobileOpen((open) => !open);
    } else {
      setMobileOpen(false);
      setSidebarCollapsed((collapsed) => !collapsed);
    }
  }
  function handleClear() {
    if (!window.confirm("Permanently clear the local history for this demo profile?")) return;
    void api(`/api/history/${encodeURIComponent(uid)}`, { method: "DELETE" }).then(() => refresh()).catch((cause: Error) => setGlobalError(cause.message));
  }

  if (interviewId && page === "interview") {
    return <InterviewRoom interviewId={interviewId} onExit={() => { navigate("interview"); void refresh(); }} onComplete={() => void refresh()} />;
  }
  const title = navigation.find((item) => item.id === page)?.label ?? "Overview";
  return <div className={`app-frame min-h-screen bg-base-100 text-base-content ${sidebarCollapsed ? "sidebar-collapsed" : ""} ${mobileOpen ? "mobile-sidebar-open" : ""}`} data-theme={darkMode ? "career-studio-dark" : "career-studio"}>
    {mobileOpen && <button className="mobile-backdrop" onClick={() => setMobileOpen(false)} aria-label="Close navigation" />}
    <aside id="primary-navigation" className={`sidebar ${mobileOpen ? "sidebar-open" : ""}`}>
      <div className="brand"><div className="brand-mark"><span /><span /><span /></div><span>interview<span className="brand-strong">dost</span><small>CAREER STUDIO</small></span><button className="mobile-close" onClick={() => setMobileOpen(false)} aria-label="Close"><X size={18} /></button></div>
      {["WORKSPACE", "PRACTICE"].map((group) => <nav className="nav-group" key={group}><p>{group}</p>{navigation.filter((item) => item.group === group).map(({ id, label, icon: Icon }) => <button className={`nav-item btn btn-ghost btn-sm w-full justify-start ${page === id ? "nav-active btn-active" : ""}`} key={id} onClick={() => navigate(id)}><Icon size={17} /><span>{label}</span>{page === id && <ChevronRight className="nav-arrow" size={14} />}</button>)}</nav>)}
    </aside>
    <main className="main-area"><header className="topbar"><div className="topbar-inner"><div className="topbar-start"><button className="mobile-menu" onClick={toggleSidebar} aria-label="Toggle navigation panel" aria-controls="primary-navigation"><Menu size={19} /></button><div className="topbar-brand"><div className="brand-mark"><span /><span /><span /></div><b>interview<span>dost</span></b></div><div className="breadcrumb"><LayoutDashboard size={14} /><span>Career studio</span><ChevronRight size={13} /><b>{title}</b></div></div><div className="topbar-right"><button className="theme-toggle btn btn-ghost btn-circle" onClick={() => setDarkMode((dark) => !dark)} aria-label={darkMode ? "Switch to light mode" : "Switch to dark mode"} title={darkMode ? "Switch to light mode" : "Switch to dark mode"}>{darkMode ? <Sun size={17} /> : <Moon size={17} />}</button><div className="profile-menu">
        <button className="profile-trigger" aria-haspopup="dialog" aria-controls="profile-popover" aria-label={`Edit profile: ${name}`}>
          <span className="topbar-avatar">{name.charAt(0).toUpperCase()}</span><span className="profile-trigger-copy"><b>{name}</b><small>Career profile</small></span><ChevronDown className="profile-trigger-chevron" size={15} />
        </button>
        <div id="profile-popover" className="profile-popover" role="dialog" aria-label="Edit career profile">
          <label className="profile-edit-label">PROFILE NAME<input value={name} onChange={(event) => setName(event.target.value)} aria-label="Demo profile name" /></label>
          <p>Used to personalize your workspace.</p>
        </div>
      </div></div></div></header>
      {globalError && <div className="global-error"><CircleHelp size={16} /><span>{globalError}</span><button className="button button-outline btn btn-outline" onClick={() => void retryConnection()}><Activity size={14} /> Retry connection</button></div>}
      {!health && !globalError && <div className="global-info"><LoaderCircle className="spin" size={15} /> Checking local service…</div>}
      {page === "home" && <Dashboard summary={summary} history={history} name={name} onNavigate={navigate} />}
      {page === "resume" && <ResumeStudio uid={uid} onSaved={() => void refresh()} />}
      {page === "github" && <GitHubStudio uid={uid} />}
      {page === "interview" && <NewInterview uid={uid} onStarted={(id) => { startInterview(id); void refresh(); }} />}
      {page === "history" && <HistoryPage history={history} busy={historyBusy} onClear={handleClear} onRefresh={() => void refresh()} />}
      <footer className="app-footer"><span>InterviewDost <b>·</b> practice that moves you forward</span></footer>
    </main>
  </div>;
}
