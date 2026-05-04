// script.js - desktop controls, instructor prompts, and mission orchestration for the trainer

import {
  applyMissionEnvironment,
  clamp,
  createTrainingState,
  getInputStep,
  missionUnlockOrder,
  normalizeHeading,
  resetTrainingScore,
  saveProgress,
} from './src/trainingCore.js';

document.addEventListener('DOMContentLoaded', () => {
  const overlay = document.getElementById('overlay');
  const enterBtn = document.getElementById('enter-btn');
  const trainingArea = document.getElementById('training-area');
  const missionTitle = document.getElementById('mission-title');
  const missionButtons = document.getElementById('mission-buttons');
  const missionProgress = document.getElementById('mission-progress');
  const instructionEl = document.getElementById('instruction');
  const correctionEl = document.getElementById('correction');
  const restartMissionBtn = document.getElementById('restart-mission');
  const nextStepBtn = document.getElementById('next-step');
  const cyclicEl = document.getElementById('cyclic');
  const cyclicIndicator = document.getElementById('cyclic-indicator');
  const collectiveSlider = document.getElementById('collective');
  const throttleSlider = document.getElementById('throttle');
  const governorToggle = document.getElementById('governor-toggle');
  const throttleValue = document.getElementById('throttle-value');
  const governorStatus = document.getElementById('governor-status');
  const pedalLeft = document.getElementById('pedal-left');
  const pedalRight = document.getElementById('pedal-right');
  const gaugePitch = document.getElementById('gauge-pitch');
  const gaugeRoll = document.getElementById('gauge-roll');
  const gaugeYaw = document.getElementById('gauge-yaw');
  const gaugeAltitude = document.getElementById('gauge-altitude');
  const gaugeAirspeed = document.getElementById('gauge-airspeed');
  const gaugeVsi = document.getElementById('gauge-vsi');
  const gaugeRpm = document.getElementById('gauge-rpm');
  const valuePitch = document.getElementById('value-pitch');
  const valueRoll = document.getElementById('value-roll');
  const valueYaw = document.getElementById('value-yaw');
  const valueAltitude = document.getElementById('value-altitude');
  const valueAirspeed = document.getElementById('value-airspeed');
  const valueVsi = document.getElementById('value-vsi');
  const valueRpm = document.getElementById('value-rpm');

  const speech = {
    enabled: typeof window.speechSynthesis !== 'undefined',
    voice: null,
    lastUtteredText: '',
    lastUtteredAt: 0,
    muted: false
  };

  function pickInstructorVoice() {
    if (!speech.enabled) {
      return;
    }
    const voices = window.speechSynthesis.getVoices();
    if (!voices || !voices.length) {
      return;
    }
    speech.voice = voices.find((v) => /en-(US|GB)/i.test(v.lang) && /daniel|alex|fred|google us english|microsoft david/i.test(v.name))
      || voices.find((v) => /en-/i.test(v.lang))
      || voices[0];
  }

  function speakInstructor(text, options) {
    if (!speech.enabled || speech.muted || !text) {
      return;
    }
    const opts = options || {};
    const now = performance.now();
    if (text === speech.lastUtteredText && now - speech.lastUtteredAt < 1500) {
      return;
    }
    speech.lastUtteredText = text;
    speech.lastUtteredAt = now;
    try {
      window.speechSynthesis.cancel();
      const utterance = new SpeechSynthesisUtterance(text);
      utterance.rate = opts.rate || 1.02;
      utterance.pitch = opts.pitch || 1.0;
      utterance.volume = opts.volume || 0.9;
      if (speech.voice) {
        utterance.voice = speech.voice;
      }
      window.speechSynthesis.speak(utterance);
    } catch (error) {
      // best-effort
    }
  }

  if (speech.enabled) {
    pickInstructorVoice();
    if (typeof window.speechSynthesis.addEventListener === 'function') {
      window.speechSynthesis.addEventListener('voiceschanged', pickInstructorVoice);
    }
  }

  const state = createTrainingState();

  window.controlState = state;
  window.xrTrainingUi = {
    activeMissionId: state.activeMissionId,
    title: '',
    prompt: '',
    correction: '',
    stepIndex: 0,
    stepCount: 0,
    missions: [],
  };

  const missions = [
    {
      id: 'free-practice',
      title: 'Free Practice',
      buttonLabel: 'Practice',
      freePractice: true,
      steps: [
        {
          prompt: 'Free practice. Try tiny cyclic movements, small collective changes, and gentle pedal inputs. Watch how the instruments respond before making the next correction.',
          highlight: 'cyclic',
          practice: true
        }
      ]
    },
    {
      id: 'mission-1',
      title: 'Mission 1: Cockpit Orientation',
      buttonLabel: 'Mission 1',
      steps: [
        {
          prompt: 'Welcome. This is familiarization only, not flight certification. Your job is to recognize the controls and learn the rhythm of small, calm inputs.',
          highlight: 'instructor',
          autoAfter: 4200
        },
        {
          prompt: 'Find the cyclic. Your right hand would use it to control attitude and drift. Move it slightly in any direction.',
          highlight: 'cyclic',
          pass: () => Math.abs(state.cyclicX) > 0.18 || Math.abs(state.cyclicY) > 0.18,
          correction: () => Math.abs(state.cyclicX) > 0.75 || Math.abs(state.cyclicY) > 0.75,
          correctionText: 'That is a large movement. In a helicopter, think pressure rather than big stick travel.'
        },
        {
          prompt: 'Find the collective. It controls lift. Raise it one or two small taps and watch the vertical speed indicator.',
          highlight: 'collective',
          pass: () => state.collective >= 54,
          correction: () => state.collective > 65,
          correctionText: 'Ease it up slowly. Large collective changes create climb and yaw changes together.'
        },
        {
          prompt: 'Find the pedals. They turn the nose and help counter torque. Press either pedal once.',
          highlight: 'pedals',
          pass: () => state.yaw !== 0
        },
        {
          prompt: 'Scan the instruments: pitch, roll, heading, altitude, airspeed, VSI, and rotor RPM. They show what the helicopter is doing, not just what your hands are doing.',
          highlight: 'vsi',
          autoAfter: 5200
        },
        {
          prompt: 'Mission complete. You have identified the primary controls and instruments. Mission 2 is ready when you want to learn cause and effect.',
          highlight: 'instructor',
          complete: true
        }
      ]
    },
    {
      id: 'mission-2',
      title: 'Mission 2: Control Effects',
      buttonLabel: 'Mission 2',
      initialAircraft: { altitude: 2, x: 0, z: 10 },
      physics: {
        pitchAuthority: 13,
        rollAuthority: 15,
        pitchResponse: 3.2,
        rollResponse: 3.4,
        pitchDamping: 2.4,
        rollDamping: 2.5,
        hoverCollective: 0.52,
        liftPower: 7.5,
        groundEffectPower: 3.5,
        verticalDrag: 0.82,
        forwardAccelPower: 6,
        lateralAccelPower: 4,
        forwardDrag: 0.22,
        lateralDrag: 0.7,
        pedalAuthority: 24,
        torqueYawPower: 10,
        yawResponse: 2.5,
        torquePower: 1.3,
        maxAltitude: 7,
        maxForwardSpeed: 18,
        maxReverseSpeed: 12,
        maxLateralSpeed: 10,
      },
      input: {
        cyclicKeyStep: 0.06,
        collectiveKeyStep: 1,
      },
      steps: [
        {
          prompt: 'Center the controls. Start every correction from a calm neutral picture.',
          highlight: 'cyclic',
          pass: () => elapsedStepTime() > 1400 && controlsAreNeutral()
        },
        {
          prompt: 'Ease the cyclic forward one small amount. Watch the pitch move down and airspeed begin to build.',
          highlight: 'cyclic',
          pass: () => state.cyclicY < -0.18 && state.aircraft.pitch < -2,
          correction: () => Math.abs(state.cyclicY) > 0.65,
          correctionText: 'Smaller forward input. Move, wait, observe, then correct.'
        },
        {
          prompt: 'Return the cyclic near center. The goal is not to hold a large input; it is to make a correction and then neutralize.',
          highlight: 'cyclic',
          pass: () => Math.abs(state.cyclicY) < 0.08
        },
        {
          prompt: 'Raise collective gently until the VSI shows a climb. Collective changes lift, so watch vertical speed first.',
          highlight: 'vsi',
          pass: () => state.collective > 53 && state.aircraft.verticalSpeed > 0.18,
          correction: () => state.aircraft.verticalSpeed > 3,
          correctionText: 'Climb rate is getting high. Lower collective a little and let the VSI settle.'
        },
        {
          prompt: 'Lower collective gently until the VSI shows a settle. Keep the descent modest near the ground.',
          highlight: 'collective',
          pass: () => state.collective < 50 && state.aircraft.verticalSpeed < -0.08,
          correction: () => state.aircraft.verticalSpeed < -2 && state.aircraft.altitude < 8,
          correctionText: 'That descent is quick for low altitude. Add a touch of collective before the ground rushes up.'
        },
        {
          prompt: 'Use a pedal to turn the nose, then stop the turn by returning the pedals to neutral.',
          highlight: 'heading',
          pass: () => Math.abs(state.aircraft.yawRate) < 8 && state.yaw === 0 && Math.abs(state.aircraft.heading) > 8,
          correction: () => Math.abs(state.aircraft.yawRate) > 45,
          correctionText: 'Stop the turn before it gets away from you. Neutralize the pedal after the nose moves.'
        },
        {
          prompt: 'Mission complete. You have seen the basic cause-and-effect loop. Next we will combine lift, pedals, and drift control.',
          highlight: 'instructor',
          complete: true
        }
      ]
    },
    {
      id: 'mission-3',
      title: 'Mission 3: Lift, Settle, and Pedals',
      buttonLabel: 'Mission 3',
      initialAircraft: { altitude: 2, x: 0, z: 10 },
      physics: {
        pitchAuthority: 13,
        rollAuthority: 15,
        pitchResponse: 3.2,
        rollResponse: 3.4,
        pitchDamping: 2.4,
        rollDamping: 2.5,
        hoverCollective: 0.52,
        liftPower: 7.8,
        groundEffectPower: 3.8,
        verticalDrag: 0.8,
        forwardAccelPower: 6,
        lateralAccelPower: 4,
        forwardDrag: 0.22,
        lateralDrag: 0.7,
        pedalAuthority: 24,
        torqueYawPower: 28,
        yawResponse: 2.5,
        torquePower: 1.3,
        maxAltitude: 8,
        maxForwardSpeed: 18,
        maxReverseSpeed: 12,
        maxLateralSpeed: 10,
      },
      input: {
        cyclicKeyStep: 0.06,
        collectiveKeyStep: 1,
      },
      steps: [
        {
          prompt: 'Now we combine controls. Start neutral: cyclic centered, collective near 50, pedals neutral.',
          highlight: 'instructor',
          pass: () => elapsedStepTime() > 1800 && controlsAreNeutral()
        },
        {
          prompt: 'Raise collective gently. Watch the VSI first; we want a slow climb, not a launch.',
          highlight: 'vsi',
          pass: () => state.collective >= 54 && state.aircraft.verticalSpeed > 0.2 && state.aircraft.altitude > 2.1,
          correction: () => state.aircraft.verticalSpeed > 2.5 || state.collective > 66,
          correctionText: 'Too much collective. Lower it slightly and aim for a slow, controlled climb.'
        },
        {
          prompt: 'Hold that small collective increase and watch the heading. Lift creates torque, so the nose may start to wander.',
          highlight: 'heading',
          pass: () => elapsedStepTime() > 1800 && Math.abs(state.aircraft.yawRate) > 1.2,
          correction: () => Math.abs(state.aircraft.verticalSpeed) > 3,
          correctionText: 'Keep the climb gentle while you observe yaw. This step is about noticing torque, not climbing fast.'
        },
        {
          prompt: 'Use the opposite pedal to slow the nose movement. The goal is to stop the turn, not stomp on the pedal.',
          highlight: 'pedals',
          pass: () => state.yaw !== 0 && elapsedStepTime() > 500,
          correction: () => Math.abs(state.aircraft.yawRate) > 35,
          correctionText: 'The nose is turning quickly. Use a smaller pedal correction, then be ready to neutralize.'
        },
        {
          prompt: 'Return the pedals to neutral once the nose slows. A correction should end with the control coming back toward center.',
          highlight: 'pedals',
          pass: () => state.yaw === 0 && Math.abs(state.aircraft.yawRate) < 10,
          correction: () => elapsedStepTime() > 3500 && state.yaw !== 0,
          correctionText: 'Neutralize the pedals now. Holding a pedal too long starts a new turn.'
        },
        {
          prompt: 'Lower collective gently. Watch the VSI trend downward; keep the descent small near the ground.',
          highlight: 'collective',
          pass: () => state.collective < 48 && state.aircraft.verticalSpeed < 0.7,
          correction: () => state.aircraft.verticalSpeed < -2 && state.aircraft.altitude < 8,
          correctionText: 'That settle is getting quick. Add a little collective and keep the descent rate calm.'
        },
        {
          prompt: 'Before touchdown, reduce the sink rate. Add just enough collective to arrive softly near the pad.',
          highlight: 'altitude',
          pass: () => state.aircraft.altitude <= 1.6 && Math.abs(state.aircraft.verticalSpeed) < 0.8 && state.collective >= 44,
          correction: () => state.aircraft.altitude < 4 && state.aircraft.verticalSpeed < -1.4,
          correctionText: 'Cushion the landing with a small collective increase. Avoid driving the helicopter into the ground.'
        },
        {
          prompt: 'Mission complete. You coordinated lift, torque, pedals, and settling. Next up is guided hover practice.',
          highlight: 'instructor',
          complete: true
        }
      ]
    },
    {
      id: 'mission-4',
      title: 'Mission 4: Guided Hover',
      buttonLabel: 'Mission 4',
      highlightLevel: 'minimal',
      wind: { x: 0.35, z: -0.18 },
      initialAircraft: { x: 0, z: 8, altitude: 2 },
      physics: {
        pitchAuthority: 14,
        rollAuthority: 18,
        pitchResponse: 3.2,
        rollResponse: 3.5,
        pitchDamping: 1.65,
        rollDamping: 1.8,
        hoverCollective: 0.52,
        liftPower: 14,
        groundEffectPower: 5,
        verticalDrag: 0.42,
        forwardAccelPower: 12,
        lateralAccelPower: 7,
        forwardDrag: 0.035,
        lateralDrag: 0.22,
        pedalAuthority: 28,
        torqueYawPower: 15,
        yawResponse: 2.0,
        torquePower: 2.0
      },
      input: {
        cyclicKeyStep: 0.04,
        collectiveKeyStep: 1
      },
      steps: [
        {
          prompt: 'Guided hover. Start with neutral cyclic, neutral pedals, and collective near 50. We will work near the pad, not chase perfection.',
          highlight: 'instructor',
          pass: () => elapsedStepTime() > 1800 && controlsAreNeutral()
        },
        {
          prompt: 'Raise collective a little and settle into a low hover. Aim for 4 to 6 meters with a calm vertical speed.',
          highlight: 'vsi',
          pass: () => state.aircraft.altitude >= 3.8 && state.aircraft.altitude <= 14 && Math.abs(state.aircraft.verticalSpeed) < 2.2,
          correction: () => state.aircraft.verticalSpeed > 1.8 || state.collective > 64,
          correctionText: 'Ease the collective down slightly. Build the hover slowly and watch the VSI before altitude.'
        },
        {
          prompt: 'Hold the nose near the original heading. Use small pedal pressure to stop yaw, then return toward neutral.',
          highlight: 'heading',
          pass: () => elapsedStepTime() > 2600 && headingError() < 14 && Math.abs(state.aircraft.yawRate) < 7 && state.aircraft.altitude < 11 && Math.abs(state.aircraft.verticalSpeed) < 2.2,
          correction: () => headingError() > 24 || Math.abs(state.aircraft.yawRate) > 22 || state.aircraft.verticalSpeed > 2.4 || state.aircraft.altitude > 12,
          correctionText: 'Keep both the nose and climb rate quiet. Brief pedal input, slight collective adjustment, then neutralize.'
        },
        {
          prompt: 'Now watch drift. Use tiny cyclic pressure to slow movement away from the pad, then come back toward center.',
          highlight: 'cyclic',
          pass: () => elapsedStepTime() > 3000 && distanceFromPad() < 16 && state.aircraft.airspeed < 12 && state.aircraft.altitude <= 10 && Math.abs(state.aircraft.verticalSpeed) < 1.5,
          correction: () => distanceFromPad() > 24 || state.aircraft.altitude > 11 || Math.abs(state.aircraft.verticalSpeed) > 2 || Math.abs(state.cyclicX) > 0.55 || Math.abs(state.cyclicY) > 0.55,
          correctionText: 'Small corrections. Keep altitude and VSI calm, stop the drift, then neutralize and wait.'
        },
        {
          prompt: 'Hold the hover near the pad for five seconds. Keep heading, drift, and vertical speed quiet despite the light wind.',
          highlight: 'altitude',
          pass: () => stableHoverFor(5000),
          correction: hoverCorrectionNeeded,
          correctionText: 'Keep the picture small: level attitude, low VSI, heading under control, and only tiny cyclic corrections.',
          failure: () => distanceFromPad() > 48 || Math.abs(state.aircraft.verticalSpeed) > 4.5 || state.score.overcontrolEvents > 18,
          failureText: 'Restarting Mission 4. In a hover, safety comes first: slow the inputs and keep the aircraft near the pad.'
        },
        {
          prompt: 'Land from the hover. Lower collective gradually and cushion the last meter so the touchdown stays soft.',
          highlight: 'collective',
          pass: () => state.aircraft.altitude <= 1.7 && Math.abs(state.aircraft.verticalSpeed) < 0.9 && state.collective <= 52,
          correction: () => state.aircraft.altitude < 3.5 && state.aircraft.verticalSpeed < -1.5,
          correctionText: 'Cushion the landing. Add a touch of collective and keep the sink rate under control.',
          failure: () => state.aircraft.altitude < 2 && state.aircraft.verticalSpeed < -2.4,
          failureText: 'Restarting Mission 4. That landing was too firm; reduce collective earlier and cushion near the pad.'
        },
        {
          prompt: 'Mission complete. You held a guided hover, corrected drift, managed yaw, and landed with control. Mission 5 can rehearse the first lesson flow.',
          highlight: 'instructor',
          complete: true
        }
      ]
    },
    {
      id: 'mission-5',
      title: 'Mission 5: First Lesson Rehearsal',
      buttonLabel: 'Mission 5',
      highlightLevel: 'safety-only',
      wind: { x: 0.48, z: -0.24 },
      initialAircraft: { x: 0, z: 8, altitude: 2 },
      physics: {
        pitchAuthority: 13,
        rollAuthority: 17,
        pitchResponse: 3.0,
        rollResponse: 3.2,
        pitchDamping: 1.45,
        rollDamping: 1.55,
        hoverCollective: 0.52,
        liftPower: 13.5,
        groundEffectPower: 4.5,
        verticalDrag: 0.38,
        forwardAccelPower: 11,
        lateralAccelPower: 6.5,
        forwardDrag: 0.03,
        lateralDrag: 0.18,
        pedalAuthority: 26,
        torqueYawPower: 16,
        yawResponse: 1.8,
        torquePower: 2.1
      },
      input: {
        cyclicKeyStep: 0.035,
        collectiveKeyStep: 1
      },
      steps: [
        {
          prompt: 'First lesson rehearsal. Begin with a cockpit scan: controls neutral, heading stable, rotor RPM normal, and the aircraft settled.',
          highlight: 'rpm',
          pass: () => elapsedStepTime() > 2400 && controlsAreNeutral() && Math.abs(state.aircraft.yawRate) < 3 && state.aircraft.rotorRpm > 96
        },
        {
          prompt: 'Raise collective smoothly into a low hover. No hurry. Keep the VSI modest and be ready for torque.',
          highlight: 'vsi',
          pass: () => state.aircraft.altitude >= 3.5 && state.aircraft.altitude <= 9 && Math.abs(state.aircraft.verticalSpeed) < 1.6,
          correction: () => state.aircraft.verticalSpeed > 2.2 || state.collective > 64,
          correctionText: 'Collective. Reduce. Build the hover, do not climb away from it.',
          failure: () => state.aircraft.altitude > 18 || state.aircraft.verticalSpeed > 4.2,
          failureText: 'Aborting. You climbed out of the lesson envelope. Reset and rebuild lift slowly.'
        },
        {
          prompt: 'Hold heading as lift changes. Use brief pedal pressure, then neutralize before the nose starts hunting.',
          highlight: 'heading',
          pass: () => elapsedStepTime() > 3200 && headingError() < 12 && Math.abs(state.aircraft.yawRate) < 6 && Math.abs(state.aircraft.verticalSpeed) < 1.6,
          correction: () => headingError() > 20 || Math.abs(state.aircraft.yawRate) > 18,
          correctionText: 'Pedal pressure, then neutral. Stop the yaw before it stops you.',
          failure: () => headingError() > 45 || Math.abs(state.aircraft.yawRate) > 34,
          failureText: 'Aborting. Heading is no longer under control. Stabilize before continuing.'
        },
        {
          prompt: 'Correct drift with tiny cyclic inputs. Stop movement away from the pad, then return toward center and wait.',
          highlight: 'cyclic',
          pass: () => elapsedStepTime() > 3600 && distanceFromPad() < 15 && state.aircraft.airspeed < 10 && state.aircraft.altitude <= 10 && Math.abs(state.aircraft.verticalSpeed) < 1.3,
          correction: () => distanceFromPad() > 22 || state.aircraft.altitude > 11 || Math.abs(state.aircraft.verticalSpeed) > 1.8 || state.aircraft.airspeed > 15 || Math.abs(state.cyclicX) > 0.5 || Math.abs(state.cyclicY) > 0.5,
          correctionText: 'Small cyclic. Stop the drift, neutralize, wait. Do not chase the pad.',
          failure: () => distanceFromPad() > 42 || state.aircraft.altitude > 18 || state.score.overcontrolEvents > 14,
          failureText: 'Aborting. The hover left the working area. Smaller corrections, lower altitude.'
        },
        {
          prompt: 'Hold a first-lesson hover for eight seconds. Keep altitude, heading, and pad position inside a safe working box.',
          highlight: 'altitude',
          pass: () => stableHoverFor(8000),
          correction: rehearsalCorrectionNeeded,
          correctionText: 'Whole picture: small cyclic, calm VSI, heading under control. No rushed corrections.',
          failure: () => distanceFromPad() > 46 || Math.abs(state.aircraft.verticalSpeed) > 4 || headingError() > 48 || state.score.overcontrolEvents > 18,
          failureText: 'Aborting. Hover is outside first-lesson limits. Reset and rebuild it calmly.'
        },
        {
          prompt: 'Land as if the instructor has taken you through the first hover. Lower collective gradually and cushion before touchdown.',
          highlight: 'collective',
          pass: () => state.aircraft.altitude <= 1.7 && Math.abs(state.aircraft.verticalSpeed) < 0.75 && state.collective <= 52,
          correction: () => state.aircraft.altitude < 3.2 && state.aircraft.verticalSpeed < -1.25,
          correctionText: 'Cushion now. Arrest the sink rate before the last meter.',
          failure: () => state.aircraft.altitude < 2 && state.aircraft.verticalSpeed < -2.1,
          failureText: 'Aborting. Touchdown was hard. Lower collective earlier and cushion sooner.'
        },
        {
          prompt: 'Mission complete. First-lesson rehearsal finished. Next we will add throttle and governor awareness before the final debrief.',
          highlight: 'instructor',
          complete: true
        }
      ]
    },
    {
      id: 'mission-6',
      title: 'Mission 6: Throttle, Governor, and Rotor RPM',
      buttonLabel: 'Mission 6',
      steps: [
        {
          prompt: 'Systems awareness. Confirm governor on, throttle at 100 percent, and rotor RPM in the green before touching the collective.',
          highlight: 'throttle',
          pass: () => elapsedStepTime() > 1800 && state.governorOn && state.throttle >= 98 && rpmInGreen(),
          correction: () => !state.governorOn || state.throttle < 95 || !rpmInGreen(),
          correctionText: 'Governor on, throttle full, rotor RPM in the green. Do not lift until the rotor is healthy.'
        },
        {
          prompt: 'Raise collective a little. Watch rotor RPM dip slightly as blade pitch loads the rotor, then let the governor recover it.',
          highlight: 'rpm',
          pass: () => state.collective >= 56 && state.aircraft.rotorRpm >= 96 && elapsedStepTime() > 1800,
          correction: () => state.collective > 66 || state.aircraft.rotorRpm < 94,
          correctionText: 'Too much collective load. Lower slightly and let the governor keep rotor RPM in the green.',
          failure: () => state.aircraft.rotorRpm < 90,
          failureText: 'Restarting Mission 6. Low rotor RPM is unsafe. Reduce collective and preserve RPM.'
        },
        {
          prompt: 'Lower collective smoothly. Notice RPM stabilizes when the rotor load decreases. Keep the throttle and governor alone.',
          highlight: 'collective',
          pass: () => state.collective <= 51 && rpmInGreen() && elapsedStepTime() > 1200,
          correction: () => state.aircraft.rotorRpm > 104 || state.aircraft.rotorRpm < 96,
          correctionText: 'Keep the RPM scan active. Smooth collective changes help the governor do its work.'
        },
        {
          prompt: 'For a controlled caution demo, switch the governor off. This is familiarization only; we are not teaching manual throttle flight.',
          highlight: 'throttle',
          pass: () => !state.governorOn && elapsedStepTime() > 500,
          correction: () => elapsedStepTime() > 3500 && state.governorOn,
          correctionText: 'Switch the governor off briefly so you can see why pilots monitor RPM.'
        },
        {
          prompt: 'Reduce throttle to about 86 percent and watch rotor RPM decay. Keep it above the red line; this is a caution demonstration.',
          highlight: 'rpm',
          pass: () => !state.governorOn && state.throttle <= 86 && state.aircraft.rotorRpm < 98 && state.aircraft.rotorRpm >= 92,
          correction: () => state.throttle < 82 || state.aircraft.rotorRpm < 92,
          correctionText: 'That is enough. Add throttle back before rotor RPM decays further.',
          failure: () => state.aircraft.rotorRpm < 88,
          failureText: 'Restarting Mission 6. Rotor RPM decayed below the safe training limit.'
        },
        {
          prompt: 'Bring throttle back to 100 percent and re-engage the governor. Rotor RPM should return to the green.',
          highlight: 'throttle',
          pass: () => state.governorOn && state.throttle >= 98 && rpmInGreen() && elapsedStepTime() > 800,
          correction: () => state.aircraft.rotorRpm < 96 || state.throttle < 96 || !state.governorOn,
          correctionText: 'Throttle full, governor on, RPM in the green. Restore the normal training configuration.'
        },
        {
          prompt: 'RPM discipline check. Make two small collective changes while keeping rotor RPM in the green and avoiding abrupt inputs.',
          highlight: 'rpm',
          pass: () => elapsedStepTime() > 4200 && rpmInGreen() && state.score.rpmLowEvents === 0 && state.score.rpmHighEvents === 0,
          correction: () => !rpmInGreen() || state.collective > 64 || state.collective < 44,
          correctionText: 'Stay inside the green arc. Smooth collective movements protect rotor RPM.',
          failure: () => state.score.rpmLowEvents > 1 || state.score.rpmHighEvents > 1,
          failureText: 'Restarting Mission 6. RPM left the safe band too often for this exercise.'
        },
        {
          prompt: 'Mission complete. You are not trained to manage a helicopter engine, but you now know to monitor rotor RPM and respect the governor.',
          highlight: 'instructor',
          complete: true
        }
      ]
    },
    {
      id: 'readiness',
      title: 'Readiness Debrief',
      buttonLabel: 'Debrief',
      steps: [
        {
          prompt: () => readinessDebriefText(),
          highlight: 'instructor',
          practice: true
        }
      ]
    }
  ];

  function getMission() {
    return missions.find((mission) => mission.id === state.activeMissionId) || missions[0];
  }

  function getStep() {
    const mission = getMission();
    return mission.steps[state.activeStepIndex] || mission.steps[0];
  }

  function updateThrottleControls() {
    if (throttleSlider) {
      throttleSlider.value = state.throttle;
      throttleSlider.disabled = state.governorOn;
    }
    if (throttleValue) {
      throttleValue.textContent = `${Math.round(state.throttle)}%`;
    }
    if (governorToggle) {
      governorToggle.textContent = state.governorOn ? 'Governor On' : 'Governor Off';
      governorToggle.setAttribute('aria-pressed', state.governorOn ? 'true' : 'false');
    }
    if (governorStatus) {
      governorStatus.textContent = state.governorOn ? 'GOV' : 'MAN';
    }
  }

  function syncControlsFromState() {
    collectiveSlider.value = state.collective;
    updateThrottleControls();
    pedalLeft.classList.toggle('active', state.yaw === -1);
    pedalRight.classList.toggle('active', state.yaw === 1);
    updateCyclicIndicator();
    updateGauges();
    evaluateMissionStep();
  }

  function setGovernor(on) {
    state.governorOn = !!on;
    if (state.governorOn) {
      state.throttle = 100;
    }
    updateThrottleControls();
    updateGauges();
    evaluateMissionStep();
  }

  function setThrottle(value) {
    state.throttle = clamp(value, 0, 100);
    updateThrottleControls();
    updateGauges();
    evaluateMissionStep();
  }

  function resetControls() {
    state.cyclicX = 0;
    state.cyclicY = 0;
    state.collective = 50;
    state.throttle = 100;
    state.governorOn = true;
    state.yaw = 0;
    collectiveSlider.value = state.collective;
    updateThrottleControls();
    pedalLeft.classList.remove('active');
    pedalRight.classList.remove('active');
    updateCyclicIndicator();
    updateGauges();
  }

  function setGauge(fillElement, valueElement, percent, label) {
    if (fillElement) {
      fillElement.style.width = `${clamp(percent, 0, 100)}%`;
    }
    if (valueElement) {
      valueElement.textContent = label;
    }
  }

  function elapsedStepTime() {
    return performance.now() - state.stepStartedAt;
  }

  function distanceFromPad() {
    return Math.sqrt(state.aircraft.x * state.aircraft.x + state.aircraft.z * state.aircraft.z);
  }

  function headingError() {
    const heading = normalizeHeading(state.aircraft.heading || 0);
    return Math.abs(((heading + 180) % 360) - 180);
  }

  function stableHoverFor(milliseconds) {
    const isStable = state.aircraft.altitude >= 3.4 &&
      state.aircraft.altitude <= 7 &&
      Math.abs(state.aircraft.verticalSpeed) < 0.65 &&
      state.aircraft.airspeed < 9 &&
      distanceFromPad() < 18 &&
      headingError() < 18 &&
      Math.abs(state.cyclicX) < 0.45 &&
      Math.abs(state.cyclicY) < 0.45;

    if (!isStable) {
      state.hoverStableSince = 0;
      return false;
    }
    if (!state.hoverStableSince) {
      state.hoverStableSince = performance.now();
    }
    state.score.bestStableHoverMs = Math.max(state.score.bestStableHoverMs, performance.now() - state.hoverStableSince);
    return performance.now() - state.hoverStableSince >= milliseconds;
  }

  function hoverCorrectionNeeded() {
    return distanceFromPad() > 22 ||
      headingError() > 22 ||
      Math.abs(state.aircraft.verticalSpeed) > 1.2 ||
      state.aircraft.airspeed > 14 ||
      Math.abs(state.cyclicX) > 0.6 ||
      Math.abs(state.cyclicY) > 0.6;
  }

  function rehearsalCorrectionNeeded() {
    return distanceFromPad() > 18 ||
      headingError() > 18 ||
      Math.abs(state.aircraft.verticalSpeed) > 1 ||
      state.aircraft.airspeed > 12 ||
      Math.abs(state.cyclicX) > 0.5 ||
      Math.abs(state.cyclicY) > 0.5;
  }

  function recordRehearsalMetrics() {
    if (state.activeMissionId !== 'mission-5' && state.activeMissionId !== 'mission-6') {
      return;
    }
    state.score.maxDistanceFromPad = Math.max(state.score.maxDistanceFromPad, distanceFromPad());
    state.score.maxHeadingError = Math.max(state.score.maxHeadingError, headingError());
    state.score.maxAltitudeDeviation = Math.max(state.score.maxAltitudeDeviation, Math.abs(state.aircraft.altitude - 5));
    if (state.aircraft.altitude < 1.8 && state.aircraft.verticalSpeed < -1.8) {
      state.score.hardLandingEvents += 1;
    }
  }

  function recordRpmMetrics() {
    if (state.activeMissionId !== 'mission-6') {
      return;
    }
    const now = performance.now();
    if (now - state.lastRpmEventAt < 1000) {
      return;
    }
    if (state.aircraft.rotorRpm < 92) {
      state.score.rpmLowEvents += 1;
      state.lastRpmEventAt = now;
    } else if (state.aircraft.rotorRpm > 106) {
      state.score.rpmHighEvents += 1;
      state.lastRpmEventAt = now;
    }
  }

  function buildReadinessResult() {
    const score = state.score;
    const stableSeconds = Math.round((score.bestStableHoverMs || 0) / 1000);
    const issues = [];
    if (score.overcontrolEvents > 10) {
      issues.push('large control inputs');
    }
    if (score.maxHeadingError > 32) {
      issues.push('heading control');
    }
    if (score.maxDistanceFromPad > 32) {
      issues.push('pad drift');
    }
    if (score.maxAltitudeDeviation > 7) {
      issues.push('altitude control');
    }
    if (score.hardLandingEvents > 0) {
      issues.push('landing cushion');
    }
    if (score.corrections > 8) {
      issues.push('instructor corrections');
    }
    if (score.rpmLowEvents > 0) {
      issues.push('low rotor RPM');
    }
    if (score.rpmHighEvents > 0) {
      issues.push('rotor RPM overspeed');
    }

    let rating = 'Ready for first lesson';
    if (issues.length >= 3 || score.hardLandingEvents > 0 || stableSeconds < 5) {
      rating = 'Not ready';
    } else if (issues.length > 0 || stableSeconds < 8 || score.corrections > 4) {
      rating = 'Review recommended';
    }

    return {
      rating,
      stableSeconds,
      overcontrolEvents: score.overcontrolEvents,
      corrections: score.corrections,
      maxHeadingError: Math.round(score.maxHeadingError),
      maxDistanceFromPad: Math.round(score.maxDistanceFromPad),
      hardLandingEvents: score.hardLandingEvents,
      rpmLowEvents: score.rpmLowEvents,
      rpmHighEvents: score.rpmHighEvents,
      issues
    };
  }

  function readinessDebriefText() {
    const result = state.lastReadinessResult;
    if (!result) {
      return 'Complete Mission 6 to generate a readiness debrief. This result is only familiarization feedback, not flight certification.';
    }
    const issueText = result.issues.length ? result.issues.join(', ') : 'none flagged';
    return `${result.rating}. Stable hover: ${result.stableSeconds}s. Max heading error: ${result.maxHeadingError} deg. Max pad drift: ${result.maxDistanceFromPad} m. Overcontrol events: ${result.overcontrolEvents}. RPM low events: ${result.rpmLowEvents}. RPM high events: ${result.rpmHighEvents}. Instructor corrections: ${result.corrections}. Hard landing events: ${result.hardLandingEvents}. Review focus: ${issueText}. You are not trained to fly a helicopter, but the cockpit, controls, instructor flow, RPM scan, and first-lesson rhythm should now feel familiar.`;
  }

  function rpmInGreen() {
    return state.aircraft.rotorRpm >= 96 && state.aircraft.rotorRpm <= 104;
  }

  function controlsAreNeutral() {
    return Math.abs(state.cyclicX) < 0.08 &&
      Math.abs(state.cyclicY) < 0.08 &&
      state.collective >= 48 &&
      state.collective <= 52 &&
      state.yaw === 0;
  }

  function updateGauges() {
    const aircraft = state.aircraft || {};
    const pitch = typeof aircraft.pitch === 'number' ? aircraft.pitch : state.cyclicY * 20;
    const roll = typeof aircraft.roll === 'number' ? aircraft.roll : state.cyclicX * 20;
    const heading = normalizeHeading(typeof aircraft.heading === 'number' ? aircraft.heading : state.yaw * 45);
    const altitude = typeof aircraft.altitude === 'number' ? aircraft.altitude : 2;
    const airspeed = typeof aircraft.airspeed === 'number' ? aircraft.airspeed : 0;
    const verticalSpeed = typeof aircraft.verticalSpeed === 'number' ? aircraft.verticalSpeed : 0;
    const rotorRpm = typeof aircraft.rotorRpm === 'number' ? aircraft.rotorRpm : 100;
    const rpmStatus = rotorRpm < 96 ? ' LOW' : rotorRpm > 104 ? ' HIGH' : state.governorOn ? ' GOV' : ' MAN';

    setGauge(gaugePitch, valuePitch, ((pitch + 30) / 60) * 100, `${Math.round(pitch)} deg`);
    setGauge(gaugeRoll, valueRoll, ((roll + 45) / 90) * 100, `${Math.round(roll)} deg`);
    setGauge(gaugeYaw, valueYaw, (heading / 360) * 100, `${Math.round(heading).toString().padStart(3, '0')} deg`);
    setGauge(gaugeAltitude, valueAltitude, (altitude / 80) * 100, `${Math.round(altitude)} m`);
    setGauge(gaugeAirspeed, valueAirspeed, (airspeed / 120) * 100, `${Math.round(airspeed)} kt`);
    setGauge(gaugeVsi, valueVsi, ((verticalSpeed + 10) / 20) * 100, `${verticalSpeed.toFixed(1)} m/s`);
    setGauge(gaugeRpm, valueRpm, ((rotorRpm - 80) / 25) * 100, `${Math.round(rotorRpm)}%${rpmStatus}`);
  }

  function startGaugeLoop() {
    function refresh() {
      updateGauges();
      evaluateMissionStep();
      window.requestAnimationFrame(refresh);
    }
    window.requestAnimationFrame(refresh);
  }

  function updateCyclicIndicator() {
    const travel = Math.max((cyclicEl.clientWidth / 2) - (cyclicIndicator.clientWidth / 2), 0);
    const offsetX = state.cyclicX * travel;
    const offsetY = state.cyclicY * travel;
    cyclicIndicator.style.transform = `translate(calc(-50% + ${offsetX}px), calc(-50% + ${offsetY}px))`;
  }

  function clearHighlights() {
    document.querySelectorAll('.is-highlighted').forEach((element) => {
      element.classList.remove('is-highlighted');
    });
  }

  function applyHighlight(target, options) {
    clearHighlights();
    const mission = getMission();
    const level = mission && mission.highlightLevel ? mission.highlightLevel : 'strong';
    const isSafety = !!(options && options.safety);
    if (level === 'safety-only' && !isSafety) {
      return;
    }
    if (level === 'minimal' && !isSafety && target !== 'instructor') {
      return;
    }
    if (!target || target === 'instructor') {
      document.getElementById('instructor-panel').classList.add('is-highlighted');
      return;
    }
    document.querySelectorAll(`[data-highlight="${target}"]`).forEach((element) => {
      element.classList.add('is-highlighted');
    });
  }

  function isMissionUnlocked(missionId) {
    if (missionId === 'free-practice') {
      return state.completedMissions.includes('mission-6');
    }
    const index = missionUnlockOrder.indexOf(missionId);
    if (index <= 0) {
      return true;
    }
    return state.completedMissions.includes(missionUnlockOrder[index - 1]);
  }

  function updateMissionButtons() {
    missionButtons.innerHTML = '';
    missions.forEach((mission) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = mission.buttonLabel;
      button.dataset.missionId = mission.id;
      if (mission.id === state.activeMissionId) {
        button.classList.add('active');
      }
      if (state.completedMissions.includes(mission.id)) {
        button.classList.add('complete');
      }
      const unlocked = isMissionUnlocked(mission.id);
      if (!unlocked) {
        button.classList.add('locked');
        button.disabled = true;
        button.title = 'Complete the previous mission to unlock';
      }
      button.addEventListener('click', () => {
        button.blur();
        if (!isMissionUnlocked(mission.id)) {
          return;
        }
        startMission(mission.id);
      });
      missionButtons.appendChild(button);
    });
    publishXrTrainingUi();
  }

  function publishXrTrainingUi() {
    const mission = getMission();
    const step = getStep();
    const promptText = step && typeof step.prompt === 'function' ? step.prompt() : step && step.prompt ? step.prompt : '';
    const correctionText = correctionEl.classList.contains('visible') ? correctionEl.textContent : '';
    window.xrTrainingUi = {
      activeMissionId: mission.id,
      title: mission.title,
      prompt: promptText,
      correction: correctionText,
      stepIndex: state.activeStepIndex,
      stepCount: mission.steps.length,
      missions: missions
        .filter((item) => item.id !== 'readiness')
        .map((item) => ({
          id: item.id,
          label: item.buttonLabel,
          unlocked: isMissionUnlocked(item.id),
          completed: state.completedMissions.includes(item.id),
          active: item.id === mission.id,
        })),
      selectMission: (missionId) => {
        if (isMissionUnlocked(missionId)) {
          startMission(missionId);
        }
      },
      nextStep: () => advanceStep(),
      restart: () => startMission(state.activeMissionId),
    };
    window.dispatchEvent(new CustomEvent('xr-training-ui-change', { detail: window.xrTrainingUi }));
  }

  function renderStep() {
    const mission = getMission();
    const step = getStep();
    missionTitle.textContent = mission.title;
    const promptText = typeof step.prompt === 'function' ? step.prompt() : step.prompt;
    instructionEl.textContent = promptText;
    correctionEl.textContent = '';
    correctionEl.classList.remove('visible');
    missionProgress.textContent = mission.freePractice
      ? 'Free flight'
      : `Step ${state.activeStepIndex + 1} of ${mission.steps.length}`;
    nextStepBtn.hidden = true;
    markMissionComplete(mission, step);
    applyHighlight(step.highlight);
    updateMissionButtons();
    publishXrTrainingUi();
    if (!step.practice) {
      speakInstructor(promptText);
    }
  }

  function startMission(missionId) {
    state.activeMissionId = missionId;
    const mission = getMission();
    state.activeStepIndex = 0;
    state.stepStartedAt = performance.now();
    state.lastCorrectionAt = 0;
    state.hoverStableSince = 0;
    resetTrainingScore(state);
    applyMissionEnvironment(state, mission);
    resetControls();
    renderStep();
  }

  function markMissionComplete(mission, step) {
    if (step && step.complete && !mission.freePractice && mission.id === 'mission-6') {
      state.lastReadinessResult = buildReadinessResult();
      saveProgress(state);
    }
    if (step && step.complete && !mission.freePractice && !state.completedMissions.includes(mission.id)) {
      if (mission.id === 'mission-6') {
        state.lastReadinessResult = buildReadinessResult();
      }
      state.completedMissions.push(mission.id);
      saveProgress(state);
    }
  }

  function advanceStep() {
    const mission = getMission();
    const step = getStep();
    if (step.complete) {
      markMissionComplete(mission, step);
      return;
    }
    if (state.activeStepIndex < mission.steps.length - 1) {
      state.activeStepIndex += 1;
      state.stepStartedAt = performance.now();
      state.lastCorrectionAt = 0;
      state.hoverStableSince = 0;
      state.score.completedSteps += 1;
      renderStep();
    }
  }

  function showCorrection(message) {
    correctionEl.textContent = message;
    correctionEl.classList.add('visible');
    state.score.corrections += 1;
    speakInstructor(message, { rate: 1.05 });
    applyHighlight(getStep().highlight, { safety: true });
    publishXrTrainingUi();
  }

  function failMission(message) {
    const missionId = state.activeMissionId;
    startMission(missionId);
    showCorrection(message);
    state.lastCorrectionAt = performance.now();
  }

  function evaluateMissionStep() {
    const step = getStep();
    const now = performance.now();
    recordRehearsalMetrics();
    recordRpmMetrics();
    if (!step || step.practice || step.complete) {
      return;
    }
    if (typeof step.autoAfter === 'number' && elapsedStepTime() >= step.autoAfter) {
      advanceStep();
      return;
    }
    if (typeof step.failure === 'function' && step.failure()) {
      failMission(step.failureText || 'Mission restarted. Stabilize first, then continue.');
      return;
    }
    if (typeof step.correction === 'function' && step.correction() && now - state.lastCorrectionAt > 1800) {
      state.lastCorrectionAt = now;
      showCorrection(step.correctionText || 'Ease off and return toward neutral. Make smaller corrections.');
    }
    if (typeof step.pass === 'function' && step.pass()) {
      advanceStep();
    }
  }

  function markOvercontrolIfNeeded() {
    if (Math.abs(state.cyclicX) > 0.82 || Math.abs(state.cyclicY) > 0.82) {
      state.score.overcontrolEvents += 1;
    }
  }

  enterBtn.addEventListener('click', () => {
    enterBtn.blur();
    overlay.classList.add('hidden');
    overlay.style.display = 'none';
    trainingArea.classList.remove('hidden');
    startMission('mission-1');
    startGaugeLoop();
    if (typeof window.init3D === 'function') {
      try {
        window.init3D('front-window');
      } catch (err) {
        console.error('Failed to initialize 3D:', err);
      }
    } else {
      console.log('init3D function is not defined; skipping 3D initialization');
    }
  });

  restartMissionBtn.addEventListener('click', () => {
    restartMissionBtn.blur();
    startMission(state.activeMissionId);
  });
  nextStepBtn.addEventListener('click', () => {
    nextStepBtn.blur();
    advanceStep();
  });

  const muteVoiceBtn = document.getElementById('mute-voice');
  if (muteVoiceBtn) {
    muteVoiceBtn.addEventListener('click', () => {
      muteVoiceBtn.blur();
      speech.muted = !speech.muted;
      muteVoiceBtn.textContent = speech.muted ? 'Unmute voice' : 'Mute voice';
      muteVoiceBtn.setAttribute('aria-pressed', speech.muted ? 'true' : 'false');
      if (speech.muted && speech.enabled) {
        try { window.speechSynthesis.cancel(); } catch (_) {}
      }
    });
  }

  cyclicEl.addEventListener('pointerdown', (event) => {
    state.draggingCyclic = true;
    cyclicEl.setPointerCapture(event.pointerId);
    updateCyclicFromPointer(event);
  });

  cyclicEl.addEventListener('pointermove', (event) => {
    if (state.draggingCyclic) {
      updateCyclicFromPointer(event);
    }
  });

  cyclicEl.addEventListener('pointerup', () => {
    state.draggingCyclic = false;
  });

  cyclicEl.addEventListener('pointerleave', () => {
    state.draggingCyclic = false;
  });

  function updateCyclicFromPointer(event) {
    const rect = cyclicEl.getBoundingClientRect();
    const centerX = rect.left + rect.width / 2;
    const centerY = rect.top + rect.height / 2;
    const relX = (event.clientX - centerX) / (rect.width / 2);
    const relY = (event.clientY - centerY) / (rect.height / 2);
    const dist = Math.sqrt(relX * relX + relY * relY);
    let clampedX = relX;
    let clampedY = relY;
    if (dist > 1) {
      clampedX = relX / dist;
      clampedY = relY / dist;
    }
    state.cyclicX = clamp(clampedX, -1, 1);
    state.cyclicY = clamp(clampedY, -1, 1);
    markOvercontrolIfNeeded();
    updateCyclicIndicator();
    updateGauges();
    evaluateMissionStep();
  }

  collectiveSlider.addEventListener('input', (event) => {
    state.collective = parseFloat(event.target.value);
    updateGauges();
    evaluateMissionStep();
  });

  if (throttleSlider) {
    throttleSlider.addEventListener('input', (event) => {
      setThrottle(parseFloat(event.target.value));
    });
  }

  if (governorToggle) {
    governorToggle.addEventListener('click', () => {
      governorToggle.blur();
      setGovernor(!state.governorOn);
    });
  }

  pedalLeft.addEventListener('click', () => togglePedal('left'));
  pedalRight.addEventListener('click', () => togglePedal('right'));

  function togglePedal(side) {
    if (side === 'left') {
      if (state.yaw === -1) {
        state.yaw = 0;
        pedalLeft.classList.remove('active');
      } else {
        state.yaw = -1;
        pedalLeft.classList.add('active');
        pedalRight.classList.remove('active');
      }
    } else if (side === 'right') {
      if (state.yaw === 1) {
        state.yaw = 0;
        pedalRight.classList.remove('active');
      } else {
        state.yaw = 1;
        pedalRight.classList.add('active');
        pedalLeft.classList.remove('active');
      }
    }
    updateGauges();
    evaluateMissionStep();
  }

  window.addEventListener('keydown', (event) => {
    if (!overlay.classList.contains('hidden')) {
      return;
    }
    switch (event.key) {
      case 'ArrowUp':
        state.cyclicY = clamp(state.cyclicY - getInputStep(state, 'cyclicKeyStep', 0.1), -1, 1);
        markOvercontrolIfNeeded();
        updateCyclicIndicator();
        updateGauges();
        evaluateMissionStep();
        event.preventDefault();
        break;
      case 'ArrowDown':
        state.cyclicY = clamp(state.cyclicY + getInputStep(state, 'cyclicKeyStep', 0.1), -1, 1);
        markOvercontrolIfNeeded();
        updateCyclicIndicator();
        updateGauges();
        evaluateMissionStep();
        event.preventDefault();
        break;
      case 'ArrowLeft':
        state.cyclicX = clamp(state.cyclicX - getInputStep(state, 'cyclicKeyStep', 0.1), -1, 1);
        markOvercontrolIfNeeded();
        updateCyclicIndicator();
        updateGauges();
        evaluateMissionStep();
        event.preventDefault();
        break;
      case 'ArrowRight':
        state.cyclicX = clamp(state.cyclicX + getInputStep(state, 'cyclicKeyStep', 0.1), -1, 1);
        markOvercontrolIfNeeded();
        updateCyclicIndicator();
        updateGauges();
        evaluateMissionStep();
        event.preventDefault();
        break;
      case 'w':
      case 'W':
        state.collective = clamp(state.collective + getInputStep(state, 'collectiveKeyStep', 2), 0, 100);
        collectiveSlider.value = state.collective;
        updateGauges();
        evaluateMissionStep();
        break;
      case 's':
      case 'S':
        state.collective = clamp(state.collective - getInputStep(state, 'collectiveKeyStep', 2), 0, 100);
        collectiveSlider.value = state.collective;
        updateGauges();
        evaluateMissionStep();
        break;
      case 'a':
      case 'A':
        togglePedal('left');
        break;
      case 'd':
      case 'D':
        togglePedal('right');
        break;
      case 'g':
      case 'G':
        setGovernor(!state.governorOn);
        break;
      case '[':
        if (!state.governorOn) {
          setThrottle(state.throttle - 2);
        }
        break;
      case ']':
        if (!state.governorOn) {
          setThrottle(state.throttle + 2);
        }
        break;
      default:
        break;
    }
  }, true);

  window.addEventListener('xr-control-state-updated', syncControlsFromState);

  updateMissionButtons();
});