import * as THREE from 'three';
import { clamp } from './trainingCore.js';
import { integrateFlightState } from './flightPhysics.js';
import { attachXrInputAdapter, updateXrInputAdapter } from './xrInputAdapter.js';

const sceneState = {
  active: false,
  frameCount: 0,
  inputSourceCount: 0,
  lastRenderAt: 0,
  error: '',
  controls: {
    cyclicX: 0,
    cyclicY: 0,
    collective: 50,
    throttle: 100,
    governorOn: true,
    rotorRpm: 100,
  },
  gauges: {},
  mode: 'mixed-reality',
  worldWindowVisible: true,
  worldWindow: {
    dynamic: false,
    renderTarget: false,
    renderFrame: 0,
    horizonOffset: 0,
    sceneScroll: 0,
    groundShift: [0, 0],
    rollDegrees: 0,
    cameraPosition: [0, 2, 0],
    cameraRotation: [0, 0, 0],
  },
  layout: {
    gaugeStrip: [0, 0.72, -0.28],
    worldWindow: [0, 0.38, -0.34],
    cyclicGrab: [0.25, 0.15, 0.16],
    collectiveGrab: [-0.2, -0.06, 0.12],
    leftPedal: [-0.16, -0.3, 0.08],
    rightPedal: [0.16, -0.3, 0.08],
  },
  grabState: {
    cyclic: 'idle',
    collective: 'idle',
  },
  pedalState: {
    yaw: 0,
    activePedal: '',
    source: '',
  },
  inputModels: {
    left: { visible: false, selecting: false, role: 'collective' },
    right: { visible: false, selecting: false, role: 'cyclic' },
  },
  missionPanel: {
    title: '',
    step: '',
    prompt: '',
    anchor: 'gauge-strip',
    targetCount: 0,
    lastAction: '',
  },
  cockpitAnchor: {
    mode: 'session-origin',
    preset: 'normal-seated',
    referenceSpace: 'local',
    position: [0, 1.15, -1.25],
    rotation: [0, 0, 0],
    seatedHeight: 1.15,
    forwardDistance: 1.25,
    recenterCount: 0,
    lastRecenterAt: 0,
  },
};

const xrUiRaycaster = new THREE.Raycaster();
const cockpitAnchorPresetName = 'normal-seated';
const cockpitAnchorPresets = {
  'compact-room': { forwardDistance: 1.05, seatedHeight: 1.08, lateralOffset: 0 },
  'normal-seated': { forwardDistance: 1.25, seatedHeight: 1.15, lateralOffset: 0 },
  'desk-tabletop': { forwardDistance: 0.95, seatedHeight: 1.0, lateralOffset: 0 },
};
const cockpitAnchorState = {
  mode: 'session-origin',
  preset: cockpitAnchorPresetName,
  referenceSpace: 'local',
  seatedHeight: cockpitAnchorPresets[cockpitAnchorPresetName].seatedHeight,
  forwardDistance: cockpitAnchorPresets[cockpitAnchorPresetName].forwardDistance,
  recenterCount: 0,
  lastRecenterAt: 0,
  pendingRecenter: true,
};

window.xrSceneState = sceneState;

function makePanel(width, height, color) {
  const geometry = new THREE.BoxGeometry(width, height, 0.04);
  const material = new THREE.MeshStandardMaterial({ color, roughness: 0.65, metalness: 0.1 });
  return new THREE.Mesh(geometry, material);
}

function makePedalTarget(side) {
  const group = new THREE.Group();
  const pedalColor = side === 'left' ? 0x2f6f86 : 0x7a5f2b;
  const pedal = makePanel(0.2, 0.065, pedalColor);
  pedal.rotation.x = -0.35;
  pedal.userData.baseColor = pedalColor;
  pedal.userData.activeColor = side === 'left' ? 0x6ee7ff : 0xffd36e;
  group.add(pedal);

  const pad = new THREE.Mesh(
    new THREE.BoxGeometry(0.26, 0.11, 0.13),
    new THREE.MeshBasicMaterial({ color: pedal.userData.activeColor, transparent: true, opacity: 0.18 })
  );
  pad.position.set(0, 0.012, 0.01);
  pad.userData.pedalSide = side;
  pad.userData.yaw = side === 'left' ? -1 : 1;
  pad.userData.baseOpacity = 0.18;
  pad.userData.activeOpacity = 0.46;
  group.add(pad);

  const label = makeTextSprite(side === 'left' ? 'L PEDAL' : 'R PEDAL', 180, 60, { fontSize: 24 });
  label.scale.set(0.16, 0.052, 1);
  label.position.set(0, 0.065, 0.035);
  group.add(label);

  group.userData.pedal = pedal;
  group.userData.pad = pad;
  group.userData.side = side;
  group.userData.yaw = side === 'left' ? -1 : 1;
  return group;
}

function makeGauge(color) {
  const group = new THREE.Group();
  const bezel = new THREE.Mesh(
    new THREE.TorusGeometry(0.08, 0.008, 12, 36),
    new THREE.MeshBasicMaterial({ color: 0xd6dde6 })
  );
  const needle = new THREE.Mesh(
    new THREE.BoxGeometry(0.006, 0.07, 0.006),
    new THREE.MeshBasicMaterial({ color })
  );
  needle.position.y = 0.035;
  group.add(bezel, needle);
  group.userData.needle = needle;
  return group;
}

function makeTextSprite(text, width = 256, height = 80, options = {}) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d');
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const material = new THREE.SpriteMaterial({ map: texture, transparent: true });
  const sprite = new THREE.Sprite(material);
  sprite.userData.canvas = canvas;
  sprite.userData.context = context;
  sprite.userData.texture = texture;
  sprite.userData.textOptions = options;
  updateTextSprite(sprite, text);
  return sprite;
}

function updateTextSprite(sprite, text) {
  if (!sprite || sprite.userData.text === text) {
    return;
  }
  const canvas = sprite.userData.canvas;
  const context = sprite.userData.context;
  const options = sprite.userData.textOptions || {};
  context.clearRect(0, 0, canvas.width, canvas.height);
  context.fillStyle = options.background || 'rgba(8, 14, 20, 0.72)';
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.fillStyle = options.color || '#f4f8fc';
  context.font = `${options.weight || 700} ${options.fontSize || 30}px Arial, sans-serif`;
  context.textAlign = options.align || 'center';
  context.textBaseline = 'middle';
  drawWrappedText(context, text, canvas, options);
  sprite.userData.text = text;
  sprite.userData.texture.needsUpdate = true;
}

function drawWrappedText(context, text, canvas, options) {
  const maxWidth = options.maxWidth || canvas.width - 28;
  const lineHeight = options.lineHeight || Math.round((options.fontSize || 30) * 1.22);
  const maxLines = options.maxLines || 1;
  const x = options.align === 'left' ? 16 : canvas.width / 2;
  const rawLines = String(text || '').split('\n');
  const lines = [];
  rawLines.forEach((rawLine) => {
    const words = rawLine.split(/\s+/).filter(Boolean);
    let line = '';
    words.forEach((word) => {
      const testLine = line ? `${line} ${word}` : word;
      if (context.measureText(testLine).width > maxWidth && line) {
        lines.push(line);
        line = word;
      } else {
        line = testLine;
      }
    });
    if (line) {
      lines.push(line);
    }
  });
  const visibleLines = lines.slice(0, maxLines);
  if (lines.length > maxLines && visibleLines.length) {
    visibleLines[visibleLines.length - 1] = `${visibleLines[visibleLines.length - 1].replace(/\s+\S+$/, '')}...`;
  }
  const startY = canvas.height / 2 - ((visibleLines.length - 1) * lineHeight) / 2;
  visibleLines.forEach((line, index) => context.fillText(line, x, startY + index * lineHeight));
}

