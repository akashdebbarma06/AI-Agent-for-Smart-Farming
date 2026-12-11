"""
Tests for backend/app/services/tools.py (Item 15: Open-Meteo weather + honest mandi notice).
"""

from __future__ import annotations

import re
from unittest.mock import MagicMock

import httpx

from backend.app.services import tools
from backend.app.services.tools import (
    FORECAST_URL,
    GEOCODING_URL,
    OPEN_METEO_TIMEOUT_SECONDS,
    get_mandi_prices,
    get_weather,
)


def test_get_weather_without_location_asks_for_district(monkeypatch):
    mock_client = MagicMock()
    monkeypatch.setattr(httpx, "Client", mock_client)

    for missing in (None, "", "   "):
        msg = get_weather(missing)
        assert "district" in msg.lower()
        assert "28°C" not in msg

    mock_client.assert_not_called()


def test_get_weather_uses_open_meteo_india_only_with_6s_timeout(monkeypatch):
    calls = []

    class FakeResponse:
        def __init__(self, payload):
            self._payload = payload

        def raise_for_status(self):
            return None

        def json(self):
            return self._payload

    class FakeClient:
        def __init__(self, timeout=None):
            calls.append(("init", timeout))

        def __enter__(self):
            return self

        def __exit__(self, *args):
            return False

        def get(self, url, params=None):
            calls.append(("get", url, params))
            if url == GEOCODING_URL:
                return FakeResponse(
                    {
                        "results": [
                            {
                                "name": "Chittoor",
                                "latitude": 13.2172,
                                "longitude": 79.1003,
                                "country_code": "IN",
                                "admin1": "Andhra Pradesh",
                            }
                        ]
                    }
                )
            if url == FORECAST_URL:
                return FakeResponse(
                    {
                        "current": {
                            "temperature_2m": 31.4,
                            "relative_humidity_2m": 58,
                            "wind_speed_10m": 12.5,
                            "precipitation": 0.0,
                        },
                        "daily": {
                            "time": ["2026-12-11", "2026-12-12"],
                            "temperature_2m_max": [32.0, 31.0],
                            "temperature_2m_min": [21.0, 20.5],
                            "precipitation_sum": [0.0, 1.2],
                        },
                    }
                )
            raise AssertionError(f"Unexpected URL: {url}")

    monkeypatch.setattr(httpx, "Client", FakeClient)

    result = get_weather("Chittoor")

    assert ("init", 6.0) in calls
    assert OPEN_METEO_TIMEOUT_SECONDS == 6.0
    geo_call = next(c for c in calls if c[0] == "get" and c[1] == GEOCODING_URL)
    assert geo_call[2]["countryCode"] == "IN"
    assert "Chittoor, Andhra Pradesh, India" in result
    assert "31.4°C" in result
    assert "58%" in result
    assert "12.5 km/h" in result
    assert "28°C" not in result


def test_get_weather_rejects_non_indian_locations(monkeypatch):
    class FakeResponse:
        def raise_for_status(self):
            return None

        def json(self):
            return {
                "results": [
                    {
                        "name": "Springfield",
                        "latitude": 39.78,
                        "longitude": -89.65,
                        "country_code": "US",
                        "admin1": "Illinois",
                    }
                ]
            }

    class FakeClient:
        def __init__(self, timeout=None):
            pass

        def __enter__(self):
            return self

        def __exit__(self, *args):
            return False

        def get(self, url, params=None):
            assert url == GEOCODING_URL
            return FakeResponse()

    monkeypatch.setattr(httpx, "Client", FakeClient)
    msg = get_weather("Springfield")
    assert "could not find" in msg.lower()
    assert "india" in msg.lower()


def test_get_weather_handles_api_failure_honestly(monkeypatch):
    class FailingClient:
        def __init__(self, timeout=None):
            pass

        def __enter__(self):
            return self

        def __exit__(self, *args):
            return False

        def get(self, url, params=None):
            raise httpx.ConnectTimeout("timed out")

    monkeypatch.setattr(httpx, "Client", FailingClient)
    msg = get_weather("Ludhiana")
    assert "unavailable" in msg.lower()
    assert "28°C" not in msg


def test_get_mandi_prices_does_not_invent_prices_and_points_to_official_portals():
    msg = get_mandi_prices(commodity="Wheat", location="Indore")
    assert "not connected" in msg.lower()
    assert "agmarknet" in msg.lower()
    assert "e-nam" in msg.lower()
    assert "₹" not in msg
    assert not re.search(r"\d", msg), f"Unexpected numeric value in mandi message: {msg}"
