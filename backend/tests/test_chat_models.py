"""
Tests for ChatRequest validation rules (Item 12).
"""

from __future__ import annotations

import pytest
from pydantic import ValidationError

from backend.app.models.chat import ChatRequest


def test_question_too_short_after_stripping_is_rejected():
    with pytest.raises(ValidationError):
        ChatRequest(question="   ab   ")

    with pytest.raises(ValidationError):
        ChatRequest(question="   ")


def test_question_at_max_length_after_stripping_is_accepted():
    padded = "   " + ("x" * 500) + "   "
    req = ChatRequest(question=padded)
    assert len(req.question) == 500

    with pytest.raises(ValidationError):
        ChatRequest(question=" " + ("x" * 501) + " ")


def test_session_id_validation_length_and_safe_pattern():
    assert ChatRequest(question="Valid question?", session_id=None).session_id is None
    assert ChatRequest(question="Valid question?", session_id="abc_123-XYZ").session_id == "abc_123-XYZ"
    assert ChatRequest(question="Valid question?", session_id="a" * 64).session_id == "a" * 64

    for bad_sid in [
        "",
        "a" * 65,
        "bad session",
        "../etc/passwd",
        "<script>",
        "abc\nFAKE_LOG",
        "abc\n",
    ]:
        with pytest.raises(ValidationError):
            ChatRequest(question="Valid question?", session_id=bad_sid)


def test_location_optional_stripping_and_max_length():
    assert ChatRequest(question="Weather today?").location is None
    assert ChatRequest(question="Weather today?", location="   ").location is None
    assert ChatRequest(question="Weather today?", location="  Chittoor, AP  ").location == "Chittoor, AP"
    assert ChatRequest(question="Weather today?", location="x" * 100).location == "x" * 100

    with pytest.raises(ValidationError):
        ChatRequest(question="Weather today?", location="x" * 101)
