// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import axe from 'axe-core';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { App } from '../App';
import { clearAirQualityCache } from '../services/airQuality';
import { DayPlanSection } from './DayPlanSection';
import { GuidanceSection } from './GuidanceSection';
import { HouseholdForm } from './HouseholdForm';
import type { HouseholdProfile } from '../logic/recommend';

const sampleHousehold: HouseholdProfile = {
  city: 'Pune',
  has_children: true,
  has_elderly: false,
  has_respiratory_condition: false,
  commute: 'public_transport',
  cooking: 'lpg',
  has_air_purifier: false,
  windows: 'open',
  burns_waste_or_uses_diesel_generator: false,
};

afterEach(() => {
  cleanup();
  clearAirQualityCache();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('HouseholdForm', () => {
  it('renders accessible labels for every control, toggles switches, and submits', () => {
    let current = { ...sampleHousehold };
    const onChange = vi.fn((updater: (prev: HouseholdProfile) => HouseholdProfile) => {
      current = updater(current);
    });
    const onSubmit = vi.fn((e: React.FormEvent<HTMLFormElement>) => e.preventDefault());

    const { rerender } = render(
      <HouseholdForm
        household={current}
        loading={false}
        onChange={onChange}
        onSubmit={onSubmit}
      />,
    );

    expect(screen.getByLabelText('City name')).toHaveValue('Pune');
    expect(screen.getByLabelText('Daily commute')).toHaveValue('public_transport');
    expect(screen.getByLabelText('Cooking fuel')).toHaveValue('lpg');
    expect(screen.getByLabelText('Window habits')).toHaveValue('open');

    const purifierSwitch = screen.getByRole('switch', {
      name: 'HEPA air purifier at home',
    });
    expect(purifierSwitch).toHaveAttribute('aria-checked', 'false');
    fireEvent.click(purifierSwitch);
    expect(onChange).toHaveBeenCalledTimes(1);

    rerender(
      <HouseholdForm
        household={current}
        loading={false}
        onChange={onChange}
        onSubmit={onSubmit}
      />,
    );
    expect(
      screen.getByRole('switch', { name: 'HEPA air purifier at home' }),
    ).toHaveAttribute('aria-checked', 'true');

    fireEvent.click(screen.getByRole('button', { name: 'Update bulletin' }));
    expect(onSubmit).toHaveBeenCalledTimes(1);
  });
});

describe('GuidanceSection', () => {
  it('renders recommendation items and warm empty state for Greener swaps', () => {
    render(
      <>
        <GuidanceSection
          title="Indoor air"
          items={[
            {
              action: 'Keep windows closed during rush hours.',
              reason: 'Peak traffic inversions trap smog.',
              impact: 'High',
            },
          ]}
        />
        <GuidanceSection title="Greener swaps" items={[]} isSwaps />
      </>,
    );

    expect(
      screen.getByText('Keep windows closed during rush hours.'),
    ).toBeInTheDocument();
    expect(
      screen.getByText('Peak traffic inversions trap smog.'),
    ).toBeInTheDocument();
    expect(screen.getByText('High')).toBeInTheDocument();
    expect(
      screen.getByText(/already low-emission/i),
    ).toBeInTheDocument();
  });
});

describe('DayPlanSection', () => {
  it('renders loading skeleton, success timeline, and error fallback to rule-based advice', () => {
    const noop = vi.fn();

    const { rerender } = render(
      <DayPlanSection
        city="Pune"
        language="en"
        onLanguageChange={noop}
        steps={null}
        loading={true}
        error={null}
        onRetry={noop}
        onGenerate={noop}
      />,
    );
    expect(
      screen.getByRole('status', { name: 'Building your day plan' }),
    ).toBeInTheDocument();

    rerender(
      <DayPlanSection
        city="Pune"
        language="en"
        onLanguageChange={noop}
        steps={[
          {
            time: '16:00–17:00',
            action: 'Ventilate briefly during the lowest-AQI window.',
            impact: 'Refreshes indoor air with lower exposure.',
          },
        ]}
        loading={false}
        error={null}
        onRetry={noop}
        onGenerate={noop}
      />,
    );
    expect(screen.getByText('16:00–17:00')).toBeInTheDocument();
    expect(
      screen.getByText('Ventilate briefly during the lowest-AQI window.'),
    ).toBeInTheDocument();

    rerender(
      <DayPlanSection
        city="Pune"
        language="en"
        onLanguageChange={noop}
        steps={null}
        loading={false}
        error="Gemini API error"
        onRetry={noop}
        onGenerate={noop}
      />,
    );
    const alert = screen.getByRole('alert');
    expect(alert).toHaveTextContent(/rule-based recommendations above/i);
    expect(
      screen.getByRole('button', { name: 'Retry day plan' }),
    ).toBeInTheDocument();
  });
});

describe('App accessibility & mocked submit flow', () => {
  it('has zero axe accessibility violations on the rendered main page', async () => {
    const { container } = render(<App />);

    // Wait for lazy-loaded chart and day-plan sections to resolve
    await waitFor(() => {
      expect(screen.getByText('Today and tomorrow')).toBeInTheDocument();
      expect(screen.getByText(/Your day plan/)).toBeInTheDocument();
    });

    const results = await axe.run(container);
    expect(results.violations).toEqual([]);
  });

  it('submits the form using mocked fetch without calling real APIs', async () => {
    const fetchMock = vi.fn<typeof fetch>();
    vi.stubGlobal('fetch', fetchMock);

    fetchMock
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({
          results: [
            { name: 'Delhi', latitude: 28.6139, longitude: 77.209, country: 'India' },
          ],
        }),
      } as Response)
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({
          utc_offset_seconds: 19800,
          current: {
            time: '2026-11-28T15:30',
            us_aqi: 243,
            pm2_5: 119.7,
            pm10: 122.0,
            us_aqi_pm2_5: 243,
            us_aqi_pm10: 84,
            us_aqi_nitrogen_dioxide: 45,
            us_aqi_ozone: 52,
          },
          hourly: {
            time: ['2026-11-28T16:00', '2026-11-28T17:00'],
            us_aqi: [240, 245],
          },
        }),
      } as Response)
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({
          steps: [
            {
              time: '16:00–17:00',
              action: 'Keep windows closed.',
              impact: 'Prevents indoor PM2.5 buildup.',
            },
          ],
        }),
      } as Response);

    render(<App />);

    const cityInput = screen.getByLabelText('City name');
    fireEvent.change(cityInput, { target: { value: 'Delhi' } });
    fireEvent.click(screen.getByRole('button', { name: 'Update bulletin' }));

    await waitFor(() => {
      expect(screen.getByText('Delhi, India')).toBeInTheDocument();
      expect(screen.getByText('243')).toBeInTheDocument();
      expect(screen.getByText('Keep windows closed.')).toBeInTheDocument();
    });
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });
});
