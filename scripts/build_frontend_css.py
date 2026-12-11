#!/usr/bin/env python3
"""
Minify frontend/css/style.css -> frontend/css/style.min.css without Node deps.

Usage:
    python scripts/build_frontend_css.py
"""

from __future__ import annotations

import re
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SRC_CSS = ROOT / "frontend" / "css" / "style.css"
OUT_CSS = ROOT / "frontend" / "css" / "style.min.css"


def minify_css(css: str) -> str:
    """Strip comments and unnecessary whitespace safely."""
    # Remove CSS /* ... */ comments
    text = re.sub(r"/\*[\s\S]*?\*/", "", css)
    # Collapse runs of whitespace
    text = re.sub(r"\s+", " ", text)
    # Remove space around structural tokens while keeping space inside values/selectors
    text = re.sub(r"\s*([{}:;,>~+])\s*", r"\1", text)
    # Remove trailing semicolons before closing brace
    text = text.replace(";}", "}")
    return text.strip() + "\n"


def main() -> None:
    raw = SRC_CSS.read_text(encoding="utf-8")
    minified = minify_css(raw)
    OUT_CSS.write_text(minified, encoding="utf-8")
    print(f"Built {OUT_CSS.relative_to(ROOT)} ({len(raw)} -> {len(minified)} bytes)")


if __name__ == "__main__":
    main()
