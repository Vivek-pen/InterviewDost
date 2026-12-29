import json
import unittest
from unittest.mock import Mock, patch

from app.analysis import (
    ats_summary,
    estimate_experience_match,
    industry_for,
    score_resume,
)
from app.services import (
    first_question,
    generate_github_analysis,
    github_analysis_is_specific,
    github_analysis_prompts,
    github_context,
    github_profile,
    next_question,
    score_interview,
    semantic_resume_comparison,
)


class ResumeAnalysisTests(unittest.TestCase):
    def test_keyword_and_structure_scores_include_job_terms(self):
        resume = "Experience\nSkills\nEducation\nBuilt Python APIs and used PostgreSQL."
        job = "Python API PostgreSQL Kubernetes"
        report = score_resume(resume, job, 82, estimate_experience_match(resume, job))
        self.assertEqual(report["matched_keywords"], ["python", "api", "postgresql"])
        self.assertIn("kubernetes", report["missing_keywords"])
        self.assertEqual(report["structure_score"], 100)
        self.assertEqual(report["semantic_score"], 82)
        self.assertGreater(report["ats_score"], 0)

    def test_industry_detection_and_grounded_summary(self):
        self.assertEqual(industry_for("Python software cloud API developer"), "Technology")
        resume = "Experience Python API"
        job = "Python API Kubernetes"
        report = score_resume(resume, job, 76, estimate_experience_match(resume, job))
        summary = ats_summary(report, "Backend Engineer")
        self.assertIn("Backend Engineer", summary)
        self.assertIn("kubernetes", summary)

    def test_experience_match_uses_explicit_years_and_marks_missing_evidence(self):
        experience = estimate_experience_match(
            "Experience: 2 years of experience in backend engineering.",
            "Requires 3-5 years of professional experience.",
        )
        self.assertEqual(experience["required_experience_years"], 3)
        self.assertEqual(experience["resume_experience_years"], 2)
        self.assertEqual(experience["experience_score"], 67)

        missing = estimate_experience_match(
            "Worked on backend services.",
            "At least 3 years of experience required.",
        )
        self.assertIsNone(missing["experience_score"])
        self.assertIn("not state", missing["experience_note"])

    def test_composite_resume_score_weights_skill_and_experience_more_than_semantics(self):
        resume = "Experience Education Skills Python API 4 years of experience"
        job = "Python API 3+ years of experience"
        experience = estimate_experience_match(resume, job)
        report = score_resume(resume, job, 80, experience)
        expected = round(
            report["skill_score"] * 0.50
            + report["semantic_score"] * 0.20
            + report["experience_score"] * 0.20
            + report["structure_score"] * 0.10
        )
        self.assertEqual(report["ats_score"], expected)

    def test_composite_score_renormalizes_when_experience_is_not_measurable(self):
        resume = "Experience Education Skills Python API"
        job = "Python API"
        experience = estimate_experience_match(resume, job)
        report = score_resume(resume, job, 80, experience)
        expected = round(
            (report["skill_score"] * 0.50
             + report["semantic_score"] * 0.20
             + report["structure_score"] * 0.10) / 0.80
        )
        self.assertIsNone(report["experience_score"])
        self.assertEqual(report["ats_score"], expected)

    def test_bulk_resume_comparison_scores_semantic_relevance_only(self):
        candidates = [
            {"candidate_id": "resume_1", "text": "Built a queue worker with retry handling and reduced failures."},
            {"candidate_id": "resume_2", "text": "Listed Python, queues, and Kubernetes in the skills section."},
        ]
        with patch("app.services.semantic_similarities", return_value=[88.2, 54.4]) as similarity:
            results = semantic_resume_comparison("Build reliable queue workers.", candidates)

        self.assertEqual([item["semantic_score"] for item in results], [88, 54])
        self.assertEqual(set(results[0]), {"candidate_id", "semantic_score"})
        similarity.assert_called_once_with(
            "Build reliable queue workers.",
            [candidate["text"] for candidate in candidates],
        )

    def test_unclear_answer_gets_clarification_but_clear_answer_moves_on(self):
        interview = {
            "role_title": "Backend Engineer",
            "job_description": "Build scalable APIs.",
            "resume_text": "",
            "github_text": "",
        }
        unclear_turns = [
            {"speaker": "interviewer", "content": "Tell me about a project."},
            {"speaker": "candidate", "content": "I worked on it and it went well."},
        ]
        clear_turns = [
            {"speaker": "interviewer", "content": "Tell me about a project."},
            {
                "speaker": "candidate",
                "content": "I improved PostgreSQL queries with indexes and reduced p95 latency by 40%.",
            },
        ]
        with patch.dict("os.environ", {"API_KEY": ""}):
            clarification = next_question(interview, unclear_turns)
            next_competency = next_question(interview, clear_turns)
        self.assertIn("clarify", clarification.lower())
        self.assertTrue(clarification.endswith("?"))
        self.assertNotIn("clarify", next_competency.lower())
        self.assertNotIn("postgresql", next_competency.lower())
        self.assertTrue(next_competency.endswith("?"))

    def test_generated_interview_prompts_are_single_questions(self):
        context = ("Backend Engineer", "Build APIs.", "Python", "")
        with patch.dict("os.environ", {"API_KEY": ""}):
            fallback = first_question(*context)
        self.assertTrue(fallback.endswith("?"))
        self.assertEqual(fallback.count("?"), 1)

    def test_non_question_model_response_uses_valid_fallback(self):
        interview = {
            "role_title": "Backend Engineer",
            "job_description": "",
            "resume_text": "",
            "github_text": "",
        }
        turns = [
            {"speaker": "interviewer", "content": "Tell me about a project."},
            {"speaker": "candidate", "content": "I led a team of five and delivered a service that cut costs 20%."},
        ]
        with patch("app.services.openrouter_chat", return_value="You did a great job."):
            question = next_question(interview, turns)
        self.assertTrue(question.endswith("?"))
        self.assertEqual(question.count("?"), 1)

    def test_interview_question_generation_requests_structured_decision(self):
        interview = {
            "role_title": "Backend Engineer",
            "job_description": "Build APIs and operate PostgreSQL services.",
            "resume_text": "",
            "github_text": "",
        }
        turns = [
            {"speaker": "interviewer", "content": "Describe a project you delivered?"},
            {"speaker": "candidate", "content": "I built a PostgreSQL service and validated it with load tests."},
        ]
        with patch("app.services.openrouter_chat", return_value=(
            '{"kind":"competency","competency":"problem_solving",'
            '"question":"How did you identify the main performance bottleneck?"}'
        )) as chat:
            question = next_question(interview, turns)
        self.assertEqual(question, "How did you identify the main performance bottleneck?")
        self.assertIn("JSON object with exactly these keys: kind", chat.call_args.args[1])
        self.assertIn("Do not score accent", chat.call_args.args[0])

    def test_interviewer_does_not_repeat_clarification_after_candidate_responds(self):
        interview = {
            "role_title": "Backend Engineer",
            "job_description": "Build APIs.",
            "resume_text": "",
            "github_text": "",
        }
        turns = [
            {"speaker": "interviewer", "content": "Tell me about a project?"},
            {"speaker": "candidate", "content": "I worked on it and it went well."},
            {"speaker": "interviewer", "content": "Could you clarify what you personally did?"},
            {"speaker": "candidate", "content": "I did the backend work."},
        ]
        with patch("app.services.openrouter_chat", return_value=(
            '{"kind":"clarification","competency":"ownership",'
            '"question":"Could you clarify what you personally did?"}'
        )):
            question = next_question(interview, turns)
        self.assertNotIn("clarify", question.lower())

    def test_local_interview_feedback_uses_evidence_checklist_not_answer_length(self):
        interview = {
            "role_title": "Backend Engineer",
            "job_description": "Build reliable PostgreSQL APIs and validate performance.",
            "resume_text": "",
            "github_text": "",
        }
        turns = [
            {"speaker": "interviewer", "content": "How did you solve a difficult issue?"},
            {
                "speaker": "candidate",
                "content": "I traced the PostgreSQL query plan, added an index, then load-tested the API and reduced p95 latency by 40%.",
            },
        ]
        with patch.dict("os.environ", {"API_KEY": ""}):
            report = score_interview(interview, turns)
        self.assertEqual(report["evaluation_mode"], "local_evidence_checklist")
        self.assertEqual(report["score_basis"], "observable answer evidence; not a hiring prediction")
        self.assertGreater(report["technical_score"], report["communication_score"])
        self.assertTrue(any(
            item["quote"] in turns[1]["content"] for item in report["feedback_evidence"]
        ))

    def test_model_interview_feedback_rejects_unverifiable_evidence(self):
        interview = {
            "role_title": "Backend Engineer",
            "job_description": "Build APIs.",
            "resume_text": "",
            "github_text": "",
        }
        turns = [
            {"speaker": "interviewer", "content": "Describe a challenge?"},
            {"speaker": "candidate", "content": "I built an API and tested the result."},
        ]
        model_report = {
            "overall_score": 70,
            "technical_score": 72,
            "problem_solving_score": 68,
            "communication_score": 70,
            "strengths": ["Clear ownership."],
            "improvements": ["Explain validation."],
            "summary": "A concise practice assessment.",
            "feedback_evidence": [{
                "dimension": "technical",
                "quote": "Reduced latency by 40%",
                "observation": "The example demonstrates measurable impact.",
            }],
        }
        with patch("app.services.openrouter_chat", return_value=json.dumps(model_report)):
            with self.assertRaisesRegex(RuntimeError, "could not be matched to the transcript"):
                score_interview(interview, turns)

    def test_model_interview_feedback_recomputes_overall_score_and_keeps_citations(self):
        interview = {
            "role_title": "Backend Engineer",
            "job_description": "Build APIs.",
            "resume_text": "",
            "github_text": "",
        }
        answer = "I built an API and tested the result."
        turns = [
            {"speaker": "interviewer", "content": "Describe a challenge?"},
            {"speaker": "candidate", "content": answer},
        ]
        model_report = {
            "overall_score": 99,
            "technical_score": 80,
            "problem_solving_score": 60,
            "communication_score": 40,
            "strengths": ["You described a test."],
            "improvements": ["Explain the trade-off."],
            "summary": "A concise practice assessment.",
            "feedback_evidence": [{
                "dimension": "technical",
                "quote": "tested the result",
                "observation": "The answer mentions validation.",
            }],
        }
        with patch("app.services.openrouter_chat", return_value=json.dumps(model_report)):
            report = score_interview(interview, turns)
        self.assertEqual(report["evaluation_mode"], "ai_rubric")
        self.assertEqual(report["overall_score"], 63)
        self.assertEqual(report["feedback_evidence"][0]["quote"], "tested the result")

    def test_github_review_prompt_avoids_forced_pros_and_cons(self):
        profile = {
            "username": "candidate",
            "bio": "Backend engineer",
            "language_counts": {"Python": 3},
            "repos": [{
                "name": "api-service", "description": "REST API", "language": "Python", "stars": 4,
                "topics": ["fastapi", "postgresql"], "readme_excerpt": "Queues webhook events with retry handling.",
            }],
        }
        system_prompt, user_prompt = github_analysis_prompts(
            profile, "Built API services", "Seeking a Python engineer",
        )
        combined = f"{system_prompt}\n{user_prompt}".lower()
        self.assertIn("do not force a pros-and-cons", combined)
        self.assertIn("do not invent a weakness to balance strengths", combined)
        self.assertIn("api-service", combined)
        self.assertIn("retry handling", combined)
        self.assertIn("fastapi", combined)
        self.assertIn("exact repository name", combined)
        self.assertIn("seeking a python engineer", combined)

    def test_github_context_includes_distinct_repository_evidence(self):
        context = github_context({
            "username": "candidate",
            "name": "Candidate",
            "bio": "Backend developer",
            "public_repos": 2,
            "language_counts": {"Python": 1, "TypeScript": 1},
            "repos": [
                {
                    "name": "queue-lab",
                    "description": "Background job processor",
                    "language": "Python",
                    "topics": ["redis", "workers"],
                    "stars": 2,
                    "forks": 0,
                    "pushed_at": "2026-10-01T00:00:00Z",
                    "readme_excerpt": "Implements delayed jobs and retry policies.",
                },
                {
                    "name": "chart-notes",
                    "description": "Personal analytics dashboard",
                    "language": "TypeScript",
                    "topics": ["react", "charts"],
                    "stars": 1,
                    "forks": 0,
                    "updated_at": "2026-09-01T00:00:00Z",
                },
            ],
        }, detailed=True)
        self.assertIn("queue-lab", context)
        self.assertIn("delayed jobs and retry policies", context)
        self.assertIn("chart-notes", context)
        self.assertIn("TypeScript", context)

    def test_github_response_must_name_a_repository(self):
        profile = {"repos": [
            {"name": "queue-lab", "description": "Background job processor", "readme_excerpt": "Implements retry policies."},
            {"name": "chart-notes", "description": "Personal analytics dashboard"},
        ]}
        self.assertFalse(github_analysis_is_specific("This is a promising portfolio with good skills.", profile))
        self.assertFalse(github_analysis_is_specific("The **queue-lab** repository shows strong engineering.", profile))
        self.assertTrue(github_analysis_is_specific("The **queue-lab** README documents retry policies.", profile))

    def test_github_analysis_retries_generic_output_then_returns_specific_review(self):
        profile = {
            "username": "candidate",
            "repos": [{
                "name": "queue-lab", "description": "Background job processor",
                "language": "Python", "topics": ["redis"], "stars": 2,
                "forks": 0, "readme_excerpt": "Implements retry policies.",
            }],
        }
        with patch(
            "app.services.openrouter_chat",
            side_effect=["A strong portfolio with clear technical skills.", "The **queue-lab** README documents retry policies."],
        ) as chat:
            insight, generated = generate_github_analysis(profile, "", "Python backend role")
        self.assertTrue(generated)
        self.assertIn("queue-lab", insight)
        self.assertEqual(chat.call_count, 2)

    def test_github_analysis_fallback_is_profile_specific(self):
        profile = {
            "username": "candidate",
            "repos": [{
                "name": "chart-notes", "description": "Personal analytics dashboard",
                "language": "TypeScript", "topics": ["react", "charts"],
            }],
        }
        with patch("app.services.openrouter_chat", return_value=None):
            insight, generated = generate_github_analysis(profile, "", "")
        self.assertFalse(generated)
        self.assertIn("chart-notes", insight)
        self.assertIn("TypeScript", insight)

    def test_github_profile_loads_readmes_for_top_repositories(self):
        def response(payload=None, text="", content_type="application/json", status_code=200):
            result = Mock()
            result.status_code = status_code
            result.headers = {"Content-Type": content_type}
            result.json.return_value = payload
            result.text = text
            return result

        repos = [
            {
                "name": "queue-lab", "description": "Background job processor", "language": "Python",
                "stargazers_count": 5, "forks_count": 1, "topics": ["redis"], "pushed_at": "2026-10-01",
            },
            {
                "name": "chart-notes", "description": "Analytics dashboard", "language": "TypeScript",
                "stargazers_count": 2, "forks_count": 0, "topics": ["react"], "pushed_at": "2026-09-01",
            },
        ]
        responses = [
            response({"login": "candidate", "public_repos": 2, "followers": 0, "following": 0}),
            response(repos),
            response(text="# Queue Lab\nDelayed jobs and retry policies.", content_type="text/plain"),
            response(text="# Chart Notes\nAccessible interactive charts.", content_type="text/plain"),
        ]
        with patch("app.services.requests.get", side_effect=responses) as get:
            profile = github_profile("candidate")
        self.assertEqual(profile["repos"][0]["readme_excerpt"], "# Queue Lab\nDelayed jobs and retry policies.")
        self.assertEqual(profile["repos"][1]["topics"], ["react"])
        self.assertEqual(get.call_count, 4)


if __name__ == "__main__":
    unittest.main()