function makeXrGauge(label, color) {
  const group = new THREE.Group();
  const labelSprite = makeTextSprite(label.toUpperCase(), 180, 64);
  labelSprite.scale.set(0.13, 0.046, 1);
  labelSprite.position.set(0, 0.04, 0.006);
  const valueSprite = makeTextSprite('--', 180, 64);
  valueSprite.scale.set(0.13, 0.046, 1);
  valueSprite.position.set(0, -0.01, 0.006);
  const barBack = new THREE.Mesh(
    new THREE.PlaneGeometry(0.13, 0.013),
    new THREE.MeshBasicMaterial({ color: 0x38424b, transparent: true, opacity: 0.9 })
  );
  barBack.position.set(0, -0.052, 0.004);
  const barFill = new THREE.Mesh(
    new THREE.PlaneGeometry(0.13, 0.013),
    new THREE.MeshBasicMaterial({ color })
  );
  barFill.position.set(0, -0.052, 0.006);
  group.add(labelSprite, valueSprite, barBack, barFill);
  group.userData.valueSprite = valueSprite;
  group.userData.barFill = barFill;
  return group;
}

function makeGaugeStrip() {
  const group = new THREE.Group();
  group.position.set(0, 0.72, -0.28);
  group.scale.set(0.88, 0.88, 0.88);
  const panel = new THREE.Mesh(
    new THREE.BoxGeometry(1.14, 0.31, 0.026),
    new THREE.MeshStandardMaterial({ color: 0x101820, roughness: 0.72, metalness: 0.08 })
  );
  panel.position.z = -0.01;
  group.add(panel);

  const definitions = [
    ['pitch', 'Pitch', 0x20b7ff],
    ['roll', 'Roll', 0x20b7ff],
    ['heading', 'Hdg', 0xffc35a],
    ['altitude', 'Alt', 0x86dc9c],
    ['airspeed', 'Kts', 0xffcf5f],
    ['vsi', 'VSI', 0xc878ff],
    ['rpm', 'RPM', 0x86dc9c],
  ];
  const gauges = {};
  definitions.forEach(([key, label, color], index) => {
    const gauge = makeXrGauge(label, color);
    gauge.position.set(-0.48 + index * 0.16, 0.088, 0.02);
    group.add(gauge);
    gauges[key] = gauge;
  });
  group.userData.gauges = gauges;
  return group;
}

function makeXrButton(label, width, action, missionId = '') {
  const group = new THREE.Group();
  const material = new THREE.MeshBasicMaterial({ color: 0x1d2d38, transparent: true, opacity: 0.92 });
  const panel = new THREE.Mesh(new THREE.PlaneGeometry(width, 0.068), material);
  panel.userData.action = action;
  panel.userData.missionId = missionId;
  panel.userData.baseColor = 0x1d2d38;
  panel.userData.activeColor = 0x0b5fcc;
  panel.userData.lockedColor = 0x3a3030;
  const labelSprite = makeTextSprite(label, 220, 64, { fontSize: 29, maxLines: 1, background: 'rgba(0,0,0,0)' });
  labelSprite.scale.set(width * 0.9, 0.058, 1);
  labelSprite.position.z = 0.006;
  group.add(panel, labelSprite);
  group.userData.panel = panel;
  group.userData.labelSprite = labelSprite;
  return group;
}

function makeMissionPanel() {
  const group = new THREE.Group();
  group.position.set(0, -0.064, 0.036);
  const backing = new THREE.Mesh(
    new THREE.PlaneGeometry(1.09, 0.18),
    new THREE.MeshBasicMaterial({ color: 0x0b1218, transparent: true, opacity: 0.22 })
  );
  backing.position.z = 0.001;
  const title = makeTextSprite('Mission', 560, 64, { fontSize: 27, align: 'left', maxLines: 1, maxWidth: 520, background: 'rgba(0,0,0,0)' });
  title.scale.set(0.47, 0.046, 1);
  title.position.set(-0.285, 0.058, 0.006);
  const step = makeTextSprite('Step', 190, 54, { fontSize: 25, maxLines: 1, background: 'rgba(0,0,0,0)' });
  step.scale.set(0.18, 0.044, 1);
  step.position.set(0.42, 0.058, 0.006);
  const prompt = makeTextSprite('', 620, 92, { fontSize: 21, weight: 600, align: 'left', maxLines: 2, maxWidth: 570, lineHeight: 25, background: 'rgba(0,0,0,0)' });
  prompt.scale.set(0.58, 0.064, 1);
  prompt.position.set(-0.055, 0.006, 0.006);
  const missionButtons = ['mission-1', 'mission-2', 'mission-3', 'mission-4', 'mission-5', 'mission-6'].map((missionId, index) => {
    const button = makeXrButton(String(index + 1).padStart(2, '0'), 0.116, 'mission', missionId);
    button.position.set(-0.405 + index * 0.124, -0.091, 0.01);
    return button;
  });
  const restartButton = makeXrButton('Restart', 0.15, 'restart');
  restartButton.position.set(0.325, -0.091, 0.01);
  const nextButton = makeXrButton('Next', 0.13, 'next');
  nextButton.position.set(0.485, -0.091, 0.01);
  group.add(backing, title, step, prompt, ...missionButtons, restartButton, nextButton);
  group.userData.title = title;
  group.userData.step = step;
  group.userData.prompt = prompt;
  group.userData.buttons = [...missionButtons, restartButton, nextButton];
  group.userData.targets = group.userData.buttons.map((button) => button.userData.panel);
  group.userData.anchor = 'gauge-strip';
  return group;
}

function makeGrabAffordance(color) {
  const group = new THREE.Group();
  const ring = new THREE.Mesh(
    new THREE.TorusGeometry(0.07, 0.006, 12, 32),
    new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.65 })
  );
  ring.rotation.x = Math.PI / 2;
  const dot = new THREE.Mesh(
    new THREE.SphereGeometry(0.018, 16, 10),
    new THREE.MeshBasicMaterial({ color })
  );
  group.add(ring, dot);
  group.userData.ring = ring;
  group.userData.dot = dot;
  return group;
}

