import React, { useCallback, useEffect, useState } from 'react';
import ComparisonPanel from './components/ComparisonPanel.jsx';
import ControlPanel from './components/ControlPanel.jsx';
import DirectionTable from './components/DirectionTable.jsx';
import HeaderBar from './components/HeaderBar.jsx';
import HistoryPanel from './components/HistoryPanel.jsx';
import IntersectionCanvas from './components/IntersectionCanvas.jsx';
import MetricsCards from './components/MetricsCards.jsx';
import PredictionPanel from './components/PredictionPanel.jsx';
import ScenarioConfigPanel from './components/ScenarioConfigPanel.jsx';
import SignalStatusStrip from './components/SignalStatusStrip.jsx';
import { CONTROLLER_MODES } from './core/constants.js';
import { clampSceneryToSafeZone } from './core/scenarioConfig.js';
import { useSimulation } from './hooks/useSimulation.js';
import { api } from './services/api.js';
import * as localData from './services/localData.js';

export default function App() {
  const {
    engineRef,
    status,
    speed,
    setSpeed,
    snapshot,
    start,
    pause,
    resume,
    reset,
    setMode,
    setScenario,
    setTiming,
    setArrivalRate,
    setScenarioConfig,
    triggerEvent,
    clearIncidents,
    spawnEmergencyVehicle,
    dismissNotification,
  } = useSimulation();

  const [backendOnline, setBackendOnline] = useState(false);
  const [configs, setConfigs] = useState([]);
  const [activeConfigId, setActiveConfigId] = useState('');
  const [simulations, setSimulations] = useState([]);
  const [comparisons, setComparisons] = useState([]);
  const [filterMode, setFilterMode] = useState('');
  const [selectedSimulation, setSelectedSimulation] = useState(null);
  const [loadedComparison, setLoadedComparison] = useState(null);
  const [isLoadingHistory, setIsLoadingHistory] = useState(false);
  const [isSavingRun, setIsSavingRun] = useState(false);
  const [saveNotice, setSaveNotice] = useState('');
  const [apiError, setApiError] = useState('');

  // Session 3: ML prediction state
  const [mlModel, setMlModel] = useState(null);
  const [latestPrediction, setLatestPrediction] = useState(null);
  const [recentPredictions, setRecentPredictions] = useState([]);
  const [isTrainingMl, setIsTrainingMl] = useState(false);
  const [isPredictingMl, setIsPredictingMl] = useState(false);
  const [autoPredict, setAutoPredict] = useState(false);
  const [mlNotice, setMlNotice] = useState('');

  // Feature Upgrade: Custom Environment Studio state
  const [savedEnvironments, setSavedEnvironments] = useState([]);
  const [customBackgroundImage, setCustomBackgroundImage] = useState(null);
  const [sceneryObjects, setSceneryObjects] = useState([]);
  const [selectedSceneryId, setSelectedSceneryId] = useState(null);

  const refreshData = useCallback(
    async (modeFilter = filterMode) => {
      setIsLoadingHistory(true);
      let localDataError = '';
      try {
        setConfigs(localData.listConfigs());
        setSimulations(localData.listSimulations({ mode: modeFilter }));
        setComparisons(localData.listComparisons());
        setSavedEnvironments(localData.listEnvironments());
        setRecentPredictions(localData.listPredictions(10));
      } catch (err) {
        localDataError = err.message || 'Unable to read data saved in this browser';
      }

      try {
        await api.getHealth();
        const mlStatus = await api.getMlStatus();
        setBackendOnline(true);
        setApiError(localDataError);
        setMlModel(mlStatus.model || null);
        const savedPredictions = localData.listPredictions(10);
        if (savedPredictions.length > 0 && !latestPrediction) {
          setLatestPrediction(savedPredictions[0]);
        }
      } catch (err) {
        setBackendOnline(false);
        const backendError = `ML backend unavailable: ${err.message || 'Unable to connect to API'}. Simulation and saved data remain available in this browser.`;
        setApiError(localDataError ? `${localDataError} ${backendError}` : backendError);
      } finally {
        setIsLoadingHistory(false);
      }
    },
    [filterMode, latestPrediction]
  );

  useEffect(() => {
    refreshData('');
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const handleFilterMode = async (nextMode) => {
    setFilterMode(nextMode);
    try {
      setSimulations(localData.listSimulations({ mode: nextMode }));
    } catch (err) {
      setApiError(err.message || 'Unable to filter locally saved simulations');
    }
  };

  const handleSaveRun = async (customName) => {
    setIsSavingRun(true);
    setSaveNotice('');
    try {
      const snap = engineRef.current.getSnapshot();
      const metricsHistory = (snap.history || []).map((pt) => ({
        simTime: pt.time,
        averageWaitingTime: pt.avgWait,
        totalQueueLength: pt.totalQueue,
        totalVehiclesPassed: pt.passed,
        directionMetrics: pt.directionMetrics || null,
      }));

      const payload = {
        name: customName || undefined,
        mode: snap.mode,
        scenarioId: snap.scenarioId,
        status: status === 'RUNNING' ? 'RUNNING' : status === 'PAUSED' ? 'PAUSED' : 'COMPLETED',
        configId: activeConfigId ? Number(activeConfigId) : null,
        timing: snap.timing,
        arrivalRates: snap.arrivalRates,
        simDurationSec: Number(snap.simTime.toFixed(2)),
        seed: engineRef.current.seed,
        metrics: metricsHistory,
        result: {
          averageWaitingTime: Number(snap.metrics.averageWaitingTime.toFixed(3)),
          avgCompletedWaitTime: Number(snap.metrics.avgCompletedWaitTime.toFixed(3)),
          totalVehiclesPassed: snap.metrics.totalVehiclesPassed,
          maxQueueLength: snap.metrics.maxQueueLength,
          maxTotalQueueLength: snap.metrics.maxTotalQueueLength,
          averageQueueLength: Number(snap.metrics.averageQueueLength.toFixed(3)),
          averageDensity: Number(snap.metrics.averageDensity.toFixed(4)),
          throughputPerMinute: Number(snap.metrics.throughputPerMinute.toFixed(2)),
          cycleCount: snap.signal.cycleCount,
          safetyViolations: snap.signal.safetyViolations,
          vehicleTypeCounts: snap.metrics.vehicleTypeCounts,
          directionSummary: snap.metrics.directions,
          timeline: snap.history || [],
        },
      };

      const simulation = localData.createSimulation(payload);
      setSaveNotice(`Saved run #${simulation.id} in this browser.`);
      setSimulations(localData.listSimulations({ mode: filterMode }));
      setSelectedSimulation(simulation);
      return true;
    } catch (err) {
      setSaveNotice(`Error: ${err.message}`);
      return false;
    } finally {
      setIsSavingRun(false);
    }
  };

  const handleSelectConfig = (configId) => {
    setActiveConfigId(configId);
    const chosen = configs.find((c) => String(c.id) === String(configId));
    if (chosen?.timing) {
      setTiming(chosen.timing);
      setSaveNotice(`Loaded preset "${chosen.name}"`);
    }
  };

  const handleSaveConfig = async (name) => {
    try {
      const config = localData.createConfig({
        name,
        description: `Saved from live ${snapshot.scenarioId} simulation`,
        timing: snapshot.timing,
      });
      setConfigs(localData.listConfigs());
      setActiveConfigId(String(config.id));
      setSaveNotice(`Saved preset "${config.name}" in this browser.`);
      return true;
    } catch (err) {
      setSaveNotice(`Preset error: ${err.message}`);
      return false;
    }
  };

  const handleDeleteConfig = async (id) => {
    try {
      localData.deleteConfig(id);
      if (String(activeConfigId) === String(id)) {
        setActiveConfigId('');
      }
      setConfigs(localData.listConfigs());
      setSaveNotice('Deleted preset from this browser.');
    } catch (err) {
      setSaveNotice(`Delete failed: ${err.message}`);
    }
  };

  const handleViewSimulation = async (id) => {
    if (selectedSimulation?.id === id) {
      setSelectedSimulation(null);
      return;
    }
    try {
      const simulation = localData.getSimulation(id);
      if (!simulation) throw new Error(`Saved simulation #${id} was not found in this browser.`);
      setSelectedSimulation(simulation);
    } catch (err) {
      setApiError(err.message);
    }
  };

  const handleDeleteSimulation = async (id) => {
    try {
      localData.deleteSimulation(id);
      if (selectedSimulation?.id === id) {
        setSelectedSimulation(null);
      }
      setSimulations(localData.listSimulations({ mode: filterMode }));
    } catch (err) {
      setApiError(err.message);
    }
  };

  const handleSaveComparison = async (payload) => {
    const comparison = localData.createComparison({
      ...payload,
    });
    setComparisons(localData.listComparisons());
    return comparison;
  };

  const handleLoadComparison = (cmp) => {
    setLoadedComparison({ ...cmp });
    const el = document.querySelector('.comparison-panel');
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  const handleDeleteComparison = async (id) => {
    try {
      localData.deleteComparison(id);
      setComparisons(localData.listComparisons());
    } catch (err) {
      setApiError(err.message);
    }
  };

  const handleTrainMl = async () => {
    if (!backendOnline) return;
    setIsTrainingMl(true);
    setMlNotice('');
    try {
      const res = await api.trainMlModel();
      setMlModel(res.model);
      setMlNotice(
        `Model #${res.model.id} trained (${res.model.totalSamples} samples · Demand MAE ${res.model.metrics.demand.mae.toFixed(2)} veh/m · Queue MAE ${res.model.metrics.queue.mae.toFixed(2)})`
      );
    } catch (err) {
      setMlNotice(`Training error: ${err.message}`);
    } finally {
      setIsTrainingMl(false);
    }
  };

  const handlePredictMl = useCallback(async () => {
    if (!backendOnline || !engineRef.current) return;
    setIsPredictingMl(true);
    try {
      const snap = engineRef.current.getSnapshot();
      const res = await api.predictTraffic({
        directions: snap.metrics.directions,
        simTime: snap.simTime,
        scenarioId: snap.scenarioId,
        timing: snap.timing,
      });
      setLatestPrediction(res.prediction);
      // Feed live backend ML forecast directly into the simulation engine
      engineRef.current.setMlForecast(res.prediction);
      setRecentPredictions(localData.savePrediction(res.prediction, 10));
      if (res.prediction.model) {
        setMlModel((prev) => prev || res.prediction.model);
      }
      setMlNotice(
        `Forecast #${res.prediction.id} saved · Recommended NS ${res.prediction.recommendedGreen.NS}s / EW ${res.prediction.recommendedGreen.EW}s`
      );
    } catch (err) {
      setMlNotice(`Prediction error: ${err.message}`);
    } finally {
      setIsPredictingMl(false);
    }
  }, [backendOnline, engineRef]);

  // Auto-predict every 6 seconds while simulation is running and toggle is enabled
  useEffect(() => {
    if (!autoPredict || !backendOnline || status !== 'RUNNING') return undefined;
    const timer = setInterval(() => {
      handlePredictMl();
    }, 6000);
    return () => clearInterval(timer);
  }, [autoPredict, backendOnline, status, handlePredictMl]);

  // Custom Environment Studio handlers
  const handleAddScenery = (kind) => {
    const id = `${kind}_${Date.now()}`;
    const size = kind === 'mountain' ? 68 : kind === 'building' ? 56 : 44;
    const basePoints = [
      [130, 130],
      [670, 130],
      [130, 670],
      [670, 670],
    ];
    const [bx, by] = basePoints[sceneryObjects.length % basePoints.length];
    const offset = ((sceneryObjects.length * 19) % 50) - 25;
    const safe = clampSceneryToSafeZone(bx + offset, by + offset, size);
    const next = { id, kind, x: safe.x, y: safe.y, size };
    setSceneryObjects((prev) => [...prev, next]);
    setSelectedSceneryId(id);
    setScenarioConfig({ toggles: { customScenery: true } });
  };

  const handleMoveScenery = (id, x, y) => {
    setSceneryObjects((prev) =>
      prev.map((obj) => {
        if (obj.id !== id) return obj;
        const safe = clampSceneryToSafeZone(x, y, obj.size || 48);
        return { ...obj, x: safe.x, y: safe.y };
      })
    );
  };

  const handleUpdateScenery = (id, partial) => {
    setSceneryObjects((prev) =>
      prev.map((obj) => {
        if (obj.id !== id) return obj;
        const nextSize = partial.size ?? obj.size ?? 48;
        const safe = clampSceneryToSafeZone(obj.x, obj.y, nextSize);
        return { ...obj, ...partial, x: safe.x, y: safe.y };
      })
    );
  };

  const handleRemoveScenery = (id) => {
    setSceneryObjects((prev) => prev.filter((obj) => obj.id !== id));
    if (selectedSceneryId === id) setSelectedSceneryId(null);
  };

  const handleSaveEnvironment = async (name) => {
    localData.createEnvironment({
      name,
      config: snapshot.scenarioConfig,
      backgroundImage: customBackgroundImage,
      sceneryObjects,
    });
    setSavedEnvironments(localData.listEnvironments());
  };

  const handleLoadEnvironment = (env) => {
    if (env.config) setScenarioConfig(env.config);
    setCustomBackgroundImage(env.backgroundImage || null);
    setSceneryObjects(Array.isArray(env.sceneryObjects) ? env.sceneryObjects : []);
    setSelectedSceneryId(null);
  };

  const handleDeleteEnvironment = async (id) => {
    try {
      localData.deleteEnvironment(id);
      setSavedEnvironments(localData.listEnvironments());
    } catch (err) {
      setApiError(err.message);
    }
  };

  return (
    <div className="app-shell">
      <HeaderBar
        status={status}
        mode={snapshot.mode}
        simTime={snapshot.simTime}
        cycleCount={snapshot.signal.cycleCount}
        safetyViolations={snapshot.signal.safetyViolations}
        backendOnline={backendOnline}
      />

      <main className="dashboard-main">
        {apiError && (
          <div className="api-banner" role="alert">
            <span>{apiError}</span>
            <button type="button" className="btn-inline" onClick={() => refreshData(filterMode)}>
              Retry ML API
            </button>
          </div>
        )}

        {/* Top Workspace: Controls + Central Intersection + Live Status */}
        <div className="workspace-grid">
          <aside className="left-rail">
            <ControlPanel
              status={status}
              mode={snapshot.mode}
              speed={speed}
              scenarioId={snapshot.scenarioId}
              timing={snapshot.timing}
              arrivalRates={snapshot.arrivalRates}
              simTime={snapshot.simTime}
              configs={configs}
              activeConfigId={activeConfigId}
              isSavingRun={isSavingRun}
              saveNotice={saveNotice}
              onStart={start}
              onPause={pause}
              onResume={resume}
              onReset={reset}
              onModeChange={setMode}
              onSpeedChange={setSpeed}
              onScenarioChange={setScenario}
              onTimingChange={setTiming}
              onArrivalRateChange={setArrivalRate}
              onSaveRun={handleSaveRun}
              onSelectConfig={handleSelectConfig}
              onSaveConfig={handleSaveConfig}
              onDeleteConfig={handleDeleteConfig}
            />
          </aside>

          <section className="center-stage" aria-label="Intersection simulation stage">
            <SignalStatusStrip
              signal={snapshot.signal}
              mode={snapshot.mode}
              timing={snapshot.timing}
            />

            <div className="panel canvas-panel">
              <div className="canvas-legend">
                <span>
                  <i className="veh-dot car" /> Car
                </span>
                <span>
                  <i className="veh-dot bus" /> Bus
                </span>
                <span>
                  <i className="veh-dot truck" /> Truck
                </span>
                <span>
                  <i className="veh-dot moto" /> Motorcycle
                </span>
                <span className="legend-right">Right-hand traffic &middot; 20 Hz fixed step</span>
              </div>

              <IntersectionCanvas
                engineRef={engineRef}
                status={status}
                fallbackSnapshot={snapshot}
                customBackgroundImage={customBackgroundImage}
                sceneryObjects={sceneryObjects}
                selectedSceneryId={selectedSceneryId}
                onSelectScenery={setSelectedSceneryId}
                onMoveScenery={handleMoveScenery}
              />
            </div>

            {snapshot.notifications && snapshot.notifications.length > 0 && (
              <div className="event-toast-list" aria-live="polite">
                {snapshot.notifications.slice(0, 3).map((n) => (
                  <div key={n.id} className={`event-toast toast-${n.level}`}>
                    <span>
                      <strong className="mono">[{n.simTime}s]</strong> {n.message}
                    </span>
                    <button
                      type="button"
                      className="toast-close"
                      onClick={() => dismissNotification(n.id)}
                      aria-label="Dismiss notification"
                    >
                      ×
                    </button>
                  </div>
                ))}
              </div>
            )}
          </section>

          <aside className="right-rail">
            <MetricsCards metrics={snapshot.metrics} />

            <section className="panel algorithm-card">
              <div className="panel-header">
                <h2>Dynamic Algorithm</h2>
                <span className="panel-tag">Transparent</span>
              </div>
              <p className="algo-formula mono">
                Score = 0.35·Q + 0.20·D + 0.30·W + 0.15·A
              </p>
              <div className="algo-breakdown-grid">
                {['NS', 'EW'].map((phase) => {
                  const b = snapshot.signal.lastBreakdown[phase];
                  const active = snapshot.signal.activePhase === phase;
                  return (
                    <div
                      key={phase}
                      className={`phase-score-box ${active ? 'phase-active' : ''}`}
                    >
                      <div className="phase-score-head">
                        <span>{phase === 'NS' ? 'North–South' : 'East–West'}</span>
                        <span className="mono">{b.score.toFixed(2)}</span>
                      </div>
                      <dl className="phase-stats-dl mono">
                        <div>
                          <dt>Queue</dt>
                          <dd>{b.queue}</dd>
                        </div>
                        <div>
                          <dt>Density</dt>
                          <dd>{Math.round(b.density * 100)}%</dd>
                        </div>
                        <div>
                          <dt>Avg Wait</dt>
                          <dd>{b.avgWait.toFixed(1)}s</dd>
                        </div>
                        <div>
                          <dt>Arrival</dt>
                          <dd>{(b.arrivalRate * 60).toFixed(0)}/m</dd>
                        </div>
                      </dl>
                    </div>
                  );
                })}
              </div>
              <p className="algo-note">
                Anti-starvation forces a switch after{' '}
                <strong className="mono">{snapshot.timing.starvationThreshold}s</strong> max wait.
                Green stays strictly within{' '}
                <strong className="mono">
                  [{snapshot.timing.dynamicMinGreen}s, {snapshot.timing.dynamicMaxGreen}s]
                </strong>
                .
              </p>
            </section>
          </aside>
        </div>

        {/* Optional Scenario Configuration (Environments, Weather, Events, Pedestrians, Emergency, Custom Scenery) */}
        <ScenarioConfigPanel
          scenarioConfig={snapshot.scenarioConfig}
          weather={snapshot.weather}
          activeIncidents={snapshot.incidents || []}
          pedestrianCount={(snapshot.pedestrians || []).length}
          emergencyPriority={snapshot.emergencyPriority}
          savedEnvironments={savedEnvironments}
          customBackgroundImage={customBackgroundImage}
          sceneryObjects={sceneryObjects}
          selectedSceneryId={selectedSceneryId}
          onUpdateConfig={setScenarioConfig}
          onTriggerEvent={triggerEvent}
          onClearIncidents={clearIncidents}
          onDispatchEmergency={(typeId) => spawnEmergencyVehicle(typeId)}
          onUploadBackground={setCustomBackgroundImage}
          onClearBackground={() => setCustomBackgroundImage(null)}
          onAddScenery={handleAddScenery}
          onUpdateScenery={handleUpdateScenery}
          onRemoveScenery={handleRemoveScenery}
          onSaveEnvironment={handleSaveEnvironment}
          onLoadEnvironment={handleLoadEnvironment}
          onDeleteEnvironment={handleDeleteEnvironment}
        />

        {/* Approach Breakdown Table */}
        <DirectionTable
          metrics={snapshot.metrics}
          lights={snapshot.signal.lights}
          vehicleTypeCounts={snapshot.metrics.vehicleTypeCounts}
        />

        {/* ML Traffic Prediction & Signal Optimization */}
        <PredictionPanel
          mlModel={mlModel}
          prediction={latestPrediction}
          recentPredictions={recentPredictions}
          backendOnline={backendOnline}
          isTraining={isTrainingMl}
          isPredicting={isPredictingMl}
          autoPredict={autoPredict}
          mlNotice={mlNotice}
          timing={snapshot.timing}
          onToggleAutoPredict={setAutoPredict}
          onTrain={handleTrainMl}
          onPredict={handlePredictMl}
          onSwitchToMlMode={() => setMode(CONTROLLER_MODES.ML_ASSISTED)}
        />

        {/* Fair Fixed vs Dynamic vs ML-Assisted Benchmark Comparison */}
        <ComparisonPanel
          scenarioId={snapshot.scenarioId}
          timing={snapshot.timing}
          arrivalRates={snapshot.arrivalRates}
          onSaveComparison={handleSaveComparison}
          loadedComparison={loadedComparison}
        />

        {/* Browser-local history and saved performance data */}
        <HistoryPanel
          simulations={simulations}
          comparisons={comparisons}
          selectedSimulation={selectedSimulation}
          isLoading={isLoadingHistory}
          onRefresh={() => refreshData(filterMode)}
          onFilterMode={handleFilterMode}
          filterMode={filterMode}
          onViewSimulation={handleViewSimulation}
          onDeleteSimulation={handleDeleteSimulation}
          onLoadComparison={handleLoadComparison}
          onDeleteComparison={handleDeleteComparison}
        />
      </main>
    </div>
  );
}
