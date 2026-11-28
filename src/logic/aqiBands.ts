export type AqiBand =
  | 'Good'
  | 'Moderate'
  | 'Sensitive'
  | 'Unhealthy'
  | 'Very Unhealthy'
  | 'Hazardous';

export const AQI_BAND_THRESHOLDS = {
  GOOD_MAX: 50,
  MODERATE_MAX: 100,
  SENSITIVE_MAX: 150,
  UNHEALTHY_MAX: 200,
  VERY_UNHEALTHY_MAX: 300,
} as const;

export const AQI_BAND_ORDER: readonly AqiBand[] = [
  'Good',
  'Moderate',
  'Sensitive',
  'Unhealthy',
  'Very Unhealthy',
  'Hazardous',
];

export const AQI_BAND_CLASS: Record<AqiBand, string> = {
  Good: 'band-text--good',
  Moderate: 'band-text--moderate',
  Sensitive: 'band-text--sensitive',
  Unhealthy: 'band-text--unhealthy',
  'Very Unhealthy': 'band-text--very-unhealthy',
  Hazardous: 'band-text--hazardous',
};

export const AQI_BAND_PATTERN_ID: Record<AqiBand, string> = {
  Good: 'pat-good',
  Moderate: 'pat-moderate',
  Sensitive: 'pat-sensitive',
  Unhealthy: 'pat-unhealthy',
  'Very Unhealthy': 'pat-very-unhealthy',
  Hazardous: 'pat-hazardous',
};

export const AQI_BAND_SWATCH_ID: Record<AqiBand, string> = {
  Good: 'swatch-good',
  Moderate: 'swatch-moderate',
  Sensitive: 'swatch-sensitive',
  Unhealthy: 'swatch-unhealthy',
  'Very Unhealthy': 'swatch-very-unhealthy',
  Hazardous: 'swatch-hazardous',
};

/**
 * Maps a numeric US AQI value to its SPEC.md category band.
 */
export function getAqiBand(usAqi: number): AqiBand {
  if (usAqi <= AQI_BAND_THRESHOLDS.GOOD_MAX) return 'Good';
  if (usAqi <= AQI_BAND_THRESHOLDS.MODERATE_MAX) return 'Moderate';
  if (usAqi <= AQI_BAND_THRESHOLDS.SENSITIVE_MAX) return 'Sensitive';
  if (usAqi <= AQI_BAND_THRESHOLDS.UNHEALTHY_MAX) return 'Unhealthy';
  if (usAqi <= AQI_BAND_THRESHOLDS.VERY_UNHEALTHY_MAX) return 'Very Unhealthy';
  return 'Hazardous';
}
