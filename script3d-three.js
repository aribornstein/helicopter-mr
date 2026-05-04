// script3d-three.js
//
// This script adds a 3D outside‑view window to the helicopter
// familiarisation trainer.  It supports two rendering modes:
//
// 1. When WebGL is available, it uses Three.js to render a simple
//    terrain with a grid and random buildings.  The camera orientation
//    and altitude are controlled by the cyclic, collective and yaw
//    state values exposed on window.controlState.
//
// 2. When WebGL is not available (as is the case in this testing
//    environment), it falls back to a CSS‑only horizon display.  The
//    horizon element is rotated and translated using CSS transforms
//    to provide visual feedback.  This ensures the trainer remains
//    functional even without GPU acceleration.

import * as THREE from 'three';
import { clamp } from './src/trainingCore.js';
import { integrateFlightState } from './src/flightPhysics.js';

(function() {
  /**
   * Check whether WebGL is supported in the current environment.  We
   * attempt to obtain a WebGL context from a temporary canvas.  If
   * successful, we assume Three.js can use its WebGLRenderer.
   *
   * @returns {boolean} true if WebGL is available, false otherwise.
   */
  function supportsWebGL() {
    try {
      const canvas = document.createElement('canvas');
      return !!(
        canvas.getContext('webgl') ||
        canvas.getContext('experimental-webgl')
      );
    } catch (e) {
      return false;
    }
  }

  /**
   * Fallback renderer for environments lacking WebGL support.  This
   * creates a horizon element with a sky/ground gradient that is
   * rotated and translated via CSS transforms based on the current
   * control state.  Yaw is simulated by shifting the background
   * horizontally.  Collective input moves the horizon up and down.
   *
   * @param {HTMLElement} container The container element into which
   *   the horizon will be placed.
   */
  function initFallback3D(container) {
    // Remove any existing content
    while (container.firstChild) {
      container.removeChild(container.firstChild);
    }
    // Create wrapper to provide perspective and hide overflow
    const wrapper = document.createElement('div');
    wrapper.style.position = 'absolute';
    wrapper.style.top = '0';
    wrapper.style.left = '0';
    wrapper.style.width = '100%';
    wrapper.style.height = '100%';
    wrapper.style.perspective = '800px';
    wrapper.style.overflow = 'hidden';
    container.appendChild(wrapper);
    // Create the horizon element.  It is twice as tall as its
    // container so it can slide up and down as the collective
    // changes.  The gradient splits the element into sky and ground.
    const horizon = document.createElement('div');
    horizon.style.position = 'absolute';
    horizon.style.top = '0';
    horizon.style.left = '0';
    horizon.style.width = '100%';
    horizon.style.height = '200%';
    horizon.style.background =
      'linear-gradient(to bottom, #87ceeb 0%, #87ceeb 50%, #2b5d1b 50%, #2b5d1b 100%)';
    horizon.style.transformStyle = 'preserve-3d';
    wrapper.appendChild(horizon);
    let frameId = 0;
    let previousTime = performance.now();
    // Animation loop: update CSS transforms on every frame
    function animateFallback() {
      frameId = requestAnimationFrame(animateFallback);
      const now = performance.now();
      const state = window.controlState || {};
      const aircraft = window.xrSceneState && window.xrSceneState.active
        ? state.aircraft
        : integrateFlightState(state, (now - previousTime) / 1000);
      previousTime = now;
      // Maximum degrees for pitch, roll and yaw
      const maxYaw = 360;
      const pitchDeg = aircraft.pitch;
      const rollDeg = aircraft.roll;
      const yawDeg = aircraft.heading;
      const translateY = clamp((aircraft.altitude - 2) * 1.6, -45, 45);
      // Build transform: translate, then rotate X (pitch) and Z (roll)
      horizon.style.transform =
        'translate3d(0,' + translateY + '%, 0) ' +
        'rotateX(' + pitchDeg + 'deg) ' +
        'rotateZ(' + rollDeg + 'deg)';
      // Shift background horizontally to simulate yaw
      const yawShift = yawDeg / maxYaw * 50; // ±50% shift
      horizon.style.backgroundPosition = yawShift + '% 0';
    }
    animateFallback();
    return function cleanupFallback() {
      cancelAnimationFrame(frameId);
    };
  }

  /**
   * Create a full Three.js scene in environments where WebGL is
   * supported.  The scene contains terrain and buildings to give a
   * convincing sense of motion.  The camera is controlled by the
   * trainer's control state (cyclic, collective and yaw).
   *
   * @param {HTMLElement} container The element into which the WebGL
   *   canvas will be inserted.
   */
  function initWebGL3D(container) {
    // Remove any existing children
    while (container.firstChild) {
      container.removeChild(container.firstChild);
    }
    container.style.backgroundColor = '#000';
    // Create scene and sky background
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x87ceeb);
    // Lighting
    const ambientLight = new THREE.AmbientLight(0xffffff, 0.6);
    scene.add(ambientLight);
    const directionalLight = new THREE.DirectionalLight(0xffffff, 0.8);
    directionalLight.position.set(5, 10, 7.5);
    scene.add(directionalLight);
    // Terrain: huge plane representing ground
    const groundGeo = new THREE.PlaneGeometry(2000, 2000);
    const groundMat = new THREE.MeshLambertMaterial({ color: 0x2b5d1b });
    const ground = new THREE.Mesh(groundGeo, groundMat);
    ground.rotation.x = -Math.PI / 2;
    scene.add(ground);
    // Grid helper for scale cues
    const gridHelper = new THREE.GridHelper(2000, 50, 0x444444, 0x444444);
    gridHelper.position.y = 0.01;
    scene.add(gridHelper);
    // Buildings and trees provide motion cues for low-speed hover work.
    const buildingCount = 34;
    for (let i = 0; i < buildingCount; i++) {
      const width = Math.random() * 20 + 10;
      const height = Math.random() * 50 + 10;
      const depth = Math.random() * 20 + 10;
      const geometry = new THREE.BoxGeometry(width, height, depth);
      const color = new THREE.Color().setHSL(Math.random(), 0.3, 0.4);
      const material = new THREE.MeshLambertMaterial({ color: color });
      const building = new THREE.Mesh(geometry, material);
      building.position.x = (Math.random() - 0.5) * 1000;
      building.position.z = (Math.random() - 0.5) * 1000;
      building.position.y = height / 2;
      scene.add(building);
    }
    const padGeometry = new THREE.CircleGeometry(28, 48);
    const padMaterial = new THREE.MeshLambertMaterial({ color: 0x555a5f });
    const helipad = new THREE.Mesh(padGeometry, padMaterial);
    helipad.rotation.x = -Math.PI / 2;
    helipad.position.set(0, 0.03, 0);
    scene.add(helipad);
    const padRing = new THREE.RingGeometry(18, 20, 48);
    const padRingMaterial = new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.DoubleSide });
    const ring = new THREE.Mesh(padRing, padRingMaterial);
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(0, 0.04, 0);
    scene.add(ring);

    // Hover reference marker: a floating ring at hover-target altitude near the pad.
    const hoverMarkerGroup = new THREE.Group();
    const hoverRingGeo = new THREE.RingGeometry(2.2, 2.6, 36);
    const hoverRingMat = new THREE.MeshBasicMaterial({ color: 0x44ddff, side: THREE.DoubleSide, transparent: true, opacity: 0.75 });
    const hoverRing = new THREE.Mesh(hoverRingGeo, hoverRingMat);
    hoverRing.rotation.x = -Math.PI / 2;
    hoverMarkerGroup.add(hoverRing);
    const hoverPostGeo = new THREE.CylinderGeometry(0.05, 0.05, 5, 8);
    const hoverPostMat = new THREE.MeshBasicMaterial({ color: 0x44ddff, transparent: true, opacity: 0.5 });
    const hoverPost = new THREE.Mesh(hoverPostGeo, hoverPostMat);
    hoverPost.position.y = 2.5;
    hoverMarkerGroup.add(hoverPost);
    hoverMarkerGroup.position.set(0, 5, 0);
    scene.add(hoverMarkerGroup);

    // Windsock: pole + cone whose orientation/length tracks state.windX/windZ.
    const windsockGroup = new THREE.Group();
    windsockGroup.position.set(35, 0, -10);
    const windPoleGeo = new THREE.CylinderGeometry(0.15, 0.15, 8, 8);
    const windPoleMat = new THREE.MeshLambertMaterial({ color: 0x8a8a8a });
    const windPole = new THREE.Mesh(windPoleGeo, windPoleMat);
    windPole.position.y = 4;
    windsockGroup.add(windPole);
    const sockPivot = new THREE.Group();
    sockPivot.position.y = 8;
    const sockGeo = new THREE.ConeGeometry(0.6, 3, 12, 1, true);
    const sockMat = new THREE.MeshBasicMaterial({ color: 0xff7733, side: THREE.DoubleSide });
    const sock = new THREE.Mesh(sockGeo, sockMat);
    // Cone defaults pointing +Y; rotate so it lays horizontal pointing along -Z.
    sock.rotation.x = Math.PI / 2;
    sock.position.z = -1.5;
    sockPivot.add(sock);
    windsockGroup.add(sockPivot);
    scene.add(windsockGroup);

    // Camera
    const rect = container.getBoundingClientRect();
    const initWidth = rect.width || 600;
    const initHeight = rect.height || 400;
    const camera = new THREE.PerspectiveCamera(60, initWidth / initHeight, 0.1, 5000);
    camera.position.set(0, 2, 10);
    camera.rotation.order = 'YXZ';
    // Renderer
    const renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setPixelRatio(window.devicePixelRatio);
    renderer.setSize(initWidth, initHeight);
    container.appendChild(renderer.domElement);
    // Resize handler
    function onWindowResize() {
      const rect = container.getBoundingClientRect();
      const w = rect.width || 1;
      const h = rect.height || 1;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    }
    window.addEventListener('resize', onWindowResize);
    // Ensure correct size after initial layout
    setTimeout(onWindowResize, 0);
    let frameId = 0;
    let previousTime = performance.now();
    // Animation loop
    function animate() {
      frameId = requestAnimationFrame(animate);
      const now = performance.now();
      const state = window.controlState || {};
      const aircraft = window.xrSceneState && window.xrSceneState.active
        ? state.aircraft
        : integrateFlightState(state, (now - previousTime) / 1000);
      previousTime = now;

      // Update windsock based on current wind.
      const windX = typeof state.windX === 'number' ? state.windX : 0;
      const windZ = typeof state.windZ === 'number' ? state.windZ : 0;
      const windMag = Math.sqrt(windX * windX + windZ * windZ);
      if (windMag > 0.001) {
        sockPivot.rotation.y = Math.atan2(windX, windZ);
        sockPivot.scale.set(1, 1, clamp(0.5 + windMag * 1.6, 0.5, 2.5));
        sock.material.opacity = 1;
      } else {
        sockPivot.scale.set(0.5, 0.5, 0.5);
        sock.material.opacity = 0.4;
        sock.material.transparent = true;
      }

      // Show hover marker only for hover/rehearsal missions.
      const showMarker = state.activeMissionId === 'mission-4' || state.activeMissionId === 'mission-5';
      hoverMarkerGroup.visible = showMarker;

      camera.rotation.x = THREE.MathUtils.degToRad(aircraft.pitch);
      camera.rotation.z = -THREE.MathUtils.degToRad(aircraft.roll);
      camera.rotation.y = THREE.MathUtils.degToRad(aircraft.heading);
      camera.position.set(aircraft.x, aircraft.altitude, aircraft.z);
      renderer.render(scene, camera);
    }
    animate();
    return function cleanupWebGL() {
      cancelAnimationFrame(frameId);
      window.removeEventListener('resize', onWindowResize);
      renderer.dispose();
    };
  }

  /**
   * Public function to initialise the 3D view.  It chooses between
   * WebGL and CSS fallback based on runtime support.  This function
   * should be called once when the training area becomes visible.
   *
   * @param {string} containerId The ID of the front‑window element.
   */
  window.init3D = function init3D(containerId) {
    const container = document.getElementById(containerId);
    if (!container) {
      console.error('init3D: container not found:', containerId);
      return;
    }
    if (typeof container.__helicopterCleanup === 'function') {
      container.__helicopterCleanup();
      container.__helicopterCleanup = null;
    }
    if (supportsWebGL()) {
      container.__helicopterCleanup = initWebGL3D(container);
    } else {
      container.__helicopterCleanup = initFallback3D(container);
    }
  };
})();