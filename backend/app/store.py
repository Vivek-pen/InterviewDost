import json
import os
import sqlite3
import uuid
from contextlib import contextmanager
from datetime import datetime, timezone
from pathlib import Path


def database_path():
    configured = os.getenv("INTERVIEWDOST_DB_PATH")
    return Path(configured).expanduser() if configured else Path(__file__).resolve().parents[1] / "demo.sqlite3"


@contextmanager
def connection():
    path = database_path()
    path.parent.mkdir(parents=True, exist_ok=True)
    db = sqlite3.connect(path, timeout=10)
    db.row_factory = sqlite3.Row
    db.execute("PRAGMA foreign_keys = ON")
    db.execute("PRAGMA busy_timeout = 10000")
    try:
        yield db
        db.commit()
    except Exception:
        db.rollback()
        raise
    finally:
        db.close()


def now():
    return datetime.now(timezone.utc).isoformat(timespec="seconds")


def initialize():
    with connection() as db:
        db.executescript(
            """
            CREATE TABLE IF NOT EXISTS ats_history (
                id TEXT PRIMARY KEY, user_id TEXT NOT NULL, created_at TEXT NOT NULL,
                role_title TEXT NOT NULL, ats_score REAL NOT NULL, keyword_score REAL NOT NULL,
                matched_keywords TEXT NOT NULL, missing_keywords TEXT NOT NULL,
                summary TEXT NOT NULL, filename TEXT NOT NULL,
                semantic_score REAL, experience_score REAL, experience_note TEXT,
                required_experience_years REAL, resume_experience_years REAL,
                structure_score REAL
            );
            CREATE TABLE IF NOT EXISTS interviews (
                id TEXT PRIMARY KEY, user_id TEXT NOT NULL, role_title TEXT NOT NULL,
                job_description TEXT NOT NULL, resume_text TEXT NOT NULL,
                github_text TEXT NOT NULL, github_username TEXT NOT NULL,
                started_at TEXT NOT NULL, completed_at TEXT,
                status TEXT NOT NULL, overall_score REAL, score_report TEXT
            );
            CREATE TABLE IF NOT EXISTS interview_turns (
                id TEXT PRIMARY KEY, interview_id TEXT NOT NULL,
                speaker TEXT NOT NULL, content TEXT NOT NULL, created_at TEXT NOT NULL,
                FOREIGN KEY(interview_id) REFERENCES interviews(id) ON DELETE CASCADE
            );
            CREATE INDEX IF NOT EXISTS idx_ats_user_date ON ats_history(user_id, created_at);
            CREATE INDEX IF NOT EXISTS idx_interview_user_date ON interviews(user_id, started_at);
            CREATE INDEX IF NOT EXISTS idx_turn_interview_date ON interview_turns(interview_id, created_at);
            """
        )
        ats_columns = {row["name"] for row in db.execute("PRAGMA table_info(ats_history)")}
        for column, data_type in (
            ("semantic_score", "REAL"),
            ("experience_score", "REAL"),
            ("experience_note", "TEXT"),
            ("required_experience_years", "REAL"),
            ("resume_experience_years", "REAL"),
            ("structure_score", "REAL"),
        ):
            if column not in ats_columns:
                db.execute(f"ALTER TABLE ats_history ADD COLUMN {column} {data_type}")


def save_ats(user_id, role_title, report, filename):
    item_id = uuid.uuid4().hex
    with connection() as db:
        db.execute(
            """INSERT INTO ats_history
            (id,user_id,created_at,role_title,ats_score,keyword_score,matched_keywords,
             missing_keywords,summary,filename,semantic_score,experience_score,experience_note,
             required_experience_years,resume_experience_years,structure_score)
             VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)""",
            (
                item_id, user_id, now(), role_title, report["ats_score"],
                report["keyword_score"], json.dumps(report["matched_keywords"]),
                json.dumps(report["missing_keywords"]), report["summary"], filename,
                report.get("semantic_score"), report.get("experience_score"),
                report.get("experience_note"), report.get("required_experience_years"),
                report.get("resume_experience_years"), report.get("structure_score"),
            ),
        )
    return item_id


