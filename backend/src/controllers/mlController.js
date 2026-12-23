import { ApiError } from '../middleware/errorHandler.js';
import {
  getLatestModel,
  listPredictions,
  runTrafficPrediction,
  trainTrafficPredictor,
} from '../ml/trafficPredictor.js';

export function getMlStatus(_req, res, next) {
  try {
    const model = getLatestModel();
    const predictionCount = listPredictions(100).length;
    res.json({
      trained: Boolean(model),
      model,
      predictionCount,
    });
  } catch (err) {
    next(err);
  }
}

export function trainModel(req, res, next) {
  try {
    const model = trainTrafficPredictor();
    res.status(201).json({
      trained: true,
      model,
    });
  } catch (err) {
    next(err);
  }
}

export function predict(req, res, next) {
  try {
    const body = req.body || {};
    if (!body.directions || typeof body.directions !== 'object') {
      throw new ApiError(400, 'directions object (NORTH, SOUTH, EAST, WEST) is required');
    }

    const prediction = runTrafficPrediction({
      directions: body.directions,
      simTime: Number(body.simTime ?? 0),
      scenarioId: typeof body.scenarioId === 'string' ? body.scenarioId : 'asymmetric',
      timing: body.timing || undefined,
    });

    res.status(201).json({ prediction });
  } catch (err) {
    next(err);
  }
}

export function getPredictions(req, res, next) {
  try {
    const limit = Number(req.query.limit) || 20;
    const predictions = listPredictions(limit);
    res.json({ predictions });
  } catch (err) {
    next(err);
  }
}
