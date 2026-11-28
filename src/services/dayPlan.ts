import type { HouseholdProfile } from '../logic/recommend';

export type PlanLanguage = 'en' | 'hi' | 'mr';

export interface DayPlanStep {
  time: string;
  action: string;
  impact: string;
}

export interface DayPlanData {
  steps: DayPlanStep[];
}

function isValidStep(value: unknown): value is DayPlanStep {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return false;
  }
  const record = value as Record<string, unknown>;
  return (
    typeof record.time === 'string' &&
    record.time.trim().length > 0 &&
    typeof record.action === 'string' &&
    record.action.trim().length > 0 &&
    typeof record.impact === 'string' &&
    record.impact.trim().length > 0
  );
}

export function validateDayPlanShape(payload: unknown): DayPlanData {
  if (typeof payload !== 'object' || payload === null || Array.isArray(payload)) {
    throw new Error('Day plan response was not an object.');
  }
  const record = payload as Record<string, unknown>;
  if (!Array.isArray(record.steps) || record.steps.length === 0) {
    throw new Error('Day plan response did not contain any steps.');
  }
  if (!record.steps.every(isValidStep)) {
    throw new Error('Day plan response contained an invalid step.');
  }
  return {
    steps: record.steps.map((step) => ({
      time: step.time.trim(),
      action: step.action.trim(),
      impact: step.impact.trim(),
    })),
  };
}

export async function fetchDayPlan(params: {
  city: string;
  household: HouseholdProfile;
  language: PlanLanguage;
  signal?: AbortSignal;
}): Promise<DayPlanData> {
  const response = await fetch('/api/plan', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    signal: params.signal,
    body: JSON.stringify({
      city: params.city,
      language: params.language,
      household: {
        has_children: params.household.has_children,
        has_elderly: params.household.has_elderly,
        has_respiratory_condition: params.household.has_respiratory_condition,
        commute: params.household.commute,
        cooking: params.household.cooking,
        has_air_purifier: params.household.has_air_purifier,
        windows: params.household.windows,
        burns_waste_or_uses_diesel_generator:
          params.household.burns_waste_or_uses_diesel_generator,
      },
    }),
  });

  const payload = (await response.json().catch(() => null)) as
    | { error?: string }
    | unknown;

  if (!response.ok) {
    const message =
      typeof payload === 'object' &&
      payload !== null &&
      'error' in payload &&
      typeof (payload as { error?: unknown }).error === 'string'
        ? (payload as { error: string }).error
        : `Day plan request failed with status ${response.status}.`;
    throw new Error(message);
  }

  return validateDayPlanShape(payload);
}
