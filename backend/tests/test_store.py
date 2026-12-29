import os
import sqlite3
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from app import store


class HistoryStoreTests(unittest.TestCase):
    def test_history_keeps_saved_insights_and_omits_interview_context(self):
        report = {
            "ats_score": 74,
            "keyword_score": 68,
            "matched_keywords": ["Python"],
            "missing_keywords": ["AWS"],
            "summary": "Saved resume feedback",
            "semantic_score": 81,
            "experience_score": 67,
            "experience_note": "Experience evidence was explicitly stated.",
            "required_experience_years": 3,
            "resume_experience_years": 2,
            "structure_score": 80,
        }
        score_report = {
            "overall_score": 82,
            "technical_score": 86,
            "problem_solving_score": 79,
            "communication_score": 81,
            "strengths": ["Clear explanation"],
            "improvements": ["Discuss trade-offs"],
            "summary": "Saved interview feedback",
        }

        with tempfile.TemporaryDirectory() as directory:
            database = Path(directory) / "history.sqlite3"
            with patch.dict(os.environ, {"INTERVIEWDOST_DB_PATH": str(database)}):
                store.initialize()
                resume_id = store.save_ats("demo:history-test", "Backend Engineer", report, "resume.pdf")
                interview_id = store.create_interview(
                    "demo:history-test",
                    "Data Engineer",
                    "Confidential job context",
                    "Confidential resume context",
                    "Confidential GitHub context",
                    "",
                    "How would you handle a failed job?",
                )
                store.append_turn(interview_id, "candidate", "I would use a retry queue.")
                store.complete_interview(interview_id, score_report)

                saved = store.history("demo:history-test")
                transcript = store.get_interview(interview_id)["turns"]

        self.assertEqual(saved["ats"][0]["id"], resume_id)
        self.assertEqual(saved["ats"][0]["summary"], report["summary"])
        self.assertEqual(saved["ats"][0]["matched_keywords"], ["Python"])
        self.assertEqual(saved["ats"][0]["semantic_score"], 81)
        self.assertEqual(saved["ats"][0]["experience_score"], 67)
        self.assertEqual(saved["ats"][0]["structure_score"], 80)
        interview = saved["interviews"][0]
        self.assertEqual(interview["score_report"], score_report)
        self.assertEqual(
            set(interview),
            {"id", "role_title", "started_at", "completed_at", "status", "overall_score", "score_report"},
        )
        self.assertNotIn("Confidential", str(saved))
        self.assertEqual([turn["content"] for turn in transcript], [
            "How would you handle a failed job?",
            "I would use a retry queue.",
        ])

    def test_initialize_migrates_existing_resume_history(self):
        with tempfile.TemporaryDirectory() as directory:
            database = Path(directory) / "legacy.sqlite3"
            db = sqlite3.connect(database)
            try:
                db.execute(
                    """CREATE TABLE ats_history (
                        id TEXT PRIMARY KEY, user_id TEXT NOT NULL, created_at TEXT NOT NULL,
                        role_title TEXT NOT NULL, ats_score REAL NOT NULL, keyword_score REAL NOT NULL,
                        matched_keywords TEXT NOT NULL, missing_keywords TEXT NOT NULL,
                        summary TEXT NOT NULL, filename TEXT NOT NULL
                    )"""
                )
                db.execute(
                    """INSERT INTO ats_history VALUES
                       ('legacy', 'demo:legacy', '2026-12-01T00:00:00+00:00', 'Engineer',
                        70, 65, '["Python"]', '["AWS"]', 'Old result', 'resume.pdf')"""
                )
                db.commit()
            finally:
                db.close()

            with patch.dict(os.environ, {"INTERVIEWDOST_DB_PATH": str(database)}):
                store.initialize()
                saved = store.history("demo:legacy")["ats"][0]

        self.assertEqual(saved["id"], "legacy")
        self.assertIsNone(saved["semantic_score"])
        self.assertIsNone(saved["experience_score"])
        self.assertIsNone(saved["structure_score"])


if __name__ == "__main__":
    unittest.main()
