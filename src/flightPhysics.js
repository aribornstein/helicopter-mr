import { clamp, defaultAircraft } from './trainingCore.js';

function lerp(current, target, amount) {
  return current + (target - current) * clamp(amount, 0, 1);
}

function profileValue(profile, key, fallback) {
  return profile && typeof profile[key] === 'number' ? profile[key] : fallback;
}

function degreesToRadians(degrees) {
  return degrees * Math.PI / 180;
}

export function ensureAircraftState(state) {
  if (!state.aircraft) {
    state.aircraft = {};
  }
  const aircraft = state.aircraft;
  Object.keys(defaultAircraft).forEach((key) => {
    if (typeof aircraft[key] !== 'number' || Number.isNaN(aircraft[key])) {
      aircraft[key] = defaultAircraft[key];
    }
  });
  return aircraft;
}

export function integrateFlightState(state, deltaSeconds) {
  const aircraft = ensureAircraftState(state || {});
  const dt = clamp(deltaSeconds || 0.016, 0.001, 0.05);

  const cyclicX = clamp(state.cyclicX || 0, -1, 1);
  const cyclicY = clamp(state.cyclicY || 0, -1, 1);
  const collective = clamp(typeof state.collective === 'number' ? state.collective : 50, 0, 100) / 100;
  const throttle = clamp(typeof state.throttle === 'number' ? state.throttle : 100, 0, 100) / 100;
  const governorOn = state.governorOn !== false;
  const pedal = clamp(state.yaw || 0, -1, 1);
  const windX = typeof state.windX === 'number' ? state.windX : 0;
  const windZ = typeof state.windZ === 'number' ? state.windZ : 0;
  const profile = state.physicsProfile || {};

  const targetPitch = cyclicY * profileValue(profile, 'pitchAuthority', 22);
  const targetRoll = cyclicX * profileValue(profile, 'rollAuthority', 28);
  aircraft.pitchRate += ((targetPitch - aircraft.pitch) * profileValue(profile, 'pitchResponse', 4.5) - aircraft.pitchRate * profileValue(profile, 'pitchDamping', 2.6)) * dt;
  aircraft.rollRate += ((targetRoll - aircraft.roll) * profileValue(profile, 'rollResponse', 5.0) - aircraft.rollRate * profileValue(profile, 'rollDamping', 2.8)) * dt;
  aircraft.pitch = clamp(aircraft.pitch + aircraft.pitchRate * dt, -35, 35);
  aircraft.roll = clamp(aircraft.roll + aircraft.rollRate * dt, -45, 45);

  aircraft.groundEffect = clamp((8 - aircraft.altitude) / 8, 0, 1) * 0.18;
  const hoverCollective = profileValue(profile, 'hoverCollective', 0.5);
  const torque = clamp((collective - hoverCollective) * profileValue(profile, 'torquePower', 2.2), -1, 1);
  aircraft.torque = lerp(aircraft.torque, torque, dt * 2.5);
  const collectiveLoad = Math.max(collective - 0.45, 0) * 18;
  const abruptLoad = Math.max(aircraft.verticalSpeed, 0) * 0.35;
  const targetEngineRpm = governorOn
    ? 101 - Math.max(collective - 0.7, 0) * 2
    : throttle * 112;
  aircraft.engineRpm = lerp(aircraft.engineRpm, targetEngineRpm, dt * (governorOn ? 3.2 : 1.6));
  const targetRotorRpm = governorOn
    ? clamp(101 - collectiveLoad * 0.16 - abruptLoad, 94, 103)
    : clamp(aircraft.engineRpm - collectiveLoad * 0.55, 72, 110);
  aircraft.rotorRpm = lerp(aircraft.rotorRpm, targetRotorRpm, dt * (governorOn ? 2.8 : 1.3));

  const groundEffectLift = Math.max(collective - hoverCollective, 0) * aircraft.groundEffect * profileValue(profile, 'groundEffectPower', 8);
  const liftAccel = (collective - hoverCollective) * profileValue(profile, 'liftPower', 18) + groundEffectLift;
  const verticalDrag = aircraft.verticalSpeed * profileValue(profile, 'verticalDrag', 0.55);
  aircraft.verticalSpeed += (liftAccel - verticalDrag) * dt;
  aircraft.altitude += aircraft.verticalSpeed * dt;
  if (aircraft.altitude < 1.2) {
    aircraft.altitude = 1.2;
    aircraft.verticalSpeed = Math.max(0, aircraft.verticalSpeed * -0.15);
    aircraft.forwardSpeed *= 0.985;
    aircraft.lateralSpeed *= 0.985;
  }
  const maxAltitude = profileValue(profile, 'maxAltitude', 120);
  aircraft.altitude = clamp(aircraft.altitude, 1.2, maxAltitude);
  if (aircraft.altitude >= maxAltitude && aircraft.verticalSpeed > 0) {
    aircraft.verticalSpeed = 0;
  }

  const pitchRad = degreesToRadians(aircraft.pitch);
  const rollRad = degreesToRadians(aircraft.roll);
  const forwardAccel = -Math.sin(pitchRad) * profileValue(profile, 'forwardAccelPower', 18) - aircraft.forwardSpeed * profileValue(profile, 'forwardDrag', 0.08);
  const lateralAccel = Math.sin(rollRad) * profileValue(profile, 'lateralAccelPower', 11) - aircraft.lateralSpeed * profileValue(profile, 'lateralDrag', 0.5);
  aircraft.forwardSpeed = clamp(
    aircraft.forwardSpeed + forwardAccel * dt,
    -profileValue(profile, 'maxReverseSpeed', 35),
    profileValue(profile, 'maxForwardSpeed', 95)
  );
  aircraft.lateralSpeed = clamp(
    aircraft.lateralSpeed + lateralAccel * dt,
    -profileValue(profile, 'maxLateralSpeed', 28),
    profileValue(profile, 'maxLateralSpeed', 28)
  );
  aircraft.airspeed = Math.sqrt(
    aircraft.forwardSpeed * aircraft.forwardSpeed +
    aircraft.lateralSpeed * aircraft.lateralSpeed
  ) * 1.94384;

  const targetYawRate = pedal * profileValue(profile, 'pedalAuthority', 38) - aircraft.torque * profileValue(profile, 'torqueYawPower', 18);
  aircraft.yawRate += (targetYawRate - aircraft.yawRate) * dt * profileValue(profile, 'yawResponse', 2.8);
  aircraft.heading = (aircraft.heading + aircraft.yawRate * dt) % 360;

  const headingRad = degreesToRadians(aircraft.heading);
  aircraft.x += (
    Math.sin(headingRad) * aircraft.forwardSpeed +
    Math.cos(headingRad) * aircraft.lateralSpeed
  ) * dt;
  aircraft.z -= (
    Math.cos(headingRad) * aircraft.forwardSpeed -
    Math.sin(headingRad) * aircraft.lateralSpeed
  ) * dt;

  const windEffect = clamp((aircraft.altitude - 1.2) / 5, 0, 1);
  aircraft.x += windX * windEffect * dt;
  aircraft.z += windZ * windEffect * dt;

  return aircraft;
}
