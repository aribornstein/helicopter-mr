import { clamp } from './trainingCore.js';

const inputState = {
  active: false,
  frameCount: 0,
  right: createHandState('right'),
  left: createHandState('left'),
  lastUpdatedAt: 0,
  sampleHoldUntil: 0,
};

const activeSelectSources = new WeakSet();
const collectiveAnchors = new WeakMap();
const cyclicAnchors = new WeakMap();

window.xrInputState = inputState;

function createHandState(handedness) {
  return {
    handedness,
    connected: false,
    selecting: false,
    primaryJustPressed: false,
    position: { x: 0, y: 0, z: 0 },
    orientation: { x: 0, y: 0, z: 0, w: 1 },
    axes: [],
    buttons: [],
    role: handedness === 'right' ? 'cyclic' : 'collective',
    grabbedControl: '',
  };
}

function inputPose(frame, inputSource, referenceSpace) {
  if (!frame || !inputSource || !referenceSpace) {
    return null;
  }
  const space = inputSource.gripSpace || inputSource.targetRaySpace;
  if (!space || typeof frame.getPose !== 'function') {
    return null;
  }
  const pose = frame.getPose(space, referenceSpace);
  if (!pose || !pose.transform || !pose.transform.position) {
    return null;
  }
  return pose.transform;
}

function readGamepad(inputSource) {
  const gamepad = inputSource && inputSource.gamepad;
  return {
    axes: gamepad && Array.isArray(gamepad.axes) ? Array.from(gamepad.axes) : [],
    buttons: gamepad && Array.isArray(gamepad.buttons)
      ? gamepad.buttons.map((button) => ({ pressed: !!button.pressed, value: Number(button.value || 0) }))
      : [],
  };
}

function setHandPose(handState, transform) {
  if (!transform || !transform.position) {
    return;
  }
  const position = transform.position;
  handState.position = {
    x: Number(position.x || 0),
    y: Number(position.y || 0),
    z: Number(position.z || 0),
  };
  if (transform.orientation) {
    handState.orientation = {
      x: Number(transform.orientation.x || 0),
      y: Number(transform.orientation.y || 0),
      z: Number(transform.orientation.z || 0),
      w: Number(transform.orientation.w || 1),
    };
  }
}

function isSampleHoldActive() {
  return performance.now() < inputState.sampleHoldUntil;
}

function updateCyclicFromRightController(state, inputSource, position, selecting) {
  if (!selecting || !position) {
    return false;
  }
  if (!cyclicAnchors.has(inputSource)) {
    cyclicAnchors.set(inputSource, {
      x: position.x,
      y: position.y,
      cyclicX: clamp(state.cyclicX || 0, -1, 1),
      cyclicY: clamp(state.cyclicY || 0, -1, 1),
    });
  }
  const anchor = cyclicAnchors.get(inputSource);
  state.cyclicX = clamp(anchor.cyclicX + (position.x - anchor.x) / 0.14, -1, 1);
  state.cyclicY = clamp(anchor.cyclicY - (position.y - anchor.y) / 0.14, -1, 1);
  return true;
}

function updateCollectiveFromLeftController(state, inputSource, position, selecting) {
  if (!selecting || !position) {
    return false;
  }
  if (!collectiveAnchors.has(inputSource)) {
    collectiveAnchors.set(inputSource, { y: position.y, collective: state.collective || 50 });
  }
  const anchor = collectiveAnchors.get(inputSource);
  state.collective = clamp(anchor.collective + (position.y - anchor.y) * 180, 0, 100);
  return true;
}

function updatePedalsFromGamepad(state, inputSource, axes) {
  if (!axes.length || inputSource.handedness !== 'left') {
    return false;
  }
  const pedalAxis = Math.abs(axes[2] || 0) > Math.abs(axes[0] || 0) ? axes[2] : axes[0];
  if (Math.abs(pedalAxis) < 0.35) {
    if (state.yaw !== 0) {
      state.yaw = 0;
      return true;
    }
    return false;
  }
  state.yaw = pedalAxis < 0 ? -1 : 1;
  return true;
}

function updateThrottleFromGamepad(state, inputSource, buttons) {
  if (inputSource.handedness !== 'right' || !buttons.length) {
    return false;
  }
  const governorButton = buttons[6];
  const throttleDown = buttons[4];
  const throttleUp = buttons[5];
  let changed = false;
  if (governorButton && governorButton.pressed && !inputState.right.governorButtonWasPressed) {
    state.governorOn = !state.governorOn;
    if (state.governorOn) {
      state.throttle = 100;
    }
    changed = true;
  }
  inputState.right.governorButtonWasPressed = !!(governorButton && governorButton.pressed);
  if (!state.governorOn && throttleDown && throttleDown.pressed) {
    state.throttle = clamp((state.throttle || 100) - 0.8, 0, 100);
    changed = true;
  }
  if (!state.governorOn && throttleUp && throttleUp.pressed) {
    state.throttle = clamp((state.throttle || 100) + 0.8, 0, 100);
    changed = true;
  }
  return changed;
}

function buttonPressed(buttons, index) {
  return !!(buttons[index] && buttons[index].pressed);
}

function fallbackSelecting(inputSource, buttons) {
  if (activeSelectSources.has(inputSource)) {
    return true;
  }
  return buttonPressed(buttons, 0) || buttonPressed(buttons, 3);
}

function dispatchControlUpdate(changed) {
  if (!changed) {
    return;
  }
  window.dispatchEvent(new CustomEvent('xr-control-state-updated', { detail: window.controlState }));
}

