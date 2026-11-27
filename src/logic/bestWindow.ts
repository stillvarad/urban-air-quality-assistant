import type { HourlyAqiPoint } from '../services/airQuality';

export interface BestWindowResult {
  startTime: string;
  endTime: string;
  dayLabel: string;
  timeRange: string;
  windowLabel: string;
  averageAqi: number;
  band:
  | 'Good'
  | 'Moderate'
  | 'Sensitive'
  | 'Unhealthy'
  | 'Very Unhealthy'
  | 'Hazardous';
  overallMinAqi: number;
  overallMinTime: string;
  overallMaxAqi: number;
  overallMaxTime: string;
  summary: string;
}

export interface BestWindowsResult {
  restOfToday: BestWindowResult | null;
  tomorrow: BestWindowResult | null;
  nextUpcoming: BestWindowResult | null;
}

function getBand(usAqi: number): BestWindowResult['band'] {
  if (usAqi <= 50) return 'Good';
  if (usAqi <= 100) return 'Moderate';
  if (usAqi <= 150) return 'Sensitive';
  if (usAqi <= 200) return 'Unhealthy';
  if (usAqi <= 300) return 'Very Unhealthy';
  return 'Hazardous';
}

export function formatHourLabel(isoTime: string): string {
  const match = isoTime.match(/T(\d{2}:\d{2})/);
  if (match) {
    return match[1];
  }
  return isoTime;
}

export function toLocalDateKey(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getDayLabel(isoTime: string, now: Date): string {
  const datePart = isoTime.slice(0, 10);
  const todayKey = toLocalDateKey(now);
  const tomorrow = new Date(now);
  tomorrow.setDate(tomorrow.getDate() + 1);
  const tomorrowKey = toLocalDateKey(tomorrow);

  if (datePart === todayKey) return 'Today';
  if (datePart === tomorrowKey) return 'Tomorrow';
  return datePart;
}

function computeWindowForSlice(
  sliceHourly: HourlyAqiPoint[],
  windowHours: number,
  now: Date,
): BestWindowResult | null {
  const validPoints = sliceHourly.filter(
    (point): point is { time: string; us_aqi: number } =>
      typeof point.us_aqi === 'number' && Number.isFinite(point.us_aqi),
  );

  if (validPoints.length === 0) {
    return null;
  }

  let overallMin = validPoints[0];
  let overallMax = validPoints[0];
  for (const pt of validPoints) {
    if (pt.us_aqi < overallMin.us_aqi) overallMin = pt;
    if (pt.us_aqi > overallMax.us_aqi) overallMax = pt;
  }

  const targetSize = Math.max(1, windowHours);
  let bestStart: string | null = null;
  let bestEnd: string | null = null;
  let bestAvg = Number.POSITIVE_INFINITY;

  if (sliceHourly.length >= targetSize) {
    for (let i = 0; i <= sliceHourly.length - targetSize; i++) {
      const slice = sliceHourly.slice(i, i + targetSize);
      if (
        slice.some(
          (p) => typeof p.us_aqi !== 'number' || !Number.isFinite(p.us_aqi),
        )
      ) {
        continue;
      }
      const sum = slice.reduce((acc, p) => acc + (p.us_aqi as number), 0);
      const avg = sum / targetSize;
      if (avg < bestAvg) {
        bestAvg = avg;
        bestStart = slice[0].time;
        bestEnd = slice[slice.length - 1].time;
      }
    }
  }

  if (bestStart === null || bestEnd === null) {
    bestAvg = overallMin.us_aqi;
    bestStart = overallMin.time;
    bestEnd = overallMin.time;
  }

  const roundedAvg = Math.round(bestAvg);
  const band = getBand(roundedAvg);
  const startLabel = formatHourLabel(bestStart);
  const endLabel = formatHourLabel(bestEnd);
  const dayLabel = getDayLabel(bestStart, now);
  const timeRange =
    bestStart === bestEnd ? startLabel : `${startLabel}–${endLabel}`;
  const windowLabel = `${dayLabel}, ${timeRange}`;

  const summary =
    roundedAvg >= 201
      ?`Lowest-AQI window is ${windowLabel} (avg ${roundedAvg}, ${band}), but air remains very unhealthy—keep windows closed and limit outdoor time.`
      : roundedAvg >= 151
    ? `Lowest-AQI window for brief ventilation or essential errands is ${windowLabel} (avg AQI ${roundedAvg}, ${band}).`
    : roundedAvg <= 50
      ? `Best window to ventilate or go outside is ${windowLabel} (avg AQI ${roundedAvg}, ${band}).`
      : `Best window for brief ventilation or essential outdoor errands is ${windowLabel} (avg AQI ${roundedAvg}, ${band}).`;

  return {
    startTime: bestStart,
    endTime: bestEnd,
    dayLabel,
    timeRange,
    windowLabel,
    averageAqi: roundedAvg,
    band,
    overallMinAqi: Math.round(overallMin.us_aqi),
    overallMinTime: overallMin.time,
    overallMaxAqi: Math.round(overallMax.us_aqi),
    overallMaxTime: overallMax.time,
    summary,
  };
}

/**
 * Computes separate best ventilation windows for the rest of today and for
 * tomorrow, each considering only hours from `now` onward.
 */
export function findBestVentilationWindows(
  hourly: HourlyAqiPoint[],
  windowHours = 2,
  now: Date = new Date(),
): BestWindowsResult {
  const nowMs = now.getTime();
  const upcoming = hourly.filter((point) => {
    const parsed = new Date(point.time).getTime();
    return Number.isFinite(parsed) && parsed >= nowMs;
  });

  const todayKey = toLocalDateKey(now);
  const tomorrowDate = new Date(now);
  tomorrowDate.setDate(tomorrowDate.getDate() + 1);
  const tomorrowKey = toLocalDateKey(tomorrowDate);

  const todayPoints = upcoming.filter(
    (point) => point.time.slice(0, 10) === todayKey,
  );
  const tomorrowPoints = upcoming.filter(
    (point) => point.time.slice(0, 10) === tomorrowKey,
  );

  const restOfToday = computeWindowForSlice(todayPoints, windowHours, now);
  const tomorrow = computeWindowForSlice(tomorrowPoints, windowHours, now);

  return {
    restOfToday,
    tomorrow,
    nextUpcoming: restOfToday ?? tomorrow,
  };
}

/**
 * Returns the next upcoming best ventilation window (restOfToday, or tomorrow).
 */
export function findBestVentilationWindow(
  hourly: HourlyAqiPoint[],
  windowHours = 2,
  now: Date = new Date(),
): BestWindowResult | null {
  return findBestVentilationWindows(hourly, windowHours, now).nextUpcoming;
}
