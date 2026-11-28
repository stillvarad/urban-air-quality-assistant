import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import handler, {
  buildPlanPrompts,
  enforcePlanConstraints,
  parseAndValidatePlanResponse,
  validatePlanRequest,
  type ApiResponse,
} from './plan';
import * as airQualityService from '../src/services/airQuality';
import { findBestVentilationWindows } from '../src/logic/bestWindow';
import { getDominantPollutant } from '../src/logic/dominantPollutant';
import { getRecommendations, type HouseholdProfile } from '../src/logic/recommend';

const validHousehold: HouseholdProfile = {
  city: 'Pune',
  has_children: true,
  has_elderly: false,
  has_respiratory_condition: false,
  commute: 'car',
  cooking: 'lpg',
  has_air_purifier: false,
  windows: 'open',
  burns_waste_or_uses_diesel_generator: false,
};

function createMockRes() {
  const state: {
    statusCode: number;
    body: unknown;
    headers: Record<string, string>;
  } = {
    statusCode: 200,
    body: null,
    headers: {},
  };
  const res: ApiResponse = {
    status(code: number) {
      state.statusCode = code;
      return res;
    },
    json(payload: unknown) {
      state.body = payload;
    },
    setHeader(name: string, value: string) {
      state.headers[name] = value;
    },
  };
  return { res, state };
}

describe('validatePlanRequest', () => {
  it('accepts valid payload and strips extra un-whitelisted fields', () => {
    const result = validatePlanRequest({
      city: '  Pune  ',
      language: 'mr',
      extraTopLevel: 'ignore-me',
      household: {
        ...validHousehold,
        injectedField: 'drop-me',
      },
    });

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.data.city).toBe('Pune');
      expect(result.data.language).toBe('mr');
      expect('injectedField' in result.data.household).toBe(false);
    }
  });

  it('rejects invalid language, empty city, or invalid household fields', () => {
    expect(
      validatePlanRequest({ city: '', language: 'en', household: validHousehold })
        .ok,
    ).toBe(false);
    expect(
      validatePlanRequest({
        city: 'Pune',
        language: 'fr',
        household: validHousehold,
      }).ok,
    ).toBe(false);
    expect(
      validatePlanRequest({
        city: 'Pune',
        language: 'hi',
        household: { ...validHousehold, commute: 'helicopter' },
      }).ok,
    ).toBe(false);
    expect(
      validatePlanRequest({
        city: 'Pune',
        language: 'en',
        household: { ...validHousehold, has_children: 'yes' },
      }).ok,
    ).toBe(false);
  });
});

describe('buildPlanPrompts', () => {
  it('includes both windows, dominant pollutant, commute, purifier, and current-hour-to-22:00 instructions', () => {
    const now = new Date('2026-11-27T10:00:00');
    const airData: airQualityService.AirData = {
      city: 'Pune',
      country: 'India',
      latitude: 18.52,
      longitude: 73.85,
      us_aqi: 132,
      pm2_5: 25.4,
      pm10: 26.2,
      pollutant_aqi: {
        pm2_5: 79,
        pm10: 24,
        nitrogen_dioxide: 36,
        ozone: 132,
      },
      hourly: [
        { time: '2026-11-27T14:00', us_aqi: 94 },
        { time: '2026-11-27T15:00', us_aqi: 96 },
        { time: '2026-11-28T05:00', us_aqi: 70 },
        { time: '2026-11-28T06:00', us_aqi: 74 },
      ],
    };
    const recommendations = getRecommendations(airData, validHousehold, now);
    const windows = findBestVentilationWindows(airData.hourly, 2, now);
    const dominant = getDominantPollutant(airData.pollutant_aqi);

    const { systemPrompt, userPrompt } = buildPlanPrompts({
      airData,
      household: validHousehold,
      recommendations,
      windows,
      dominant,
      language: 'hi',
      now,
    });

    expect(systemPrompt).toMatch(/Hindi/i);
    expect(systemPrompt).toMatch(/10:00/);
    expect(systemPrompt).toMatch(/22:00/);
    expect(systemPrompt).toMatch(/tomorrow/i);
    expect(systemPrompt).toMatch(/never invent AQI values/i);
    expect(userPrompt).toContain('132');
    expect(userPrompt).toContain('ozone');
    expect(userPrompt).toContain('Today, 14:00–15:00');
    expect(userPrompt).toContain('Tomorrow, 05:00–06:00');
    expect(userPrompt).toContain('"commute": "car"');
    expect(userPrompt).toContain('"has_air_purifier": false');
  });
});

