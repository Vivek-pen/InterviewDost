import unittest
from unittest.mock import patch

from app.semantic import semantic_similarities, semantic_similarity


class FakeTokenizer:
    def __call__(self, text, **_kwargs):
        tokens = text.split()
        return {"input_ids": list(range(len(tokens)))}

    def decode(self, token_ids, **_kwargs):
        return " ".join(f"token{token_id}" for token_id in token_ids)


class FakeEmbeddings(list):
    def tolist(self):
        return self


class FakeSentenceTransformer:
    tokenizer = FakeTokenizer()

    def __init__(self):
        self.encode_calls = []

    def encode(self, texts, **_kwargs):
        self.encode_calls.append(list(texts))
        return FakeEmbeddings(
            [[1.0, 0.0] if "token0" in text else [0.0, 1.0] for text in texts]
        )


class SemanticSimilarityTests(unittest.TestCase):
    def test_similarity_uses_best_resume_chunk_for_each_job_chunk(self):
        model = FakeSentenceTransformer()
        with patch("app.semantic._load_model", return_value=model):
            score = semantic_similarity("job requirement", "token0 candidate evidence")
        self.assertEqual(score, 100)

    def test_bulk_similarity_encodes_the_job_description_once(self):
        model = FakeSentenceTransformer()
        with patch("app.semantic._load_model", return_value=model):
            scores = semantic_similarities("job requirement", ["first resume", "second resume"])
        self.assertEqual(len(scores), 2)
        self.assertEqual(len(model.encode_calls), 2)
        self.assertEqual(model.encode_calls[0], ["token0 token1"])

    def test_empty_inputs_are_rejected(self):
        with self.assertRaisesRegex(ValueError, "A job description is required"):
            semantic_similarity("", "resume text")


if __name__ == "__main__":
    unittest.main()
