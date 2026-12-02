import { setExperimentalCardRuntimeOverride } from "./experimental-card-config.js";
import { setAngleFirstOfficialOverride } from "./angle-first-config.js";
import {
  setMinutesForecastBacktestForce,
  setMinutesForecastLiveOverride,
} from "./minutes-forecast-config.js";
import { setPlaybookBacktestOverride } from "./playbook/config.js";
import { setAbsenceAngleEngineOverride } from "./absence-angle-config.js";

export function clearBacktestArmOverrides(): void {
  setExperimentalCardRuntimeOverride(null);
  setAngleFirstOfficialOverride(null);
  setMinutesForecastLiveOverride(null);
  setMinutesForecastBacktestForce(false);
  setPlaybookBacktestOverride(null);
  setAbsenceAngleEngineOverride(null);
}

export function applyBacktestLiveArm(): void {
  clearBacktestArmOverrides();
  setExperimentalCardRuntimeOverride(false);
  setAngleFirstOfficialOverride(false);
  setMinutesForecastLiveOverride(false);
  setPlaybookBacktestOverride(false);
}

export function applyBacktestExperimentalArm(): void {
  clearBacktestArmOverrides();
  setExperimentalCardRuntimeOverride(true);
  setAngleFirstOfficialOverride(true);
  setMinutesForecastLiveOverride(true);
  setMinutesForecastBacktestForce(true);
  setPlaybookBacktestOverride(false);
}

export function applyBacktestPlaybookArm(): void {
  clearBacktestArmOverrides();
  setExperimentalCardRuntimeOverride(false);
  setAngleFirstOfficialOverride(false);
  setMinutesForecastLiveOverride(false);
  setMinutesForecastBacktestForce(false);
  setPlaybookBacktestOverride(true);
}