export type AirQualityErrorCode =
  | 'INVALID_CITY'
  | 'CITY_NOT_FOUND'
  | 'NETWORK_ERROR'
  | 'EMPTY_RESULTS';

export class AirQualityError extends Error {
  readonly code: AirQualityErrorCode;
  readonly status?: number;

  constructor(
    message: string,
    code: AirQualityErrorCode,
    status?: number,
  ) {
    super(message);
    this.name = 'AirQualityError';
    this.code = code;
    this.status = status;
  }
}

export class CityNotFoundError extends AirQualityError {
  constructor(city: string) {
    super(`Could not find location for city "${city}".`, 'CITY_NOT_FOUND');
    this.name = 'CityNotFoundError';
  }
}

export class NetworkError extends AirQualityError {
  constructor(message: string, status?: number) {
    super(message, 'NETWORK_ERROR', status);
    this.name = 'NetworkError';
  }
}

export class EmptyResultsError extends AirQualityError {
  constructor(message: string) {
    super(message, 'EMPTY_RESULTS');
    this.name = 'EmptyResultsError';
  }
}

export interface HourlyAqiPoint {
  time: string;
  us_aqi: number | null;
}

export interface PollutantAqi {
  pm2_5: number | null;
  pm10: number | null;
  nitrogen_dioxide: number | null;
  ozone: number | null;
}

export interface AirData {
  city: string;
  country?: string;
  latitude: number;
  longitude: number;
  utc_offset_seconds?: number;
  timestamp?: string;
  us_aqi: number;
  pm2_5: number;
  pm10: number;
  pollutant_aqi?: PollutantAqi;
  hourly: HourlyAqiPoint[];
}

interface GeocodingResult {
  name: string;
  latitude: number;
  longitude: number;
  country?: string;
}

interface GeocodingResponse {
  results?: GeocodingResult[];
}

interface AirQualityApiResponse {
  utc_offset_seconds?: number;
  current?: {
    time?: string;
    us_aqi?: number | null;
    pm2_5?: number | null;
    pm10?: number | null;
    us_aqi_pm2_5?: number | null;
    us_aqi_pm10?: number | null;
    us_aqi_nitrogen_dioxide?: number | null;
    us_aqi_ozone?: number | null;
  };
  hourly?: {
    time?: string[];
    us_aqi?: Array<number | null>;
  };
}

const GEOCODING_URL = 'https://geocoding-api.open-meteo.com/v1/search';
const AIR_QUALITY_URL = 'https://air-quality-api.open-meteo.com/v1/air-quality';
const HOURS_TO_FETCH = 48;
const CACHE_TTL_MS = 10 * 60 * 1000;

interface CacheEntry<T> {
  value: T;
  expiresAt: number;
}

const geocodeCache = new Map<string, CacheEntry<GeocodingResult>>();
const airDataCache = new Map<string, CacheEntry<AirData>>();

/**
 * Clears the in-memory Open-Meteo geocoding and air quality caches.
 */
export function clearAirQualityCache(): void {
  geocodeCache.clear();
  airDataCache.clear();
}

function getCached<T>(
  cache: Map<string, CacheEntry<T>>,
  key: string,
): T | undefined {
  const entry = cache.get(key);
  if (!entry) return undefined;
  if (Date.now() >= entry.expiresAt) {
    cache.delete(key);
    return undefined;
  }
  return entry.value;
}

async function fetchJson<T>(
  url: string,
  label: string,
  signal?: AbortSignal,
): Promise<T> {
  let response: Response;
  try {
    response = await fetch(url, { signal });
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') {
      throw err;
    }
    const detail = err instanceof Error ? err.message : 'Unknown network error';
    throw new NetworkError(`${label} request failed: ${detail}`);
  }

  if (!response.ok) {
    throw new NetworkError(
      `${label} request failed with status ${response.status}`,
      response.status,
    );
  }

  try {
    return (await response.json()) as T;
  } catch {
    throw new NetworkError(`${label} returned invalid JSON`);
  }
}

/**
 * Geocodes a city name using Open-Meteo Geocoding API and fetches current
 * us_aqi, pm2_5, pm10 plus 48-hour hourly us_aqi from Open-Meteo Air Quality API.
 * Uses a 10-minute in-memory TTL cache keyed by normalized city name.
 */
