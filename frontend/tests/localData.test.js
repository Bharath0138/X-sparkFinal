import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import {
  createComparison,
  createConfig,
  createEnvironment,
  createSimulation,
  deleteSimulation,
  getSimulation,
  listComparisons,
  listConfigs,
  listEnvironments,
  listSimulations,
  savePrediction,
} from '../src/services/localData.js';

const entries = new Map();
globalThis.window = {
  localStorage: {
    getItem: (key) => entries.get(key) ?? null,
    setItem: (key, value) => entries.set(key, value),
    clear: () => entries.clear(),
  },
};

beforeEach(() => entries.clear());

test('timing presets and saved runs persist in browser storage', () => {
  const defaults = listConfigs();
  assert.equal(defaults.length, 3);
  assert.equal(defaults[0].isDefault, true);

  const config = createConfig({
    name: 'Rush hour',
    timing: { fixedGreenDuration: 18 },
  });
  assert.equal(listConfigs().find((item) => item.id === config.id).name, 'Rush hour');

  const run = createSimulation({
    mode: 'DYNAMIC',
    scenarioId: 'balanced',
    simDurationSec: 30,
    metrics: [{ simTime: 5 }],
    result: { averageWaitingTime: 4 },
  });
  assert.equal(listSimulations({ mode: 'FIXED' }).length, 0);
  assert.equal(getSimulation(run.id).metrics.length, 1);
  deleteSimulation(run.id);
  assert.equal(listSimulations().length, 0);
});

test('comparisons, custom environments, and forecasts survive reads from storage', () => {
  const comparison = createComparison({
    label: 'Balanced comparison',
    scenarioId: 'balanced',
    durationSec: 60,
    fixed: { averageWaitingTime: 10, totalVehiclesPassed: 20, timeline: [] },
    dynamic: { averageWaitingTime: 8, totalVehiclesPassed: 24, timeline: [] },
  });
  assert.equal(listComparisons()[0].id, comparison.id);
  assert.equal(comparison.waitImprovementPct, 20);
  assert.equal(comparison.throughputImprovementPct, 20);

  createEnvironment({
    name: 'Rainy city',
    config: { weather: 'rainy' },
    backgroundImage: null,
    sceneryObjects: [],
  });
  assert.equal(listEnvironments()[0].config.weather, 'rainy');

  const firstSaved = savePrediction({ id: 1, overallCongestion: 'HIGH' });
  const secondSaved = savePrediction({ id: 1, overallCongestion: 'MODERATE' });
  assert.notEqual(firstSaved[0].id, secondSaved[0].id);
  assert.equal(secondSaved[0].apiId, 1);
  assert.equal(secondSaved[0].overallCongestion, 'MODERATE');
});
