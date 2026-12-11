# Security Policy

## Supported Versions

Security updates are applied to the latest state of the `main` branch.

| Version / Branch | Supported |
| ---------------- | --------- |
| `main`           | Yes       |

## Reporting a Vulnerability

Please **do not** report security vulnerabilities through public GitHub issues.

Instead, please report suspected vulnerabilities privately using GitHub Private
Vulnerability Reporting (Security Advisories) on the repository:
`https://github.com/akashdebbarma06/AI-Agent-for-Smart-Farming/security/advisories/new`

Please include:
- A clear description of the vulnerability and potential impact
- Steps to reproduce or a minimal proof of concept
- Affected file(s) or endpoint(s), if known

We aim to acknowledge reports within 72 hours and coordinate a fix before public disclosure.

## Production Security Hardening Checklist

Before deploying KrishiMitra AI publicly:
1. Set `REQUIRE_AUTH=true` and configure `FIREBASE_SERVICE_ACCOUNT_JSON`.
2. Set `CORS_ORIGINS` strictly to your deployed frontend origin(s) (never `["*"]`).
3. Keep `IBM_WATSONX_API_KEY`, `.env`, and service account JSON out of version control.
4. Keep rate limiting enabled (`RATE_LIMIT_REQUESTS`, `RATE_LIMIT_WINDOW_SECONDS`) to protect IBM watsonx.ai quota.
