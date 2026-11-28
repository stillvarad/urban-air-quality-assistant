import type { FormEvent } from 'react';
import type {
  CommuteMode,
  CookingFuel,
  HouseholdProfile,
  WindowState,
} from '../logic/recommend';

export interface HouseholdFormProps {
  household: HouseholdProfile;
  loading: boolean;
  onChange: (updater: (prev: HouseholdProfile) => HouseholdProfile) => void;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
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

export function HouseholdForm({
  household,
  loading,
  onChange,
  onSubmit,
}: HouseholdFormProps) {
  return (
    <aside className="profile-aside" aria-labelledby="profile-heading">
      <h2 id="profile-heading" className="profile-heading">
        Household Profile
      </h2>
      <form className="household-form" onSubmit={onSubmit}>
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
                onChange((prev) => ({ ...prev, city: e.target.value }))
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
              onChange((prev) => ({ ...prev, has_children: val }))
            }
          />
          <ToggleSwitch
            id="toggle-elderly"
            label="Older adults (60+)"
            checked={household.has_elderly}
            onChange={(val) =>
              onChange((prev) => ({ ...prev, has_elderly: val }))
            }
          />
          <ToggleSwitch
            id="toggle-respiratory"
            label="Asthma or respiratory condition"
            checked={household.has_respiratory_condition}
            onChange={(val) =>
              onChange((prev) => ({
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
                onChange((prev) => ({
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
                onChange((prev) => ({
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
                onChange((prev) => ({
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
              onChange((prev) => ({ ...prev, has_air_purifier: val }))
            }
          />
          <ToggleSwitch
            id="toggle-waste"
            label="Waste burning or diesel generator nearby"
            checked={household.burns_waste_or_uses_diesel_generator}
            onChange={(val) =>
              onChange((prev) => ({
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
  );
}
