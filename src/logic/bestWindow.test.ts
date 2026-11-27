import { describe, expect, it } from 'vitest';
import type { HourlyAqiPoint } from '../services/airQuality';
import {
  findBestVentilationWindow,
  findBestVentilationWindows,
} from './bestWindow';

const MORNING_NOW = new Date('2026-11-27T07:00:00');

describe('findBestVentilationWindows', () => {
  it('returns null windows for empty or all-null hourly data', () => {
    expect(findBestVentilationWindows([], 2, MORNING_NOW)).toEqual({
      restOfToday: null,
      tomorrow: null,
      nextUpcoming: null,
    });
    expect(
      findBestVentilationWindow(
        [
          { time: '2026-11-27T08:00', us_aqi: null },
          { time: '2026-11-27T09:00', us_aqi: null },
        ],
        2,
        MORNING_NOW,
      ),
    ).toBeNull();
  });

  it('returns separate restOfToday and tomorrow windows from upcoming hours only', () => {
    const now = new Date('2026-11-27T11:30:00');
    const hourly: HourlyAqiPoint[] = [
      { time: '2026-11-27T04:00', us_aqi: 20 }, // past: ignored
      { time: '2026-11-27T05:00', us_aqi: 22 }, // past: ignored
      { time: '2026-11-27T12:00', us_aqi: 140 },
      { time: '2026-11-27T13:00', us_aqi: 105 },
      { time: '2026-11-27T14:00', us_aqi: 95 },
      { time: '2026-11-27T19:00', us_aqi: 210 },
      { time: '2026-11-28T05:00', us_aqi: 74 },
      { time: '2026-11-28T06:00', us_aqi: 78 },
    ];

    const windows = findBestVentilationWindows(hourly, 2, now);

    expect(windows.restOfToday?.dayLabel).toBe('Today');
    expect(windows.restOfToday?.windowLabel).toBe('Today, 13:00–14:00');
    expect(windows.restOfToday?.averageAqi).toBe(100);

    expect(windows.tomorrow?.dayLabel).toBe('Tomorrow');
    expect(windows.tomorrow?.windowLabel).toBe('Tomorrow, 05:00–06:00');
    expect(windows.tomorrow?.averageAqi).toBe(76);

    expect(windows.nextUpcoming).toEqual(windows.restOfToday);
  });

  it('uses tomorrow as nextUpcoming when no hours remain today', () => {
    const now = new Date('2026-11-27T23:30:00');
    const hourly: HourlyAqiPoint[] = [
      { time: '2026-11-27T21:00', us_aqi: 180 }, // past
      { time: '2026-11-28T05:00', us_aqi: 82 },
      { time: '2026-11-28T06:00', us_aqi: 86 },
    ];

    const windows = findBestVentilationWindows(hourly, 2, now);

    expect(windows.restOfToday).toBeNull();
    expect(windows.tomorrow?.windowLabel).toBe('Tomorrow, 05:00–06:00');
    expect(windows.nextUpcoming).toEqual(windows.tomorrow);
  });

  it('does not bridge across null gaps when selecting a contiguous window', () => {
    const hourly: HourlyAqiPoint[] = [
      { time: '2026-11-27T10:00', us_aqi: 40 },
      { time: '2026-11-27T11:00', us_aqi: null },
      { time: '2026-11-27T12:00', us_aqi: 42 },
      { time: '2026-11-27T13:00', us_aqi: 60 },
      { time: '2026-11-27T14:00', us_aqi: 64 },
    ];

    const result = findBestVentilationWindow(hourly, 2, MORNING_NOW);

    expect(result?.startTime).toBe('2026-11-27T12:00');
    expect(result?.endTime).toBe('2026-11-27T13:00');
    expect(result?.averageAqi).toBe(51);
  });

  it('falls back to a single valid hour if no contiguous 2-hour window exists', () => {
    const hourly: HourlyAqiPoint[] = [
      { time: '2026-11-27T10:00', us_aqi: 45 },
      { time: '2026-11-27T11:00', us_aqi: null },
      { time: '2026-11-27T12:00', us_aqi: 80 },
    ];

    const result = findBestVentilationWindow(hourly, 2, MORNING_NOW);

    expect(result?.startTime).toBe('2026-11-27T10:00');
    expect(result?.endTime).toBe('2026-11-27T10:00');
    expect(result?.windowLabel).toBe('Today, 10:00');
    expect(result?.averageAqi).toBe(45);
    expect(result?.band).toBe('Good');
  });

    it('labels window Lowest-AQI window when averageAqi >= 151 and warns to keep windows closed at 201+', () => {
      const unhealthy = findBestVentilationWindow(
        [
          { time: '2026-11-27T13:00', us_aqi: 160 },
          { time: '2026-11-27T14:00', us_aqi: 170 },
        ],
        2,
        MORNING_NOW,
      );
      expect(unhealthy?.summary).toMatch(/^Lowest-AQI window/);

      const veryUnhealthy = findBestVentilationWindow(
        [
          { time: '2026-11-27T13:00', us_aqi: 220 },
          { time: '2026-11-27T14:00', us_aqi: 230 },
        ],
        2,
        MORNING_NOW,
      );

      expect(veryUnhealthy?.band).toBe('Very Unhealthy');
      expect(veryUnhealthy?.summary).toMatch(/^Lowest-AQI window/);
      expect(veryUnhealthy?.summary).toMatch(/keep windows closed/i);
    });
  });
