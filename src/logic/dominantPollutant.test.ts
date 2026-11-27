import { describe, expect, it } from 'vitest';
import { getDominantPollutant } from './dominantPollutant';

describe('getDominantPollutant', () => {
  it('returns null when pollutant map is missing or has no valid numeric values', () => {
    expect(getDominantPollutant(undefined)).toBeNull();
    expect(getDominantPollutant(null)).toBeNull();
    expect(
      getDominantPollutant({
        pm2_5: null,
        pm10: null,
        nitrogen_dioxide: null,
        ozone: null,
      }),
    ).toBeNull();
  });

  it('identifies ozone as dominant when ozone has the highest sub-index', () => {
    const result = getDominantPollutant({
      pm2_5: 78,
      pm10: 54,
      nitrogen_dioxide: 42,
      ozone: 132,
    });

    expect(result).toEqual({
      key: 'ozone',
      label: 'ozone',
      aqi: 132,
      isParticulate: false,
      drivenText: 'Driven mainly by ozone',
    });
  });

  it('identifies nitrogen dioxide as dominant and non-particulate', () => {
    const result = getDominantPollutant({
      pm2_5: 65,
      pm10: 60,
      nitrogen_dioxide: 118,
      ozone: 70,
    });

    expect(result?.key).toBe('nitrogen_dioxide');
    expect(result?.isParticulate).toBe(false);
    expect(result?.drivenText).toBe('Driven mainly by nitrogen dioxide');
  });

  it('identifies PM2.5 or PM10 as particulate dominant pollutants', () => {
    const pm25 = getDominantPollutant({
      pm2_5: 165,
      pm10: 140,
      nitrogen_dioxide: 40,
      ozone: 55,
    });
    expect(pm25?.key).toBe('pm2_5');
    expect(pm25?.isParticulate).toBe(true);
    expect(pm25?.drivenText).toBe('Driven mainly by PM2.5');

    const pm10 = getDominantPollutant({
      pm2_5: 90,
      pm10: 155,
      nitrogen_dioxide: 30,
      ozone: 45,
    });
    expect(pm10?.key).toBe('pm10');
    expect(pm10?.isParticulate).toBe(true);
    expect(pm10?.drivenText).toBe('Driven mainly by PM10');
  });
});
