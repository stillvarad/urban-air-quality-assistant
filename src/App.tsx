import { useRef, useState, type FormEvent } from 'react';
import { DayPlanSection } from './components/DayPlanSection';
import { HourlyAqiChart } from './components/HourlyAqiChart';
import {
  getDominantPollutant,
  type DominantPollutantResult,
} from './logic/dominantPollutant';
import {
  getAqiBand,
  getRecommendations,
  type AqiBand,
  type CommuteMode,
  type CookingFuel,
  type HouseholdProfile,
  type ImpactLevel,
  type Recommendation,
  type RecommendationsResult,
  type WindowState,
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

const BAND_CLASS: Record<AqiBand, string> = {
  Good: 'band-text--good',
  Moderate: 'band-text--moderate',
  Sensitive: 'band-text--sensitive',
  Unhealthy: 'band-text--unhealthy',
  'Very Unhealthy': 'band-text--very-unhealthy',
  Hazardous: 'band-text--hazardous',
};

const BAND_SWATCH_PATTERN: Record<AqiBand, string> = {
  Good: 'swatch-good',
  Moderate: 'swatch-moderate',
  Sensitive: 'swatch-sensitive',
  Unhealthy: 'swatch-unhealthy',
  'Very Unhealthy': 'swatch-very-unhealthy',
  Hazardous: 'swatch-hazardous',
};

function getMastheadExplanation(
  band: AqiBand,
  dominant: DominantPollutantResult | null,
): string {
  if (band === 'Good') {
    return 'Air is clean today—normal outdoor play, school runs, and open windows are fine for the whole family.';
  }
  if (band === 'Hazardous') {
    return 'Severe air advisory: keep doors and windows sealed, avoid outdoor exertion for everyone, and run filtration in sleeping rooms.';
  }

  if (dominant?.key === 'ozone') {
    if (band === 'Moderate') {
      return 'Ground-level ozone is the main pollutant today; most families are fine, though sensitive members should pace intense afternoon activity.';
    }
    if (band === 'Sensitive') {
      return 'Elevated ground-level ozone can irritate lungs and throats for children, older adults, and anyone with asthma—especially during warm afternoon hours.';
    }
    return 'High ground-level ozone can cause airway irritation for anyone active outdoors today; shift strenuous exercise indoors.';
  }

  if (dominant?.key === 'nitrogen_dioxide') {
    if (band === 'Moderate') {
      return 'Traffic-related nitrogen dioxide is the main pollutant today; keep intense outdoor activity away from busy roads.';
    }
    if (band === 'Sensitive') {
      return 'Elevated nitrogen dioxide from traffic exhaust can irritate airways in children, older adults, and people with asthma or bronchitis.';
    }
    return 'High nitrogen dioxide levels near roads increase respiratory strain for everyone today; limit time beside heavy traffic.';
  }

  if (dominant?.isParticulate) {
    const particleType =
      dominant.key === 'pm2_5' ? 'fine particles (PM2.5)' : 'coarse dust (PM10)';
    if (band === 'Moderate') {
      return `Suspended ${particleType} are the main factor today; normal routines are fine for most, though sensitive members should watch for irritation.`;
    }
    if (band === 'Sensitive') {
      return `Elevated ${particleType} can reach deep into airways, affecting children, older adults, and anyone with asthma or bronchitis during long outdoor periods.`;
    }
    return `High levels of ${particleType} increase breathing strain for everyone today; keep strenuous activity indoors and seal rooms during peak traffic.`;
  }

  return 'Air quality is elevated today; children, older adults, and respiratory-sensitive family members should limit prolonged outdoor exertion.';
}

const IMPACT_ORDER: Record<ImpactLevel, number> = {
  High: 0,
  Medium: 1,
  Low: 2,
};

function sortByImpact(items: Recommendation[]): Recommendation[] {
  return [...items].sort(
    (a, b) => IMPACT_ORDER[a.impact] - IMPACT_ORDER[b.impact],
  );
}

interface ToggleSwitchProps {
  id: string;
  label: string;
  checked: boolean;
  onChange: (next: boolean) => void;
}

function ToggleSwitch({ id, label, checked, onChange }: ToggleSwitchProps) {
  const labelId = `${id}-label`;
  return (
    <div className="toggle-row">
      <label
        id={labelId}
        className="toggle-label"
        onClick={() => onChange(!checked)}
      >
        {label}
      </label>
      <button
        id={id}
        type="button"
        role="switch"
        aria-checked={checked}
        aria-labelledby={labelId}
        className="toggle-switch"
        onClick={() => onChange(!checked)}
      >
        <span className="toggle-track" aria-hidden="true">
          <span className="toggle-thumb" />
        </span>
      </button>
    </div>
  );
}

function ImpactMarker({ impact }: { impact: ImpactLevel }) {
  const filledBars = impact === 'High' ? 3 : impact === 'Medium' ? 2 : 1;
  return (
    <span
      className={`impact-marker impact-marker--${impact.toLowerCase()}`}
    >
      <span className="impact-bars" aria-hidden="true">
        <span className="impact-bar impact-bar--1" />
        <span
          className={`impact-bar impact-bar--2${filledBars < 2 ? ' impact-bar--empty' : ''}`}
        />
        <span
          className={`impact-bar impact-bar--3${filledBars < 3 ? ' impact-bar--empty' : ''}`}
        />
      </span>
      <span>{impact}</span>
    </span>
  );
}

interface GuidanceSectionProps {
  title: string;
  items: Recommendation[];
  isSwaps?: boolean;
}

function GuidanceSection({ title, items, isSwaps }: GuidanceSectionProps) {
  const sorted = sortByImpact(items);

  return (
    <section className="bulletin-block" aria-label={title}>
      <h2 className="section-heading">{title}</h2>
      {sorted.length === 0 ? (
        isSwaps ? (
          <p className="swaps-empty-note">
            Your household&apos;s habits are already low-emission. Here is what
            neighbours can do together: share carpools on school runs, report
            open waste burning to your municipal ward, and keep local streets
            dust-free.
          </p>
        ) : (
          <p className="muted-copy">
            No extra adjustments needed for this section today.
          </p>
        )
      ) : (
        <ul className="guidance-list">
          {sorted.map((item) => (
            <li
              key={item.action}
              className={`guidance-row guidance-row--${item.impact.toLowerCase()}`}
            >
              <ImpactMarker impact={item.impact} />
              <div className="guidance-body">
                <p className="guidance-action">{item.action}</p>
                <p className="guidance-reason">{item.reason}</p>
              </div>
            </li>
          ))}
        </ul>
      )}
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

  const band = airData ? getAqiBand(airData.us_aqi) : null;
  const dominant = airData ? getDominantPollutant(airData.pollutant_aqi) : null;
  const cityNow = airData ? getCityNow(airData) : null;
  const isHazardous = airData ? airData.us_aqi >= 301 : false;

  return (
    <div className="bulletin-shell">
      <header className="bulletin-header">
        <h1 className="bulletin-title">Winter Smog Family Assistant</h1>
        <p className="bulletin-dateline">Morning Air Bulletin · Open-Meteo</p>
      </header>

      <div className="bulletin-grid">
        <aside className="profile-aside" aria-labelledby="profile-heading">
          <h2 id="profile-heading" className="profile-heading">
            Household Profile
          </h2>
          <form className="household-form" onSubmit={handleSubmit}>
            <fieldset className="form-fieldset">
              <legend>City</legend>
              <div className="field">
                <label htmlFor="city-input">City name</label>
                <input
                  id="city-input"
                  type="text"
                  required
                  placeholder="e.g., Pune, Delhi, Bengaluru"
                  value={household.city ?? ''}
                  onChange={(e) =>
                    setHousehold((prev) => ({ ...prev, city: e.target.value }))
                  }
                />
              </div>
            </fieldset>

            <fieldset className="form-fieldset">
              <legend>Who lives here</legend>
              <ToggleSwitch
                id="toggle-children"
                label="Children in the home"
                checked={household.has_children}
                onChange={(val) =>
                  setHousehold((prev) => ({ ...prev, has_children: val }))
                }
              />
              <ToggleSwitch
                id="toggle-elderly"
                label="Older adults (60+)"
                checked={household.has_elderly}
                onChange={(val) =>
                  setHousehold((prev) => ({ ...prev, has_elderly: val }))
                }
              />
              <ToggleSwitch
                id="toggle-respiratory"
                label="Asthma or respiratory condition"
                checked={household.has_respiratory_condition}
                onChange={(val) =>
                  setHousehold((prev) => ({
                    ...prev,
                    has_respiratory_condition: val,
                  }))
                }
              />
            </fieldset>

            <fieldset className="form-fieldset">
              <legend>How you travel and cook</legend>
              <div className="field">
                <label htmlFor="commute-select">Daily commute</label>
                <select
                  id="commute-select"
                  value={household.commute}
                  onChange={(e) =>
                    setHousehold((prev) => ({
                      ...prev,
                      commute: e.target.value as CommuteMode,
                    }))
                  }
                >
                  <option value="public_transport">Public transport</option>
                  <option value="walk">Walk</option>
                  <option value="cycle">Cycle</option>
                  <option value="two_wheeler">Two-wheeler</option>
                  <option value="car">Car</option>
                </select>
              </div>
              <div className="field">
                <label htmlFor="cooking-select">Cooking fuel</label>
                <select
                  id="cooking-select"
                  value={household.cooking}
                  onChange={(e) =>
                    setHousehold((prev) => ({
                      ...prev,
                      cooking: e.target.value as CookingFuel,
                    }))
                  }
                >
                  <option value="lpg">LPG</option>
                  <option value="induction">Electric induction</option>
                  <option value="biomass">Biomass (wood, dung, crop waste)</option>
                </select>
              </div>
            </fieldset>

            <fieldset className="form-fieldset">
              <legend>Home air</legend>
              <div className="field">
                <label htmlFor="windows-select">Window habits</label>
                <select
                  id="windows-select"
                  value={household.windows}
                  onChange={(e) =>
                    setHousehold((prev) => ({
                      ...prev,
                      windows: e.target.value as WindowState,
                    }))
                  }
                >
                  <option value="open">Open</option>
                  <option value="mostly_closed">Mostly closed</option>
                </select>
              </div>
              <ToggleSwitch
                id="toggle-purifier"
                label="HEPA air purifier at home"
                checked={household.has_air_purifier}
                onChange={(val) =>
                  setHousehold((prev) => ({ ...prev, has_air_purifier: val }))
                }
              />
              <ToggleSwitch
                id="toggle-waste"
                label="Waste burning or diesel generator nearby"
                checked={household.burns_waste_or_uses_diesel_generator}
                onChange={(val) =>
                  setHousehold((prev) => ({
                    ...prev,
                    burns_waste_or_uses_diesel_generator: val,
                  }))
                }
              />
            </fieldset>

            <button className="submit-btn" type="submit" disabled={loading}>
              {loading ? 'Updating bulletin…' : 'Update bulletin'}
            </button>
          </form>
        </aside>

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
              <section
                className={`masthead${isHazardous ? ' masthead--hazardous' : ''}`}
                aria-label="Current air quality summary"
              >
                {isHazardous && (
                  <p className="hazardous-kicker">
                    Hazardous Air Advisory (AQI 300+)
                  </p>
                )}

                <div className="masthead-city-row">
                  <h2 className="masthead-city">
                    {airData.city}
                    {airData.country ? `, ${airData.country}` : ''}
                  </h2>
                  <span className="mono-meta">US AQI</span>
                </div>

                <div className="masthead-figure-row">
                  <span className="masthead-numeral">
                    {Math.round(airData.us_aqi)}
                  </span>
                  <div className="masthead-band-wrap">
                    <span className={`band-label ${BAND_CLASS[band]}`}>
                      <svg
                        className="band-swatch"
                        viewBox="0 0 16 16"
                        aria-hidden="true"
                      >
                        <defs>
                          <pattern
                            id="swatch-good"
                            width="6"
                            height="6"
                            patternUnits="userSpaceOnUse"
                          >
                            <rect width="6" height="6" fill="#166534" />
                          </pattern>
                          <pattern
                            id="swatch-moderate"
                            width="6"
                            height="6"
                            patternUnits="userSpaceOnUse"
                          >
                            <rect width="6" height="6" fill="#854D0E" />
                            <circle cx="2" cy="2" r="1" fill="#F6F1E7" />
                          </pattern>
                          <pattern
                            id="swatch-sensitive"
                            width="6"
                            height="6"
                            patternUnits="userSpaceOnUse"
                            patternTransform="rotate(45)"
                          >
                            <rect width="6" height="6" fill="#9A3412" />
                            <line
                              x1="0"
                              y1="0"
                              x2="0"
                              y2="6"
                              stroke="#F6F1E7"
                              strokeWidth="1.5"
                            />
                          </pattern>
                          <pattern
                            id="swatch-unhealthy"
                            width="6"
                            height="6"
                            patternUnits="userSpaceOnUse"
                          >
                            <rect width="6" height="6" fill="#991B1B" />
                            <line
                              x1="0"
                              y1="2"
                              x2="6"
                              y2="2"
                              stroke="#F6F1E7"
                              strokeWidth="1.2"
                            />
                          </pattern>
                          <pattern
                            id="swatch-very-unhealthy"
                            width="6"
                            height="6"
                            patternUnits="userSpaceOnUse"
                          >
                            <rect width="6" height="6" fill="#6B21A8" />
                            <line
                              x1="0"
                              y1="0"
                              x2="6"
                              y2="6"
                              stroke="#F6F1E7"
                              strokeWidth="1.2"
                            />
                            <line
                              x1="6"
                              y1="0"
                              x2="0"
                              y2="6"
                              stroke="#F6F1E7"
                              strokeWidth="1.2"
                            />
                          </pattern>
                          <pattern
                            id="swatch-hazardous"
                            width="5"
                            height="5"
                            patternUnits="userSpaceOnUse"
                          >
                            <rect width="5" height="5" fill="#881337" />
                            <rect x="0" y="0" width="2" height="2" fill="#F6F1E7" />
                          </pattern>
                        </defs>
                        <rect
                          width="16"
                          height="16"
                          fill={`url(#${BAND_SWATCH_PATTERN[band]})`}
                        />
                      </svg>
                      <span>{band}</span>
                    </span>
                    {dominant && (
                      <p className="dominant-pollutant">
                        {dominant.drivenText}
                      </p>
                    )}
                  </div>
                </div>

                <p className="masthead-sentence">
                  {getMastheadExplanation(band, dominant)}
                </p>

                <dl className="secondary-readings">
                  <div>
                    <dt>PM2.5</dt>
                    <dd>{airData.pm2_5.toFixed(1)} µg/m³</dd>
                  </div>
                  <div>
                    <dt>PM10</dt>
                    <dd>{airData.pm10.toFixed(1)} µg/m³</dd>
                  </div>
                </dl>

                <p className="data-source-note">
                  Modelled estimate from Open-Meteo/CAMS; may under-read in
                  dense urban areas.{' '}
                  <span className="mono-meta">
                    Updated: {airData.timestamp ? airData.timestamp.replace('T', ' ') : 'Latest'} · Coordinates:{' '}
                    {airData.latitude.toFixed(4)}, {airData.longitude.toFixed(4)}
                  </span>
                </p>
              </section>

              {cityNow && (
                <HourlyAqiChart
                  hourly={airData.hourly}
                  city={airData.city}
                  now={cityNow}
                />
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
            </>
          )}
        </main>
      </div>
    </div>
  );
}

export default App;