describe('parseAndValidatePlanResponse & enforcePlanConstraints', () => {
  it('parses valid JSON and strips optional markdown code fences', () => {
    const valid = parseAndValidatePlanResponse(
      '```json\n{"steps":[{"time":"07:00–10:00","action":"Keep windows closed.","impact":"Reduces morning traffic smog indoors."}]}\n```',
    );
    expect(valid.steps).toHaveLength(1);
    expect(valid.steps[0].time).toBe('07:00–10:00');
  });

  it('rejects malformed JSON, empty steps, or missing step fields', () => {
    expect(() => parseAndValidatePlanResponse('not json')).toThrow();
    expect(() => parseAndValidatePlanResponse('{"steps":[]}')).toThrow();
    expect(() =>
      parseAndValidatePlanResponse('{"steps":[{"time":"08:00","action":""}]}'),
    ).toThrow();
  });

  it('replaces mismatched ventilation step time with provided window and deduplicates actions', () => {
    const now = new Date('2026-11-27T10:00:00');
    const windows = findBestVentilationWindows(
      [
        { time: '2026-11-27T14:00', us_aqi: 94 },
        { time: '2026-11-27T15:00', us_aqi: 96 },
      ],
      2,
      now,
    );

    const enforced = enforcePlanConstraints(
      {
        steps: [
          {
            time: '12:00–13:00',
            action: 'Ventilate the house briefly.',
            impact: 'Freshens indoor air during lowest smog.',
          },
          {
            time: '18:00–21:00',
            action: 'Keep windows shut during evening traffic.',
            impact: 'Blocks rush-hour exhaust.',
          },
          {
            time: '19:00–20:00',
            action: 'Keep windows shut during evening traffic.',
            impact: 'Duplicate should be removed.',
          },
        ],
      },
      windows.nextUpcoming,
    );

    expect(enforced.steps).toHaveLength(2);
    expect(enforced.steps[0].time).toBe('Today, 14:00–15:00');
  });
});

