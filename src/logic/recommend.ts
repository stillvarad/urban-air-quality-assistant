import type { HourlyAqiPoint, PollutantAqi } from '../services/airQuality.js';
import { findBestVentilationWindow } from './bestWindow.js';
import {
  getDominantPollutant,
  type DominantPollutantResult,
} from './dominantPollutant.js';

export type CommuteMode =
  | 'walk'
  | 'cycle'
  | 'two_wheeler'
  | 'car'
  | 'public_transport';

export type CookingFuel = 'lpg' | 'induction' | 'biomass';

export type WindowState = 'open' | 'mostly_closed';

export type ImpactLevel = 'High' | 'Medium' | 'Low';

export type AqiBand =
  | 'Good'
  | 'Moderate'
  | 'Sensitive'
  | 'Unhealthy'
  | 'Very Unhealthy'
  | 'Hazardous';

export interface AirData {
  us_aqi: number;
  pm2_5?: number;
  pm10?: number;
  pollutant_aqi?: PollutantAqi;
  hourly?: HourlyAqiPoint[];
}

export interface HouseholdProfile {
  city?: string;
  has_children: boolean;
  has_elderly: boolean;
  has_respiratory_condition: boolean;
  commute: CommuteMode;
  cooking: CookingFuel;
  has_air_purifier: boolean;
  windows: WindowState;
  burns_waste_or_uses_diesel_generator: boolean;
}

export interface Recommendation {
  action: string;
  reason: string;
  impact: ImpactLevel;
}

export interface RecommendationsResult {
  routine: Recommendation[];
  indoor: Recommendation[];
  sustainable: Recommendation[];
}

/**
 * Maps a US AQI value to its SPEC.md category band.
 */
export function getAqiBand(usAqi: number): AqiBand {
  if (usAqi <= 50) return 'Good';
  if (usAqi <= 100) return 'Moderate';
  if (usAqi <= 150) return 'Sensitive';
  if (usAqi <= 200) return 'Unhealthy';
  if (usAqi <= 300) return 'Very Unhealthy';
  return 'Hazardous';
}

function hasVulnerableMembers(household: HouseholdProfile): boolean {
  return (
    household.has_children ||
    household.has_elderly ||
    household.has_respiratory_condition
  );
}

function dedupeByAction(items: Recommendation[]): Recommendation[] {
  const seen = new Set<string>();
  return items.filter((item) => {
    if (seen.has(item.action)) {
      return false;
    }
    seen.add(item.action);
    return true;
  });
}

function getPollutantExposurePhrase(
  dominant: DominantPollutantResult | null,
): string {
  if (dominant?.key === 'ozone') {
    return 'ground-level ozone';
  }
  if (dominant?.key === 'nitrogen_dioxide') {
    return 'traffic nitrogen dioxide';
  }
  if (dominant?.key === 'pm10') {
    return 'coarse dust particles';
  }
  return 'fine particles';
}

/**
 * Pure rule engine that converts live air-quality metrics and household profile
 * into categorized, impact-rated recommendations per SPEC.md.
 */
