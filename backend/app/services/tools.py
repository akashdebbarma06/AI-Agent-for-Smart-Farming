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

# Verified district headquarters and coordinates for Tripura's 8 districts
# (Open-Meteo's GeoNames search omits several administrative district names such as Sepahijala).
TRIPURA_DISTRICT_HQ: Dict[str, str] = {
    "dhalai": "Ambassa",
    "gomati": "Udaipur",
    "khowai": "Khowai",
    "north tripura": "Dharmanagar",
    "sepahijala": "Bishramganj",
    "south tripura": "Belonia",
    "unakoti": "Kailashahar",
    "west tripura": "Agartala",
}

TRIPURA_DISTRICT_COORDS: Dict[str, Dict[str, Any]] = {
    "dhalai": {
        "name": "Dhalai (Ambassa)",
        "admin1": "Tripura",
        "country_code": "IN",
        "latitude": 23.92,
        "longitude": 91.84,
    },
    "gomati": {
        "name": "Gomati (Udaipur)",
        "admin1": "Tripura",
        "country_code": "IN",
        "latitude": 23.53,
        "longitude": 91.49,
    },
    "khowai": {
        "name": "Khowai",
        "admin1": "Tripura",
        "country_code": "IN",
        "latitude": 24.07,
        "longitude": 91.59,
    },
    "north tripura": {
        "name": "North Tripura (Dharmanagar)",
        "admin1": "Tripura",
        "country_code": "IN",
        "latitude": 24.36,
        "longitude": 92.16,
    },
    "sepahijala": {
        "name": "Sepahijala (Bishramganj)",
        "admin1": "Tripura",
        "country_code": "IN",
        "latitude": 23.6078,
        "longitude": 91.3473,
    },
    "south tripura": {
        "name": "South Tripura (Belonia)",
        "admin1": "Tripura",
        "country_code": "IN",
        "latitude": 23.25,
        "longitude": 91.45,
    },
    "unakoti": {
        "name": "Unakoti (Kailashahar)",
        "admin1": "Tripura",
        "country_code": "IN",
        "latitude": 24.33,
        "longitude": 92.00,
    },
    "west tripura": {
        "name": "West Tripura (Agartala)",
        "admin1": "Tripura",
        "country_code": "IN",
        "latitude": 23.83,
        "longitude": 91.28,
    },
}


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


def _search_open_meteo_place(
    client: httpx.Client,
    query: str,
    state_hint: Optional[str] = None,
) -> Optional[Dict[str, Any]]:
    """Run one Open-Meteo India-only geocoding request for *query*."""
    resp = client.get(
        GEOCODING_URL,
        params={
            "name": query,
            "count": 5,
            "language": "en",
            "format": "json",
            "countryCode": "IN",
        },
    )
    resp.raise_for_status()
    data = resp.json()
    return _pick_india_location(data.get("results") or [], state_hint=state_hint)


def _geocode_india(
    client: httpx.Client,
    location: str,
) -> Optional[Dict[str, Any]]:
    """Resolve an Indian district/city name to coordinates via search variants and Tripura HQ fallback."""
    if "," in location:
        district_part, state_part = [part.strip() for part in location.split(",", 1)]
    else:
        district_part, state_part = location.strip(), ""

    # 1. Try full "District, State" (or raw query)
    match = _search_open_meteo_place(client, location, state_hint=state_part or None)
    if match is not None:
        return match

    # 2. Try district/city name only with state hint
    if "," in location and district_part:
        match = _search_open_meteo_place(client, district_part, state_hint=state_part or None)
        if match is not None:
            return match

    # 3. Try district headquarters alias & verified coordinates for Tripura districts
    district_key = district_part.lower()
    state_lower = state_part.lower()
    if district_key in TRIPURA_DISTRICT_HQ and (not state_lower or "tripura" in state_lower):
        hq_name = TRIPURA_DISTRICT_HQ[district_key]
        if hq_name.lower() != district_key:
            match = _search_open_meteo_place(client, hq_name, state_hint=state_part or "Tripura")
            if match is not None:
                return match

        fallback = TRIPURA_DISTRICT_COORDS.get(district_key)
        if fallback is not None:
            return dict(fallback)

    return None