describe('/api/plan handler', () => {
  const fetchMock = vi.fn<typeof fetch>();
  const originalEnv = { ...process.env };

  beforeEach(() => {
    vi.stubGlobal('fetch', fetchMock);
    process.env.GEMINI_API_KEY = 'test-key';
    process.env.GEMINI_MODEL = 'gemini-2.5-flash';
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    fetchMock.mockReset();
    process.env = { ...originalEnv };
  });

  it('returns 405 for non-POST requests and 400 for invalid body', async () => {
    const getCall = createMockRes();
    await handler({ method: 'GET' }, getCall.res);
    expect(getCall.state.statusCode).toBe(405);

    const badPost = createMockRes();
    await handler({ method: 'POST', body: { city: '' } }, badPost.res);
    expect(badPost.state.statusCode).toBe(400);
  });

  it('re-fetches air data, calls mocked Gemini API, and enforces ventilation window time', async () => {
    const now = new Date();
    const todayStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
    const tomorrow = new Date(now);
    tomorrow.setDate(tomorrow.getDate() + 1);
    const tomorrowStr = `${tomorrow.getFullYear()}-${String(tomorrow.getMonth() + 1).padStart(2, '0')}-${String(tomorrow.getDate()).padStart(2, '0')}`;

    vi.spyOn(airQualityService, 'fetchAirQualityForCity').mockResolvedValueOnce({
      city: 'Pune',
      country: 'India',
      latitude: 18.52,
      longitude: 73.85,
      us_aqi: 132,
      pm2_5: 25.4,
      pm10: 26.2,
      pollutant_aqi: {
        pm2_5: 79,
        pm10: 24,
        nitrogen_dioxide: 36,
        ozone: 132,
      },
      hourly: [
        { time: `${todayStr}T01:00`, us_aqi: 140 },
        { time: `${tomorrowStr}T05:00`, us_aqi: 78 },
        { time: `${tomorrowStr}T06:00`, us_aqi: 80 },
      ],
    });

    fetchMock.mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: async () => ({
        candidates: [
          {
            content: {
              parts: [
                {
                  text: JSON.stringify({
                    steps: [
                      {
                        time: '11:00–12:00',
                        action: 'Open windows briefly to ventilate.',
                        impact: 'Refreshes indoor air during lowest ozone.',
                      },
                    ],
                  }),
                },
              ],
            },
          },
        ],
      }),
    } as Response);

    const { res, state } = createMockRes();
    await handler(
      {
        method: 'POST',
        body: { city: 'Pune', language: 'en', household: validHousehold },
      },
      res,
    );

    expect(state.statusCode).toBe(200);
    expect(state.body).toEqual({
      steps: [
        {
          time: 'Tomorrow, 05:00–06:00',
          action: 'Open windows briefly to ventilate.',
          impact: 'Refreshes indoor air during lowest ozone.',
        },
      ],
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(String(fetchMock.mock.calls[0][0])).toContain(
      'models/gemini-2.5-flash:generateContent',
    );
  });

  it('returns 502 when Gemini returns invalid JSON shape', async () => {
    vi.spyOn(airQualityService, 'fetchAirQualityForCity').mockResolvedValueOnce({
      city: 'Pune',
      country: 'India',
      latitude: 18.52,
      longitude: 73.85,
      us_aqi: 132,
      pm2_5: 25.4,
      pm10: 26.2,
      hourly: [{ time: '2099-01-01T14:00', us_aqi: 94 }],
    });

    fetchMock.mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: async () => ({
        candidates: [
          {
            content: {
              parts: [{ text: '{"wrongKey": []}' }],
            },
          },
        ],
      }),
    } as Response);

    const { res, state } = createMockRes();
    await handler(
      {
        method: 'POST',
        body: { city: 'Pune', language: 'en', household: validHousehold },
      },
      res,
    );

    expect(state.statusCode).toBe(502);
  });

  it('uses city local time (+05:30) rather than UTC server clock for first step and ventilation window', async () => {
    vi.useFakeTimers();
    // 10:00 UTC = 15:30 IST (+05:30, utc_offset_seconds = 19800)
    vi.setSystemTime(new Date('2026-11-28T10:00:00Z'));

    try {
      const istAirData: airQualityService.AirData = {
        city: 'Pune',
        country: 'India',
        latitude: 18.52,
        longitude: 73.85,
        utc_offset_seconds: 19800,
        timestamp: '2026-11-28T15:30',
        us_aqi: 132,
        pm2_5: 25.4,
        pm10: 26.2,
        pollutant_aqi: {
          pm2_5: 79,
          pm10: 24,
          nitrogen_dioxide: 36,
          ozone: 132,
        },
        hourly: [
          // 13:00-14:00 is past in IST (15:30), even though > 10:00 UTC
          { time: '2026-11-28T13:00', us_aqi: 40 },
          { time: '2026-11-28T14:00', us_aqi: 42 },
          // 16:00-17:00 is upcoming in IST
          { time: '2026-11-28T16:00', us_aqi: 90 },
          { time: '2026-11-28T17:00', us_aqi: 94 },
        ],
      };

      const cityNow = airQualityService.getCityNow(istAirData);
      const forecastWindow = findBestVentilationWindows(
        istAirData.hourly,
        2,
        cityNow,
      ).nextUpcoming;

      expect(cityNow.getHours()).toBe(15);
      expect(forecastWindow?.windowLabel).toBe('Today, 16:00–17:00');

      vi.spyOn(airQualityService, 'fetchAirQualityForCity').mockResolvedValueOnce(
        istAirData,
      );

      fetchMock.mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({
          candidates: [
            {
              content: {
                parts: [
                  {
                    text: JSON.stringify({
                      steps: [
                        {
                          time: '15:00–16:00',
                          action: 'Keep windows closed during afternoon ozone peak.',
                          impact: 'Protects children indoors.',
                        },
                        {
                          time: '13:00–14:00',
                          action: 'Open windows briefly to ventilate.',
                          impact: 'Refreshes indoor air.',
                        },
                      ],
                    }),
                  },
                ],
              },
            },
          ],
        }),
      } as Response);

      const { res, state } = createMockRes();
      await handler(
        {
          method: 'POST',
          body: { city: 'Pune', language: 'en', household: validHousehold },
        },
        res,
      );

      expect(state.statusCode).toBe(200);
      const body = state.body as {
        steps: Array<{ time: string; action: string; impact: string }>;
      };
      // First step starts at 15:00 (city local hour, not 10:00 UTC)
      expect(body.steps[0].time).toMatch(/^15:/);
      // Ventilation step matches the forecast card's upcoming window
      expect(body.steps[1].time).toBe(forecastWindow?.windowLabel);
    } finally {
      vi.useRealTimers();
    }
  });
});