def create_interview(user_id, role_title, job_description, resume_text, github_text, github_username, first_question):
    interview_id = uuid.uuid4().hex
    created = now()
    with connection() as db:
        db.execute(
            """INSERT INTO interviews
            (id,user_id,role_title,job_description,resume_text,github_text,github_username,
             started_at,status) VALUES (?,?,?,?,?,?,?,?, 'in_progress')""",
            (interview_id, user_id, role_title, job_description, resume_text, github_text, github_username, created),
        )
        db.execute(
            "INSERT INTO interview_turns VALUES (?,?,?,?,?)",
            (uuid.uuid4().hex, interview_id, "interviewer", first_question, created),
        )
    return interview_id


def get_interview(interview_id):
    with connection() as db:
        row = db.execute("SELECT * FROM interviews WHERE id = ?", (interview_id,)).fetchone()
        if not row:
            return None
        item = dict(row)
        item["score_report"] = json.loads(item["score_report"]) if item["score_report"] else None
        item["turns"] = [
            dict(turn)
            for turn in db.execute(
                "SELECT speaker,content,created_at FROM interview_turns WHERE interview_id=? ORDER BY created_at,rowid",
                (interview_id,),
            ).fetchall()
        ]
        return item


def append_turn(interview_id, speaker, content):
    with connection() as db:
        db.execute(
            "INSERT INTO interview_turns VALUES (?,?,?,?,?)",
            (uuid.uuid4().hex, interview_id, speaker, content, now()),
        )


def complete_interview(interview_id, report):
    with connection() as db:
        result = db.execute(
            """UPDATE interviews SET completed_at=?,status='completed',overall_score=?,score_report=?
               WHERE id=? AND status='in_progress'""",
            (now(), report["overall_score"], json.dumps(report), interview_id),
        )
        if result.rowcount != 1:
            raise ValueError("Interview is missing or already completed.")


def dashboard(user_id):
    with connection() as db:
        ats = db.execute(
            "SELECT COUNT(*) AS count,AVG(ats_score) AS average FROM ats_history WHERE user_id=?",
            (user_id,),
        ).fetchone()
        interviews = db.execute(
            """SELECT COUNT(*) AS total,
                      SUM(CASE WHEN status='completed' THEN 1 ELSE 0 END) AS completed,
                      AVG(CASE WHEN status='completed' THEN overall_score END) AS average
               FROM interviews WHERE user_id=?""",
            (user_id,),
        ).fetchone()
    return {
        "ats_count": ats["count"],
        "average_ats_score": round(ats["average"], 1) if ats["average"] is not None else None,
        "interview_count": interviews["total"],
        "completed_interviews": interviews["completed"] or 0,
        "average_interview_score": round(interviews["average"], 1) if interviews["average"] is not None else None,
    }


def history(user_id):
    with connection() as db:
        ats = db.execute(
            "SELECT * FROM ats_history WHERE user_id=? ORDER BY created_at DESC LIMIT 50",
            (user_id,),
        ).fetchall()
        interviews = db.execute(
            "SELECT * FROM interviews WHERE user_id=? ORDER BY started_at DESC LIMIT 50",
            (user_id,),
        ).fetchall()
    return {
        "ats": [
            {
                "id": row["id"],
                "created_at": row["created_at"],
                "role_title": row["role_title"],
                "filename": row["filename"],
                "ats_score": row["ats_score"],
                "keyword_score": row["keyword_score"],
                "semantic_score": row["semantic_score"],
                "experience_score": row["experience_score"],
                "experience_note": row["experience_note"],
                "required_experience_years": row["required_experience_years"],
                "resume_experience_years": row["resume_experience_years"],
                "structure_score": row["structure_score"],
                "matched_keywords": json.loads(row["matched_keywords"]),
                "missing_keywords": json.loads(row["missing_keywords"]),
                "summary": row["summary"],
            }
            for row in ats
        ],
        "interviews": [
            {
                "id": row["id"],
                "role_title": row["role_title"],
                "started_at": row["started_at"],
                "completed_at": row["completed_at"],
                "status": row["status"],
                "overall_score": row["overall_score"],
                "score_report": json.loads(row["score_report"]) if row["score_report"] else None,
            }
            for row in interviews
        ],
    }


def delete_history(user_id):
    with connection() as db:
        db.execute("DELETE FROM interviews WHERE user_id=?", (user_id,))
        db.execute("DELETE FROM ats_history WHERE user_id=?", (user_id,))