function makeHandModel(handedness) {
  const group = new THREE.Group();
  const color = handedness === 'right' ? 0x6ee7ff : 0xffd36e;
  const body = new THREE.Mesh(
    new THREE.CapsuleGeometry(0.035, 0.12, 6, 12),
    new THREE.MeshStandardMaterial({ color: 0x2d3944, roughness: 0.55, metalness: 0.18 })
  );
  body.rotation.x = Math.PI / 2;
  const grip = new THREE.Mesh(
    new THREE.SphereGeometry(0.027, 16, 10),
    new THREE.MeshBasicMaterial({ color })
  );
  grip.position.set(0, 0, -0.095);
  const trigger = new THREE.Mesh(
    new THREE.BoxGeometry(0.025, 0.035, 0.018),
    new THREE.MeshBasicMaterial({ color: 0x101820 })
  );
  trigger.position.set(handedness === 'right' ? -0.018 : 0.018, -0.025, -0.02);
  const rayGeometry = new THREE.BufferGeometry().setFromPoints([
    new THREE.Vector3(0, 0, -0.08),
    new THREE.Vector3(0, 0, -0.48),
  ]);
  const ray = new THREE.Line(
    rayGeometry,
    new THREE.LineBasicMaterial({ color, transparent: true, opacity: 0.65 })
  );
  const fingertip = new THREE.Mesh(
    new THREE.SphereGeometry(0.014, 12, 8),
    new THREE.MeshBasicMaterial({ color: 0xffffff })
  );
  fingertip.position.set(0, 0, -0.48);
  group.add(body, grip, trigger, ray, fingertip);
  group.userData.body = body;
  group.userData.grip = grip;
  group.userData.ray = ray;
  group.userData.fingertip = fingertip;
  group.visible = false;
  return group;
}

function makeWorldWindow() {
  const group = new THREE.Group();
  group.position.set(0, 0.38, -0.34);
  group.scale.set(0.88, 0.88, 0.88);

  const frameMaterial = new THREE.MeshStandardMaterial({ color: 0x17212a, roughness: 0.7, metalness: 0.1 });
  const topFrame = new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.035, 0.035), frameMaterial);
  topFrame.position.y = 0.21;
  const bottomFrame = new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.035, 0.035), frameMaterial);
  bottomFrame.position.y = -0.21;
  const leftFrame = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.42, 0.035), frameMaterial);
  leftFrame.position.x = -0.5;
  const rightFrame = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.42, 0.035), frameMaterial);
  rightFrame.position.x = 0.5;
  group.add(topFrame, bottomFrame, leftFrame, rightFrame);

  const renderTarget = new THREE.WebGLRenderTarget(768, 384, {
    depthBuffer: true,
    stencilBuffer: false,
  });
  renderTarget.texture.colorSpace = THREE.SRGBColorSpace;
  const worldView = new THREE.Mesh(
    new THREE.PlaneGeometry(0.92, 0.34),
    new THREE.MeshBasicMaterial({ map: renderTarget.texture })
  );
  worldView.position.z = -0.023;
  group.add(worldView);

  const labelBacking = new THREE.Mesh(
    new THREE.BoxGeometry(0.38, 0.035, 0.012),
    new THREE.MeshBasicMaterial({ color: 0x0c151b, transparent: true, opacity: 0.78 })
  );
  labelBacking.position.set(0, 0.175, -0.02);
  group.add(labelBacking);

  const world = makeOutsideWorldScene();
  group.userData.renderTarget = renderTarget;
  group.userData.worldScene = world.scene;
  group.userData.worldCamera = world.camera;
  group.userData.hoverMarker = world.hoverMarker;
  group.userData.windsockPivot = world.windsockPivot;
  group.userData.windsock = world.windsock;
  group.userData.dynamic = true;
  group.userData.renderTargetActive = true;
  group.userData.renderFrame = 0;

  return group;
}

function makeOutsideWorldScene() {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x8ed8f3);
  scene.add(new THREE.HemisphereLight(0xffffff, 0x4f6f48, 1.25));
  const sun = new THREE.DirectionalLight(0xffffff, 1.6);
  sun.position.set(80, 160, 70);
  scene.add(sun);

  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(2200, 2200),
    new THREE.MeshLambertMaterial({ color: 0x2d6d35 })
  );
  ground.rotation.x = -Math.PI / 2;
  scene.add(ground);

  const grid = new THREE.GridHelper(900, 36, 0x426246, 0x426246);
  grid.position.y = 0.02;
  scene.add(grid);

  const runway = new THREE.Mesh(
    new THREE.PlaneGeometry(28, 160),
    new THREE.MeshLambertMaterial({ color: 0x3d4248 })
  );
  runway.rotation.x = -Math.PI / 2;
  runway.position.set(0, 0.04, -55);
  scene.add(runway);
  for (let index = 0; index < 8; index += 1) {
    const stripe = new THREE.Mesh(
      new THREE.PlaneGeometry(2, 10),
      new THREE.MeshBasicMaterial({ color: 0xf5f1d8, side: THREE.DoubleSide })
    );
    stripe.rotation.x = -Math.PI / 2;
    stripe.position.set(0, 0.06, -115 + index * 20);
    scene.add(stripe);
  }

  const pad = new THREE.Mesh(
    new THREE.CircleGeometry(18, 48),
    new THREE.MeshLambertMaterial({ color: 0x575d64 })
  );
  pad.rotation.x = -Math.PI / 2;
  pad.position.set(0, 0.07, 0);
  scene.add(pad);
  const padRing = new THREE.Mesh(
    new THREE.RingGeometry(11, 12.4, 48),
    new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.DoubleSide })
  );
  padRing.rotation.x = -Math.PI / 2;
  padRing.position.set(0, 0.09, 0);
  scene.add(padRing);

  const buildingData = [
    [-90, -110, 18, 36, 18, 0x8a7560],
    [-55, -170, 22, 48, 20, 0x607989],
    [62, -130, 20, 42, 24, 0x6f8673],
    [110, -220, 28, 58, 22, 0x756078],
    [-130, 70, 20, 32, 18, 0x7b7f6a],
    [95, 90, 24, 46, 18, 0x5f7882],
    [160, -30, 18, 34, 22, 0x6d765b],
  ];
  buildingData.forEach(([x, z, width, height, depth, color]) => {
    const building = new THREE.Mesh(
      new THREE.BoxGeometry(width, height, depth),
      new THREE.MeshLambertMaterial({ color })
    );
    building.position.set(x, height / 2, z);
    scene.add(building);
  });

  const hoverMarker = new THREE.Group();
  const hoverRing = new THREE.Mesh(
    new THREE.RingGeometry(2.3, 2.7, 36),
    new THREE.MeshBasicMaterial({ color: 0x44ddff, side: THREE.DoubleSide, transparent: true, opacity: 0.8 })
  );
  hoverRing.rotation.x = -Math.PI / 2;
  hoverMarker.add(hoverRing);
  const hoverPost = new THREE.Mesh(
    new THREE.CylinderGeometry(0.05, 0.05, 5, 8),
    new THREE.MeshBasicMaterial({ color: 0x44ddff, transparent: true, opacity: 0.5 })
  );
  hoverPost.position.y = 2.5;
  hoverMarker.add(hoverPost);
  hoverMarker.position.set(0, 5, 0);
  scene.add(hoverMarker);

  const windsockGroup = new THREE.Group();
  windsockGroup.position.set(35, 0, -10);
  const pole = new THREE.Mesh(
    new THREE.CylinderGeometry(0.15, 0.15, 8, 8),
    new THREE.MeshLambertMaterial({ color: 0x8a8a8a })
  );
  pole.position.y = 4;
  windsockGroup.add(pole);
  const windsockPivot = new THREE.Group();
  windsockPivot.position.y = 8;
  const windsock = new THREE.Mesh(
    new THREE.ConeGeometry(0.6, 3, 12, 1, true),
    new THREE.MeshBasicMaterial({ color: 0xff7733, side: THREE.DoubleSide })
  );
  windsock.rotation.x = Math.PI / 2;
  windsock.position.z = -1.5;
  windsockPivot.add(windsock);
  windsockGroup.add(windsockPivot);
  scene.add(windsockGroup);

  const camera = new THREE.PerspectiveCamera(62, 2, 0.1, 1200);
  camera.rotation.order = 'YXZ';
  camera.position.set(0, 2, 10);

  return { scene, camera, hoverMarker, windsockPivot, windsock };
}

