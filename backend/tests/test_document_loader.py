"""
Tests for backend/app/rag/document_loader.py security and resource limits (Item 9).
"""

from __future__ import annotations

import os
from pathlib import Path
from unittest.mock import MagicMock

import pytest
from pypdf import PdfWriter

from backend.app.rag import document_loader
from backend.app.rag.document_loader import (
    MAX_FILE_SIZE_BYTES,
    MAX_PDF_PAGES,
    _load_pdf_file,
    load_documents_from_directory,
)


def test_loads_valid_markdown_and_text_files(tmp_path):
    kb = tmp_path / "kb"
    kb.mkdir()
    (kb / "wheat.md").write_text("Wheat grows in Rabi season.", encoding="utf-8")
    (kb / "rice.txt").write_text("Rice grows in Kharif season.", encoding="utf-8")
    (kb / "ignored.csv").write_text("a,b\n1,2", encoding="utf-8")

    docs = load_documents_from_directory(kb)
    sources = {d["source"] for d in docs}
    assert sources == {"wheat.md", "rice.txt"}


def test_skips_files_over_5mb(tmp_path):
    kb = tmp_path / "kb"
    kb.mkdir()
    (kb / "small.txt").write_text("Small valid document.", encoding="utf-8")

    oversized = kb / "huge.txt"
    oversized.write_bytes(b"a" * (MAX_FILE_SIZE_BYTES + 1))

    docs = load_documents_from_directory(kb)
    assert [d["source"] for d in docs] == ["small.txt"]


def test_skips_pdfs_over_200_pages(tmp_path):
    pdf_path = tmp_path / "too_many_pages.pdf"
    writer = PdfWriter()
    for _ in range(MAX_PDF_PAGES + 1):
        writer.add_blank_page(width=72, height=72)
    with open(pdf_path, "wb") as f:
        writer.write(f)

    assert _load_pdf_file(pdf_path) == ""

    kb = tmp_path / "kb"
    kb.mkdir()
    pdf_path.rename(kb / "big.pdf")
    (kb / "ok.md").write_text("Valid markdown guide.", encoding="utf-8")

    docs = load_documents_from_directory(kb)
    assert [d["source"] for d in docs] == ["ok.md"]


def test_skips_symlinks_pointing_outside_knowledge_base(tmp_path, monkeypatch):
    kb = tmp_path / "kb"
    kb.mkdir()
    (kb / "safe.md").write_text("Safe agronomic document.", encoding="utf-8")

    outside_file = tmp_path / "secret.txt"
    outside_file.write_text("SECRET_OUTSIDE_DATA", encoding="utf-8")

    link_path = kb / "escape.txt"
    try:
        os.symlink(outside_file, link_path)
        created_real_symlink = True
    except OSError:
        # Windows without Developer Mode/Admin privilege: create a normal placeholder
        # and simulate Path.resolve returning the outside path.
        link_path.write_text("placeholder", encoding="utf-8")
        created_real_symlink = False

    if not created_real_symlink:
        orig_resolve = Path.resolve

        def fake_resolve(self, strict=False):
            if self.name == "escape.txt":
                return outside_file
            return orig_resolve(self, strict=strict)

        monkeypatch.setattr(Path, "resolve", fake_resolve)

    docs = load_documents_from_directory(kb)
    assert [d["source"] for d in docs] == ["safe.md"]
    assert all("SECRET_OUTSIDE_DATA" not in d["content"] for d in docs)
