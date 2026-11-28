import {
  AQI_BAND_CLASS,
  AQI_BAND_SWATCH_ID,
  type AqiBand,
} from '../logic/aqiBands';
import type { DominantPollutantResult } from '../logic/dominantPollutant';
import type { AirData } from '../services/airQuality';

export interface AqiMastheadProps {
  airData: AirData;
  band: AqiBand;
  dominant: DominantPollutantResult | null;
  isHazardous: boolean;
}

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
      dominant.key === 'pm2_5'
        ? 'fine particles (PM2.5)'
        : 'coarse dust (PM10)';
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

export function AqiMasthead({
  airData,
  band,
  dominant,
  isHazardous,
}: AqiMastheadProps) {
  return (
    <section
      className={`masthead${isHazardous ? ' masthead--hazardous' : ''}`}
      aria-label="Current air quality summary"
    >
      {isHazardous && (
        <p className="hazardous-kicker">Hazardous Air Advisory (AQI 300+)</p>
      )}

      <div className="masthead-city-row">
        <h2 className="masthead-city">
          {airData.city}
          {airData.country ? `, ${airData.country}` : ''}
        </h2>
        <span className="mono-meta">US AQI</span>
      </div>

      <div className="masthead-figure-row">
        <span className="masthead-numeral">{Math.round(airData.us_aqi)}</span>
        <div className="masthead-band-wrap">
          <span className={`band-label ${AQI_BAND_CLASS[band]}`}>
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
                fill={`url(#${AQI_BAND_SWATCH_ID[band]})`}
              />
            </svg>
            <span>{band}</span>
          </span>
          {dominant && (
            <p className="dominant-pollutant">{dominant.drivenText}</p>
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
        Modelled estimate from Open-Meteo/CAMS; may under-read in dense urban
        areas.{' '}
        <span className="mono-meta">
          Updated:{' '}
          {airData.timestamp ? airData.timestamp.replace('T', ' ') : 'Latest'} ·
          Coordinates: {airData.latitude.toFixed(4)},{' '}
          {airData.longitude.toFixed(4)}
        </span>
      </p>
    </section>
  );
}