function applyCockpitAnchorPreset(anchor, presetName = cockpitAnchorState.preset) {
  const preset = cockpitAnchorPresets[presetName] || cockpitAnchorPresets['normal-seated'];
  cockpitAnchorState.preset = cockpitAnchorPresets[presetName] ? presetName : 'normal-seated';
  cockpitAnchorState.seatedHeight = preset.seatedHeight;
  cockpitAnchorState.forwardDistance = preset.forwardDistance;
  anchor.position.set(preset.lateralOffset, preset.seatedHeight, -preset.forwardDistance);
  anchor.rotation.set(0, 0, 0);
  syncCockpitAnchorState(anchor);
}

function recenterCockpitAnchor(anchor, camera, time = performance.now()) {
  const preset = cockpitAnchorPresets[cockpitAnchorState.preset] || cockpitAnchorPresets['normal-seated'];
  cockpitAnchorState.seatedHeight = preset.seatedHeight;
  cockpitAnchorState.forwardDistance = preset.forwardDistance;
  const cameraWorldPosition = new THREE.Vector3();
  const cameraWorldDirection = new THREE.Vector3();
  camera.getWorldPosition(cameraWorldPosition);
  camera.getWorldDirection(cameraWorldDirection);
  cameraWorldDirection.y = 0;
  if (cameraWorldDirection.lengthSq() < 0.0001) {
    cameraWorldDirection.set(0, 0, -1);
  }
  cameraWorldDirection.normalize();
  const yaw = Math.atan2(cameraWorldDirection.x, cameraWorldDirection.z);
  const lateral = new THREE.Vector3(cameraWorldDirection.z, 0, -cameraWorldDirection.x).multiplyScalar(preset.lateralOffset);
  const forward = cameraWorldDirection.multiplyScalar(preset.forwardDistance);
  anchor.position.set(
    cameraWorldPosition.x + forward.x + lateral.x,
    preset.seatedHeight,
    cameraWorldPosition.z + forward.z + lateral.z
  );
  anchor.rotation.set(0, yaw + Math.PI, 0);
  cockpitAnchorState.recenterCount += 1;
  cockpitAnchorState.lastRecenterAt = Math.round(time);
  cockpitAnchorState.pendingRecenter = false;
  syncCockpitAnchorState(anchor);
}

function syncCockpitAnchorState(anchor) {
  sceneState.cockpitAnchor = {
    mode: cockpitAnchorState.mode,
    preset: cockpitAnchorState.preset,
    referenceSpace: cockpitAnchorState.referenceSpace,
    position: anchor.position.toArray().map((value) => Number(value.toFixed(3))),
    rotation: anchor.rotation.toArray().slice(0, 3).map((value) => Number(value.toFixed(3))),
    seatedHeight: cockpitAnchorState.seatedHeight,
    forwardDistance: cockpitAnchorState.forwardDistance,
    recenterCount: cockpitAnchorState.recenterCount,
    lastRecenterAt: cockpitAnchorState.lastRecenterAt,
  };
}

function requestCockpitRecenter() {
  cockpitAnchorState.pendingRecenter = true;
  return sceneState.cockpitAnchor;
}

function setCockpitAnchorPreset(presetName) {
  if (!cockpitAnchorPresets[presetName]) {
    return sceneState.cockpitAnchor;
  }
  cockpitAnchorState.preset = presetName;
  cockpitAnchorState.pendingRecenter = true;
  return sceneState.cockpitAnchor;
}

function buildCockpitScene() {
  const scene = new THREE.Scene();

  const ambient = new THREE.HemisphereLight(0xffffff, 0x45515f, 1.25);
  scene.add(ambient);

  const key = new THREE.DirectionalLight(0xffffff, 2.1);
  key.position.set(0.6, 1.2, 0.4);
  scene.add(key);

  const cockpitAnchor = new THREE.Group();
  cockpitAnchor.name = 'CockpitAnchor';
  applyCockpitAnchorPreset(cockpitAnchor, cockpitAnchorState.preset);
  scene.add(cockpitAnchor);

  const cockpit = new THREE.Group();
  cockpitAnchor.add(cockpit);

  const leftHandModel = makeHandModel('left');
  const rightHandModel = makeHandModel('right');
  scene.add(leftHandModel, rightHandModel);

  const dash = makePanel(1.15, 0.32, 0x18232c);
  dash.position.set(0, 0.15, 0);
  dash.visible = false;
  cockpit.add(dash);

  const gaugeStrip = makeGaugeStrip();
  cockpit.add(gaugeStrip);

  const missionPanel = makeMissionPanel();
  gaugeStrip.add(missionPanel);

  const worldWindow = makeWorldWindow();
  cockpit.add(worldWindow);

  const cyclicBase = new THREE.Mesh(
    new THREE.CylinderGeometry(0.055, 0.07, 0.04, 20),
    new THREE.MeshStandardMaterial({ color: 0x2d3944 })
  );
  cyclicBase.position.set(0.25, -0.18, 0.16);
  cockpit.add(cyclicBase);

  const cyclic = new THREE.Mesh(
    new THREE.CylinderGeometry(0.012, 0.018, 0.32, 14),
    new THREE.MeshStandardMaterial({ color: 0x9faab5 })
  );
  cyclic.position.set(0.25, -0.02, 0.16);
  cyclic.rotation.order = 'YXZ';
  cockpit.add(cyclic);

  const cyclicGrab = makeGrabAffordance(0x6ee7ff);
  cyclicGrab.position.set(0.25, 0.15, 0.16);
  cockpit.add(cyclicGrab);

  const collective = new THREE.Mesh(
    new THREE.BoxGeometry(0.32, 0.035, 0.035),
    new THREE.MeshStandardMaterial({ color: 0x8795a1 })
  );
  collective.position.set(-0.35, -0.08, 0.12);
  collective.rotation.z = 0.15;
  cockpit.add(collective);

  const collectiveGrab = makeGrabAffordance(0xffd36e);
  collectiveGrab.position.set(-0.2, -0.06, 0.12);
  collectiveGrab.scale.set(0.8, 0.8, 0.8);
  cockpit.add(collectiveGrab);

  const throttle = new THREE.Mesh(
    new THREE.CylinderGeometry(0.035, 0.035, 0.11, 18),
    new THREE.MeshStandardMaterial({ color: 0x4fb878 })
  );
  throttle.position.set(-0.52, -0.06, 0.12);
  throttle.rotation.z = Math.PI / 2;
  cockpit.add(throttle);

  const pedalBar = new THREE.Group();
  pedalBar.position.set(0, -0.3, 0.08);
  cockpit.add(pedalBar);
  const leftPedal = makePedalTarget('left');
  leftPedal.position.x = -0.16;
  const rightPedal = makePedalTarget('right');
  rightPedal.position.x = 0.16;
  pedalBar.add(leftPedal, rightPedal);

  const rpmGauge = makeGauge(0x86dc9c);
  rpmGauge.position.set(-0.32, 0.16, -0.04);
  rpmGauge.visible = false;
  cockpit.add(rpmGauge);

  const attitudeGauge = makeGauge(0x85b7ff);
  attitudeGauge.position.set(0, 0.16, -0.04);
  attitudeGauge.visible = false;
  cockpit.add(attitudeGauge);

  const headingGauge = makeGauge(0xffc35a);
  headingGauge.position.set(0.32, 0.16, -0.04);
  headingGauge.visible = false;
  cockpit.add(headingGauge);

  const hoverMarker = new THREE.Mesh(
    new THREE.TorusGeometry(0.28, 0.012, 10, 48),
    new THREE.MeshBasicMaterial({ color: 0x44ddff })
  );
  hoverMarker.rotation.x = Math.PI / 2;
  hoverMarker.position.set(0, -1.13, -1.0);
  cockpitAnchor.add(hoverMarker);

  return {
    scene,
    controls: {
      cyclic,
      cyclicGrab,
      collective,
      collectiveGrab,
      throttle,
      leftPedal,
      rightPedal,
      pedalTargets: [leftPedal.userData.pad, rightPedal.userData.pad],
      rpmNeedle: rpmGauge.userData.needle,
      attitudeNeedle: attitudeGauge.userData.needle,
      headingNeedle: headingGauge.userData.needle,
      cockpitAnchor,
      gaugeStrip,
      hoverMarker,
      worldWindow,
      leftHandModel,
      rightHandModel,
      missionPanel,
    },
  };
}

