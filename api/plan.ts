import {
  findBestVentilationWindows,
  type BestWindowResult,
  type BestWindowsResult,
} from '../src/logic/bestWindow.js';
import {
  getDominantPollutant,
  type DominantPollutantResult,
} from '../src/logic/dominantPollutant.js';
import {
  getAqiBand,
  getRecommendations,
  type CommuteMode,
  type CookingFuel,
  type HouseholdProfile,
  type RecommendationsResult,
  type WindowState,
} from '../src/logic/recommend.js';
import {
  AirQualityError,
  fetchAirQualityForCity,
  getCityNow,
  type AirData,
} from '../src/services/airQuality.js';

export type PlanLanguage = 'en' | 'hi' | 'mr';

export interface DayPlanStep {
  time: string;
  action: string;
  impact: string;
}

export interface DayPlanResponse {
  steps: DayPlanStep[];
}

export interface ValidatedPlanRequest {
  city: string;
  language: PlanLanguage;
  household: HouseholdProfile;
}

export interface ApiRequest {
  method?: string;
  body?: unknown;
}

export interface ApiResponse {
  status: (code: number) => ApiResponse;
  json: (payload: unknown) => void;
  setHeader?: (name: string, value: string) => void;
}

const VALID_LANGUAGES = new Set<PlanLanguage>(['en', 'hi', 'mr']);
const VALID_COMMUTES = new Set<CommuteMode>([
  'walk',
  'cycle',
  'two_wheeler',
  'car',
  'public_transport',
]);
const VALID_COOKING = new Set<CookingFuel>(['lpg', 'induction', 'biomass']);
const VALID_WINDOWS = new Set<WindowState>(['open', 'mostly_closed']);