def get_weather(location: Optional[str] = None, language: str = "en") -> str:
    """Fetch real weather for an Indian district/city via Open-Meteo.

    Never invents weather data. Asks for the farmer's district if missing,
    and reports unavailability if Open-Meteo fails or the location is not
    found in India.
    """
    is_hindi = language == "hi"
    if location is None or not location.strip() or location.strip().lower() == "your region":
        if is_hindi:
            return (
                "कृपया भारत में अपने जिले या शहर का नाम बताएं "
                "(जैसे 'Sepahijala, Tripura' या 'Ludhiana'), ताकि मैं आपके क्षेत्र का ताजा मौसम पूर्वानुमान ला सकूँ।"
            )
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
                if is_hindi:
                    return (
                        f"मुझे भारत में '{clean_location}' नहीं मिल सका। "
                        "कृपया नाम की वर्तनी जांचें या अपने नजदीकी जिले का नाम लिखें।"
                    )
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

        if is_hindi:
            lines = [
                f"**ताजा मौसम पूर्वानुमान — {display_place}** (स्रोत: Open-Meteo)",
                f"- **तापमान:** {temp}°C",
            ]
            if humidity is not None:
                lines.append(f"- **नमी (Humidity):** {humidity}%")
            if wind is not None:
                lines.append(f"- **हवा की गति:** {wind} km/h")
            if precip is not None:
                lines.append(f"- **वर्तमान बारिश:** {precip} mm")

            daily = forecast_data.get("daily") or {}
            dates = daily.get("time") or []
            t_max = daily.get("temperature_2m_max") or []
            t_min = daily.get("temperature_2m_min") or []
            rain_sum = daily.get("precipitation_sum") or []

            if dates and len(dates) == len(t_max) == len(t_min) == len(rain_sum):
                lines.append("")
                lines.append("**आने वाले 3 दिनों का अनुमान:**")
                for day, hi, lo, rain in zip(dates, t_max, t_min, rain_sum):
                    lines.append(f"- {day}: {lo}°C से {hi}°C, बारिश: {rain} mm")

            lines.append("")
            lines.append(
                "नोट: बारिश या तेज हवा के समय छिड़काव न करें और स्थानीय सलाह के लिए अपने नजदीकी KVK से पुष्टि करें।"
            )
            return "\n".join(lines)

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
        if is_hindi:
            return (
                "अभी ताजा मौसम डेटा उपलब्ध नहीं है। कृपया भारत मौसम विज्ञान विभाग (IMD) की वेबसाइट "
                "या Meghdoot ऐप देखें, या थोड़ी देर बाद फिर कोशिश करें।"
            )
        return (
            "Live weather data is currently unavailable. Please check the India "
            "Meteorological Department (IMD) website or the Meghdoot app, or try again later."
        )


def get_mandi_prices(
    commodity: Optional[str] = None,
    location: Optional[str] = None,
    language: str = "en",
) -> str:
    """Inform the farmer that live mandi prices are not connected yet.

    Never quotes invented prices; directs farmers to AGMARKNET and e-NAM.
    """
    is_hindi = language == "hi"
    subject_parts = []
    if commodity and commodity.strip():
        subject_parts.append(commodity.strip() if is_hindi else f"for {commodity.strip()}")
    if location and location.strip():
        subject_parts.append(location.strip() if is_hindi else f"in {location.strip()}")
    subject = f" {' '.join(subject_parts)}" if subject_parts else ""

    if is_hindi:
        return (
            "**ताजा मंडी भाव अभी जुड़े नहीं हैं**\n\n"
            f"KrishiMitra AI में अभी{subject} के लाइव मंडी भाव उपलब्ध नहीं हैं, "
            "इसलिए मैं आज का सटीक APMC भाव नहीं बता सकता।\n\n"
            "ताजा और प्रमाणिक मंडी भाव देखने के लिए कृपया देखें:\n"
            "- **AGMARKNET:** https://agmarknet.gov.in\n"
            "- **e-NAM:** https://www.enam.gov.in\n\n"
            "आप अपनी नजदीकी APMC मंडी से भी आज का भाव पता कर सकते हैं।"
        )

    return (
        f"**Live Mandi Prices Not Connected Yet**\n\n"
        f"Live market prices{subject} are not connected in KrishiMitra AI yet, "
        f"so I cannot quote today's APMC rates.\n\n"
        f"For verified real-time mandi arrivals and prices, please check:\n"
        f"- **AGMARKNET:** https://agmarknet.gov.in\n"
        f"- **e-NAM (National Agriculture Market):** https://www.enam.gov.in\n\n"
        f"You can also confirm today's modal price directly at your local APMC mandi."
    )