function updateCockpitVisuals(controls, state) {
  const input = window.xrInputState || {};
  guardMissionPanelControls(controls.missionPanel, state, input);
  processPedalInteraction(controls, state, input);
  const aircraft = state.aircraft || {};
  const cyclicX = clamp(state.cyclicX || 0, -1, 1);
  const cyclicY = clamp(state.cyclicY || 0, -1, 1);
  const collective = clamp(typeof state.collective === 'number' ? state.collective : 50, 0, 100);
  const throttle = clamp(typeof state.throttle === 'number' ? state.throttle : 100, 0, 100);
  const yaw = clamp(state.yaw || 0, -1, 1);
  const rotorRpm = typeof aircraft.rotorRpm === 'number' ? aircraft.rotorRpm : 100;
  const heading = normalizeHeadingValue(aircraft.heading || 0);
  const altitude = typeof aircraft.altitude === 'number' ? aircraft.altitude : 2;
  const airspeed = typeof aircraft.airspeed === 'number' ? aircraft.airspeed : 0;
  const verticalSpeed = typeof aircraft.verticalSpeed === 'number' ? aircraft.verticalSpeed : 0;

  controls.cyclic.rotation.x = cyclicY * 0.45;
  controls.cyclic.rotation.z = -cyclicX * 0.45;
  controls.cyclicGrab.position.x = 0.25 + cyclicX * 0.065;
  controls.cyclicGrab.position.y = 0.15 - cyclicY * 0.06;
  controls.collective.rotation.z = -0.35 + (collective / 100) * 0.7;
  controls.collectiveGrab.position.y = -0.11 + (collective / 100) * 0.18;
  controls.throttle.rotation.x = (throttle / 100) * Math.PI * 2;
  controls.throttle.material.color.set(state.governorOn ? 0x4fb878 : 0xffc35a);
  updatePedalVisual(controls.leftPedal, yaw < 0);
  updatePedalVisual(controls.rightPedal, yaw > 0);
  controls.rpmNeedle.rotation.z = THREE.MathUtils.degToRad(clamp((rotorRpm - 90) * 8, -70, 70));
  controls.attitudeNeedle.rotation.z = THREE.MathUtils.degToRad(clamp(aircraft.roll || 0, -45, 45));
  controls.headingNeedle.rotation.z = THREE.MathUtils.degToRad(heading);
  updateXrGaugeStrip(controls.gaugeStrip, {
    pitch: `${Math.round(aircraft.pitch || 0)} deg`,
    roll: `${Math.round(aircraft.roll || 0)} deg`,
    heading: `${String(Math.round(heading)).padStart(3, '0')}`,
    altitude: `${Math.round(altitude)} m`,
    airspeed: `${Math.round(airspeed)} kt`,
    vsi: `${verticalSpeed.toFixed(1)}`,
    rpm: `${Math.round(rotorRpm)}%`,
  }, {
    pitch: normalizedBar(aircraft.pitch || 0, -20, 20),
    roll: normalizedBar(aircraft.roll || 0, -25, 25),
    heading: heading / 360,
    altitude: clamp(altitude / 20, 0, 1),
    airspeed: clamp(airspeed / 45, 0, 1),
    vsi: normalizedBar(verticalSpeed, -4, 4),
    rpm: clamp((rotorRpm - 80) / 30, 0, 1),
  });
  controls.hoverMarker.visible = state.activeMissionId === 'mission-4' || state.activeMissionId === 'mission-5';
  controls.worldWindow.rotation.x = THREE.MathUtils.degToRad(clamp((aircraft.pitch || 0) * -0.18, -4, 4));
  controls.worldWindow.rotation.z = THREE.MathUtils.degToRad(clamp((aircraft.roll || 0) * -0.12, -3, 3));
  updateWorldWindowScene(controls.worldWindow, aircraft, state);
  syncCockpitAnchorState(controls.cockpitAnchor);

  updateHandModel(controls.leftHandModel, input.left, 'left');
  updateHandModel(controls.rightHandModel, input.right, 'right');
  updateMissionPanel(controls.missionPanel);
  processMissionPanelSelection(controls.missionPanel, input);
  const cyclicGrabbed = input.right && input.right.grabbedControl === 'cyclic';
  const collectiveGrabbed = input.left && input.left.grabbedControl === 'collective';
  updateGrabAffordance(controls.cyclicGrab, cyclicGrabbed, input.right && input.right.connected);
  updateGrabAffordance(controls.collectiveGrab, collectiveGrabbed, input.left && input.left.connected);

  sceneState.controls = {
    cyclicX,
    cyclicY,
    collective,
    yaw,
    throttle,
    governorOn: state.governorOn !== false,
    rotorRpm,
  };
  sceneState.gauges = {
    pitch: Math.round(aircraft.pitch || 0),
    roll: Math.round(aircraft.roll || 0),
    heading: Math.round(heading),
    altitude: Math.round(altitude),
    airspeed: Math.round(airspeed),
    vsi: Number(verticalSpeed.toFixed(1)),
    rpm: Math.round(rotorRpm),
  };
  sceneState.mode = 'mixed-reality';
  sceneState.worldWindowVisible = controls.worldWindow.visible;
  sceneState.worldWindow = {
    dynamic: !!controls.worldWindow.userData.dynamic,
    renderTarget: !!controls.worldWindow.userData.renderTargetActive,
    renderFrame: controls.worldWindow.userData.renderFrame || 0,
    horizonOffset: Number((controls.worldWindow.userData.horizonOffset || 0).toFixed(3)),
    sceneScroll: Number((controls.worldWindow.userData.sceneScroll || 0).toFixed(3)),
    groundShift: controls.worldWindow.userData.groundShift || [0, 0],
    rollDegrees: Number((controls.worldWindow.userData.rollDegrees || 0).toFixed(1)),
    cameraPosition: controls.worldWindow.userData.cameraPosition || [0, 2, 0],
    cameraRotation: controls.worldWindow.userData.cameraRotation || [0, 0, 0],
  };
  sceneState.layout = {
    gaugeStrip: vectorToRoundedArray(controls.gaugeStrip.position),
    worldWindow: vectorToRoundedArray(controls.worldWindow.position),
    cyclicGrab: vectorToRoundedArray(controls.cyclicGrab.position),
    collectiveGrab: vectorToRoundedArray(controls.collectiveGrab.position),
    leftPedal: vectorToRoundedArray(controls.leftPedal.position),
    rightPedal: vectorToRoundedArray(controls.rightPedal.position),
  };
  sceneState.grabState = {
    cyclic: cyclicGrabbed ? 'grabbed' : input.right && input.right.connected ? 'ready' : 'idle',
    collective: collectiveGrabbed ? 'grabbed' : input.left && input.left.connected ? 'ready' : 'idle',
  };
  sceneState.pedalState = controls.pedalInteraction || { yaw: state.yaw || 0, activePedal: '', source: '' };
  sceneState.inputModels = {
    left: modelState(input.left, 'collective'),
    right: modelState(input.right, 'cyclic'),
  };
  const ui = window.xrTrainingUi || {};
  sceneState.missionPanel = {
    title: ui.title || '',
    step: ui.stepCount ? `Step ${ui.stepIndex + 1}/${ui.stepCount}` : '',
    prompt: ui.prompt || '',
    anchor: controls.missionPanel.userData.anchor || 'dashboard',
    position: controls.missionPanel.position.toArray(),
    targetCount: controls.missionPanel.userData.targets.length,
    lastAction: controls.missionPanel.userData.lastAction || '',
  };
  sceneState.headsetUi = sceneState.missionPanel;
}

