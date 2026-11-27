# Winter Smog Family Assistant - Spec

## Vertical
Families and communities in urban areas facing severe winter smog.

## Inputs
**Live (Open-Meteo Air Quality API, no key):** us_aqi, pm2_5, pm10 for the user's city.

**Household profile (form):**
- City
- Members: has_children, has_elderly, has_respiratory_condition (bool each)
- Commute: walk | cycle | two_wheeler | car | public_transport
- Cooking: lpg | induction | biomass
- Has_air_purifier (bool), windows: open | mostly_closed
- Burns_waste_or_uses_diesel_generator (bool)

## AQI bands (us_aqi)
0-50 Good, 51-100 Moderate, 101-150 Sensitive, 151-200 Unhealthy, 201-300 Very Unhealthy, 301+ Hazardous

## Output (3 sections + impact)
1. Daily routine: outdoor timing, mask advice, exercise indoors/outdoors
2. Indoor air hacks: ventilation timing, purifier use, cooking ventilation, DIY steps
3. Sustainable alternatives: commute swap, cooking swap, waste burning stop
4. Impact for each action: High / Medium / Low exposure or emission reduction, with a one-line reason

## Rules (examples, extend to ~10)
R1. us_aqi >= 151 AND (has_children OR has_elderly OR has_respiratory_condition) -> no outdoor exercise, N95 if going out.
R2. us_aqi >= 101 -> keep windows closed during rush hours (7-10am, 6-9pm), ventilate midday only when AQI lowest.
R3. Cooking = biomass -> top recommendation: switch to LPG/induction, run exhaust/open one window only while cooking. Impact: High (indoor).
R4. Commute = car AND us_aqi >= 101 -> suggest public transport/carpool for non-essential trips. Impact: Medium (community emission).
R5. Burns_waste = true -> stop, always High priority regardless of AQI.
R6. Has_purifier = false AND us_aqi >= 151 -> DIY: closed room + damp cloth dusting + indoor plants are low-impact, say so honestly; recommend a purifier for the child/elder's room first.
R7. us_aqi < 51 -> say plainly the air is fine, open windows, no fear-mongering.

## Impact honesty rule
Use qualitative High/Medium/Low with stated reasoning. No invented precise percentages.

## LLM role
Rules decide WHAT to recommend. Gemini only rewrites it in friendly language and answers follow-up questions, using the rule output + live data as context. It must not invent AQI values.