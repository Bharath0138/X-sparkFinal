import {
  CONTROLLER_MODES,
  DIRECTIONS,
  FIXED_TIME_STEP,
  SCENARIOS,
} from '../../../frontend/src/core/constants.js';
import { TrafficEngine } from '../../../frontend/src/core/trafficEngine.js';

export const FORECAST_HORIZON_SEC = 15;

const FEATURE_NAMES = [
  'queueLength',
  'density',
  'avgWaitingTime',
  'arrivalRatePerMin',
  'approachCount',
  'sinPhase',
  'cosPhase',
  'isWaveScenario',
];

export { FEATURE_NAMES };

/**
 * Extracts the fixed-length numerical feature vector for one direction at a point in time.
 */
export function extractFeatures(dirStats, simTime = 0, scenarioId = 'balanced') {
  const wavePeriod = SCENARIOS[scenarioId]?.wavePeriod || 45;
  const angle = (2 * Math.PI * (simTime % (wavePeriod * 2))) / (wavePeriod * 2);

  return [
    Number(dirStats?.queueLength ?? 0),
    Number(dirStats?.density ?? 0),
    Number(dirStats?.avgWaitingTime ?? 0),
    Number((dirStats?.arrivalRate ?? 0) * 60), // convert veh/sec -> veh/min
    Number(dirStats?.approachCount ?? 0),
    Math.sin(angle),
    Math.cos(angle),
    scenarioId === 'wave' ? 1 : 0,
  ];
}

/**
 * Generates clearly-labelled synthetic training data by running the real headless
 * TrafficEngine across all four built-in scenarios with reproducible seeds.
 */
export function generateSyntheticTrainingSamples({
  durationSec = 180,
  sampleIntervalSec = 5,
} = {}) {
  const samples = { NORTH: [], SOUTH: [], EAST: [], WEST: [] };
  const scenarioConfigs = [
    { scenarioId: 'balanced', mode: CONTROLLER_MODES.DYNAMIC, seed: 101 },
    { scenarioId: 'asymmetric', mode: CONTROLLER_MODES.DYNAMIC, seed: 202 },
    { scenarioId: 'asymmetric', mode: CONTROLLER_MODES.FIXED, seed: 303 },
    { scenarioId: 'wave', mode: CONTROLLER_MODES.DYNAMIC, seed: 404 },
    { scenarioId: 'wave', mode: CONTROLLER_MODES.FIXED, seed: 505 },
    { scenarioId: 'heavy', mode: CONTROLLER_MODES.DYNAMIC, seed: 606 },
  ];

  const stepsPerSample = Math.round(sampleIntervalSec / FIXED_TIME_STEP);
  const totalSteps = Math.round(durationSec / FIXED_TIME_STEP);
  const horizonOffset = Math.round(FORECAST_HORIZON_SEC / sampleIntervalSec);

  for (const cfg of scenarioConfigs) {
    const engine = new TrafficEngine({
      mode: cfg.mode,
      scenarioId: cfg.scenarioId,
      seed: cfg.seed,
    });

    const snapshots = [];
    for (let step = 0; step < totalSteps; step++) {
      engine.step(FIXED_TIME_STEP);
      if ((step + 1) % stepsPerSample === 0) {
        const clonedDirs = {};
        for (const dir of DIRECTIONS) {
          clonedDirs[dir] = { ...engine.metrics.directions[dir] };
        }
        snapshots.push({
          simTime: engine.simTime,
          directions: clonedDirs,
        });
      }
    }

    for (let i = 0; i + horizonOffset < snapshots.length; i++) {
      const current = snapshots[i];
      const future = snapshots[i + horizonOffset];
      for (const dir of DIRECTIONS) {
        samples[dir].push({
          features: extractFeatures(current.directions[dir], current.simTime, cfg.scenarioId),
          targetDemandPerMin: Number((future.directions[dir].arrivalRate * 60).toFixed(3)),
          targetQueueLength: Number(future.directions[dir].queueLength),
          source: 'synthetic',
        });
      }
    }
  }

  return samples;
}
