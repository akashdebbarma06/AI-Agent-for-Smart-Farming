"""
KrishiMitra AI — Firebase Authentication Middleware.

Provides:
  - Firebase Admin SDK initialization
  - FastAPI dependency for verifying Firebase ID tokens
  - Fail-closed token validation (401 on invalid tokens, 503 when auth is
    required but Firebase Admin is not configured)

The Firebase service account credentials can be provided via:
  1. FIREBASE_SERVICE_ACCOUNT_JSON env var (JSON string)
  2. GOOGLE_APPLICATION_CREDENTIALS env var (file path)
  3. Default GCP credentials when running with an explicit project ID
"""

from __future__ import annotations

import json
import os
from typing import Optional

from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer

from backend.app.config.settings import settings
from backend.app.utils.logger import get_logger

logger = get_logger(__name__)

# --------------------------------------------------------------------------
# Firebase Admin initialization (lazy, singleton)
# --------------------------------------------------------------------------

_firebase_app = None
_firebase_initialized = False
_firebase_available = False

security = HTTPBearer(auto_error=False)


def _init_firebase() -> bool:
    """Initialize Firebase Admin SDK once. Returns True if successful."""
    global _firebase_app, _firebase_initialized, _firebase_available

    if _firebase_initialized:
        return _firebase_available

    _firebase_initialized = True

    try:
        import firebase_admin
        from firebase_admin import credentials as fb_credentials

        # Check if already initialized with a valid project/credential
        try:
            existing_app = firebase_admin.get_app()
            if getattr(existing_app, "project_id", None):
                _firebase_app = existing_app
                _firebase_available = True
                logger.info("Firebase Admin SDK already initialized.")
                return True
        except ValueError:
            pass

        # Try FIREBASE_SERVICE_ACCOUNT_JSON env var (JSON string)
        sa_json = os.environ.get("FIREBASE_SERVICE_ACCOUNT_JSON", "")
        if sa_json:
            try:
                sa_dict = json.loads(sa_json)
                cred = fb_credentials.Certificate(sa_dict)
                _firebase_app = firebase_admin.initialize_app(cred)
                _firebase_available = True
                logger.info("Firebase Admin SDK initialized from FIREBASE_SERVICE_ACCOUNT_JSON.")
                return True
            except (json.JSONDecodeError, ValueError) as e:
                logger.error("Failed to parse FIREBASE_SERVICE_ACCOUNT_JSON: %s", e)
                return False

        # Try GOOGLE_APPLICATION_CREDENTIALS env var (file path)
        ga_creds = os.environ.get("GOOGLE_APPLICATION_CREDENTIALS", "")
        if ga_creds and os.path.isfile(ga_creds):
            cred = fb_credentials.Certificate(ga_creds)
            _firebase_app = firebase_admin.initialize_app(cred)
            _firebase_available = True
            logger.info("Firebase Admin SDK initialized from GOOGLE_APPLICATION_CREDENTIALS.")
            return True

        # Try default credentials only if GCP ADC and a project ID are actually present
        try:
            import google.auth

            creds, adc_project = google.auth.default()
            resolved_project = (
                adc_project
                or os.environ.get("FIREBASE_PROJECT_ID")
                or os.environ.get("GOOGLE_CLOUD_PROJECT")
            )
            if creds is not None and resolved_project:
                _firebase_app = firebase_admin.initialize_app(
                    options={"projectId": resolved_project}
                )
                _firebase_available = True
                logger.info("Firebase Admin SDK initialized with default credentials.")
                return True
        except Exception:
            pass

        logger.warning(
            "Firebase Admin SDK NOT configured. Auth verification is DISABLED. "
            "Set FIREBASE_SERVICE_ACCOUNT_JSON or GOOGLE_APPLICATION_CREDENTIALS "
            "to enable server-side token verification."
        )
        return False

    except ImportError:
        logger.warning(
            "firebase-admin package not installed. Auth verification is DISABLED. "
            "Run: pip install firebase-admin"
        )
        return False


def verify_firebase_token(id_token: str) -> Optional[dict]:
    """Verify a Firebase ID token and return the decoded claims.

    Returns None if verification fails or Firebase is not configured.
    """
    if not _init_firebase() or not _firebase_available:
        return None

    try:
        from firebase_admin import auth as fb_auth
        decoded = fb_auth.verify_id_token(id_token)
        return decoded
    except Exception as e:
        logger.warning("Firebase token verification failed: %s", e)
        return None


# --------------------------------------------------------------------------
# FastAPI Dependency
# --------------------------------------------------------------------------

async def get_current_user(
    credentials: Optional[HTTPAuthorizationCredentials] = Depends(security),
) -> Optional[dict]:
    """FastAPI dependency that extracts and verifies the Firebase ID token.

    Behaviour:
      - If REQUIRE_AUTH is True and Firebase is not configured: raises 503.
      - If REQUIRE_AUTH is True and no token is provided: raises 401.
      - If a token is provided (regardless of REQUIRE_AUTH) and is invalid or
        unverifiable: raises 401 (never fails open as anonymous).
      - If REQUIRE_AUTH is False and no token is provided: returns None
        (anonymous local dev mode).
    """
    require_auth = bool(getattr(settings, "REQUIRE_AUTH", False))

    if require_auth and not _init_firebase():
        logger.error("REQUIRE_AUTH is enabled, but Firebase Admin SDK is not configured.")
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Authentication service is not configured.",
        )

    if credentials is None:
        if require_auth:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Authentication required.",
                headers={"WWW-Authenticate": "Bearer"},
            )
        return None

    token = credentials.credentials.strip()
    if not token:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or expired authentication token.",
            headers={"WWW-Authenticate": "Bearer"},
        )

    decoded = verify_firebase_token(token)
    if decoded is None:
        logger.warning("Invalid or expired Firebase token received.")
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or expired authentication token.",
            headers={"WWW-Authenticate": "Bearer"},
        )

    return decoded
