import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  AirQualityError,
  CityNotFoundError,
  clearAirQualityCache,
  EmptyResultsError,
  fetchAirQualityForCity,
  NetworkError,
} from './airQuality';

function mockJsonResponse(body: unknown, status = 200): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
  } as Response;
}

describe('fetchAirQualityForCity', () => {
  const fetchMock = vi.fn<typeof fetch>();

  beforeEach(() => {
    clearAirQualityCache();
    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    fetchMock.mockReset();
  });

  it('geocodes city and returns typed AirData with current metrics and 48h hourly us_aqi', async () => {
    const times = Array.from({ length: 48 }, (_, i) => `2026-11-27T${String(i % 24).padStart(2, '0')}:00`);
    const hourlyValues = Array.from({ length: 48 }, (_, i) => 120 + i);

    fetchMock
      .mockResolvedValueOnce(
        mockJsonResponse({
          results: [
            {
              name: 'New Delhi',
              latitude: 28.6139,
              longitude: 77.209,
              country: 'India',
            },
          ],
        }),
      )
      .mockResolvedValueOnce(
        mockJsonResponse({
          current: {
            time: '2026-11-27T12:00',
            us_aqi: 185,
            pm2_5: 102.4,
            pm10: 158.0,
            us_aqi_pm2_5: 185,
            us_aqi_pm10: 103,
            us_aqi_nitrogen_dioxide: 48,
            us_aqi_ozone: 62,
          },
          hourly: {
            time: times,
            us_aqi: hourlyValues,
          },
        }),
      );

    const data = await fetchAirQualityForCity('  New Delhi ');

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fetchMock.mock.calls[0][0]).toContain(
      'https://geocoding-api.open-meteo.com/v1/search?name=New%20Delhi',
    );
    expect(fetchMock.mock.calls[1][0]).toContain(
      'https://air-quality-api.open-meteo.com/v1/air-quality?latitude=28.6139&longitude=77.209',
    );
    expect(fetchMock.mock.calls[1][0]).toContain(
      'current=us_aqi,pm2_5,pm10,us_aqi_pm2_5,us_aqi_pm10,us_aqi_nitrogen_dioxide,us_aqi_ozone',
    );
    expect(fetchMock.mock.calls[1][0]).toContain('hourly=us_aqi');
    expect(fetchMock.mock.calls[1][0]).toContain('forecast_days=2');

    expect(data).toEqual({
      city: 'New Delhi',
      country: 'India',
      latitude: 28.6139,
      longitude: 77.209,
      timestamp: '2026-11-27T12:00',
      us_aqi: 185,
      pm2_5: 102.4,
      pm10: 158.0,
      pollutant_aqi: {
        pm2_5: 185,
        pm10: 103,
        nitrogen_dioxide: 48,
        ozone: 62,
      },
      hourly: times.map((time, idx) => ({
        time,
        us_aqi: hourlyValues[idx],
      })),
    });
    expect(data.hourly).toHaveLength(48);
  });

  it('throws AirQualityError (INVALID_CITY) when city is empty or whitespace', async () => {
    await expect(fetchAirQualityForCity('   ')).rejects.toSatisfy(
      (err: unknown) =>
        err instanceof AirQualityError && err.code === 'INVALID_CITY',
    );
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('throws CityNotFoundError when geocoding returns no results', async () => {
    fetchMock.mockResolvedValueOnce(mockJsonResponse({ results: [] }));

    await expect(fetchAirQualityForCity('AtlantisXYZ')).rejects.toBeInstanceOf(
      CityNotFoundError,
    );
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('throws NetworkError when fetch rejects', async () => {
    fetchMock.mockRejectedValueOnce(new TypeError('Failed to fetch'));

    await expect(fetchAirQualityForCity('Delhi')).rejects.toBeInstanceOf(
      NetworkError,
    );
  });

  it('throws NetworkError with status when Open-Meteo returns non-OK HTTP status', async () => {
    fetchMock.mockResolvedValueOnce(mockJsonResponse({}, 503));

    await expect(fetchAirQualityForCity('Delhi')).rejects.toSatisfy(
      (err: unknown) =>
        err instanceof NetworkError &&
        err.code === 'NETWORK_ERROR' &&
        err.status === 503,
    );
  });

  it('throws EmptyResultsError when current air quality metrics are missing', async () => {
    fetchMock
      .mockResolvedValueOnce(
        mockJsonResponse({
          results: [{ name: 'Lahore', latitude: 31.55, longitude: 74.34 }],
        }),
      )
      .mockResolvedValueOnce(
        mockJsonResponse({
          current: { us_aqi: null, pm2_5: 80, pm10: 120 },
          hourly: { time: ['2026-11-27T00:00'], us_aqi: [150] },
        }),
      );

    await expect(fetchAirQualityForCity('Lahore')).rejects.toBeInstanceOf(
      EmptyResultsError,
    );
  });

  it('throws EmptyResultsError when hourly forecast arrays are empty', async () => {
    fetchMock
      .mockResolvedValueOnce(
        mockJsonResponse({
          results: [{ name: 'Lahore', latitude: 31.55, longitude: 74.34 }],
        }),
      )
      .mockResolvedValueOnce(
        mockJsonResponse({
          current: { us_aqi: 150, pm2_5: 80, pm10: 120 },
          hourly: { time: [], us_aqi: [] },
        }),
      );

    await expect(fetchAirQualityForCity('Lahore')).rejects.toBeInstanceOf(
      EmptyResultsError,
    );
  });

  it('caches geocoding and air quality by normalized city for 10 minutes', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-11-28T10:00:00Z'));

    try {
      fetchMock
        .mockResolvedValueOnce(
          mockJsonResponse({
            results: [{ name: 'Pune', latitude: 18.52, longitude: 73.85 }],
          }),
        )
        .mockResolvedValueOnce(
          mockJsonResponse({
            current: { us_aqi: 132, pm2_5: 25.4, pm10: 26.2 },
            hourly: { time: ['2026-11-28T16:00'], us_aqi: [120] },
          }),
        );

      const first = await fetchAirQualityForCity('  Pune ');
      const second = await fetchAirQualityForCity('pune');

      expect(first).toEqual(second);
      expect(fetchMock).toHaveBeenCalledTimes(2);

      // Advance past 10-minute TTL
      vi.advanceTimersByTime(10 * 60 * 1000 + 1);

      fetchMock
        .mockResolvedValueOnce(
          mockJsonResponse({
            results: [{ name: 'Pune', latitude: 18.52, longitude: 73.85 }],
          }),
        )
        .mockResolvedValueOnce(
          mockJsonResponse({
            current: { us_aqi: 140, pm2_5: 30.0, pm10: 32.0 },
            hourly: { time: ['2026-11-28T17:00'], us_aqi: [130] },
          }),
        );

      const third = await fetchAirQualityForCity('Pune');
      expect(third.us_aqi).toBe(140);
      expect(fetchMock).toHaveBeenCalledTimes(4);
    } finally {
      vi.useRealTimers();
    }
  });
});