export function attachXrInputAdapter(session) {
  if (!session) {
    return () => {};
  }
  inputState.active = true;

  function onSelectStart(event) {
    activeSelectSources.add(event.inputSource);
    if (event.inputSource.handedness === 'right') {
      inputState.right.grabbedControl = 'cyclic';
      inputState.right.primaryJustPressed = true;
    }
    if (event.inputSource.handedness === 'left') {
      inputState.left.grabbedControl = 'collective';
      inputState.left.primaryJustPressed = true;
    }
  }

  function onSelectEnd(event) {
    activeSelectSources.delete(event.inputSource);
    collectiveAnchors.delete(event.inputSource);
    cyclicAnchors.delete(event.inputSource);
    if (event.inputSource.handedness === 'right') {
      inputState.right.grabbedControl = '';
    }
    if (event.inputSource.handedness === 'left') {
      inputState.left.grabbedControl = '';
    }
  }

  session.addEventListener('selectstart', onSelectStart);
  session.addEventListener('selectend', onSelectEnd);

  return function detachXrInputAdapter() {
    session.removeEventListener('selectstart', onSelectStart);
    session.removeEventListener('selectend', onSelectEnd);
    inputState.active = false;
  };
}

export function updateXrInputAdapter({ frame, referenceSpace, session, state }) {
  if (!session || !state) {
    return inputState;
  }
  inputState.active = true;
  inputState.frameCount += 1;
  inputState.lastUpdatedAt = performance.now();

  let changed = false;
  const seen = { left: false, right: false };
  const sampleHoldActive = isSampleHoldActive();

  for (const inputSource of session.inputSources) {
    const hand = inputSource.handedness === 'left' ? inputState.left : inputState.right;
    if (inputSource.handedness !== 'left' && inputSource.handedness !== 'right') {
      continue;
    }
    seen[inputSource.handedness] = true;
    const pose = inputPose(frame, inputSource, referenceSpace);
    setHandPose(hand, pose);
    const position = pose && pose.position;
    const gamepad = readGamepad(inputSource);
    hand.axes = gamepad.axes;
    hand.buttons = gamepad.buttons;
    hand.connected = true;
    const wasSelecting = hand.selecting;
    hand.selecting = fallbackSelecting(inputSource, gamepad.buttons) || (sampleHoldActive && hand.selecting);
    hand.primaryJustPressed = hand.selecting && !wasSelecting;
    if (hand.primaryJustPressed || (wasSelecting && !hand.selecting)) {
      collectiveAnchors.delete(inputSource);
      cyclicAnchors.delete(inputSource);
    }

    if (inputSource.handedness === 'right') {
      hand.grabbedControl = hand.selecting ? 'cyclic' : '';
      changed = updateCyclicFromRightController(state, inputSource, position, hand.selecting) || changed;
      changed = updateThrottleFromGamepad(state, inputSource, gamepad.buttons) || changed;
    }
    if (inputSource.handedness === 'left') {
      hand.grabbedControl = hand.selecting ? 'collective' : '';
      changed = updateCollectiveFromLeftController(state, inputSource, position, hand.selecting) || changed;
      changed = updatePedalsFromGamepad(state, inputSource, gamepad.axes) || changed;
    }
  }

  inputState.left.connected = seen.left;
  inputState.right.connected = seen.right;
  dispatchControlUpdate(changed);
  return inputState;
}

export function applyXrInputSample(sample, state = window.controlState) {
  if (!state || !sample) {
    return inputState;
  }
  let changed = false;
  inputState.sampleHoldUntil = performance.now() + (typeof sample.holdMs === 'number' ? sample.holdMs : 1200);
  if (sample.right) {
    inputState.right.connected = true;
    const wasSelecting = inputState.right.selecting;
    inputState.right.selecting = sample.right.selecting !== false;
    inputState.right.primaryJustPressed = inputState.right.selecting && !wasSelecting;
    inputState.right.grabbedControl = inputState.right.selecting ? 'cyclic' : '';
    inputState.right.position = sample.right.position || inputState.right.position;
    inputState.right.orientation = sample.right.orientation || inputState.right.orientation;
    if (sample.right.cyclic) {
      state.cyclicX = clamp(sample.right.cyclic.x || 0, -1, 1);
      state.cyclicY = clamp(sample.right.cyclic.y || 0, -1, 1);
      changed = true;
    }
  }
  if (sample.left) {
    inputState.left.connected = true;
    const wasSelecting = inputState.left.selecting;
    inputState.left.selecting = sample.left.selecting !== false;
    inputState.left.primaryJustPressed = inputState.left.selecting && !wasSelecting;
    inputState.left.grabbedControl = inputState.left.selecting ? 'collective' : '';
    inputState.left.position = sample.left.position || inputState.left.position;
    inputState.left.orientation = sample.left.orientation || inputState.left.orientation;
    if (typeof sample.left.collective === 'number') {
      state.collective = clamp(sample.left.collective, 0, 100);
      changed = true;
    }
    if (typeof sample.left.yaw === 'number') {
      state.yaw = sample.left.yaw < -0.35 ? -1 : sample.left.yaw > 0.35 ? 1 : 0;
      changed = true;
    }
  }
  if (typeof sample.throttle === 'number') {
    state.throttle = clamp(sample.throttle, 0, 100);
    changed = true;
  }
  if (typeof sample.governorOn === 'boolean') {
    state.governorOn = sample.governorOn;
    if (state.governorOn) {
      state.throttle = 100;
    }
    changed = true;
  }
  dispatchControlUpdate(changed);
  return inputState;
}

window.applyXrInputSample = applyXrInputSample;
