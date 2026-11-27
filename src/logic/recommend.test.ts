import { describe, expect, it } from 'vitest';
import {
  getAqiBand,
  getRecommendations,
  type AirData,
  type HouseholdProfile,
  type Recommendation,
} from './recommend';

const baseHousehold: HouseholdProfile = {
  city: 'Delhi',
  has_children: false,
  has_elderly: false,
  has_respiratory_condition: false,
  commute: 'public_transport',
  cooking: 'induction',
  has_air_purifier: false,
  windows: 'mostly_closed',
  burns_waste_or_uses_diesel_generator: false,
};

function hasActionMatching(items: Recommendation[], pattern: RegExp): boolean {
  return items.some((item) => pattern.test(item.action));
}

describe('getAqiBand', () => {
  it('maps exact boundary AQI values to the correct SPEC.md bands', () => {
    expect(getAqiBand(0)).toBe('Good');
    expect(getAqiBand(50)).toBe('Good');
    expect(getAqiBand(51)).toBe('Moderate');
    expect(getAqiBand(100)).toBe('Moderate');
    expect(getAqiBand(101)).toBe('Sensitive');
    expect(getAqiBand(150)).toBe('Sensitive');
    expect(getAqiBand(151)).toBe('Unhealthy');
    expect(getAqiBand(200)).toBe('Unhealthy');
    expect(getAqiBand(201)).toBe('Very Unhealthy');
    expect(getAqiBand(300)).toBe('Very Unhealthy');
    expect(getAqiBand(301)).toBe('Hazardous');
  });
});