const LANGUAGE_NAMES: Record<PlanLanguage, string> = {
  en: 'English',
  hi: 'Hindi (in Devanagari script)',
  mr: 'Marathi (in Devanagari script)',
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * Validates and whitelists the incoming request body for /api/plan.
 */
export function validatePlanRequest(
  rawBody: unknown,
): { ok: true; data: ValidatedPlanRequest } | { ok: false; error: string } {
  let parsed: unknown = rawBody;
  if (typeof rawBody === 'string') {
    try {
      parsed = JSON.parse(rawBody);
    } catch {
      return { ok: false, error: 'Request body must be valid JSON.' };
    }
  }

  if (!isRecord(parsed)) {
    return { ok: false, error: 'Request body must be a JSON object.' };
  }

  const rawCity = parsed.city;
  if (
    typeof rawCity !== 'string' ||
    rawCity.trim().length === 0 ||
    rawCity.trim().length > 100
  ) {
    return {
      ok: false,
      error: 'A valid city name (1-100 characters) is required.',
    };
  }

  const rawLang = parsed.language;
  if (
    typeof rawLang !== 'string' ||
    !VALID_LANGUAGES.has(rawLang as PlanLanguage)
  ) {
    return { ok: false, error: 'Language must be one of: en, hi, mr.' };
  }

  const rawHousehold = parsed.household;
  if (!isRecord(rawHousehold)) {
    return { ok: false, error: 'Household profile object is required.' };
  }

  const {
    has_children,
    has_elderly,
    has_respiratory_condition,
    commute,
    cooking,
    has_air_purifier,
    windows,
    burns_waste_or_uses_diesel_generator,
  } = rawHousehold;

  if (
    typeof has_children !== 'boolean' ||
    typeof has_elderly !== 'boolean' ||
    typeof has_respiratory_condition !== 'boolean' ||
    typeof has_air_purifier !== 'boolean' ||
    typeof burns_waste_or_uses_diesel_generator !== 'boolean'
  ) {
    return {
      ok: false,
      error: 'Household boolean flags must all be booleans.',
    };
  }

  if (
    typeof commute !== 'string' ||
    !VALID_COMMUTES.has(commute as CommuteMode)
  ) {
    return { ok: false, error: 'Invalid commute mode.' };
  }

  if (
    typeof cooking !== 'string' ||
    !VALID_COOKING.has(cooking as CookingFuel)
  ) {
    return { ok: false, error: 'Invalid cooking fuel.' };
  }

  if (
    typeof windows !== 'string' ||
    !VALID_WINDOWS.has(windows as WindowState)
  ) {
    return { ok: false, error: 'Invalid windows setting.' };
  }

  const city = rawCity.trim();

  return {
    ok: true,
    data: {
      city,
      language: rawLang as PlanLanguage,
      household: {
        city,
        has_children,
        has_elderly,
        has_respiratory_condition,
        commute: commute as CommuteMode,
        cooking: cooking as CookingFuel,
        has_air_purifier,
        windows: windows as WindowState,
        burns_waste_or_uses_diesel_generator,
      },
    },
  };
}

/**
 * Builds the system and user prompts for Gemini from verified air data,
 * dominant pollutant, rule-based recommendations, and both ventilation windows.
 */
export function buildPlanPrompts(params: {
  airData: AirData;
  household: HouseholdProfile;
  recommendations: RecommendationsResult;
  windows: BestWindowsResult;
  dominant: DominantPollutantResult | null;
  language: PlanLanguage;
  now?: Date;
}): { systemPrompt: string; userPrompt: string } {
  const {
    airData,
    household,
    recommendations,
    windows,
    dominant,
    language,
    now = new Date(),
  } = params;
  const band = getAqiBand(airData.us_aqi);
  const languageName = LANGUAGE_NAMES[language];
  const currentHour = `${String(now.getHours()).padStart(2, '0')}:00`;

  const systemPrompt = [
    'You are the Winter Smog Family Assistant.',
    `Build a schedule starting at the current hour (${currentHour}) through 22:00 today, followed by one final line for tomorrow's best window (if provided), using ONLY the provided data, rule-based recommendations, and ventilation windows.`,
    'Rules you MUST follow:',
    '1. Every step must have "time", "action" (one concise line), and "impact" (one concise line on its direct qualitative impact for this household, with no invented percentages or statistics).',
    '2. Each step must be distinct—never repeat the same action across two steps.',
    '3. For the ventilation step, copy the exact "time" string from the provided next_upcoming_window (do not invent or alter the hours).',
    '4. Explicitly reflect the household commute mode, whether they have a HEPA air purifier, and the dominant pollutant.',
    '5. Never invent AQI values, pollutant readings, or statistics, and never contradict the provided best ventilation window.',
    '6. Stay strictly on air quality and household health.',
    `7. Respond entirely in ${languageName}.`,
    '8. Return valid JSON matching exactly: {"steps":[{"time":"...","action":"...","impact":"..."}]}.',
  ].join('\n');

  const formatWindowPayload = (w: BestWindowResult | null) =>
    w
      ? {
          exact_time_label: w.windowLabel,
          time_range: w.timeRange,
          day_label: w.dayLabel,
          average_aqi: w.averageAqi,
          band: w.band,
          guidance: w.summary,
        }
      : null;

  const contextPayload = {
    city: airData.city,
    country: airData.country,
    current_hour: currentHour,
    current: {
      us_aqi: Math.round(airData.us_aqi),
      band,
      pm2_5: airData.pm2_5,
      pm10: airData.pm10,
      dominant_pollutant: dominant
        ? {
            key: dominant.key,
            label: dominant.label,
            is_particulate: dominant.isParticulate,
            summary: dominant.drivenText,
          }
        : null,
    },
    ventilation_windows: {
      rest_of_today: formatWindowPayload(windows.restOfToday),
      tomorrow: formatWindowPayload(windows.tomorrow),
      next_upcoming_window: formatWindowPayload(windows.nextUpcoming),
    },
    household: {
      ...household,
      commute: household.commute,
      has_air_purifier: household.has_air_purifier,
    },
    rule_based_recommendations: recommendations,
  };

  const userPrompt = `Create a schedule from ${currentHour} to 22:00 today plus one line for tomorrow's window in ${languageName} using this verified data:\n${JSON.stringify(contextPayload, null, 2)}`;

  return { systemPrompt, userPrompt };
}

/**
 * Parses and validates the JSON shape { steps: [{ time, action, impact }] }.
 */
export function parseAndValidatePlanResponse(rawText: string): DayPlanResponse {
  const cleaned = rawText
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/, '')
    .trim();

  let parsed: unknown;
  try {
    parsed = JSON.parse(cleaned);
  } catch {
    throw new Error('Model response was not valid JSON.');
  }

  if (
    !isRecord(parsed) ||
    !Array.isArray(parsed.steps) ||
    parsed.steps.length === 0
  ) {
    throw new Error('Model response must contain a non-empty steps array.');
  }

  const steps: DayPlanStep[] = [];
  for (const item of parsed.steps) {
    if (!isRecord(item)) {
      throw new Error('Each step must be an object.');
    }
    if (
      typeof item.time !== 'string' ||
      item.time.trim().length === 0 ||
      typeof item.action !== 'string' ||
      item.action.trim().length === 0 ||
      typeof item.impact !== 'string' ||
      item.impact.trim().length === 0
    ) {
      throw new Error(
        'Each step must include non-empty time, action, and impact strings.',
      );
    }
    steps.push({
      time: item.time.trim(),
      action: item.action.trim(),
      impact: item.impact.trim(),
    });
  }

  return { steps };
}

