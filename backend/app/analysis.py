import re
from collections import Counter


STOP_WORDS = set(
    """a an the and or but if then than of to in on for with by from is are was were be been being
    have has had do does did will would can could should may might this that these those it its
    your you we our they their them as at into about over under across within per not no yes
    role job description experience work team skills knowledge ability required preferred strong
    including related support using use used build building develop development design software
    system systems application applications services service solution solutions technology
    technologies technical engineer engineering developer manager years project projects
    responsibilities responsibility""".split()
)


def extract_pdf_text(filename, content):
    if not filename.lower().endswith(".pdf"):
        raise ValueError("Upload a PDF file.")
    if len(content) > 8 * 1024 * 1024:
        raise ValueError("Resume files must be 8 MB or smaller.")
    try:
        from PyPDF2 import PdfReader
        from io import BytesIO

        pages = PdfReader(BytesIO(content)).pages
        text = "\n".join(page.extract_text() or "" for page in pages).strip()
    except Exception as error:
        raise ValueError("Could not read that PDF. Check that it is not damaged or password-protected.") from error
    if not text:
        raise ValueError("No selectable text was found in the PDF. Image-only PDFs need OCR before analysis.")
    return text


def keywords(text, limit=30):
    words = re.findall(r"[A-Za-z][A-Za-z0-9+#.-]{1,}", text.lower())
    counts = Counter(word.strip(".-") for word in words if word not in STOP_WORDS and len(word) > 1)
    return [word for word, _ in counts.most_common(limit)]


def _stated_experience_years(text):
    amount = r"(?P<first>\d+(?:\.\d+)?)(?:\s*(?:-|–|to)\s*\d+(?:\.\d+)?)?\s*\+?\s*(?:years?|yrs?)"
    forward = re.compile(
        rf"\b{amount}\s*(?:(?:of|['’])\s*)?(?:(?:relevant|professional|work)\s+)?experience\b",
        re.IGNORECASE,
    )
    reverse = re.compile(
        r"\bexperience\s*(?:of|:|=)?\s*(\d+(?:\.\d+)?)\s*\+?\s*(?:years?|yrs?)\b",
        re.IGNORECASE,
    )
    values = [float(match.group("first")) for match in forward.finditer(text)]
    values.extend(float(match.group(1)) for match in reverse.finditer(text))
    return max(values) if values else None


def estimate_experience_match(resume_text, job_description):
    required_years = _stated_experience_years(job_description)
    resume_years = _stated_experience_years(resume_text)
    if required_years is None:
        return {
            "experience_score": None,
            "required_experience_years": None,
            "resume_experience_years": resume_years,
            "experience_note": "The job description does not state a numeric experience requirement.",
        }
    if resume_years is None:
        return {
            "experience_score": None,
            "required_experience_years": required_years,
            "resume_experience_years": None,
            "experience_note": "The resume does not state a clear total years-of-experience figure; this component is excluded.",
        }
    score = min(100, round(100 * resume_years / required_years)) if required_years else 100
    return {
        "experience_score": score,
        "required_experience_years": required_years,
        "resume_experience_years": resume_years,
        "experience_note": "Estimated from explicit years-of-experience statements; employment date ranges are not calculated.",
    }


def score_resume(resume_text, job_description, semantic_score, experience):
    required = keywords(job_description, 30)
    resume_lower = resume_text.lower()
    matched = [
        word for word in required
        if re.search(r"(?<!\w)" + re.escape(word) + r"(?:s|es)?(?!\w)", resume_lower)
    ]
    missing = [word for word in required if word not in matched]
    keyword_score = round(100 * len(matched) / len(required)) if required else 0
    lowered = resume_lower
    sections = ("experience", "education", "skills")
    structure_score = min(100, 40 + sum(20 for section in sections if section in lowered))
    components = [
        (keyword_score, 50),
        (semantic_score, 20),
        (structure_score, 10),
    ]
    if experience["experience_score"] is not None:
        components.append((experience["experience_score"], 20))
    total_weight = sum(weight for _, weight in components)
    ats_score = round(sum(score * weight for score, weight in components) / total_weight)
    return {
        "ats_score": ats_score,
        "keyword_score": keyword_score,
        "skill_score": keyword_score,
        "semantic_score": round(semantic_score),
        **experience,
        "structure_score": structure_score,
        "matched_keywords": matched,
        "missing_keywords": missing,
    }


def industry_for(text):
    vocab = {
        "Technology": ("software", "programming", "developer", "cloud", "api", "devops"),
        "Healthcare": ("patient", "medical", "clinical", "nurse", "hospital", "healthcare"),
        "Finance": ("finance", "accounting", "audit", "financial", "investment", "banking"),
        "Marketing": ("marketing", "brand", "campaign", "seo", "advertising", "content"),
        "Education": ("teaching", "education", "student", "curriculum", "school", "academic"),
        "Engineering": ("engineering", "mechanical", "electrical", "civil", "cad", "manufacturing"),
    }
    lowered = text.lower()
    scores = {industry: sum(term in lowered for term in terms) for industry, terms in vocab.items()}
    best = max(scores, key=scores.get)
    return best if scores[best] >= 2 else "General"


def ats_summary(report, role_title):
    matched = ", ".join(report["matched_keywords"][:6]) or "few matching role keywords"
    missing = ", ".join(report["missing_keywords"][:6]) or "no major keyword gaps"
    experience = report.get("experience_note", "")
    return (
        f"Your resume has an estimated {report['ats_score']}/100 match for {role_title}. "
        f"Relevant terms found include {matched}. Consider addressing: {missing}. "
        "The score combines skill overlap, local Sentence-BERT similarity, experience evidence when available, "
        "and resume structure; it is not a hiring decision. "
        f"{experience}"
    )