function guardMissionPanelControls(group, state, input) {
  if (!group || !state) {
    return;
  }
  const hands = [input.left, input.right].filter((hand) => hand && hand.connected);
  const panelHand = hands.find((hand) => nearestMissionPanelTarget(displayHandPosition(hand), group.userData.targets));
  if (!panelHand) {
    group.userData.controlSnapshot = null;
    return;
  }
  if (performance.now() < (group.userData.forceNeutralControlsUntil || 0)) {
    restoreMissionPanelControlSnapshot(group, state, { cyclicX: 0, cyclicY: 0, collective: 50, yaw: 0 });
    return;
  }
  if (!panelHand.selecting) {
    group.userData.controlSnapshot = {
      cyclicX: clamp(state.cyclicX || 0, -1, 1),
      cyclicY: clamp(state.cyclicY || 0, -1, 1),
      collective: clamp(typeof state.collective === 'number' ? state.collective : 50, 0, 100),
      yaw: clamp(state.yaw || 0, -1, 1),
    };
    return;
  }
  const snapshot = group.userData.controlSnapshot || { cyclicX: 0, cyclicY: 0, collective: 50, yaw: 0 };
  restoreMissionPanelControlSnapshot(group, state, snapshot);
}

function restoreMissionPanelControlSnapshot(group, state, snapshot) {
  group.userData.controlSnapshot = snapshot;
  state.cyclicX = snapshot.cyclicX;
  state.cyclicY = snapshot.cyclicY;
  state.collective = snapshot.collective;
  state.yaw = snapshot.yaw;
}

function updateMissionPanel(group) {
  const ui = window.xrTrainingUi || {};
  updateTextSprite(group.userData.title, ui.title || 'Mission');
  updateTextSprite(group.userData.step, ui.stepCount ? `Step ${ui.stepIndex + 1}/${ui.stepCount}` : 'Step');
  const prompt = ui.correction ? `Correction: ${ui.correction}` : ui.prompt || '';
  updateTextSprite(group.userData.prompt, prompt);
  const missions = ui.missions || [];
  group.userData.buttons.forEach((button) => {
    const panel = button.userData.panel;
    if (panel.userData.action !== 'mission') {
      return;
    }
    const mission = missions.find((item) => item.id === panel.userData.missionId);
    const label = panel.userData.missionId.replace('mission-', '').padStart(2, '0');
    updateTextSprite(button.userData.labelSprite, label);
    panel.material.color.set(!mission || !mission.unlocked ? panel.userData.lockedColor : mission.active ? panel.userData.activeColor : panel.userData.baseColor);
    panel.material.opacity = !mission || !mission.unlocked ? 0.48 : 0.92;
    panel.userData.locked = !mission || !mission.unlocked;
  });
}

function processMissionPanelSelection(group, input) {
  const hands = [input.right, input.left].filter(Boolean);
  hands.forEach((hand) => {
    if (!hand.connected || !hand.primaryJustPressed) {
      return;
    }
    const origin = displayHandPosition(hand);
    const quaternion = new THREE.Quaternion(
      hand.orientation && typeof hand.orientation.x === 'number' ? hand.orientation.x : 0,
      hand.orientation && typeof hand.orientation.y === 'number' ? hand.orientation.y : 0,
      hand.orientation && typeof hand.orientation.z === 'number' ? hand.orientation.z : 0,
      hand.orientation && typeof hand.orientation.w === 'number' ? hand.orientation.w : 1
    );
    const direction = new THREE.Vector3(0, 0, -1).applyQuaternion(quaternion).normalize();
    xrUiRaycaster.set(origin, direction);
    const hits = xrUiRaycaster.intersectObjects(group.userData.targets, false);
    const rayHit = hits.find((item) => !item.object.userData.locked);
    const proximityHit = nearestMissionPanelTarget(origin, group.userData.targets);
    const target = rayHit ? rayHit.object : proximityHit;
    if (!target || target.userData.locked) {
      return;
    }
    hand.grabbedControl = 'mission-panel';
    runMissionPanelAction(group, target.userData);
  });
}

function nearestMissionPanelTarget(origin, targets) {
  const targetPosition = new THREE.Vector3();
  let nearest = null;
  let nearestScore = Infinity;
  targets.forEach((target) => {
    if (target.userData.locked) {
      return;
    }
    target.getWorldPosition(targetPosition);
    const lateral = Math.abs(origin.x - targetPosition.x);
    const vertical = Math.abs(origin.y - targetPosition.y);
    const depth = Math.abs(origin.z - targetPosition.z);
    if (lateral > 0.09 || vertical > 0.07 || depth > 0.16) {
      return;
    }
    const score = lateral + vertical + depth * 0.5;
    if (score < nearestScore) {
      nearest = target;
      nearestScore = score;
    }
  });
  return nearest;
}