/**
 * Enforces unique step actions and ensures any ventilation step's time
 * matches the server-computed ventilation window.
 */
export function enforcePlanConstraints(
  plan: DayPlanResponse,
  nextWindow: BestWindowResult | null,
): DayPlanResponse {
  const seenActions = new Set<string>();
  const deduped: DayPlanStep[] = [];

  for (const step of plan.steps) {
    const normalized = step.action.trim().toLowerCase();
    if (seenActions.has(normalized)) {
      continue;
    }
    seenActions.add(normalized);

    let time = step.time;
    const isVentilationStep = /ventilat|open window|air out/i.test(
      `${step.action} ${step.impact}`,
    );

    if (
      isVentilationStep &&
      nextWindow &&
      !time.includes(nextWindow.timeRange)
    ) {
      time = nextWindow.windowLabel;
    }

    deduped.push({
      time,
      action: step.action,
      impact: step.impact,
    });
  }

  return { steps: deduped };
}

export default async function handler(
  req: ApiRequest,
  res: ApiResponse,
): Promise<void> {
  if (req.method !== 'POST') {
    res.setHeader?.('Allow', 'POST');
    res.status(405).json({ error: 'Method not allowed. Use POST.' });
    return;
  }

  const validation = validatePlanRequest(req.body);
  if (!validation.ok) {
    res.status(400).json({ error: validation.error });
    return;
  }

  const apiKey = process.env.GEMINI_API_KEY;
  const model = process.env.GEMINI_MODEL;
  if (!apiKey || !model) {
    res.status(500).json({ error: 'Server Gemini configuration is missing.' });
    return;
  }

  const { city, household, language } = validation.data;

  let airData: AirData;
  try {
    airData = await fetchAirQualityForCity(city);
  } catch (err) {
    if (err instanceof AirQualityError && err.code === 'CITY_NOT_FOUND') {
      res.status(404).json({ error: err.message });
      return;
    }
    const message =
      err instanceof Error ? err.message : 'Failed to fetch air quality data.';
    res.status(502).json({ error: message });
    return;
  }

  const now = getCityNow(airData);
  const recommendations = getRecommendations(airData, household, now);
  const windows = findBestVentilationWindows(airData.hourly, 2, now);
  const dominant = getDominantPollutant(airData.pollutant_aqi);
  const { systemPrompt, userPrompt } = buildPlanPrompts({
    airData,
    household,
    recommendations,
    windows,
    dominant,
    language,
    now,
  });

  const geminiUrl =
    `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent` +
    `?key=${encodeURIComponent(apiKey)}`;

  let geminiResponse: Response;
  try {
    geminiResponse = await fetch(geminiUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        systemInstruction: {
          parts: [{ text: systemPrompt }],
        },
        contents: [
          {
            role: 'user',
            parts: [{ text: userPrompt }],
          },
        ],
        generationConfig: {
          temperature: 0.2,
          responseMimeType: 'application/json',
        },
      }),
    });
  } catch {
    res.status(502).json({ error: 'Failed to reach Gemini API.' });
    return;
  }

  if (!geminiResponse.ok) {
    res.status(502).json({
      error: `Gemini API returned status ${geminiResponse.status}.`,
    });
    return;
  }

  try {
    const geminiJson = (await geminiResponse.json()) as {
      candidates?: Array<{
        content?: {
          parts?: Array<{ text?: string }>;
        };
      }>;
    };
    const rawText = geminiJson.candidates?.[0]?.content?.parts?.[0]?.text;
    if (typeof rawText !== 'string' || rawText.trim().length === 0) {
      res.status(502).json({ error: 'Gemini returned an empty response.' });
      return;
    }

    const parsedPlan = parseAndValidatePlanResponse(rawText);
    const enforcedPlan = enforcePlanConstraints(
      parsedPlan,
      windows.nextUpcoming,
    );
    res.status(200).json(enforcedPlan);
  } catch (err) {
    const message =
      err instanceof Error ? err.message : 'Invalid model output.';
    res.status(502).json({ error: message });
  }
}