export async function fetchAirQualityForCity(
  city: string,
  options?: { signal?: AbortSignal },
): Promise<AirData> {
  const trimmedCity = city.trim();
  if (!trimmedCity) {
    throw new AirQualityError('City name must not be empty.', 'INVALID_CITY');
  }

  const cacheKey = trimmedCity.toLowerCase();
  const cachedAir = getCached(airDataCache, cacheKey);
  if (cachedAir) {
    return cachedAir;
  }

  let location = getCached(geocodeCache, cacheKey);
  if (!location) {
    const geocodeUrl =
      `${GEOCODING_URL}?name=${encodeURIComponent(trimmedCity)}` +
      '&count=1&language=en&format=json';

    const geoData = await fetchJson<GeocodingResponse>(
      geocodeUrl,
      'Geocoding',
      options?.signal,
    );
    const first = geoData.results?.[0];
    if (!first) {
      throw new CityNotFoundError(trimmedCity);
    }
    location = first;
    geocodeCache.set(cacheKey, {
      value: location,
      expiresAt: Date.now() + CACHE_TTL_MS,
    });
  }

  const airUrl =
    `${AIR_QUALITY_URL}?latitude=${encodeURIComponent(String(location.latitude))}` +
    `&longitude=${encodeURIComponent(String(location.longitude))}` +
    '&current=us_aqi,pm2_5,pm10,us_aqi_pm2_5,us_aqi_pm10,us_aqi_nitrogen_dioxide,us_aqi_ozone' +
    '&hourly=us_aqi&forecast_days=2&timezone=auto';

  const airResponse = await fetchJson<AirQualityApiResponse>(
    airUrl,
    'Air Quality',
    options?.signal,
  );

  const current = airResponse.current;
  if (
    !current ||
    current.us_aqi == null ||
    current.pm2_5 == null ||
    current.pm10 == null
  ) {
    throw new EmptyResultsError(
      `Air quality data is unavailable for "${location.name}".`,
    );
  }

  const times = airResponse.hourly?.time ?? [];
  const hourlyAqi = airResponse.hourly?.us_aqi ?? [];

  if (times.length === 0 || hourlyAqi.length === 0) {
    throw new EmptyResultsError(
      `Hourly AQI forecast is unavailable for "${location.name}".`,
    );
  }

  const count = Math.min(HOURS_TO_FETCH, times.length, hourlyAqi.length);
  const hourly: HourlyAqiPoint[] = [];
  for (let i = 0; i < count; i++) {
    hourly.push({
      time: times[i],
      us_aqi: hourlyAqi[i] ?? null,
    });
  }

  const result: AirData = {
    city: location.name,
    country: location.country,
    latitude: location.latitude,
    longitude: location.longitude,
    utc_offset_seconds: airResponse.utc_offset_seconds,
    timestamp: current.time ?? new Date().toISOString(),
    us_aqi: current.us_aqi,
    pm2_5: current.pm2_5,
    pm10: current.pm10,
    pollutant_aqi: {
      pm2_5: current.us_aqi_pm2_5 ?? null,
      pm10: current.us_aqi_pm10 ?? null,
      nitrogen_dioxide: current.us_aqi_nitrogen_dioxide ?? null,
      ozone: current.us_aqi_ozone ?? null,
    },
    hourly,
  };

  airDataCache.set(cacheKey, {
    value: result,
    expiresAt: Date.now() + CACHE_TTL_MS,
  });

  return result;
}

/**
 * Returns a Date whose local wall-clock fields match the city's local time
 * (using Open-Meteo utc_offset_seconds or current.time), independent of host TZ.
 */
export function getCityNow(
  airData: Pick<AirData, 'utc_offset_seconds' | 'timestamp'>,
  referenceUtcMs: number = Date.now(),
): Date {
  if (
    typeof airData.utc_offset_seconds === 'number' &&
    Number.isFinite(airData.utc_offset_seconds)
  ) {
    const shifted = new Date(
      referenceUtcMs + airData.utc_offset_seconds * 1000,
    );
    return new Date(
      shifted.getUTCFullYear(),
      shifted.getUTCMonth(),
      shifted.getUTCDate(),
      shifted.getUTCHours(),
      shifted.getUTCMinutes(),
      shifted.getUTCSeconds(),
    );
  }
  if (airData.timestamp) {
    const parsed = new Date(airData.timestamp);
    if (Number.isFinite(parsed.getTime())) {
      return parsed;
    }
  }
  return new Date(referenceUtcMs);
}