function processPedalInteraction(controls, state, input) {
  if (!controls || !controls.pedalTargets || !state) {
    return;
  }
  const hands = [input.left, input.right].filter((hand) => hand && hand.connected && hand.selecting);
  let activeTarget = null;
  let activeSource = '';
  for (const hand of hands) {
    activeTarget = findPedalTargetForHand(hand, controls.pedalTargets);
    if (activeTarget) {
      activeSource = hand.handedness || '';
      break;
    }
  }

  const previous = controls.pedalInteraction || { yaw: 0, activePedal: '', source: '' };
  if (activeTarget) {
    const nextYaw = activeTarget.userData.yaw;
    const lastControls = controls.lastFlightControls || previous.lastFlightControls || {
      cyclicX: state.cyclicX || 0,
      cyclicY: state.cyclicY || 0,
      collective: typeof state.collective === 'number' ? state.collective : 50,
    };
    state.cyclicX = lastControls.cyclicX;
    state.cyclicY = lastControls.cyclicY;
    state.collective = lastControls.collective;
    const activeHand = hands.find((hand) => hand.handedness === activeSource);
    if (activeHand) {
      activeHand.grabbedControl = `${activeTarget.userData.pedalSide}-pedal`;
    }
    controls.pedalInteraction = {
      yaw: nextYaw,
      activePedal: activeTarget.userData.pedalSide,
      source: activeSource,
      lastFlightControls: lastControls,
    };
    if (state.yaw !== nextYaw) {
      state.yaw = nextYaw;
      dispatchXrControlStateUpdated();
    }
    return;
  }

  if (!hands.length) {
    controls.lastFlightControls = {
      cyclicX: state.cyclicX || 0,
      cyclicY: state.cyclicY || 0,
      collective: typeof state.collective === 'number' ? state.collective : 50,
    };
  }
  controls.pedalInteraction = {
    yaw: 0,
    activePedal: '',
    source: '',
    lastFlightControls: controls.lastFlightControls,
  };
  if (previous.yaw && state.yaw === previous.yaw) {
    state.yaw = 0;
    dispatchXrControlStateUpdated();
  }
}

function findPedalTargetForHand(hand, targets) {
  const origin = displayHandPosition(hand);
  const proximityHit = nearestPedalTarget(origin, targets);
  if (proximityHit) {
    return proximityHit;
  }

  const quaternion = new THREE.Quaternion(
    hand.orientation && typeof hand.orientation.x === 'number' ? hand.orientation.x : 0,
    hand.orientation && typeof hand.orientation.y === 'number' ? hand.orientation.y : 0,
    hand.orientation && typeof hand.orientation.z === 'number' ? hand.orientation.z : 0,
    hand.orientation && typeof hand.orientation.w === 'number' ? hand.orientation.w : 1
  );
  const direction = new THREE.Vector3(0, 0, -1).applyQuaternion(quaternion).normalize();
  xrUiRaycaster.set(origin, direction);
  const hits = xrUiRaycaster.intersectObjects(targets, false);
  return hits.length ? hits[0].object : null;
}

function nearestPedalTarget(origin, targets) {
  const targetPosition = new THREE.Vector3();
  let nearest = null;
  let nearestScore = Infinity;
  targets.forEach((target) => {
    target.getWorldPosition(targetPosition);
    const lateral = Math.abs(origin.x - targetPosition.x);
    const vertical = Math.abs(origin.y - targetPosition.y);
    const depth = Math.abs(origin.z - targetPosition.z);
    if (lateral > 0.18 || vertical > 0.16 || depth > 0.2) {
      return;
    }
    const score = lateral + vertical * 0.65 + depth;
    if (score < nearestScore) {
      nearest = target;
      nearestScore = score;
    }
  });
  return nearest;
}

function updatePedalVisual(group, active) {
  if (!group) {
    return;
  }
  const pedal = group.userData.pedal;
  const pad = group.userData.pad;
  group.position.z = active ? -0.055 : 0;
  if (pedal && pedal.material) {
    pedal.material.color.set(active ? pedal.userData.activeColor : pedal.userData.baseColor);
  }
  if (pad && pad.material) {
    pad.material.opacity = active ? pad.userData.activeOpacity : pad.userData.baseOpacity;
  }
}

function dispatchXrControlStateUpdated() {
  window.dispatchEvent(new CustomEvent('xr-control-state-updated', { detail: window.controlState }));
}

function runMissionPanelAction(group, action) {
  const ui = window.xrTrainingUi || {};
  if (action.action === 'mission' && typeof ui.selectMission === 'function') {
    ui.selectMission(action.missionId);
    group.userData.lastAction = action.missionId;
    group.userData.controlSnapshot = null;
    group.userData.forceNeutralControlsUntil = performance.now() + 900;
  }
  if (action.action === 'restart' && typeof ui.restart === 'function') {
    ui.restart();
    group.userData.lastAction = 'restart';
    group.userData.controlSnapshot = null;
    group.userData.forceNeutralControlsUntil = performance.now() + 900;
  }
  if (action.action === 'next' && typeof ui.nextStep === 'function') {
    ui.nextStep();
    group.userData.lastAction = 'next';
    group.userData.controlSnapshot = null;
    group.userData.forceNeutralControlsUntil = performance.now() + 900;
  }
}

function modelState(hand, role) {
  return {
    visible: !!(hand && hand.connected),
    selecting: !!(hand && hand.selecting),
    role,
    grabbedControl: hand && hand.grabbedControl ? hand.grabbedControl : '',
  };
}

function displayHandPosition(hand) {
  const position = hand && hand.position ? hand.position : { x: 0, y: 0, z: 0 };
  const y = Number(position.y || 0);
  if (y < 0.45) {
    return new THREE.Vector3(
      Number(position.x || 0),
      1.18 + y,
      -0.92 + Number(position.z || 0)
    );
  }
  return new THREE.Vector3(Number(position.x || 0), y, Number(position.z || 0));
}

function updateHandModel(model, hand, handedness) {
  if (!model || !hand || !hand.connected) {
    if (model) {
      model.visible = false;
    }
    return;
  }
  model.visible = true;
  model.position.copy(displayHandPosition(hand));
  model.quaternion.set(
    hand.orientation && typeof hand.orientation.x === 'number' ? hand.orientation.x : 0,
    hand.orientation && typeof hand.orientation.y === 'number' ? hand.orientation.y : 0,
    hand.orientation && typeof hand.orientation.z === 'number' ? hand.orientation.z : 0,
    hand.orientation && typeof hand.orientation.w === 'number' ? hand.orientation.w : 1
  );
  const selected = !!hand.selecting;
  const color = handedness === 'right' ? 0x6ee7ff : 0xffd36e;
  model.userData.grip.material.color.set(selected ? 0xffffff : color);
  model.userData.ray.material.opacity = selected ? 1 : 0.48;
  model.userData.fingertip.scale.setScalar(selected ? 1.55 : 1);
  model.scale.lerp(new THREE.Vector3(selected ? 1.18 : 1, selected ? 1.18 : 1, selected ? 1.18 : 1), 0.35);
}

function normalizeHeadingValue(value) {
  return ((value % 360) + 360) % 360;
}

function normalizedBar(value, min, max) {
  return clamp((value - min) / (max - min), 0, 1);
}

function vectorToRoundedArray(vector) {
  return vector.toArray().map((value) => Number(value.toFixed(3)));
}

function updateXrGaugeStrip(strip, values, bars) {
  if (!strip || !strip.userData.gauges) {
    return;
  }
  Object.entries(strip.userData.gauges).forEach(([key, gauge]) => {
    updateTextSprite(gauge.userData.valueSprite, values[key]);
    const fill = clamp(bars[key], 0, 1);
    gauge.userData.barFill.scale.x = Math.max(fill, 0.02);
    gauge.userData.barFill.position.x = -0.065 + fill * 0.065;
  });
}