export function getRecommendations(
  airData: AirData,
  household: HouseholdProfile,
  now: Date = new Date(),
): RecommendationsResult {
  const { us_aqi } = airData;
  const band = getAqiBand(us_aqi);
  const vulnerable = hasVulnerableMembers(household);
  const dominant = getDominantPollutant(airData.pollutant_aqi);
  const exposurePhrase = getPollutantExposurePhrase(dominant);

  const routine: Recommendation[] = [];
  const indoor: Recommendation[] = [];
  const sustainable: Recommendation[] = [];

  // R7: Good air quality (us_aqi < 51) — plain reassurance, open windows, no fear-mongering.
  if (us_aqi < 51) {
    routine.push({
      action:
        'Air quality is good today—enjoy normal outdoor activities and exercise without special masks.',
      reason:
        `${band} AQI (0–50) means outdoor ${exposurePhrase} exposure is low and safe for all household members.`,
      impact: 'Low',
    });
    indoor.push({
      action:
        'Open windows for fresh cross-ventilation throughout the day.',
      reason:
        'Outdoor air is clean enough to flush out indoor cooking fumes and stale air naturally.',
      impact: 'Low',
    });
  } else if (us_aqi <= 100) {
    // R9a: Moderate AQI (51-100)
    routine.push({
      action: vulnerable
        ? 'Normal outdoor activities are fine, but watch children, elderly, or respiratory-sensitive members during heavy exertion.'
        : 'Outdoor routines are generally fine today; no mask is needed for most people.',
      reason:
        `${band} AQI (51–100) poses low risk from ${exposurePhrase} for most people, though unusually sensitive individuals may feel mild irritation during prolonged exertion.`,
      impact: 'Low',
    });
  } else if (us_aqi <= 150) {
    // R9b: Sensitive AQI (101-150)
    routine.push({
      action: vulnerable
        ? 'Scale back prolonged or vigorous outdoor exercise for children, elderly, and anyone with respiratory conditions.'
        : 'Keep outdoor workouts moderate and avoid exercising right next to busy roads.',
      reason:
        `${band} AQI (101–150) means ${exposurePhrase} causes higher airway irritation for sensitive groups during deep breathing.`,
      impact: vulnerable ? 'Medium' : 'Low',
    });
  }

  // R8a: us_aqi >= 201 (Very Unhealthy / Hazardous) -> whole household avoids outdoor exertion + N95 for essential trips.
  if (us_aqi >= 201) {
    const bandRange = us_aqi >= 301 ? '301+' : '201–300';
    routine.push({
      action:
        'Avoid outdoor exertion for the entire household, and wear a well-fitted N95 mask for any essential outdoor trips.',
      reason:
        `${band} AQI (${bandRange}) means heavy ${exposurePhrase} affects everyone in the household, not only sensitive groups.`,
      impact: 'High',
    });
  } else if (us_aqi >= 151 && vulnerable) {
    // R1: 151-200 AND vulnerable members -> no outdoor exercise, N95 if going out.
    routine.push({
      action:
        'Avoid outdoor exercise for children, elderly, and anyone with respiratory conditions; wear a well-fitted N95 mask if stepping out.',
      reason:
        dominant?.isParticulate === false
          ? `${band} AQI (151–200) driven by ${exposurePhrase} significantly increases respiratory strain for vulnerable members.`
          : `${band} AQI (151–200) significantly increases respiratory strain for vulnerable members, and an N95 filters fine particles much better than cloth masks.`,
      impact: 'High',
    });
  } else if (us_aqi >= 151) {
    // R8b: Unhealthy (151-200) for households without vulnerable flags
    routine.push({
      action:
        'Move intense workouts indoors and consider an N95 mask for extended time outdoors.',
      reason:
        `${band} AQI (151–200) is unhealthy for prolonged exertion, so shifting cardio indoors cuts ${exposurePhrase} intake.`,
      impact: 'Medium',
    });
  }

  // R10: Exposed commute (walk / cycle / two_wheeler) when us_aqi >= 101
  if (
    us_aqi >= 101 &&
    (household.commute === 'walk' ||
      household.commute === 'cycle' ||
      household.commute === 'two_wheeler')
  ) {
    routine.push({
      action:
        'Wear a snug N95 mask during your walk, cycle, or two-wheeler commute and avoid peak-traffic arterial roads when possible.',
      reason:
        'Open-air commuters breathe concentrated tailpipe and road-dust plumes directly at street level.',
      impact: us_aqi >= 151 ? 'High' : 'Medium',
    });
  }

  // R2: us_aqi >= 101 -> keep windows closed during rush hours, ventilate during computed best window.
  if (us_aqi >= 101) {
    const bestWindow = airData.hourly
      ? findBestVentilationWindow(airData.hourly, 2, now)
      : null;

    const ventilationAction = bestWindow
      ? bestWindow.averageAqi >= 201
        ? `Keep windows closed during rush hours (7–10am and 6–9pm); even the lowest forecast window (${bestWindow.windowLabel}, avg AQI ${bestWindow.averageAqi}) remains very unhealthy, so avoid opening windows.`
        : `Keep windows closed during rush hours (7–10am and 6–9pm), and ventilate briefly during the lowest-AQI window (${bestWindow.windowLabel}, avg AQI ${bestWindow.averageAqi}).`
      : 'Keep windows closed during rush hours (7–10am and 6–9pm), and ventilate briefly only when AQI is at its lowest.';

    indoor.push({
      action: ventilationAction,
      reason:
        'Traffic emissions and winter temperature inversions trap peak smog during morning and evening rush hours.',
      impact: household.windows === 'open' ? 'High' : 'Medium',
    });
  }

  // R3: Cooking = biomass -> top recommendation: switch to LPG/induction, run exhaust/open one window only while cooking.
  if (household.cooking === 'biomass') {
    indoor.unshift({
      action:
        'Run an exhaust fan or open a single kitchen window only while cooking with biomass, keeping interior doors closed.',
      reason:
        'Biomass smoke releases dense indoor PM2.5 and carbon monoxide, so targeted venting during cooking prevents it from spreading through the home.',
      impact: 'High',
    });
    sustainable.unshift({
      action:
        'Top priority: switch from biomass cooking to LPG or electric induction as soon as feasible.',
      reason:
        'Eliminating solid-fuel combustion removes the largest source of indoor smoke exposure and reduces neighborhood particulate emissions.',
      impact: 'High',
    });
  } else if (household.cooking === 'lpg' && us_aqi >= 101) {
    // R12: LPG cooking ventilation during high outdoor smog
    indoor.push({
      action:
        'Turn on the kitchen exhaust or crack one kitchen window only while cooking with LPG, then close it afterward.',
      reason:
        'Gas burners emit nitrogen dioxide and cooking aerosols indoors, which build up quickly when windows stay shut for winter smog.',
      impact: 'Medium',
    });
  }

  // R11 / R6: Air purifier guidance when us_aqi >= 101 / >= 151
  if (household.has_air_purifier && us_aqi >= 101) {
    indoor.push({
      action:
        'Run your air purifier continuously in the main occupied bedroom with doors and windows closed, and clean the pre-filter regularly.',
      reason:
        'Continuous HEPA filtration in a sealed room steadily lowers indoor PM2.5 compared with intermittent use.',
      impact: 'High',
    });
  } else if (!household.has_air_purifier && us_aqi >= 151) {
    // R6: No purifier + us_aqi >= 151 -> prioritize purifier for child/elder's room + honest low-impact DIY steps
    indoor.push({
      action: vulnerable
        ? "Prioritize placing a HEPA air purifier in the child's, elder's, or respiratory-sensitive member's room first."
        : 'Consider a HEPA air purifier for the main bedroom first if budget allows.',
      reason:
        'Purifying a single closed sleeping room delivers strong overnight exposure reduction for the people most at risk.',
      impact: 'High',
    });
    indoor.push({
      action:
        'Keep one room closed and use damp-cloth dusting instead of dry sweeping; note that indoor plants alone have minimal impact on smog.',
      reason:
        'Damp wiping prevents settled dust from resuspending, but passive DIY steps and houseplants provide only low PM2.5 reduction compared with filtration.',
      impact: 'Low',
    });
  }

  // R4: Commute = car AND us_aqi >= 101 -> suggest public transport/carpool for non-essential trips.
  if (household.commute === 'car' && us_aqi >= 101) {
    sustainable.push({
      action:
        'Use public transport, carpool, or combine errands for non-essential car trips while AQI is elevated.',
      reason:
        'Fewer private car trips directly cut local tailpipe and brake-dust emissions shared across the neighborhood.',
      impact: 'Medium',
    });
  }

  // R5: Burns waste or uses diesel generator -> stop, always High priority regardless of AQI.
  if (household.burns_waste_or_uses_diesel_generator) {
    sustainable.unshift({
      action:
        'Stop burning waste and phase out diesel generator use immediately (use municipal collection, composting, or inverter/battery backup instead).',
      reason:
        'Open waste burning and diesel exhaust release concentrated toxic particulates and soot into your immediate surroundings regardless of the citywide AQI.',
      impact: 'High',
    });
  }

  return {
    routine: dedupeByAction(routine),
    indoor: dedupeByAction(indoor),
    sustainable: dedupeByAction(sustainable),
  };
}
