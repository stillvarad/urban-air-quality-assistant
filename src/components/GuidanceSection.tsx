import { useMemo } from 'react';
import type { ImpactLevel, Recommendation } from '../logic/recommend';

export interface GuidanceSectionProps {
  title: string;
  items: Recommendation[];
  isSwaps?: boolean;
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

export function GuidanceSection({
  title,
  items,
  isSwaps,
}: GuidanceSectionProps) {
  const sorted = useMemo(() => sortByImpact(items), [items]);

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
