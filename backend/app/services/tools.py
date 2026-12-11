"""
KrishiMitra AI — Agentic Tools.

Provides:
  - Real-time weather forecasts for Indian locations via Open-Meteo
    (geocoding-api.open-meteo.com + api.open-meteo.com, no API key required)
  - Honest status notice for mandi prices pointing farmers to AGMARKNET / e-NAM
"""

from __future__ import annotations

from typing import Any, Dict, List, Optional

import httpx

from backend.app.utils.logger import get_logger

logger = get_logger(__name__)

GEOCODING_URL = "https://geocoding-api.open-meteo.com/v1/search"
FORECAST_URL = "https://api.open-meteo.com/v1/forecast"
OPEN_METEO_TIMEOUT_SECONDS = 6.0


def _pick_india_location(
    results: List[Dict[str, Any]],
    state_hint: Optional[str] = None,
) -> Optional[Dict[str, Any]]:
    """Filter Open-Meteo geocoding results strictly to India (country_code == 'IN')."""
    india_results = [
        item
        for item in results
        if str(item.get("country_code", "")).upper() == "IN"
    ]
    if not india_results:
        return None

    if state_hint:
        hint_lower = state_hint.strip().lower()
        for item in india_results:
            admin1 = str(item.get("admin1", "")).lower()
            if hint_lower and hint_lower in admin1:
                return item

    return india_results[0]


def _geocode_india(
    client: httpx.Client,
    location: str,
) -> Optional[Dict[str, Any]]:
    """Resolve an Indian district/city name to coordinates via Open-Meteo."""
    resp = client.get(
        GEOCODING_URL,
        params={
            "name": location,
            "count": 5,
            "language": "en",
            "format": "json",
            "countryCode": "IN",
        },
    )
    resp.raise_for_status()
    data = resp.json()
    match = _pick_india_location(data.get("results") or [])
    if match is not None:
        return match

    # Open-Meteo often returns 0 hits for "City, State" strings; retry with city name + state hint
    if "," in location:
        city_part, state_part = [part.strip() for part in location.split(",", 1)]
        if city_part:
            resp = client.get(
                GEOCODING_URL,
                params={
                    "name": city_part,
                    "count": 5,
                    "language": "en",
                    "format": "json",
                    "countryCode": "IN",
                },
            )
            resp.raise_for_status()
            data = resp.json()
            return _pick_india_location(data.get("results") or [], state_hint=state_part)

    return None


def get_weather(location: Optional[str] = None) -> str:
    """Fetch real weather for an Indian district/city via Open-Meteo.

    Never invents weather data. Asks for the farmer's district if missing,
    and reports unavailability if Open-Meteo fails or the location is not
    found in India.
    """
    if location is None or not location.strip() or location.strip().lower() == "your region":
        return (
            "Please share your district or town name in India (for example, "
            "'Chittoor, Andhra Pradesh' or 'Ludhiana') so I can fetch the latest "
            "weather forecast for your area."
        )

    clean_location = location.strip()

    try:
        with httpx.Client(timeout=OPEN_METEO_TIMEOUT_SECONDS) as client:
            place = _geocode_india(client, clean_location)
            if place is None:
                return (
                    f"I could not find '{clean_location}' in India. "
                    "Please check the spelling or provide your nearest district name in India."
                )

            latitude = place["latitude"]
            longitude = place["longitude"]

            forecast_resp = client.get(
                FORECAST_URL,
                params={
                    "latitude": latitude,
                    "longitude": longitude,
                    "current": "temperature_2m,relative_humidity_2m,wind_speed_10m,precipitation",
                    "daily": "temperature_2m_max,temperature_2m_min,precipitation_sum",
                    "forecast_days": 3,
                    "timezone": "auto",
                },
            )
            forecast_resp.raise_for_status()
            forecast_data = forecast_resp.json()

        current = forecast_data.get("current") or {}
        temp = current.get("temperature_2m")
        humidity = current.get("relative_humidity_2m")
        wind = current.get("wind_speed_10m")
        precip = current.get("precipitation")

        if temp is None:
            raise ValueError("Missing temperature_2m in Open-Meteo response")

        place_name = place.get("name") or clean_location
        admin1 = place.get("admin1")
        display_place = f"{place_name}, {admin1}, India" if admin1 else f"{place_name}, India"

        lines = [
            f"**Live Weather Forecast — {display_place}** (Source: Open-Meteo)",
            f"- **Temperature:** {temp}°C",
        ]
        if humidity is not None:
            lines.append(f"- **Relative Humidity:** {humidity}%")
        if wind is not None:
            lines.append(f"- **Wind Speed:** {wind} km/h")
        if precip is not None:
            lines.append(f"- **Current Precipitation:** {precip} mm")

        daily = forecast_data.get("daily") or {}
        dates = daily.get("time") or []
        t_max = daily.get("temperature_2m_max") or []
        t_min = daily.get("temperature_2m_min") or []
        rain_sum = daily.get("precipitation_sum") or []

        if dates and len(dates) == len(t_max) == len(t_min) == len(rain_sum):
            lines.append("")
            lines.append("**3-Day Outlook:**")
            for day, hi, lo, rain in zip(dates, t_max, t_min, rain_sum):
                lines.append(f"- {day}: {lo}°C to {hi}°C, Precipitation: {rain} mm")

        lines.append("")
        lines.append(
            "Note: Avoid spraying pesticides during rain or strong winds, and confirm "
            "field-specific advisories with your local KVK."
        )
        return "\n".join(lines)

    except (httpx.HTTPError, KeyError, TypeError, ValueError) as exc:
        logger.warning("Weather lookup failed for location=%r: %s", clean_location, exc)
        return (
            "Live weather data is currently unavailable. Please check the India "
            "Meteorological Department (IMD) website or the Meghdoot app, or try again later."
        )


def get_mandi_prices(
    commodity: Optional[str] = None,
    location: Optional[str] = None,
) -> str:
    """Inform the farmer that live mandi prices are not connected yet.

    Never quotes invented prices; directs farmers to AGMARKNET and e-NAM.
    """
    subject_parts = []
    if commodity and commodity.strip():
        subject_parts.append(f"for {commodity.strip()}")
    if location and location.strip():
        subject_parts.append(f"in {location.strip()}")
    subject = f" {' '.join(subject_parts)}" if subject_parts else ""

    return (
        f"**Live Mandi Prices Not Connected Yet**\n\n"
        f"Live market prices{subject} are not connected in KrishiMitra AI yet, "
        f"so I cannot quote today's APMC rates.\n\n"
        f"For verified real-time mandi arrivals and prices, please check:\n"
        f"- **AGMARKNET:** https://agmarknet.gov.in\n"
        f"- **e-NAM (National Agriculture Market):** https://www.enam.gov.in\n\n"
        f"You can also confirm today's modal price directly at your local APMC mandi."
    )