describe('getRecommendations', () => {
  it('returns { routine, indoor, sustainable } with valid impact and non-empty reasons', () => {
    const result = getRecommendations(
      { us_aqi: 180, pm2_5: 95, pm10: 140 },
      { ...baseHousehold, has_children: true, commute: 'car', cooking: 'biomass' },
    );

    expect(Array.isArray(result.routine)).toBe(true);
    expect(Array.isArray(result.indoor)).toBe(true);
    expect(Array.isArray(result.sustainable)).toBe(true);

    for (const item of [
      ...result.routine,
      ...result.indoor,
      ...result.sustainable,
    ]) {
      expect(item.action.length).toBeGreaterThan(0);
      expect(item.reason.length).toBeGreaterThan(0);
      expect(['High', 'Medium', 'Low']).toContain(item.impact);
      // Impact honesty rule: no invented precise percentages
      expect(item.action).not.toMatch(/\d+\s*%/);
      expect(item.reason).not.toMatch(/\d+\s*%/);
    }
  });

  it('R7: at us_aqi <= 50 (including 50), says air is fine, open windows, no fear-mongering', () => {
    const result = getRecommendations({ us_aqi: 50 }, baseHousehold);

    expect(hasActionMatching(result.routine, /good/i)).toBe(true);
    expect(hasActionMatching(result.routine, /n95/i)).toBe(false);
    expect(hasActionMatching(result.indoor, /open windows/i)).toBe(true);
  });

  it('R7 boundary: at us_aqi === 51, does not give the Good-air open-windows advice', () => {
    const result = getRecommendations({ us_aqi: 51 }, baseHousehold);

    expect(hasActionMatching(result.indoor, /open windows/i)).toBe(false);
    expect(hasActionMatching(result.routine, /generally fine/i)).toBe(true);
    expect(result.routine[0].reason).toMatch(/moderate aqi/i);
  });

  it('AQI exactly 100: does NOT trigger R2 (rush-hour windows) or R4 (carpool)', () => {
    const airData: AirData = { us_aqi: 100 };
    const household: HouseholdProfile = {
      ...baseHousehold,
      commute: 'car',
      windows: 'open',
    };

    const result = getRecommendations(airData, household);

    expect(hasActionMatching(result.indoor, /rush hours/i)).toBe(false);
    expect(hasActionMatching(result.sustainable, /carpool/i)).toBe(false);
  });

  it('AQI 101: triggers R2 using computed best window (no hardcoded midday) and R4 (car -> public transport/carpool)', () => {
    const now = new Date('2026-11-27T10:00:00');
    const result = getRecommendations(
      {
        us_aqi: 101,
        hourly: [
          { time: '2026-11-27T11:00', us_aqi: 145 },
          { time: '2026-11-27T15:00', us_aqi: 88 },
          { time: '2026-11-27T16:00', us_aqi: 92 },
        ],
      },
      { ...baseHousehold, commute: 'car', windows: 'open' },
      now,
    );

    const r2 = result.indoor.find((item) => /rush hours/i.test(item.action));
    expect(r2).toBeDefined();
    expect(r2?.action).toMatch(/7–10am|7-10am/i);
    expect(r2?.action).toMatch(/Today, 15:00–16:00/);
    expect(r2?.action).not.toMatch(/midday/i);

    const r4 = result.sustainable.find((item) =>
      /public transport|carpool/i.test(item.action),
    );
    expect(r4).toBeDefined();
    expect(r4?.impact).toBe('Medium');
  });

  it('never returns two items with the same action across any combination of flags', () => {
    const result = getRecommendations(
      {
        us_aqi: 220,
        hourly: [
          { time: '2026-11-27T14:00', us_aqi: 190 },
          { time: '2026-11-27T15:00', us_aqi: 195 },
        ],
      },
      {
        city: 'Delhi',
        has_children: true,
        has_elderly: true,
        has_respiratory_condition: true,
        commute: 'two_wheeler',
        cooking: 'biomass',
        has_air_purifier: false,
        windows: 'open',
        burns_waste_or_uses_diesel_generator: true,
      },
      new Date('2026-11-27T10:00:00'),
    );

    const allActions = [
      ...result.routine,
      ...result.indoor,
      ...result.sustainable,
    ].map((item) => item.action);

    expect(new Set(allActions).size).toBe(allActions.length);
  });

  it('AQI exactly 150 with vulnerable members: does NOT trigger R1 (no outdoor exercise + N95) or R6 (no purifier DIY)', () => {
    const result = getRecommendations(
      { us_aqi: 150 },
      {
        ...baseHousehold,
        has_children: true,
        has_air_purifier: false,
      },
    );

    expect(hasActionMatching(result.routine, /n95/i)).toBe(false);
    expect(hasActionMatching(result.indoor, /damp-cloth/i)).toBe(false);
    expect(hasActionMatching(result.routine, /scale back/i)).toBe(true);
  });

  it('R1 & R6 at AQI 151 with vulnerable members and no purifier', () => {
    const result = getRecommendations(
      { us_aqi: 151 },
      {
        ...baseHousehold,
        has_elderly: true,
        has_air_purifier: false,
      },
    );

    const r1 = result.routine.find((item) => /n95/i.test(item.action));
    expect(r1).toBeDefined();
    expect(r1?.action).toMatch(/avoid outdoor exercise/i);
    expect(r1?.impact).toBe('High');

    const purifierRec = result.indoor.find((item) =>
      /hepa air purifier/i.test(item.action),
    );
    expect(purifierRec).toBeDefined();
    expect(purifierRec?.impact).toBe('High');

    const diyRec = result.indoor.find((item) =>
      /damp-cloth/i.test(item.action),
    );
    expect(diyRec).toBeDefined();
    expect(diyRec?.action).toMatch(/indoor plants/i);
    expect(diyRec?.impact).toBe('Low');
  });

  it('R1 & R8 edge cases at AQI 200 vs 201 with NO household vulnerable flags', () => {
    const at200 = getRecommendations({ us_aqi: 200 }, baseHousehold);
    const r200 = at200.routine.find((item) => /n95/i.test(item.action));
    expect(r200).toBeDefined();
    expect(r200?.impact).toBe('Medium');
    expect(r200?.action).toMatch(/intense workouts indoors/i);

    const at201 = getRecommendations({ us_aqi: 201 }, baseHousehold);
    const r201 = at201.routine.find((item) => /n95/i.test(item.action));
    expect(r201).toBeDefined();
    expect(r201?.impact).toBe('High');
    expect(r201?.action).toMatch(/avoid outdoor exertion for the entire household/i);

    // AQI >= 201 with vulnerable flags also advises the whole household, not only sensitive groups
    const at201WithChild = getRecommendations(
      { us_aqi: 201 },
      { ...baseHousehold, has_children: true },
    );
    const r201Child = at201WithChild.routine.find((item) =>
      /n95/i.test(item.action),
    );
    expect(r201Child?.action).toMatch(/entire household/i);
    expect(r201Child?.impact).toBe('High');

    // No-purifier household at 200/201 still gets R6 DIY + purifier recommendation
    expect(hasActionMatching(at200.indoor, /damp-cloth/i)).toBe(true);
    expect(hasActionMatching(at201.indoor, /hepa air purifier/i)).toBe(true);
  });

  it('uses accurate band-aware reason labels across Sensitive, Unhealthy, Very Unhealthy, and Hazardous', () => {
    const sensitive = getRecommendations({ us_aqi: 132 }, baseHousehold);
    expect(sensitive.routine[0].reason).toMatch(/^Sensitive AQI \(101–150\)/);

    const unhealthy = getRecommendations(
      { us_aqi: 180 },
      { ...baseHousehold, has_children: true },
    );
    expect(unhealthy.routine[0].reason).toMatch(/^Unhealthy AQI \(151–200\)/);

    const veryUnhealthy = getRecommendations(
      { us_aqi: 250 },
      { ...baseHousehold, has_children: true },
    );
    expect(veryUnhealthy.routine[0].reason).toMatch(
      /^Very Unhealthy AQI \(201–300\)/,
    );

    const hazardous = getRecommendations({ us_aqi: 320 }, baseHousehold);
    expect(hazardous.routine[0].reason).toMatch(/^Hazardous AQI \(301\+\)/);
  });

  it('R3: biomass cooking places switch & exhaust/window venting as top High-impact recommendations', () => {
    const result = getRecommendations(
      { us_aqi: 40 },
      { ...baseHousehold, cooking: 'biomass' },
    );

    expect(result.indoor[0].action).toMatch(/exhaust|window/i);
    expect(result.indoor[0].impact).toBe('High');

    expect(result.sustainable[0].action).toMatch(/lpg|induction/i);
    expect(result.sustainable[0].impact).toBe('High');
  });

  it('R5: burns_waste_or_uses_diesel_generator is always High priority even at AQI 20', () => {
    const result = getRecommendations(
      { us_aqi: 20 },
      { ...baseHousehold, burns_waste_or_uses_diesel_generator: true },
    );

    expect(result.sustainable[0].action).toMatch(/stop burning waste/i);
    expect(result.sustainable[0].impact).toBe('High');
  });

  it('R10, R11, R12: covers exposed commute, active air purifier, and LPG cooking ventilation at AQI 160', () => {
    const result = getRecommendations(
      { us_aqi: 160 },
      {
        ...baseHousehold,
        commute: 'two_wheeler',
        cooking: 'lpg',
        has_air_purifier: true,
      },
    );

    expect(
      hasActionMatching(result.routine, /two-wheeler commute/i),
    ).toBe(true);
    expect(
      hasActionMatching(result.indoor, /run your air purifier/i),
    ).toBe(true);
    expect(
      hasActionMatching(result.indoor, /cooking with lpg/i),
    ).toBe(true);
  });

  it('no household flags at AQI 40 produces minimal, clean baseline output', () => {
    const result = getRecommendations({ us_aqi: 40 }, baseHousehold);

    expect(result.routine.length).toBeGreaterThan(0);
    expect(result.indoor.length).toBeGreaterThan(0);
    expect(result.sustainable).toEqual([]);
  });

  it('uses particle wording in reason when PM2.5 drives the AQI, and ozone wording when ozone drives the AQI', () => {
    const pmResult = getRecommendations(
      {
        us_aqi: 140,
        pollutant_aqi: {
          pm2_5: 140,
          pm10: 95,
          nitrogen_dioxide: 35,
          ozone: 45,
        },
      },
      { ...baseHousehold, has_children: true },
    );

    const pmReason = pmResult.routine[0].reason;
    expect(pmReason).toMatch(/fine particles/i);
    expect(pmReason).not.toMatch(/ozone/i);

    const ozoneResult = getRecommendations(
      {
        us_aqi: 140,
        pollutant_aqi: {
          pm2_5: 60,
          pm10: 40,
          nitrogen_dioxide: 35,
          ozone: 140,
        },
      },
      { ...baseHousehold, has_children: true },
    );

    const ozoneReason = ozoneResult.routine[0].reason;
    expect(ozoneReason).toMatch(/ozone/i);
    expect(ozoneReason).not.toMatch(/particle|particulate|pm2\.5/i);
  });
});
