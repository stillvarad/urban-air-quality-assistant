import { lazy, Suspense, useMemo, useRef, useState, type FormEvent } from 'react';
import { AqiMasthead } from './components/AqiMasthead';
import { GuidanceSection } from './components/GuidanceSection';
import { HouseholdForm } from './components/HouseholdForm';

const HourlyAqiChart = lazy(() =>
  import('./components/HourlyAqiChart').then((m) => ({
    default: m.HourlyAqiChart,
  })),
);

const DayPlanSection = lazy(() =>
  import('./components/DayPlanSection').then((m) => ({
    default: m.DayPlanSection,
  })),
);
import { getAqiBand } from './logic/aqiBands';
import { AQI_THRESHOLDS } from './logic/constants';
import { getDominantPollutant } from './logic/dominantPollutant';
import {
  getRecommendations,
  type HouseholdProfile,
  type RecommendationsResult,
} from './logic/recommend';
import {
  CityNotFoundError,
  fetchAirQualityForCity,
  getCityNow,
  type AirData,
  type HourlyAqiPoint,
} from './services/airQuality';
import {
  fetchDayPlan,
  type DayPlanStep,
  type PlanLanguage,
} from './services/dayPlan';

const INITIAL_HOUSEHOLD: HouseholdProfile = {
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

function buildInitialPuneHourly(now: Date = new Date()): HourlyAqiPoint[] {
  const pattern = [
    148, 154, 146, 138, 130, 124, 128, 142, 156, 152, 136, 118,
    102, 94, 96, 108, 122, 134, 152, 162, 158, 148, 138, 132,
  ];
  const baseDay = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  return Array.from({ length: 48 }, (_, idx) => {
    const day = new Date(baseDay);
    day.setDate(baseDay.getDate() + Math.floor(idx / 24));
    const y = day.getFullYear();
    const m = String(day.getMonth() + 1).padStart(2, '0');
    const d = String(day.getDate()).padStart(2, '0');
    const hour = idx % 24;
    return {
      time: `${y}-${m}-${d}T${String(hour).padStart(2, '0')}:00`,
      us_aqi: pattern[hour],
    };
  });
}

const INITIAL_AIR_DATA: AirData = {
  city: 'Pune',
  country: 'India',
  latitude: 18.5204,
  longitude: 73.8567,
  utc_offset_seconds: 19800,
  timestamp: '2026-11-27T12:00',
  us_aqi: 132,
  pm2_5: 25.4,
  pm10: 26.2,
  pollutant_aqi: {
    pm2_5: 79,
    pm10: 24,
    nitrogen_dioxide: 36,
    ozone: 132,
  },
  hourly: buildInitialPuneHourly(),
};

function ChartFallbackSkeleton() {
  return (
    <section className="bulletin-block" aria-label="Loading forecast">
      <h2 className="section-heading">Today and tomorrow</h2>
      <div className="skeleton-block skeleton-bar-strip" style={{ height: 240 }} />
    </section>
  );
}

function DayPlanFallbackSkeleton() {
  return (
    <section className="bulletin-block" aria-label="Loading day plan">
      <h2 className="section-heading">Your day plan</h2>
      <div className="skeleton-block" style={{ height: 112 }} />
    </section>
  );
}

function BulletinSkeleton() {
  return (
    <div aria-label="Loading air bulletin" role="status">
      <div className="masthead">
        <div className="skeleton-block skeleton-numeral" />
        <div
          className="skeleton-line skeleton-line--sub"
          style={{ marginTop: 16 }}
        />
      </div>
      <div className="bulletin-block">
        <div className="skeleton-block skeleton-bar-strip" />
      </div>
      {["Today's routine", 'Indoor air', 'Greener swaps'].map((title) => (
        <div key={title} className="bulletin-block">
          <h2 className="section-heading">{title}</h2>
          <div className="guidance-row">
            <div className="skeleton-line" style={{ width: 64, height: 16 }} />
            <div className="guidance-body">
              <div className="skeleton-line skeleton-line--title" />
              <div className="skeleton-line skeleton-line--sub" />
            </div>
          </div>
          <div className="guidance-row">
            <div className="skeleton-line" style={{ width: 64, height: 16 }} />
            <div className="guidance-body">
              <div className="skeleton-line skeleton-line--title" />
              <div className="skeleton-line skeleton-line--sub" />
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}

function getDayPlanCacheKey(
  city: string,
  household: HouseholdProfile,
  language: PlanLanguage,
): string {
  return JSON.stringify([
    city.trim().toLowerCase(),
    language,
    household.has_children,
    household.has_elderly,
    household.has_respiratory_condition,
    household.commute,
    household.cooking,
    household.has_air_purifier,
    household.windows,
    household.burns_waste_or_uses_diesel_generator,
  ]);
}

export function App() {
  const [household, setHousehold] =
    useState<HouseholdProfile>(INITIAL_HOUSEHOLD);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [airData, setAirData] = useState<AirData | null>(INITIAL_AIR_DATA);
  const [recommendations, setRecommendations] =
    useState<RecommendationsResult | null>(() =>
      getRecommendations(INITIAL_AIR_DATA, INITIAL_HOUSEHOLD),
    );
  const [planLanguage, setPlanLanguage] = useState<PlanLanguage>('en');
  const [plansByLang, setPlansByLang] = useState<
    Partial<Record<PlanLanguage, DayPlanStep[]>> | null
  >(null);
  const [planLoading, setPlanLoading] = useState(false);
  const [planError, setPlanError] = useState<string | null>(null);
  const planRequestIdRef = useRef(0);
  const airAbortRef = useRef<AbortController | null>(null);
  const planAbortRef = useRef<AbortController | null>(null);
  const planCacheRef = useRef<Map<string, DayPlanStep[]>>(new Map());

  async function loadDayPlan(
    city: string,
    targetHousehold: HouseholdProfile,
    language: PlanLanguage,
  ) {
    const cacheKey = getDayPlanCacheKey(city, targetHousehold, language);
    const cachedSteps = planCacheRef.current.get(cacheKey);
    if (cachedSteps) {
      planAbortRef.current?.abort();
      setPlanLoading(false);
      setPlanError(null);
      setPlansByLang((prev) => ({ ...(prev ?? {}), [language]: cachedSteps }));
      return;
    }

    planAbortRef.current?.abort();
    const controller = new AbortController();
    planAbortRef.current = controller;
    const requestId = ++planRequestIdRef.current;

    setPlanLoading(true);
    setPlanError(null);
    try {
      const result = await fetchDayPlan({
        city,
        household: targetHousehold,
        language,
        signal: controller.signal,
      });
      if (requestId !== planRequestIdRef.current || controller.signal.aborted) {
        return;
      }
      planCacheRef.current.set(cacheKey, result.steps);
      setPlansByLang((prev) => ({ ...(prev ?? {}), [language]: result.steps }));
    } catch (err) {
      if (
        (err instanceof Error && err.name === 'AbortError') ||
        controller.signal.aborted ||
        requestId !== planRequestIdRef.current
      ) {
        return;
      }
      setPlanError(
        err instanceof Error ? err.message : 'Unable to generate day plan.',
      );
    } finally {
      if (requestId === planRequestIdRef.current && !controller.signal.aborted) {
        setPlanLoading(false);
      }
    }
  }

  async function loadBulletin(targetHousehold: HouseholdProfile) {
    airAbortRef.current?.abort();
    planAbortRef.current?.abort();
    const controller = new AbortController();
    airAbortRef.current = controller;

    setLoading(true);
    setError(null);
    setPlansByLang(null);
    setPlanError(null);

    try {
      const liveAirData = await fetchAirQualityForCity(
        targetHousehold.city ?? '',
        { signal: controller.signal },
      );
      if (controller.signal.aborted) {
        return;
      }
      const recs = getRecommendations(
        liveAirData,
        targetHousehold,
        getCityNow(liveAirData),
      );
      setAirData(liveAirData);
      setRecommendations(recs);
      void loadDayPlan(liveAirData.city, targetHousehold, planLanguage);
    } catch (err) {
      if (
        (err instanceof Error && err.name === 'AbortError') ||
        controller.signal.aborted
      ) {
        return;
      }
      setAirData(null);
      setRecommendations(null);
      if (err instanceof CityNotFoundError) {
        setError('Could not find that city. Check the spelling and try again.');
      } else if (err instanceof Error) {
        setError(err.message);
      } else {
        setError('Unable to load the air bulletin right now.');
      }
    } finally {
      if (!controller.signal.aborted) {
        setLoading(false);
      }
    }
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void loadBulletin(household);
  }

  const band = useMemo(
    () => (airData ? getAqiBand(airData.us_aqi) : null),
    [airData],
  );
  const dominant = useMemo(
    () => (airData ? getDominantPollutant(airData.pollutant_aqi) : null),
    [airData],
  );
  const cityNow = useMemo(
    () => (airData ? getCityNow(airData) : null),
    [airData],
  );
  const isHazardous = airData
    ? airData.us_aqi >= AQI_THRESHOLDS.HAZARDOUS_MIN
    : false;

  return (
    <div className="bulletin-shell">
      <header className="bulletin-header">
        <h1 className="bulletin-title">Winter Smog Family Assistant</h1>
        <p className="bulletin-dateline">Morning Air Bulletin · Open-Meteo</p>
      </header>

      <div className="bulletin-grid">
        <HouseholdForm
          household={household}
          loading={loading}
          onChange={setHousehold}
          onSubmit={handleSubmit}
        />

        <main
          className="bulletin-main"
          aria-live="polite"
          aria-atomic="true"
        >
          {loading && <BulletinSkeleton />}

          {!loading && error && (
            <div className="error-banner" role="alert">
              <span>{error}</span>
              <button
                type="button"
                className="retry-btn"
                onClick={() => void loadBulletin(household)}
              >
                Retry
              </button>
            </div>
          )}

          {!loading && !error && airData && band && recommendations && (
            <>
              <AqiMasthead
                airData={airData}
                band={band}
                dominant={dominant}
                isHazardous={isHazardous}
              />

              {cityNow && (
                <Suspense fallback={<ChartFallbackSkeleton />}>
                  <HourlyAqiChart
                    hourly={airData.hourly}
                    city={airData.city}
                    now={cityNow}
                  />
                </Suspense>
              )}

              <GuidanceSection
                title="Today's routine"
                items={recommendations.routine}
              />
              <GuidanceSection
                title="Indoor air"
                items={recommendations.indoor}
              />
              <GuidanceSection
                title="Greener swaps"
                items={recommendations.sustainable}
                isSwaps
              />

              <Suspense fallback={<DayPlanFallbackSkeleton />}>
                <DayPlanSection
                  city={airData.city}
                  language={planLanguage}
                  onLanguageChange={(nextLang) => {
                    setPlanLanguage(nextLang);
                    void loadDayPlan(airData.city, household, nextLang);
                  }}
                  steps={plansByLang?.[planLanguage] ?? null}
                  loading={planLoading}
                  error={planError}
                  onRetry={() =>
                    void loadDayPlan(airData.city, household, planLanguage)
                  }
                  onGenerate={() =>
                    void loadDayPlan(airData.city, household, planLanguage)
                  }
                />
              </Suspense>
            </>
          )}
        </main>
      </div>
    </div>
  );
}

export default App;
