import {
  findBestVentilationWindows,
  formatHourLabel,
} from '../logic/bestWindow';
import { getAqiBand, type AqiBand } from '../logic/recommend';
import type { HourlyAqiPoint } from '../services/airQuality';

interface HourlyAqiChartProps {
  hourly: HourlyAqiPoint[];
  city: string;
  now: Date;
}

const CHART_WIDTH = 720;
const CHART_HEIGHT = 186;
const PAD_LEFT = 38;
const PAD_RIGHT = 12;
const PAD_TOP = 20;
const PAD_BOTTOM = 26;

const BAND_PATTERN_ID: Record<AqiBand, string> = {
  Good: 'pat-good',
  Moderate: 'pat-moderate',
  Sensitive: 'pat-sensitive',
  Unhealthy: 'pat-unhealthy',
  'Very Unhealthy': 'pat-very-unhealthy',
  Hazardous: 'pat-hazardous',
};

const LEGEND_BANDS: AqiBand[] = [
  'Good',
  'Moderate',
  'Sensitive',
  'Unhealthy',
  'Very Unhealthy',
  'Hazardous',
];

export function HourlyAqiChart({ hourly, city, now }: HourlyAqiChartProps) {
  const windows = findBestVentilationWindows(hourly, 2, now);
  const bestWindow = windows.nextUpcoming;

  if (!bestWindow) {
    return (
      <section className="bulletin-block" aria-label="48-hour AQI forecast">
        <h2 className="section-heading">48-Hour Forecast</h2>
        <p className="muted-copy">
          Upcoming hourly forecast readings are not available for {city}.
        </p>
      </section>
    );
  }

  const maxScale = Math.max(200, bestWindow.overallMaxAqi + 25);
  const plotWidth = CHART_WIDTH - PAD_LEFT - PAD_RIGHT;
  const plotHeight = CHART_HEIGHT - PAD_TOP - PAD_BOTTOM;
  const barStep = plotWidth / Math.max(1, hourly.length);
  const barWidth = Math.max(3, barStep - 1.5);

  const startIdx = hourly.findIndex((p) => p.time === bestWindow.startTime);
  const endIdx = hourly.findIndex((p) => p.time === bestWindow.endTime);

  const bracketX1 =
    startIdx >= 0 ? PAD_LEFT + startIdx * barStep : PAD_LEFT;
  const bracketX2 =
    endIdx >= 0
      ? PAD_LEFT + endIdx * barStep + barWidth
      : bracketX1 + barWidth;

  const nowMs = now.getTime();
  const nowIdx = hourly.findIndex((p) => {
    const t = new Date(p.time).getTime();
    return Number.isFinite(t) && t >= nowMs;
  });
  const nowX =
    nowIdx >= 0 ? PAD_LEFT + nowIdx * barStep : PAD_LEFT;

  const windowTitle =
    bestWindow.averageAqi >= 151 ? 'Lowest-AQI window' : 'Best window';

  const tomorrowNote =
    windows.restOfToday && windows.tomorrow
      ? ` Tomorrow's lowest window: ${windows.tomorrow.windowLabel} (avg AQI ${windows.tomorrow.averageAqi}).`
      : '';

  const summaryText =
    `Over the upcoming hours in ${city}, US AQI ranges from ` +
    `${bestWindow.overallMinAqi} (around ${formatHourLabel(bestWindow.overallMinTime)}) ` +
    `to ${bestWindow.overallMaxAqi} (around ${formatHourLabel(bestWindow.overallMaxTime)}). ` +
    `${bestWindow.summary}${tomorrowNote}`;

  return (
    <section
      className="bulletin-block"
      aria-labelledby="hourly-chart-heading"
    >
      <div className="block-header-row">
        <h2 id="hourly-chart-heading" className="section-heading">
          Today and tomorrow
        </h2>
        <span className="mono-meta">Hourly US AQI</span>
      </div>

      <p id="hourly-chart-summary" className="chart-summary">
        {summaryText}
      </p>

      <div className="best-window-banner">
        <span className="best-window-bracket" aria-hidden="true">
          [ ]
        </span>
        <span>
          <strong>{windowTitle}:</strong> {bestWindow.windowLabel} (avg AQI{' '}
          {bestWindow.averageAqi}, {bestWindow.band})
        </span>
      </div>

      <div className="chart-scroll">
        <svg
          className="aqi-chart-svg"
          viewBox={`0 0 ${CHART_WIDTH} ${CHART_HEIGHT}`}
          role="img"
          aria-labelledby="hourly-chart-heading"
          aria-describedby="hourly-chart-summary"
        >
          <defs>
            <pattern
              id="pat-good"
              width="6"
              height="6"
              patternUnits="userSpaceOnUse"
            >
              <rect width="6" height="6" fill="#166534" />
            </pattern>
            <pattern
              id="pat-moderate"
              width="6"
              height="6"
              patternUnits="userSpaceOnUse"
            >
              <rect width="6" height="6" fill="#854D0E" />
              <circle cx="2" cy="2" r="1" fill="#F6F1E7" />
            </pattern>
            <pattern
              id="pat-sensitive"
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
              id="pat-unhealthy"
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
              id="pat-very-unhealthy"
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
              id="pat-hazardous"
              width="5"
              height="5"
              patternUnits="userSpaceOnUse"
            >
              <rect width="5" height="5" fill="#881337" />
              <rect x="0" y="0" width="2" height="2" fill="#F6F1E7" />
            </pattern>
          </defs>

          {[50, 100, 150, 200].map((threshold) => {
            if (threshold > maxScale) return null;
            const y =
              PAD_TOP + plotHeight - (threshold / maxScale) * plotHeight;
            return (
              <g key={threshold}>
                <line
                  x1={PAD_LEFT}
                  x2={CHART_WIDTH - PAD_RIGHT}
                  y1={y}
                  y2={y}
                  stroke="#C9BFA9"
                  strokeDasharray="3 3"
                  strokeWidth="1"
                />
                <text
                  x={PAD_LEFT - 6}
                  y={y + 4}
                  textAnchor="end"
                  fontSize="10"
                  fontFamily="IBM Plex Mono, monospace"
                  fill="#4E4A42"
                >
                  {threshold}
                </text>
              </g>
            );
          })}

          {hourly.map((point, idx) => {
            const x = PAD_LEFT + idx * barStep;
            const aqi = point.us_aqi;
            if (aqi == null) return null;

            const band = getAqiBand(aqi);
            const height = Math.max(3, (aqi / maxScale) * plotHeight);
            const y = PAD_TOP + plotHeight - height;

            return (
              <rect
                key={`${point.time}-${idx}`}
                x={x}
                y={y}
                width={barWidth}
                height={height}
                fill={`url(#${BAND_PATTERN_ID[band]})`}
              >
                <title>
                  {formatHourLabel(point.time)}: US AQI {Math.round(aqi)} ({band})
                </title>
              </rect>
            );
          })}

          {startIdx >= 0 && (
            <path
              d={`M ${bracketX1} ${PAD_TOP - 3} L ${bracketX1} ${PAD_TOP - 11} L ${bracketX2} ${PAD_TOP - 11} L ${bracketX2} ${PAD_TOP - 3}`}
              fill="none"
              stroke="#135D66"
              strokeWidth="2.2"
              aria-hidden="true"
            />
          )}

          {nowIdx >= 0 && (
            <g aria-hidden="true">
              <line
                x1={nowX}
                x2={nowX}
                y1={PAD_TOP}
                y2={CHART_HEIGHT - PAD_BOTTOM}
                stroke="#181715"
                strokeWidth="1.5"
                strokeDasharray="2 2"
              />
              <text
                x={Math.max(PAD_LEFT + 12, nowX)}
                y={PAD_TOP - 5}
                textAnchor="middle"
                fontSize="10"
                fontWeight="600"
                fontFamily="IBM Plex Mono, monospace"
                fill="#181715"
              >
                Now
              </text>
            </g>
          )}

          {hourly.map((point, idx) => {
            if (idx % 12 !== 0 && idx !== hourly.length - 1) return null;
            const x = PAD_LEFT + idx * barStep + barWidth / 2;
            return (
              <text
                key={`label-${point.time}-${idx}`}
                x={x}
                y={CHART_HEIGHT - 6}
                textAnchor="middle"
                fontSize="10"
                fontFamily="IBM Plex Mono, monospace"
                fill="#4E4A42"
              >
                {formatHourLabel(point.time)}
              </text>
            );
          })}
        </svg>
      </div>

      <ul className="chart-legend" aria-label="AQI band pattern legend">
        {LEGEND_BANDS.map((band) => (
          <li key={band} className="chart-legend-item">
            <svg
              className="legend-swatch"
              viewBox="0 0 14 14"
              aria-hidden="true"
            >
              <rect
                width="14"
                height="14"
                fill={`url(#${BAND_PATTERN_ID[band]})`}
              />
            </svg>
            <span>{band}</span>
          </li>
        ))}
      </ul>

      <details className="hourly-table-details">
        <summary>View data table</summary>
        <div className="table-scroll">
          <table className="hourly-table">
            <caption>
              Hourly US AQI forecast for {city} over the next {hourly.length}{' '}
              hours
            </caption>
            <thead>
              <tr>
                <th scope="col">Time</th>
                <th scope="col">US AQI</th>
                <th scope="col">Band</th>
              </tr>
            </thead>
            <tbody>
              {hourly.map((point, idx) => (
                <tr key={`row-${point.time}-${idx}`}>
                  <td className="mono-cell">{point.time.replace('T', ' ')}</td>
                  <td className="mono-cell">
                    {point.us_aqi != null ? Math.round(point.us_aqi) : 'N/A'}
                  </td>
                  <td>
                    {point.us_aqi != null ? getAqiBand(point.us_aqi) : 'Unknown'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </section>
  );
}
