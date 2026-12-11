"""
Tests for repository hygiene: gitignore rules, untracked ChromaDB, etc.
"""

from __future__ import annotations

import shutil
import subprocess
from pathlib import Path

import pytest

REPO_ROOT = Path(__file__).resolve().parents[2]


def test_chroma_db_is_gitignored_keeping_gitkeep():
    gitignore = (REPO_ROOT / ".gitignore").read_text(encoding="utf-8")
    lines = [line.strip() for line in gitignore.splitlines()]
    assert "data/chroma_db/*" in lines
    assert "!data/chroma_db/.gitkeep" in lines
    assert (REPO_ROOT / "data" / "chroma_db" / ".gitkeep").is_file()


@pytest.mark.skipif(shutil.which("git") is None, reason="git not available")
def test_chroma_db_binaries_not_tracked_in_git():
    proc = subprocess.run(
        ["git", "ls-files", "data/chroma_db"],
        cwd=REPO_ROOT,
        capture_output=True,
        text=True,
        check=True,
    )
    tracked = [line.strip() for line in proc.stdout.splitlines() if line.strip()]
    assert tracked == ["data/chroma_db/.gitkeep"]


def test_gitignore_does_not_ignore_tests_and_ignores_env_variants():
    gitignore = (REPO_ROOT / ".gitignore").read_text(encoding="utf-8")
    lines = [line.strip() for line in gitignore.splitlines()]
    assert "test_*.py" not in lines
    assert ".env.*" in lines
    assert "!.env.example" in lines


@pytest.mark.skipif(shutil.which("git") is None, reason="git not available")
def test_git_check_ignore_for_tests_and_env_files():
    # New test files must NOT be ignored
    test_check = subprocess.run(
        ["git", "check-ignore", "backend/tests/test_repo_hygiene.py"],
        cwd=REPO_ROOT,
        capture_output=True,
        text=True,
    )
    assert test_check.returncode == 1

    # .env.production must be ignored, .env.example must NOT be ignored
    env_prod = subprocess.run(
        ["git", "check-ignore", ".env.production"],
        cwd=REPO_ROOT,
        capture_output=True,
        text=True,
    )
    assert env_prod.returncode == 0

    env_example = subprocess.run(
        ["git", "check-ignore", ".env.example"],
        cwd=REPO_ROOT,
        capture_output=True,
        text=True,
    )
    assert env_example.returncode == 1


def test_backend_package_init_exists_and_imports():
    init_file = REPO_ROOT / "backend" / "__init__.py"
    assert init_file.is_file()
    import backend
    assert hasattr(backend, "__file__") and backend.__file__ is not None


def test_license_and_security_policy_exist():
    license_text = (REPO_ROOT / "LICENSE").read_text(encoding="utf-8")
    assert "MIT License" in license_text
    assert "Permission is hereby granted, free of charge" in license_text

    security_text = (REPO_ROOT / "SECURITY.md").read_text(encoding="utf-8")
    assert "Reporting a Vulnerability" in security_text
    assert "REQUIRE_AUTH=true" in security_text


def test_ci_workflow_has_read_permissions_and_pip_audit():
    import yaml

    ci_data = yaml.safe_load(
        (REPO_ROOT / ".github" / "workflows" / "ci.yml").read_text(encoding="utf-8")
    )
    assert ci_data.get("permissions") == {"contents": "read"}

    jobs = ci_data["jobs"]
    assert "test" in jobs and "audit" in jobs

    test_job = jobs["test"]
    assert not test_job.get("needs")
    test_cmds = "\n".join(step.get("run", "") for step in test_job["steps"])
    assert "pip-audit" not in test_cmds
    assert "backend/requirements-dev.txt" in test_cmds
    assert "pytest backend/tests/" in test_cmds

    audit_job = jobs["audit"]
    assert not audit_job.get("continue-on-error")
    assert all(not step.get("continue-on-error") for step in audit_job["steps"])
    audit_cmds = "\n".join(step.get("run", "") for step in audit_job["steps"])
    assert "pip-audit -r backend/requirements.txt" in audit_cmds


def test_production_requirements_exclude_dev_tools_and_pin_fixed_deps():
    for req_path in (REPO_ROOT / "requirements.txt", REPO_ROOT / "backend" / "requirements.txt"):
        text = req_path.read_text(encoding="utf-8")
        lines = [
            line.strip().lower()
            for line in text.splitlines()
            if line.strip() and not line.strip().startswith("#")
        ]
        assert not any(line.startswith("pytest") for line in lines), req_path.name
        assert any(line.startswith("pypdf>=7.0.0") for line in lines), req_path.name
        assert any(line.startswith("langchain-text-splitters>=1.1.2") for line in lines), req_path.name

    dev_text = (REPO_ROOT / "backend" / "requirements-dev.txt").read_text(encoding="utf-8").lower()
    assert "pytest>=" in dev_text
    assert "pytest-asyncio>=" in dev_text
    assert "pytest-cov>=" in dev_text


def test_readme_documents_security_controls_and_removes_stub_weather_claims():
    readme = (REPO_ROOT / "README.md").read_text(encoding="utf-8")
    assert "REQUIRE_AUTH" in readme
    assert "RATE_LIMIT_REQUESTS" in readme
    assert "CORS_ORIGINS" in readme
    assert "Open-Meteo" in readme
    assert "(stub tools)" not in readme
    assert "demo/stubbed data" not in readme
