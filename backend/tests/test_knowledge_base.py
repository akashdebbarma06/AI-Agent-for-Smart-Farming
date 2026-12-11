"""Tests for KrishiMitra AI knowledge-base source quality, structure, and fresh reset ingestion."""

from __future__ import annotations

import re
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import MagicMock

import pytest

from backend.app.rag.chunker import chunk_documents
from backend.app.rag.document_loader import load_documents_from_directory
from backend.app.rag.pipeline import RAGPipeline
from backend.app.rag.vector_store import ChromaVectorStore

REPO_ROOT = Path(__file__).resolve().parent.parent.parent
KB_ROOT = REPO_ROOT / "data" / "knowledge_base"


def _kb_markdown_files() -> list[Path]:
    return sorted(KB_ROOT.rglob("*.md"))


def test_chunked_kb_has_no_orphaned_headings_and_preserves_context():
    docs = load_documents_from_directory(KB_ROOT)
    assert len(docs) >= 14
    chunks = chunk_documents(docs)
    assert chunks

    for chunk in chunks:
        text = chunk["content"].strip()
        assert not text.endswith(":"), f"Orphaned intro/heading chunk {chunk['chunk_id']}: {text!r}"
        assert len(text) >= 140, f"Too-short chunk {chunk['chunk_id']}: {text!r}"
        assert text.startswith("#"), f"Chunk must begin with its own heading for standalone retrieval: {chunk['chunk_id']}"


def test_knowledge_base_includes_expected_guides_and_removes_fake_mandi_sample():
    rel_paths = {p.relative_to(KB_ROOT).as_posix() for p in _kb_markdown_files()}
    assert "market/mandi_prices_sample.md" not in rel_paths
    expected = {
        "crops/paddy_guide.md",
        "crops/kharif_crops.md",
        "crops/rabi_crops.md",
        "crops/seed_treatment.md",
        "fertilizers/npk_guide.md",
        "fertilizers/organic_fertilizers.md",
        "soil/soil_testing_guide.md",
        "soil/soil_types_india.md",
        "pest_disease/general_ipm.md",
        "pest_disease/tomato_pests.md",
        "weather/weather_farming_guide.md",
        "weather/irrigation_basics.md",
        "market/mandi_price_guide.md",
        "market/government_schemes.md",
    }
    assert expected.issubset(rel_paths)


def test_every_kb_file_has_verified_source_metadata_header_and_no_circular_citations():
    files = _kb_markdown_files()
    assert len(files) >= 14

    required_prefixes = (
        "> Source:",
        "> Source URL: https://",
        "> Last updated:",
        "> Region:",
        "> Also called:",
    )
    for path in files:
        text = path.read_text(encoding="utf-8")
        lines = [line.strip() for line in text.splitlines()[:10] if line.strip()]
        assert lines[0].startswith("# ") and "Guide" in lines[0], f"Missing '# <Topic> Guide' in {path}"
        header_block = "\n".join(lines)
        for prefix in required_prefixes:
            assert prefix in header_block, f"Missing '{prefix}' in {path}"

        assert "KrishiMitra AI Knowledge Base" not in text, f"Circular source found in {path}"
        assert "DEMO DATA" not in text, f"DEMO DATA marker should be gone from {path}"
        assert "SAMPLE ONLY" not in text, f"SAMPLE ONLY marker should be gone from {path}"
        assert "₹ 800" not in text and "2023–24 MSP" not in text, f"Old fake price table leaked in {path}"


def test_section_headings_repeat_topic_name_and_chemical_files_warn_kvk():
    for path in _kb_markdown_files():
        text = path.read_text(encoding="utf-8")
        headings = re.findall(r"^##\s+(.+)$", text, flags=re.MULTILINE)
        assert headings, f"Expected H2 section headings in {path}"

        # Each top-level section heading must carry context before " — " rather than generic titles
        for heading in headings:
            assert "—" in heading, f"Expected '<Topic> — <Subtopic>' heading in {path}: {heading!r}"

        lower = text.lower()
        if any(tok in lower for tok in ("fungicide", "insecticide", "pesticide", "urea", "fertiliser dose")):
            assert "kvk" in lower or "krishi vigyan kendra" in lower, (
                f"Chemical/fertiliser guide {path} must instruct verifying with local KVK"
            )


def test_icar_only_appears_in_files_citing_real_icar_source():
    for path in _kb_markdown_files():
        text = path.read_text(encoding="utf-8")
        if "ICAR" in text:
            assert any(
                domain in text
                for domain in (
                    "iiss.res.in",
                    "icar-nbsslup.org.in",
                    "iiwm.res.in",
                    "nriipm.res.in",
                    "imdagrimet.gov.in",
                    "icar-iirr.org",
                    "icar.org.in",
                )
            ), f"ICAR mentioned in {path} without an official ICAR/institution URL citation"


def test_vector_store_reset_collection_clears_stale_chunks(tmp_path, monkeypatch):
    monkeypatch.setattr(
        "backend.app.rag.vector_store.settings",
        SimpleNamespace(CHROMA_PERSIST_DIR=str(tmp_path), CHROMA_COLLECTION_NAME="test_kb_reset"),
    )

    store = ChromaVectorStore()
    store.upsert_chunks(
        chunks=[{"chunk_id": "stale::chunk_0", "content": "old sample price ₹ 800", "source": "market/mandi_prices_sample.md"}],
        embeddings=[[0.1, 0.2, 0.3, 0.4]],
    )
    assert store.count == 1

    prev = store.reset_collection()
    assert prev == 1
    assert store.count == 0


def test_pipeline_ingest_directory_with_reset_replaces_stale_chunks(tmp_path, monkeypatch):
    monkeypatch.setattr(
        "backend.app.rag.vector_store.settings",
        SimpleNamespace(
            CHROMA_PERSIST_DIR=str(tmp_path / "chroma"),
            CHROMA_COLLECTION_NAME="test_kb_pipeline_reset",
        ),
    )

    kb_dir = tmp_path / "kb"
    kb_dir.mkdir()
    doc = kb_dir / "guide.md"
    doc.write_text("# Paddy Guide\n\nPaddy (Dhan) transplanted Rice practices.", encoding="utf-8")

    fake_embedder = MagicMock()
    fake_embedder.embed.side_effect = lambda texts: [[0.5, 0.5, 0.0, 0.0] for _ in texts]
    monkeypatch.setattr("backend.app.rag.pipeline.WatsonxEmbedder", lambda: fake_embedder)

    pipeline = RAGPipeline()
    # Seed stale chunk first
    pipeline._vector_store.upsert_chunks(
        chunks=[{"chunk_id": "old::chunk_0", "content": "stale text", "source": "old.md"}],
        embeddings=[[0.1, 0.1, 0.1, 0.1]],
    )
    assert pipeline._vector_store.count == 1

    count = pipeline.ingest_directory(kb_dir, reset=True)
    assert count == 1
    assert pipeline._vector_store.count == 1
