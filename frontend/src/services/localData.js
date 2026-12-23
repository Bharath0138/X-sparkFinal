import { DEFAULT_TIMING } from '../core/constants.js';

const STORAGE_KEY = 'smart-traffic-simulator:v1';

const DEFAULT_CONFIGS = [
  {
    id: 1,
    name: 'Default Balanced Timing',
    description: 'Standard baseline signal timings for mixed urban intersections.',
    timing: { ...DEFAULT_TIMING },
    isDefault: true,
  },
  {
    id: 2,
    name: 'Aggressive Adaptive (Short Cycle)',
    description: 'Fast phase responsiveness ideal for shifting traffic waves.',
    timing: {
      ...DEFAULT_TIMING,
      fixedGreenDuration: 12,
      dynamicMinGreen: 6,
      dynamicMaxGreen: 26,
      starvationThreshold: 30,
    },
    isDefault: false,
  },
  {
    id: 3,
    name: 'High-Volume Arterial',
    description: 'Extended maximum green to clear dense arterial corridors.',
    timing: {
      ...DEFAULT_TIMING,
      fixedGreenDuration: 20,
      yellowDuration: 3.5,
      dynamicMinGreen: 10,
      dynamicMaxGreen: 45,
      starvationThreshold: 45,
    },
    isDefault: false,
  },
];

function defaultConfigs() {
  return DEFAULT_CONFIGS.map((config) => ({
    ...config,
    timing: { ...config.timing },
  }));
}

function readData() {
  const raw = window.localStorage.getItem(STORAGE_KEY);
  if (!raw) {
    return { configs: defaultConfigs(), simulations: [], comparisons: [], environments: [], predictions: [] };
  }

  try {
    const saved = JSON.parse(raw);
    return {
      configs: Array.isArray(saved.configs) ? saved.configs : defaultConfigs(),
      simulations: Array.isArray(saved.simulations) ? saved.simulations : [],
      comparisons: Array.isArray(saved.comparisons) ? saved.comparisons : [],
      environments: Array.isArray(saved.environments) ? saved.environments : [],
      predictions: Array.isArray(saved.predictions) ? saved.predictions : [],
    };
  } catch (error) {
    console.error('Unable to read saved simulator data from browser storage.', error);
    throw new Error('Saved browser data could not be read. Clear this site’s simulator data to continue.');
  }
}

function writeData(data) {
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
  return data;
}

function nextId(items) {
  return items.reduce((largest, item) => Math.max(largest, Number(item.id) || 0), 0) + 1;
}

function timestamp() {
  return new Date().toISOString();
}

export function listConfigs() {
  return readData().configs.sort((a, b) => Number(b.isDefault) - Number(a.isDefault));
}

export function createConfig({ name, description = '', timing }) {
  const data = readData();
  const config = {
    id: nextId(data.configs),
    name: name.trim(),
    description,
    timing: { ...timing },
    isDefault: false,
    createdAt: timestamp(),
    updatedAt: timestamp(),
  };
  data.configs.push(config);
  writeData(data);
  return config;
}

export function deleteConfig(id) {
  const data = readData();
  data.configs = data.configs.filter((config) => config.id !== Number(id) || config.isDefault);
  writeData(data);
}

export function listSimulations({ mode = '', scenarioId = '', limit = 50 } = {}) {
  return readData()
    .simulations.filter((simulation) => (!mode || simulation.mode === mode)
      && (!scenarioId || simulation.scenarioId === scenarioId))
    .slice(0, limit);
}

export function getSimulation(id) {
  return readData().simulations.find((simulation) => simulation.id === Number(id)) || null;
}

export function createSimulation(payload) {
  const data = readData();
  const now = timestamp();
  const simulation = {
    ...payload,
    id: nextId(data.simulations),
    name: payload.name?.trim()
      || `${payload.mode === 'DYNAMIC' ? 'Dynamic' : payload.mode === 'ML_ASSISTED' ? 'ML-Assisted' : 'Fixed'} · ${payload.scenarioId} (${Math.round(payload.simDurationSec)}s)`,
    createdAt: now,
    updatedAt: now,
  };
  data.simulations.unshift(simulation);
  writeData(data);
  return simulation;
}

export function deleteSimulation(id) {
  const data = readData();
  data.simulations = data.simulations.filter((simulation) => simulation.id !== Number(id));
  writeData(data);
}

export function listComparisons(limit = 50) {
  return readData().comparisons.slice(0, limit);
}

export function createComparison(payload) {
  const data = readData();
  const fixedPassed = Number(payload.fixed.totalVehiclesPassed) || 0;
  const dynamicPassed = Number(payload.dynamic.totalVehiclesPassed) || 0;
  const fixedWait = Number(payload.fixed.averageWaitingTime) || 0;
  const dynamicWait = Number(payload.dynamic.averageWaitingTime) || 0;
  const comparison = {
    ...payload,
    id: nextId(data.comparisons),
    waitImprovementPct: fixedWait > 0 ? Number((((fixedWait - dynamicWait) / fixedWait) * 100).toFixed(2)) : 0,
    throughputImprovementPct: fixedPassed > 0
      ? Number((((dynamicPassed - fixedPassed) / fixedPassed) * 100).toFixed(2))
      : 0,
    createdAt: timestamp(),
  };
  data.comparisons.unshift(comparison);
  writeData(data);
  return comparison;
}

export function deleteComparison(id) {
  const data = readData();
  data.comparisons = data.comparisons.filter((comparison) => comparison.id !== Number(id));
  writeData(data);
}

export function listEnvironments() {
  return readData().environments;
}

export function createEnvironment(payload) {
  const data = readData();
  const environment = {
    ...payload,
    id: nextId(data.environments),
    name: payload.name.trim(),
    createdAt: timestamp(),
    updatedAt: timestamp(),
  };
  data.environments.unshift(environment);
  writeData(data);
  return environment;
}

export function deleteEnvironment(id) {
  const data = readData();
  data.environments = data.environments.filter((environment) => environment.id !== Number(id));
  writeData(data);
}

export function listPredictions(limit = 10) {
  return readData().predictions.slice(0, limit);
}

export function savePrediction(prediction, limit = 10) {
  const data = readData();
  const savedPrediction = {
    ...prediction,
    id: nextId(data.predictions),
    apiId: prediction.id,
  };
  data.predictions = [savedPrediction, ...data.predictions].slice(0, limit);
  writeData(data);
  return data.predictions;
}
