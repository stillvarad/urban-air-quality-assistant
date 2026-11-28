# Winter Smog Family Assistant

A calm, print-inspired **Morning Air Bulletin** for urban families and communities facing severe winter smog. It pairs live air-quality data with a deterministic household rules engine and an optional, grounded Gemini day-plan timeline.

## Vertical

**Families and communities in urban areas facing severe winter smog** (with default real-world framing for Indian cities such as Pune and Delhi).

## Approach & Logic

**Rules decide WHAT to recommend; Gemini only schedules and explains them.**

### AQI Bands (`us_aqi`)

| Band | US AQI Range | Family Meaning |
| --- | --- | --- |
| Good | `0–50` | Air is fine; normal outdoor activity and open windows |
| Moderate | `51–100` | Acceptable for most; sensitive members watch heavy exertion |
| Sensitive | `101–150` | Scale back prolonged outdoor exertion for vulnerable members |
| Unhealthy | `151–200` | Vulnerable members avoid outdoor exercise; N95 if stepping out |
| Very Unhealthy | `201–300` | Whole household avoids outdoor exertion; N95 for essential trips |
| Hazardous | `301+` | Severe advisory; keep doors/windows sealed and filter bedrooms |

### Core Rules (`src/logic/recommend.ts`)

| Rule | Condition | Section | Impact |
| --- | --- | --- | --- |
| R1 | `151 <= us_aqi <= 200` and vulnerable members (`has_children`, `has_elderly`, `has_respiratory_condition`) | Routine | `High` |
| R2 | `us_aqi >= 101` -> close windows during rush hours (`7–10am`, `6–9pm`), ventilate during computed lowest-AQI window (or keep shut if `201+`) | Indoor | `High` (if `windows === 'open'`) / `Medium` |
| R3 | `cooking === 'biomass'` -> top recommendation to switch to LPG/induction + run exhaust/single window only while cooking | Indoor & Sustainable | `High` |
| R4 | `commute === 'car'` and `us_aqi >= 101` -> public transport/carpool for non-essential trips | Sustainable | `Medium` |
| R5 | `burns_waste_or_uses_diesel_generator === true` -> stop immediately regardless of AQI | Sustainable | `High` |
| R6 | `has_air_purifier === false` and `us_aqi >= 151` -> prioritize HEPA purifier for vulnerable member's room + honest `Low`-impact DIY steps | Indoor | `High` / `Low` |
| R7 | `us_aqi < 51` -> plain reassurance, open windows, no fear-mongering | Routine & Indoor | `Low` |
| R8 | `us_aqi >= 201` -> whole household avoids outdoor exertion + N95 for essential trips (`High`); `151–200` non-vulnerable shifts intense cardio indoors (`Medium`) | Routine | `High` / `Medium` |
| R9 | `51–150` routine scaling by band and vulnerability | Routine | `Medium` / `Low` |
| R10 | Exposed commute (`walk`, `cycle`, `two_wheeler`) at `us_aqi >= 101` -> N95 mask and avoid arterial traffic | Routine | `High` (`151+`) / `Medium` |
| R11 | `has_air_purifier === true` and `us_aqi >= 101` -> continuous bedroom filtration with doors/windows closed | Indoor | `High` |
| R12 | `cooking === 'lpg'` and `us_aqi >= 101` -> kitchen exhaust/cracked window only while cooking | Indoor | `Medium` |

### Dominant Pollutant & Ventilation Windows

- **Dominant Pollutant (`src/logic/dominantPollutant.ts`)**: Compares Open-Meteo `us_aqi_pm2_5`, `us_aqi_pm10`, `us_aqi_nitrogen_dioxide`, and `us_aqi_ozone` to identify the highest sub-index. Explanations use particulate wording only when PM2.5 or PM10 drives the AQI, and ozone or nitrogen dioxide wording when those gases drive it.
- **Ventilation Windows (`src/logic/bestWindow.ts`)**: Computes separate `{ restOfToday, tomorrow, nextUpcoming }` 2-hour contiguous windows strictly from upcoming hours in the city's local timezone (`utc_offset_seconds`). Labels the window **Lowest-AQI window** when average AQI ≥ 151 and **Best window** otherwise.

## How It Works (Architecture)

1. **Client (`src/App.tsx`, `src/services/airQuality.ts`)**: Geocodes the city and fetches current + 48-hour forecast data from Open-Meteo (`timezone=auto`, no API key) with a 10-minute in-memory TTL cache and `AbortController` cancellation.
2. **Pure Rules & Forecast (`src/logic/`)**: Computes recommendations, dominant pollutant, and ventilation windows deterministically on both client and server.
3. **Serverless Day Plan (`api/plan.ts`)**: Deployed as a Vercel serverless function (and served locally via Vite dev middleware in `vite.config.ts`). Validates/whitelists `{ city, household, language }` (`en | hi | mr`), re-fetches Open-Meteo air data server-side (never trusting client numbers), recomputes rules and city-local windows, calls the Gemini REST API, and enforces unique steps and exact ventilation window times.

## How to Run & Test

```bash
npm install
npm run dev      # Starts Vite dev server + local /api/plan middleware
npm test         # Runs Vitest unit & API tests
npm run lint     # Runs oxlint
npm run build    # Type-checks (tsc -b) and builds production bundle
```

## Environment Variables

Configure these in `.env` locally (never commit `.env`) and in Vercel Project Settings for production:

- `GEMINI_API_KEY`: Google Gemini API key used by `api/plan.ts`
- `GEMINI_MODEL`: Gemini model name (e.g. `gemini-2.5-flash`)

## Assumptions & Limitations

- **Modelled estimates**: Open-Meteo / CAMS data is a modelled regional estimate and may under-read localized street-level peaks in dense urban areas.
- **Averaged AQI**: US AQI and hourly forecast values represent averaged concentrations rather than instantaneous sensor spikes.
- **Qualitative impact**: Recommendations report qualitative `High` / `Medium` / `Low` impact with stated reasoning; no invented percentages or statistics are used.
- **Translated day plans**: English, Hindi (`hi`), and Marathi (`mr`) day-plan timelines are generated by Gemini from the verified rule output; translation phrasing quality depends on the configured model.