function updateWorldWindowScene(windowGroup, aircraft, state = {}) {
  if (!windowGroup || !windowGroup.userData.dynamic) {
    return;
  }
  const pitch = aircraft.pitch || 0;
  const roll = aircraft.roll || 0;
  const heading = normalizeHeadingValue(aircraft.heading || 0);
  const worldCamera = windowGroup.userData.worldCamera;
  if (!worldCamera) {
    return;
  }
  worldCamera.rotation.x = THREE.MathUtils.degToRad(pitch);
  worldCamera.rotation.z = -THREE.MathUtils.degToRad(roll);
  worldCamera.rotation.y = THREE.MathUtils.degToRad(heading);
  worldCamera.position.set(aircraft.x || 0, Math.max(aircraft.altitude || 2, 1.2), aircraft.z || 0);

  const windX = typeof state.windX === 'number' ? state.windX : 0;
  const windZ = typeof state.windZ === 'number' ? state.windZ : 0;
  const windMagnitude = Math.sqrt(windX * windX + windZ * windZ);
  const windsockPivot = windowGroup.userData.windsockPivot;
  const windsock = windowGroup.userData.windsock;
  if (windsockPivot && windsock) {
    if (windMagnitude > 0.001) {
      windsockPivot.rotation.y = Math.atan2(windX, windZ);
      windsockPivot.scale.set(1, 1, clamp(0.5 + windMagnitude * 1.6, 0.5, 2.5));
      windsock.material.opacity = 1;
      windsock.material.transparent = false;
    } else {
      windsockPivot.scale.set(0.5, 0.5, 0.5);
      windsock.material.opacity = 0.4;
      windsock.material.transparent = true;
    }
  }

  const hoverMarker = windowGroup.userData.hoverMarker;
  if (hoverMarker) {
    hoverMarker.visible = state.activeMissionId === 'mission-4' || state.activeMissionId === 'mission-5';
  }

  windowGroup.userData.horizonOffset = Number((aircraft.altitude || 0).toFixed(3));
  windowGroup.userData.sceneScroll = Number((aircraft.z || 0).toFixed(3));
  windowGroup.userData.groundShift = [Number((aircraft.x || 0).toFixed(3)), Number((aircraft.z || 0).toFixed(3))];
  windowGroup.userData.rollDegrees = -roll;
  windowGroup.userData.cameraPosition = vectorToRoundedArray(worldCamera.position);
  windowGroup.userData.cameraRotation = [pitch, heading, -roll].map((value) => Number(value.toFixed(2)));
}

function renderWorldWindow(renderer, windowGroup) {
  const renderTarget = windowGroup && windowGroup.userData.renderTarget;
  const worldScene = windowGroup && windowGroup.userData.worldScene;
  const worldCamera = windowGroup && windowGroup.userData.worldCamera;
  if (!renderTarget || !worldScene || !worldCamera) {
    return;
  }
  const previousXrEnabled = renderer.xr.enabled;
  const previousRenderTarget = renderer.getRenderTarget();
  const previousClearColor = new THREE.Color();
  renderer.getClearColor(previousClearColor);
  const previousClearAlpha = renderer.getClearAlpha();
  renderer.xr.enabled = false;
  renderer.setClearColor(0x8ed8f3, 1);
  renderer.setRenderTarget(renderTarget);
  renderer.clear(true, true, true);
  renderer.render(worldScene, worldCamera);
  renderer.setRenderTarget(previousRenderTarget);
  renderer.setClearColor(previousClearColor, previousClearAlpha);
  renderer.xr.enabled = previousXrEnabled;
  windowGroup.userData.renderFrame = (windowGroup.userData.renderFrame || 0) + 1;
}

function updateGrabAffordance(group, grabbed, connected) {
  const targetScale = grabbed ? 1.4 : connected ? 1.1 : 0.9;
  group.scale.lerp(new THREE.Vector3(targetScale, targetScale, targetScale), 0.35);
  group.userData.ring.material.opacity = grabbed ? 1 : connected ? 0.75 : 0.35;
  group.userData.dot.visible = grabbed || connected;
}

export async function startXrScene(session) {
  if (!session) {
    throw new Error('startXrScene requires an XRSession');
  }

  const existing = document.getElementById('xr-scene-canvas');
  if (existing) {
    existing.remove();
  }

  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  renderer.xr.enabled = true;
  renderer.setPixelRatio(window.devicePixelRatio || 1);
  renderer.setSize(window.innerWidth || 900, window.innerHeight || 700);
  renderer.domElement.id = 'xr-scene-canvas';
  renderer.domElement.style.position = 'fixed';
  renderer.domElement.style.inset = '0';
  renderer.domElement.style.pointerEvents = 'none';
  renderer.domElement.style.zIndex = '9999';
  document.body.appendChild(renderer.domElement);

  const camera = new THREE.PerspectiveCamera(70, (window.innerWidth || 900) / (window.innerHeight || 700), 0.01, 20);
  camera.position.set(0, 1.6, 0);

  const { scene, controls } = buildCockpitScene();
  await renderer.xr.setSession(session);
  let referenceSpace;
  try {
    referenceSpace = await session.requestReferenceSpace('local-floor');
    cockpitAnchorState.referenceSpace = 'local-floor';
  } catch {
    referenceSpace = await session.requestReferenceSpace('local');
    cockpitAnchorState.referenceSpace = 'local';
  }
  const detachInputAdapter = attachXrInputAdapter(session);

  window.recenterXrCockpit = requestCockpitRecenter;
  window.setXrCockpitAnchorPreset = setCockpitAnchorPreset;
  window.xrCockpitAnchorPresets = cockpitAnchorPresets;

  function resize() {
    const width = window.innerWidth || 900;
    const height = window.innerHeight || 700;
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    renderer.setSize(width, height);
  }

  window.addEventListener('resize', resize);
  sceneState.active = true;
  sceneState.error = '';
  sceneState.frameCount = 0;
  let previousPhysicsTime = performance.now();

  renderer.setAnimationLoop((time, frame) => {
    const state = window.controlState || {};
    const now = typeof time === 'number' ? time : performance.now();
    const deltaSeconds = Math.min(Math.max((now - previousPhysicsTime) / 1000, 0), 0.05);
    previousPhysicsTime = now;
    if (cockpitAnchorState.pendingRecenter) {
      recenterCockpitAnchor(controls.cockpitAnchor, renderer.xr.getCamera(camera), time);
    }
    updateXrInputAdapter({ frame, referenceSpace, session, state });
    integrateFlightState(state, deltaSeconds);
    updateCockpitVisuals(controls, state);
    renderWorldWindow(renderer, controls.worldWindow);
    sceneState.frameCount += 1;
    sceneState.lastRenderAt = time;
    sceneState.inputSourceCount = frame && frame.session ? frame.session.inputSources.length : session.inputSources.length;
    renderer.render(scene, camera);
  });

  function cleanup() {
    renderer.setAnimationLoop(null);
    detachInputAdapter();
    window.removeEventListener('resize', resize);
    if (controls.worldWindow.userData.renderTarget) {
      controls.worldWindow.userData.renderTarget.dispose();
    }
    renderer.dispose();
    renderer.domElement.remove();
    sceneState.active = false;
    delete window.recenterXrCockpit;
    delete window.setXrCockpitAnchorPreset;
    delete window.xrCockpitAnchorPresets;
  }

  session.addEventListener('end', cleanup, { once: true });
  window.xrSceneCleanup = cleanup;
  return sceneState;
}
