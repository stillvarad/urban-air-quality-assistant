import type { DayPlanStep, PlanLanguage } from '../services/dayPlan';

interface DayPlanSectionProps {
  city: string;
  language: PlanLanguage;
  onLanguageChange: (language: PlanLanguage) => void;
  steps: DayPlanStep[] | null;
  loading: boolean;
  error: string | null;
  onRetry: () => void;
  onGenerate: () => void;
}

const LANGUAGE_OPTIONS: Array<{ code: PlanLanguage; label: string }> = [
  { code: 'en', label: 'English' },
  { code: 'hi', label: 'हिन्दी' },
  { code: 'mr', label: 'मराठी' },
];

export function DayPlanSection({
  city,
  language,
  onLanguageChange,
  steps,
  loading,
  error,
  onRetry,
  onGenerate,
}: DayPlanSectionProps) {
  return (
    <section
      className="bulletin-block"
      aria-labelledby="day-plan-heading"
    >
      <div className="block-header-row">
        <h2 id="day-plan-heading" className="section-heading">
          Your day plan · {city}
        </h2>

        <div
          className="lang-toggle-group"
          role="group"
          aria-label="Day plan language"
        >
          {LANGUAGE_OPTIONS.map((option) => (
            <button
              key={option.code}
              type="button"
              className="lang-toggle-btn"
              aria-pressed={language === option.code}
              disabled={loading}
              onClick={() => onLanguageChange(option.code)}
            >
              {option.label}
            </button>
          ))}
        </div>
      </div>

      <div aria-live="polite" aria-atomic="true">
        {loading && (
          <div
            className="day-timeline-skeleton"
            role="status"
            aria-label="Building your day plan"
          >
            {[0, 1, 2, 3].map((idx) => (
              <div key={idx} className="timeline-row">
                <div
                  className="skeleton-line"
                  style={{ width: 84, height: 16 }}
                />
                <div className="guidance-body">
                  <div className="skeleton-line skeleton-line--title" />
                  <div className="skeleton-line skeleton-line--sub" />
                </div>
              </div>
            ))}
          </div>
        )}

        {!loading && error && (
          <div className="day-plan-fallback" role="alert">
            <p className="day-plan-fallback-msg">
              Could not generate your morning-to-night day plan ({error}). Use
              the rule-based recommendations above—they remain fully up to date.
            </p>
            <button
              type="button"
              className="retry-btn"
              onClick={onRetry}
            >
              Retry day plan
            </button>
          </div>
        )}

        {!loading && !error && !steps && (
          <div className="day-plan-prompt">
            <p className="muted-copy">
              Turn the guidance above into a morning-to-night household schedule
              in English, Hindi, or Marathi.
            </p>
            <button
              type="button"
              className="plan-generate-btn"
              onClick={onGenerate}
            >
              Generate day plan
            </button>
          </div>
        )}

        {!loading && !error && steps && (
          <ol className="day-timeline">
            {steps.map((step, idx) => (
              <li key={`${step.time}-${idx}`} className="timeline-row">
                <time className="timeline-time">{step.time}</time>
                <div className="guidance-body">
                  <p className="guidance-action">{step.action}</p>
                  <p className="guidance-reason">{step.impact}</p>
                </div>
              </li>
            ))}
          </ol>
        )}
      </div>
    </section>
  );
}
