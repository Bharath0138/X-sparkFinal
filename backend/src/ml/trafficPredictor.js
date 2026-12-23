import { DEFAULT_TIMING, DIRECTIONS } from '../../../frontend/src/core/constants.js';
import {
  evaluatePredictions,
  predictRidge,
  trainRidgeRegression,
} from './ridgeRegression.js';
import {
  extractFeatures,
  FEATURE_NAMES,
  FORECAST_HORIZON_SEC,
  generateSyntheticTrainingSamples,
} from './trainingData.js';

let latestModel = null;
let predictions = [];
let nextPredictionId = 1;

function deterministicShuffle(items, seed = 1337) {
  const arr = [...items];
  let state = seed >>> 0;
  for (let i = arr.length - 1; i > 0; i--) {
    state = (1664525 * state + 1013904223) >>> 0;
    const j = state % (i + 1);
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

export function classifyCongestion(predictedQueue, predictedDemandPerMin) {
  const load = predictedQueue + predictedDemandPerMin * 0.2;
  if (load >= 14) return 'CRITICAL';
  if (load >= 9) return 'HIGH';
  if (load >= 4.5) return 'MODERATE';
  return 'LOW';
}

export function recommendGreenDurations(predictionsByDir, timing = DEFAULT_TIMING) {
  const minG = Number(timing.dynamicMinGreen ?? DEFAULT_TIMING.dynamicMinGreen);
  const maxG = Number(timing.dynamicMaxGreen ?? DEFAULT_TIMING.dynamicMaxGreen);
  const nsQueue =
    predictionsByDir.NORTH.predictedQueueLength + predictionsByDir.SOUTH.predictedQueueLength;
  const ewQueue =
    predictionsByDir.EAST.predictedQueueLength + predictionsByDir.WEST.predictedQueueLength;
  const nsDemand =
    predictionsByDir.NORTH.predictedDemandPerMin + predictionsByDir.SOUTH.predictedDemandPerMin;
  const ewDemand =
    predictionsByDir.EAST.predictedDemandPerMin + predictionsByDir.WEST.predictedDemandPerMin;
  const nsPressure = nsQueue * 1.4 + nsDemand * 0.35;
  const ewPressure = ewQueue * 1.4 + ewDemand * 0.35;
  const totalPressure = nsPressure + ewPressure;
  const span = Math.max(0, maxG - minG);
  const nsShare = totalPressure > 0.2 ? nsPressure / totalPressure : 0.5;
  const ewShare = totalPressure > 0.2 ? ewPressure / totalPressure : 0.5;
  const greenTime = (share) =>
    Math.round(Math.max(minG, Math.min(maxG, minG + span * Math.min(1, Math.max(0, (share - 0.15) / 0.7)))));

  return {
    NS: greenTime(nsShare),
    EW: greenTime(ewShare),
    bounds: { minGreen: minG, maxGreen: maxG },
    priorityPhase: nsPressure >= ewPressure ? 'NS' : 'EW',
    nsPressure: Number(nsPressure.toFixed(2)),
    ewPressure: Number(ewPressure.toFixed(2)),
  };
}

function trainAndEvaluateDirection(samples, lambda = 1.5) {
  const shuffled = deterministicShuffle(samples, 4242);
  const splitIndex = Math.max(4, Math.floor(shuffled.length * 0.8));
  const trainSet = shuffled.slice(0, splitIndex);
  const testSet = shuffled.slice(splitIndex);
  const demandModel = trainRidgeRegression(
    trainSet.map((sample) => sample.features),
    trainSet.map((sample) => sample.targetDemandPerMin),
    lambda
  );
  const queueModel = trainRidgeRegression(
    trainSet.map((sample) => sample.features),
    trainSet.map((sample) => sample.targetQueueLength),
    lambda
  );

  return {
    demandModel,
    queueModel,
    trainCount: trainSet.length,
    testCount: testSet.length,
    demandMetrics: evaluatePredictions(
      testSet.map((sample) => sample.targetDemandPerMin),
      testSet.map((sample) => predictRidge(demandModel, sample.features, 0, 120))
    ),
    queueMetrics: evaluatePredictions(
      testSet.map((sample) => sample.targetQueueLength),
      testSet.map((sample) => predictRidge(queueModel, sample.features, 0, 30))
    ),
  };
}

function averageMetric(perDirection, metricType, key) {
  return Number((
    DIRECTIONS.reduce((total, direction) => total + perDirection[direction][metricType][key], 0)
    / DIRECTIONS.length
  ).toFixed(3));
}

function publicModel(model) {
  if (!model) return null;
  const { weights: _weights, ...summary } = model;
  return summary;
}

export function trainTrafficPredictor() {
  const samples = generateSyntheticTrainingSamples();
  const syntheticSamples = DIRECTIONS.reduce((count, direction) => count + samples[direction].length, 0);
  const weights = {};
  const evaluationPerDir = {};

  for (const direction of DIRECTIONS) {
    const trained = trainAndEvaluateDirection(samples[direction]);
    weights[direction] = {
      demandModel: trained.demandModel,
      queueModel: trained.queueModel,
    };
    evaluationPerDir[direction] = {
      sampleCount: samples[direction].length,
      trainCount: trained.trainCount,
      testCount: trained.testCount,
      demand: trained.demandMetrics,
      queue: trained.queueMetrics,
    };
  }

  const evaluation = {
    horizonSec: FORECAST_HORIZON_SEC,
    demand: {
      mae: averageMetric(evaluationPerDir, 'demand', 'mae'),
      rmse: averageMetric(evaluationPerDir, 'demand', 'rmse'),
      r2: averageMetric(evaluationPerDir, 'demand', 'r2'),
      unit: 'vehicles/min',
    },
    queue: {
      mae: averageMetric(evaluationPerDir, 'queue', 'mae'),
      rmse: averageMetric(evaluationPerDir, 'queue', 'rmse'),
      r2: averageMetric(evaluationPerDir, 'queue', 'r2'),
      unit: 'vehicles',
    },
    perDirection: evaluationPerDir,
  };

  latestModel = {
    id: (latestModel?.id || 0) + 1,
    algorithm: 'Multivariate Ridge Regression (L2=1.5)',
    horizonSec: FORECAST_HORIZON_SEC,
    dataSource: 'synthetic_simulation_engine',
    historicalSamples: 0,
    syntheticSamples,
    totalSamples: syntheticSamples,
    metrics: {
      demand: evaluation.demand,
      queue: evaluation.queue,
    },
    featureNames: FEATURE_NAMES,
    evaluation,
    weights,
    createdAt: new Date().toISOString(),
  };

  return publicModel(latestModel);
}

export function getLatestModel() {
  return publicModel(latestModel);
}

export function runTrafficPrediction({
  directions,
  simTime = 0,
  scenarioId = 'asymmetric',
  timing = DEFAULT_TIMING,
}) {
  if (!latestModel) trainTrafficPredictor();

  const perDirection = {};
  for (const direction of DIRECTIONS) {
    const currentStats = directions[direction] || {};
    const features = extractFeatures(currentStats, simTime, scenarioId);
    const directionModels = latestModel.weights[direction];
    const predictedDemandPerMin = Number(
      predictRidge(directionModels.demandModel, features, 0, 120).toFixed(2)
    );
    const predictedQueueLength = Number(
      predictRidge(directionModels.queueModel, features, 0, 30).toFixed(1)
    );

    perDirection[direction] = {
      currentQueue: Number(currentStats.queueLength ?? 0),
      currentArrivalPerMin: Number(((currentStats.arrivalRate ?? 0) * 60).toFixed(1)),
      predictedDemandPerMin,
      expectedArrivalsInHorizon: Number(
        ((predictedDemandPerMin / 60) * latestModel.horizonSec).toFixed(1)
      ),
      predictedQueueLength,
      congestionLevel: classifyCongestion(predictedQueueLength, predictedDemandPerMin),
    };
  }

  const recommendedGreen = recommendGreenDurations(perDirection, timing);
  const overallQueue = DIRECTIONS.reduce(
    (total, direction) => total + perDirection[direction].predictedQueueLength,
    0
  );
  const overallDemand = DIRECTIONS.reduce(
    (total, direction) => total + perDirection[direction].predictedDemandPerMin,
    0
  );
  const prediction = {
    id: nextPredictionId++,
    modelId: latestModel.id,
    scenarioId,
    simTime: Number(simTime) || 0,
    horizonSec: latestModel.horizonSec,
    overallCongestion: classifyCongestion(overallQueue / 2, overallDemand / 2),
    recommendedGreen,
    directions: perDirection,
    model: {
      id: latestModel.id,
      algorithm: latestModel.algorithm,
      dataSource: latestModel.dataSource,
      metrics: latestModel.metrics,
    },
    createdAt: new Date().toISOString(),
  };
  predictions = [prediction, ...predictions].slice(0, 100);
  return prediction;
}

export function listPredictions(limit = 20) {
  const parsedLimit = Math.min(100, Math.max(1, Number(limit) || 20));
  return predictions.slice(0, parsedLimit);
}
