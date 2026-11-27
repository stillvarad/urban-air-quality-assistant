export type PollutantKey = 'pm2_5' | 'pm10' | 'nitrogen_dioxide' | 'ozone';

export interface PollutantAqiMap {
  pm2_5?: number | null;
  pm10?: number | null;
  nitrogen_dioxide?: number | null;
  ozone?: number | null;
}

export interface DominantPollutantResult {
  key: PollutantKey;
  label: string;
  aqi: number;
  isParticulate: boolean;
  drivenText: string;
}

const POLLUTANT_META: Record<
  PollutantKey,
  { label: string; isParticulate: boolean }
> = {
  pm2_5: { label: 'PM2.5', isParticulate: true },
  pm10: { label: 'PM10', isParticulate: true },
  nitrogen_dioxide: { label: 'nitrogen dioxide', isParticulate: false },
  ozone: { label: 'ozone', isParticulate: false },
};

const POLLUTANT_KEYS: PollutantKey[] = [
  'pm2_5',
  'pm10',
  'nitrogen_dioxide',
  'ozone',
];

/**
 * Computes the dominant pollutant as the one with the highest US AQI sub-index.
 */
export function getDominantPollutant(
  pollutants?: PollutantAqiMap | null,
): DominantPollutantResult | null {
  if (!pollutants) {
    return null;
  }

  let bestKey: PollutantKey | null = null;
  let bestValue = Number.NEGATIVE_INFINITY;

  for (const key of POLLUTANT_KEYS) {
    const val = pollutants[key];
    if (typeof val === 'number' && Number.isFinite(val) && val > bestValue) {
      bestValue = val;
      bestKey = key;
    }
  }

  if (!bestKey) {
    return null;
  }

  const meta = POLLUTANT_META[bestKey];
  return {
    key: bestKey,
    label: meta.label,
    aqi: Math.round(bestValue),
    isParticulate: meta.isParticulate,
    drivenText: `Driven mainly by ${meta.label}`,
  };
}
