import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import { createApp } from '../src/app.js';

let server;
let baseUrl;

async function jsonRequest(path, options = {}) {
  const response = await fetch(`${baseUrl}${path}`, {
    headers: { 'Content-Type': 'application/json', ...(options.headers || {}) },
    ...options,
  });
  return { status: response.status, body: await response.json() };
}

before(async () => {
  const app = createApp();
  await new Promise((resolve) => {
    server = app.listen(0, '127.0.0.1', () => {
      baseUrl = `http://127.0.0.1:${server.address().port}`;
      resolve();
    });
  });
});

after(async () => {
  if (server) await new Promise((resolve) => server.close(resolve));
});

describe('Stateless traffic simulator API', () => {
  it('serves a database-free health response', async () => {
    const { status, body } = await jsonRequest('/api/health');
    assert.equal(status, 200);
    assert.equal(body.status, 'ok');
    assert.equal(body.service, 'smart-traffic-simulator-api');
    assert.equal(Object.hasOwn(body, 'database'), false);
  });

  it('allows the configured frontend origin and rejects other origins', async () => {
    const allowed = await fetch(`${baseUrl}/api/health`, {
      headers: { Origin: 'http://localhost:5173' },
    });
    assert.equal(allowed.headers.get('access-control-allow-origin'), 'http://localhost:5173');

    const rejected = await fetch(`${baseUrl}/api/health`, {
      headers: { Origin: 'https://unconfigured.example' },
    });
    assert.equal(rejected.status, 403);
    assert.match((await rejected.json()).error, /not allowed by CORS/);
  });

  it('does not expose removed database-backed CRUD endpoints', async () => {
    const { status, body } = await jsonRequest('/api/configs');
    assert.equal(status, 404);
    assert.match(body.error, /Route not found/);
  });

  it('trains a real engine-generated model and predicts without persistent storage', async () => {
    const statusBefore = await jsonRequest('/api/ml/status');
    assert.equal(statusBefore.status, 200);
    assert.equal(statusBefore.body.trained, false);

    const trained = await jsonRequest('/api/ml/train', {
      method: 'POST',
      body: JSON.stringify({}),
    });
    assert.equal(trained.status, 201);
    assert.equal(trained.body.model.dataSource, 'synthetic_simulation_engine');
    assert.equal(trained.body.model.historicalSamples, 0);
    assert.ok(trained.body.model.totalSamples > 100);
    assert.ok(Number.isFinite(trained.body.model.metrics.demand.mae));

    const predicted = await jsonRequest('/api/ml/predict', {
      method: 'POST',
      body: JSON.stringify({
        simTime: 45,
        scenarioId: 'asymmetric',
        directions: {
          NORTH: { queueLength: 7, density: 0.55, avgWaitingTime: 18, arrivalRate: 0.42, approachCount: 10 },
          SOUTH: { queueLength: 6, density: 0.5, avgWaitingTime: 15, arrivalRate: 0.38, approachCount: 9 },
          EAST: { queueLength: 1, density: 0.12, avgWaitingTime: 6, arrivalRate: 0.1, approachCount: 2 },
          WEST: { queueLength: 1, density: 0.1, avgWaitingTime: 5, arrivalRate: 0.1, approachCount: 2 },
        },
      }),
    });
    assert.equal(predicted.status, 201);
    assert.ok(predicted.body.prediction.id > 0);
    assert.ok(predicted.body.prediction.recommendedGreen.NS >= 8);
    assert.ok(predicted.body.prediction.recommendedGreen.NS <= 35);
    assert.ok(predicted.body.prediction.directions.NORTH.predictedQueueLength >= 0);

    const listed = await jsonRequest('/api/ml/predictions?limit=5');
    assert.equal(listed.status, 200);
    assert.equal(listed.body.predictions.length, 1);
    assert.equal(listed.body.predictions[0].id, predicted.body.prediction.id);
  });

  it('returns a useful validation error when prediction input is missing', async () => {
    const { status, body } = await jsonRequest('/api/ml/predict', {
      method: 'POST',
      body: JSON.stringify({}),
    });
    assert.equal(status, 400);
    assert.match(body.error, /directions object/);
  });
});
