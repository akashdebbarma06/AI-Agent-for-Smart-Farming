"""
Tests for backend/app/rag/vector_store.py cosine similarity conversion (Item 10).
"""

from __future__ import annotations

from unittest.mock import MagicMock

import pytest

from backend.app.rag.retriever import KnowledgeRetriever
from backend.app.rag.vector_store import ChromaVectorStore, cosine_distance_to_similarity


@pytest.mark.parametrize(
    ("distance", "expected_score"),
    [
        (0.0, 1.0),
        (0.25, 0.75),
        (0.6, 0.4),
        (1.0, 0.0),
        (1.5, 0.0),
        (2.0, 0.0),
        (-0.05, 1.0),
    ],
)
def test_cosine_distance_to_similarity(distance, expected_score):
    assert cosine_distance_to_similarity(distance) == expected_score


def test_retriever_filters_unrelated_orthogonal_chunks():
    mock_embedder = MagicMock()
    mock_embedder.embed_query.return_value = [0.1, 0.2, 0.3]

    store = ChromaVectorStore.__new__(ChromaVectorStore)
    mock_collection = MagicMock()
    mock_collection.count.return_value = 3
    mock_collection.query.return_value = {
        "documents": [["Relevant wheat advice", "Unrelated noise", "Opposite chunk"]],
        "metadatas": [[{"source": "crops/rabi.md"}, {"source": "misc/a.md"}, {"source": "misc/b.md"}]],
        "distances": [[0.25, 1.0, 1.2]],
        "ids": [["id-1", "id-2", "id-3"]],
    }
    store._collection = mock_collection

    retriever = KnowledgeRetriever(embedder=mock_embedder, vector_store=store)
    results = retriever.retrieve("wheat irrigation", top_k=3)

    assert len(results) == 1
    assert results[0].source == "crops/rabi.md"
    assert results[0].score == 0.75
