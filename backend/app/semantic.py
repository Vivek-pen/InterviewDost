from functools import lru_cache

import requests


MODEL_NAME = "sentence-transformers/all-MiniLM-L6-v2"
CHUNK_TOKENS = 220
CHUNK_OVERLAP = 30
MAX_SEMANTIC_CHARACTERS = 30_000


@lru_cache(maxsize=1)
def _load_model():
    try:
        from sentence_transformers import SentenceTransformer
    except ImportError as error:
        raise RuntimeError(
            "Sentence-BERT is unavailable. Install backend/requirements.txt and restart the API."
        ) from error

    try:
        return SentenceTransformer(MODEL_NAME)
    except (OSError, requests.RequestException, RuntimeError, ValueError) as error:
        raise RuntimeError(
            "Sentence-BERT could not load its model. Check the network on first use or the local model cache."
        ) from error


def _chunks(text, tokenizer):
    token_ids = tokenizer(text, add_special_tokens=False, truncation=False)["input_ids"]
    if not token_ids:
        return [text]

    stride = CHUNK_TOKENS - CHUNK_OVERLAP
    chunks = [
        tokenizer.decode(
            token_ids[start:start + CHUNK_TOKENS],
            skip_special_tokens=True,
        )
        for start in range(0, len(token_ids), stride)
    ]
    chunks = [chunk for chunk in chunks if chunk.strip()]
    return chunks or [text]


def semantic_similarities(job_description, resume_texts):
    if not job_description.strip():
        raise ValueError("A job description is required for semantic scoring.")
    if any(not text.strip() for text in resume_texts):
        raise ValueError("Resume text cannot be empty for semantic scoring.")
    if not resume_texts:
        return []

    model = _load_model()
    job_chunks = _chunks(job_description.strip()[:MAX_SEMANTIC_CHARACTERS], model.tokenizer)
    candidate_chunks = [
        _chunks(text.strip()[:MAX_SEMANTIC_CHARACTERS], model.tokenizer)
        for text in resume_texts
    ]
    all_resume_chunks = [chunk for chunks in candidate_chunks for chunk in chunks]
    try:
        job_vectors = model.encode(
            job_chunks,
            normalize_embeddings=True,
            convert_to_numpy=True,
            show_progress_bar=False,
        ).tolist()
        all_resume_vectors = model.encode(
            all_resume_chunks,
            batch_size=32,
            normalize_embeddings=True,
            convert_to_numpy=True,
            show_progress_bar=False,
        ).tolist()
    except (OSError, RuntimeError, ValueError) as error:
        raise RuntimeError("Sentence-BERT failed while encoding the resume or job description.") from error

    results = []
    offset = 0
    for chunks in candidate_chunks:
        resume_vectors = all_resume_vectors[offset:offset + len(chunks)]
        offset += len(chunks)
        best_matches = [
            max(
                sum(job_value * resume_value for job_value, resume_value in zip(job_vector, resume_vector))
                for resume_vector in resume_vectors
            )
            for job_vector in job_vectors
        ]
        score = sum(best_matches) / len(best_matches)
        results.append(round(max(0.0, min(1.0, score)) * 100, 2))
    return results


def semantic_similarity(job_description, resume_text):
    return semantic_similarities(job_description, [resume_text])[0]
