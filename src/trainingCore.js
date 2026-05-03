export const storageKey = 'helicopterTrainerProgress';

export const missionUnlockOrder = [
  'mission-1',
  'mission-2',
  'mission-3',
  'mission-4',
  'mission-5',
  'mission-6',
  'readiness',
];

export const defaultAircraft = {
  pitch: 0,
  roll: 0,
  pitchRate: 0,
  rollRate: 0,
  heading: 0,
  yawRate: 0,
  altitude: 2,
  verticalSpeed: 0,
  forwardSpeed: 0,
  lateralSpeed: 0,
  airspeed: 0,
  rotorRpm: 100,
  engineRpm: 100,
  torque: 0,
  groundEffect: 0,
  x: 0,
  z: 10,
};

export function clamp(value, min, max) {
  return Math.min(Math.max(value, min), max);
}

export function normalizeHeading(degrees) {
  return ((degrees % 360) + 360) % 360;
}

export function createEmptyScore() {
  return {
    overcontrolEvents: 0,
    corrections: 0,
    completedSteps: 0,
    rpmLowEvents: 0,
    rpmHighEvents: 0,
    maxDistanceFromPad: 0,
    maxHeadingError: 0,
    maxAltitudeDeviation: 0,
    hardLandingEvents: 0,
    bestStableHoverMs: 0,
  };
}

export function loadProgress() {
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey));
    return Array.isArray(saved && saved.completedMissions) ? saved.completedMissions : [];
  } catch (error) {
    return [];
  }
}

export function loadReadinessResult() {
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey));
    return saved && saved.lastReadinessResult ? saved.lastReadinessResult : null;
  } catch (error) {
    return null;
  }
}

export function saveProgress(state) {
  localStorage.setItem(storageKey, JSON.stringify({
    completedMissions: state.completedMissions,
    lastMission: state.activeMissionId,
    lastReadinessResult: state.lastReadinessResult,
  }));
}

export function createTrainingState(now = performance.now()) {
  return {
    cyclicX: 0,
    cyclicY: 0,
    collective: 50,
    throttle: 100,
    governorOn: true,
    yaw: 0,
    draggingCyclic: false,
    activeMissionId: 'free-practice',
    activeStepIndex: 0,
    stepStartedAt: now,
    lastCorrectionAt: 0,
    lastRpmEventAt: 0,
    hoverStableSince: 0,
    windX: 0,
    windZ: 0,
    physicsProfile: null,
    inputProfile: null,
    lastReadinessResult: loadReadinessResult(),
    completedMissions: loadProgress(),
    aircraft: { ...defaultAircraft },
    score: createEmptyScore(),
  };
}

export function resetAircraftState(state) {
  Object.assign(state.aircraft, defaultAircraft);
}

export function applyMissionEnvironment(state, mission) {
  state.windX = mission.wind ? mission.wind.x : 0;
  state.windZ = mission.wind ? mission.wind.z : 0;
  state.physicsProfile = mission.physics || null;
  state.inputProfile = mission.input || null;
  resetAircraftState(state);
  if (mission.initialAircraft) {
    Object.assign(state.aircraft, mission.initialAircraft);
  }
}

export function resetTrainingScore(state) {
  state.score = createEmptyScore();
  state.lastRpmEventAt = 0;
}

export function getInputStep(state, name, fallback) {
  return state.inputProfile && typeof state.inputProfile[name] === 'number'
    ? state.inputProfile[name]
    : fallback;
}
