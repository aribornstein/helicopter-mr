# Mixed Reality Helicopter Familiarization Trainer

## Project purpose

This project is a Quest 3 WebXR mixed-reality helicopter familiarization trainer for complete beginners before their first real helicopter lesson.

The goal is **not** to certify the user or teach them to fly independently. The goal is to make the first real helicopter lesson feel less alien by helping the user become familiar with:

- the cockpit layout
- cyclic, collective, and pedal control concepts
- throttle, governor, and rotor RPM awareness
- basic instrument and attitude cues
- instructor prompt rhythm
- first-lesson flow
- progressive realism and safety expectations

The training experience should start forgiving and simplified, then gradually become more realistic and disciplined.

---

## Product definition

The app is a browser-based helicopter familiarization trainer that begins as a static desktop/browser prototype and later evolves into a Quest 3 mixed-reality WebXR application.

The core product direction is:

> A Quest 3 WebXR mixed-reality helicopter familiarization trainer for complete beginners before their first real helicopter lesson, using an R22/R44-like cockpit, Quest controllers, simple foot-pedal detection, intercom-style adaptive instruction, progressive mission realism, and a simple final readiness result.

---

## Design principles

### 1. Familiarization before simulation

The app should first help the user understand what they are seeing and doing. It should not begin as a hard flight simulator.

The progression is:

```text
understand → rehearse → control → evaluate
```

### 2. Start forgiving, become serious

Early missions should feel safe, encouraging, and confidence-building. Later missions should feel more like a real aviation lesson.

### 3. Controls and graphics should be shared across modes

The static browser mode and future mixed-reality mode should use the same logical input model:

- cyclic input
- collective input
- pedal/yaw input
- gauges
- instructor prompts
- mission state
- front-window outside view

The difference later will be the spatial rendering layer, not the training logic.

### 4. Build the sandbox first

Before the full mission system, the first technical goal is a free-practice sandbox that proves the core interaction model.

### 5. Do not over-polish art before the training loop works

The first cockpit can be simplified. It should be functional and readable. Later, it can be replaced with more realistic R22/R44-like assets.

---

## Current prototype status

The current prototype includes:

- a browser-based cockpit/control panel
- cyclic control using mouse drag or arrow keys
- collective control using a slider or W/S keys
- throttle/governor awareness using a governor toggle, manual throttle slider, and G / [ / ] keys
- pedal/yaw control using buttons or A/D keys
- instruction prompts that advance through basic control familiarization
- pitch, roll, heading, altitude, airspeed, vertical speed, and rotor RPM gauges
- a front-window scene area
- a Three.js-based renderer path for browsers with WebGL
- a CSS fallback horizon for browsers/environments without WebGL support
- a lightweight helicopter flight model with attitude rates, lift, yaw torque, drift, ground effect, and ground contact
- a simplified helipad/training field scene

The agent browser used for testing does not support WebGL, so a CSS fallback is included to keep the experience testable in that environment.

The project has been cleaned down to the files used by the current static playground:

```text
index.html
package.json
script.js
script3d-three.js
styles.css
tsconfig.json
vite.config.ts
```

The current playground now contains the complete desktop-browser tutorial loop: locked mission progression, Missions 1-6, guided hover, first-lesson rehearsal, throttle/governor/RPM familiarization, instructor captions and browser speech, correction prompts, hover/RPM scoring, readiness debrief, windsock, and hover marker. The remaining product risk is no longer the static lesson loop; it is migrating the proven logic into an IWSDK/Vite architecture so Quest 3 WebXR behavior can be tested through the IWSDK MCP/Playwright runtime.

---

## Current learning gap

The static prototype now teaches the simplified trainer flow. The next product problem is preserving that lesson logic while moving it into an IWSDK/Vite project that can run WebXR sessions and expose XR controls to MCP-driven Playwright tests.

The beginner needs to learn this rhythm:

```text
look outside → make a tiny input → wait → observe result → correct gently
```

The app should explicitly teach:

- the cyclic controls attitude and drift, not altitude
- the collective controls lift and vertical speed, not instant height
- pedals control nose direction and counter torque
- the governor normally manages engine/rotor RPM, but the pilot still scans rotor RPM and respects low-RPM warnings
- every control affects the others
- overcontrolling makes the helicopter worse
- hovering is a coordination exercise, not a single-control task

The tutorial should avoid asking the user to “just hover” too early. It should isolate one control at a time, then combine them.

---

## Completed desktop tutorial roadmap

The full desktop-browser training loop has been built in the static app. This section remains as the design record for the completed tutorial flow that should be preserved during the IWSDK/Vite migration.

### Step A: Add training modes

Add a simple mode selector:

```text
Free Practice
Mission 1: Cockpit Orientation
Mission 2: Control Effects
Mission 3: Lift and Settle
Mission 4: Pedal Coordination
Mission 5: Guided Hover
Mission 6: Throttle, Governor, and Rotor RPM
Readiness Debrief
```

Each mode should reset aircraft state, control state, prompt state, and scoring state.

### Step B: Add instructor step state machine

Replace the current four-prompt progression with mission steps that have:

```text
prompt text
target control or instrument
pass condition
correction condition
timeout or patience window
optional highlight target
optional physics difficulty setting
```

Example step shape:

```js
{
  prompt: 'Ease the cyclic forward one small amount and watch the nose lower.',
  highlight: 'cyclic',
  pass: state => state.cyclicY < -0.2 && state.aircraft.pitch < -3,
  correction: state => Math.abs(state.cyclicY) > 0.7,
  correctionText: 'Smaller movement. Helicopters respond best to pressure, not big swings.'
}
```

### Step C: Teach the basic flying sequence

The first full “how to fly” tutorial should be:

```text
1. Establish neutral controls
2. Raise collective slightly and observe vertical speed
3. Lower collective and observe settling
4. Use pedals to hold heading while changing collective
5. Use tiny cyclic inputs to stop drift
6. Hold position near the helipad marker for a short window
7. Land by reducing collective slowly
```

Success should be based on stable trends, not perfect numbers.

### Step D: Add beginner correction coaching

The instructor should detect and explain common beginner mistakes:

```text
large cyclic movement → “Small corrections. Return toward center and wait.”
climbing too fast → “Lower collective slightly. Watch vertical speed.”
descending too fast → “Add a little collective before the ground rushes up.”
spinning/yaw drift → “Use the opposite pedal to stop the nose.”
fast sideways drift → “Correct with a small cyclic input, then neutralize.”
```

### Step E: Add scoring only after coaching works

Do not score too early. Once the guided hover is understandable, track:

```text
prompt completion
overcontrol events
heading control
altitude control
drift from pad center
hard landing events
time stable in hover
```

Use those values for the final readiness result.

---

## How to fly the current simplified model

For testing the playground today:

```text
Arrow Up / drag cyclic forward:
  lowers the nose and builds forward airspeed.

Arrow Down / drag cyclic back:
  raises the nose and slows or reverses forward motion.

Arrow Left / Arrow Right:
  banks the helicopter and creates sideways drift.

W / raise collective:
  increases lift and vertical speed.

S / lower collective:
  decreases lift and settles toward the ground.

A / D pedals:
  turn the nose left or right and counter collective torque.

G governor toggle:
  switches the training governor on/off during Mission 6.

[ / ] manual throttle:
  lowers or raises throttle only while the governor is off.
```

Beginner hover technique in this trainer:

```text
1. Start centered: cyclic neutral, pedals neutral, collective near 50.
2. Raise collective gently, one or two taps at a time.
3. Watch VSI before watching altitude. Stop big climb/descent early.
4. Use pedals to stop heading changes.
5. Use tiny cyclic inputs to slow drift, then return toward center.
6. Wait after each input. Do not chase every movement instantly.
7. Land by lowering collective gradually, keeping VSI small near the ground.
```

The trainer should eventually make this process visible through prompts, highlights, and correction messages rather than expecting the user to read instructions.

---

## Planned technology stack

### Current static prototype

```text
HTML
CSS
JavaScript
Three.js via CDN
Static file hosting
```

The prototype can be opened directly from `index.html` or served from any static host.

### Future production WebXR app

```text
Three.js
TypeScript
Vite
WebXR immersive-ar
Quest Browser
Local storage / IndexedDB
Optional future physics engine
Optional future backend
```

Recommended next repo stack:

```text
Vite + TypeScript + Three.js + IWSDK
```

The repository now has the first Vite/IWSDK scaffold around the existing desktop trainer. The plain Vite path keeps the current tutorial loop available for fast desktop validation, while the IWSDK path enables the Quest 3/WebXR development runtime when needed.

The first shared-core migration slice is complete:

```text
src/trainingCore.js
  shared training state, default aircraft state, progress storage, scoring reset, mission environment setup, input profile helpers

src/flightPhysics.js
  shared helicopter flight integration used by the desktop renderer and future XR renderer

src/xrDebugSession.js
  WebXR cockpit session bridge for IWSDK/MCP verification and app entry. It powers the in-app `Enter XR cockpit` / `Exit XR cockpit` control, requests an `immersive-ar` session, exposes `window.xrDebugSession`, `window.startXrCockpit()`, and `window.endXrCockpit()` for Playwright inspection, promotes the active exit control above the IWSDK runtime canvas, and hides the desktop trainer panels while XR is active.

src/xrScene.js
  mixed-reality WebXR cockpit scene. It starts from the cockpit session, creates a recenterable `CockpitAnchor`, renders cyclic/collective/throttle/pedals/gauges/window under that anchor as room-facing controls, shows cyclic/collective grab affordances, adds visible left/right controller grip models with rays, adds a framed outside-world window in front of the pilot, includes a readable live instrument strip docked above the control reach zone, integrates mission/instructor controls into that same gauge strip with mission, restart, and next-step targets, hides the legacy dashboard slab/round gauges in XR so control handles sit in open reach space, renders the outside-world window from an offscreen Three.js scene/camera into a WebGL render target driven by shared aircraft physics, exposes `window.recenterXrCockpit()`, `window.setXrCockpitAnchorPreset()`, and `window.xrCockpitAnchorPresets`, and mirrors the shared `window.controlState`, `mode`, `worldWindowVisible`, `worldWindow`, `layout`, `gauges`, `inputModels`, `missionPanel`, `cockpitAnchor`, and `grabState` into `window.xrSceneState`.

src/xrInputAdapter.js
  first Quest-style input adapter. Right-controller select or IWSDK hold drives cyclic, left-controller select or IWSDK hold drives collective, left gamepad axis can drive pedals, right gamepad buttons are reserved for governor/throttle familiarization, controller position/orientation are exposed for visible grip models, and `window.applyXrInputSample()` provides a VS Code Playwright test hook with temporary grab-hold support.
```

The desktop controller still owns mission definitions and desktop DOM rendering, but it now publishes `window.xrTrainingUi` so XR can display mission title, step count, prompt/correction text, and mission actions on a spatial dashboard panel without showing the desktop panels.

Current commands:

```text
npm install
npm run dev
npm run dev:iwsdk
npm run dev:iwsdk:collaborate
npm run build
npm run check
```

Use `npm run dev` for normal desktop iteration. Use `npm run dev:iwsdk` when working on WebXR/MCP behavior without opening a visible external Chrome window; this sets `IWSDK_DEV=1` and uses IWSDK `agent` mode by default. Use the VS Code embedded Playwright browser for manual page interaction. Only use `npm run dev:iwsdk:collaborate` when a visible IWSDK-managed browser/DevUI window is explicitly wanted.

Next migration slice:

```text
1. Extract mission definitions behind a mission factory that receives shared training helpers.
2. Add proximity hints around the cyclic/collective grab zones.
3. Refine integrated gauge-strip mission display readability, sizing, and controller ray hit affordances.
4. Add a physical Quest 3 placement pass for `normal-seated`, `compact-room`, and `desk-tabletop` cockpit anchor presets.
5. Add a reusable IWSDK/Playwright smoke test script for entering XR and driving Missions 1-6.
```

Current IWSDK/MCP verification status:

```text
Confirmed:
- Vite/IWSDK dev server serves the app at http://127.0.0.1:5173/
- IWSDK runtime activates with Meta Quest 3 device config
- IWSDK MCP WebSocket connects at /__iwer_mcp
- Copilot MCP config is generated in .vscode/mcp.json
- MCP can read browser console logs
- MCP can read headset/controller/hand device state
- VS Code Playwright can see navigator.xr, confirm immersive-ar support, click `Enter XR cockpit`, and observe window.xrDebugSession.state === "active"
- VS Code embedded Playwright can click `Exit XR cockpit` during an active IWSDK session; the control is promoted above the runtime canvas while XR is active
- VS Code embedded Playwright can verify active XR mode hides the desktop front window, instructor panel, desktop cockpit controls, gauges, and mission buttons, leaving only the active XR status/exit control over the mixed-reality scene
- VS Code embedded Playwright can verify `window.xrSceneState.mode === "mixed-reality"` and `worldWindowVisible === true`
- VS Code embedded Playwright can verify the world window is a live render-target camera view through `window.xrSceneState.worldWindow.dynamic === true`, `renderTarget === true`, and `renderFrame` increasing while XR is active. Controlled aircraft states update `cameraPosition` and `cameraRotation` from the shared flight model, so the XR window no longer relies on a fake flat parallax graphic.
- VS Code embedded Playwright can verify XR still has its own live instrument data through `window.xrSceneState.gauges` while the desktop gauge panel is hidden
- VS Code embedded Playwright can verify the desktop collective remains a native vertical slider (`20x108`, `writing-mode: vertical-lr`) outside XR mode
- VS Code embedded Playwright can import `xrInputAdapter`, call `window.applyXrInputSample()`, and verify shared `controlState` plus desktop UI update without opening an external Chrome window
- VS Code embedded Playwright can verify visible left/right XR input models through `window.xrSceneState.inputModels`, including `visible`, `selecting`, and `grabbedControl` state transitions
- VS Code embedded Playwright can verify XR grab affordance states: cyclic/collective move from `grabbed` during a held sample back to `ready` after release while the XR render loop continues
- VS Code embedded Playwright can validate Missions 1-6 complete through the WebXR input path while XR is active. Each mission step advanced under XR state, and each mission marked complete when seeded only with its prerequisites.
- VS Code embedded Playwright can use the visible IWSDK controller panels: controller `Hold` buttons now map to grab/select state, right-controller X movement drives cyclic, left-controller Y movement drives collective, left-controller position/select operates the spatial pedals, and right-controller button holds drive throttle/governor controls.
- VS Code embedded Playwright can verify the XR mission/instructor controls are integrated into the live gauge strip (`window.xrSceneState.missionPanel.anchor === "gauge-strip"`), display mission title, step count, prompt text, and eight ray-selectable targets. XR actions can select Mission 6, advance to the next step, and restart the mission while desktop panels remain hidden.
- Strict embedded-browser smoke test passes with the gauge-strip mission display present: Missions 1-6 all completed while XR stayed active, using only the visible IWSDK controller Position fields plus Hold buttons for mission selection, cyclic, collective, pedals, throttle, and governor inputs. A continuous Missions 1-5 run reached Mission 6, then a same-session Mission 6 continuation completed after one additional throttle-down Hold tap, ending on Mission 6 complete with all six missions marked done.
- Quest 3 gameplay video review found the integrated gauge strip and legacy dashboard slab were occluding cyclic/collective reach space, and the window looked frozen because its outside scene was static. The gauge strip is now docked higher/farther back, the legacy XR dashboard slab and duplicate round gauges are hidden, cyclic/collective controls are pulled lower/closer into open reach space, and IWSDK state confirms the world window renders from a live offscreen scene camera that follows aircraft altitude, position, pitch, roll, and heading.
- VS Code embedded Playwright can verify `window.xrSceneState.layout` exposes current gauge strip, world window, cyclic grab, and collective grab positions for comparing future Quest footage against runtime placement.
- VS Code embedded Playwright can verify the cockpit is under a recenterable anchor. `window.xrSceneState.cockpitAnchor` reports `mode`, `preset`, `referenceSpace`, `position`, `rotation`, `seatedHeight`, `forwardDistance`, `recenterCount`, and `lastRecenterAt`.
- VS Code embedded Playwright can verify `local-floor` reference space is used when available, with fallback to `local`, and can exercise `window.setXrCockpitAnchorPreset('compact-room' | 'normal-seated' | 'desk-tabletop')` plus `window.recenterXrCockpit()`.
- Anchor preset smoke test passes: `normal-seated` places the cockpit at 1.15m high / 1.25m forward, `compact-room` at 1.08m / 1.05m, and `desk-tabletop` at 1.0m / 0.95m, with matching runtime diagnostics.
- Render-target world-window smoke test passes in the embedded IWSDK browser: `renderTarget === true`, `renderFrame` advanced by 48 frames during a short neutral hover wait, a maneuver state reported `cameraPosition: [16.668, 8, -33.195]` and `cameraRotation: [-10.55, 45, -15.63]`, and a reverse/turning state reported `cameraPosition: [-16.038, 12, 23.427]` and `cameraRotation: [8.67, 180, 14.73]`.

Not yet fully verified:
- End-to-end mission completion by a human using only physical Quest controllers/hands. The automated validation confirms the WebXR/IWSDK input path and spatial panel actions, but a real headset pass should still assess comfort, target sizing, and ray-hit ergonomics.
- Physical-room placement comfort on Quest 3. The app now has recenterable cockpit-anchor presets, but the real headset pass should verify height, distance, floor alignment, and whether controls/window feel comfortably room-anchored in passthrough.
- Follow-up Quest 3 video pass after the latest fix should verify the opened control reach space no longer has the black dashboard wall around the cyclic/collective and that the render-target world window feels readable on device during head/controller movement.
- MCP active-session `xr_select` commands against the MCP-owned browser tab. The available MCP browser tools expose logs, screenshots, reload, and XR state, but `xr_select` still reports no active session for the embedded page. Visible IWSDK controller-panel controls are verified instead.
```

IWSDK is required for MCP-driven WebXR testing. Its Vite plugin starts a managed WebXR emulator runtime, launches a Playwright browser, exposes the `iwsdk-runtime` MCP server, and generates `.vscode/mcp.json` when `ai.tools` includes `copilot`. The current static `file://` app cannot be tested with IWSDK MCP directly; it must first run through the IWSDK/Vite dev runtime.

Initial IWSDK AI configuration target:

```ts
import { defineConfig } from 'vite';
import { iwsdkDev } from '@iwsdk/vite-plugin-dev';

export default defineConfig({
  plugins: [
    iwsdkDev({
      emulator: {
        device: 'metaQuest3',
      },
      ai: {
        tools: ['copilot'],
        mode: 'agent',
        screenshotSize: { width: 900, height: 700 },
      },
      verbose: true,
    }),
  ],
});
```

Use `agent` mode by default so IWSDK does not open a visible external Chrome window. Switch to `collaborate` mode only when a shared IWSDK-managed Playwright/DevUI window is explicitly needed.

---

## Target device

Primary target:

```text
Meta Quest 3
Quest Browser
WebXR immersive-ar
```

Secondary target:

```text
desktop browser for static development and debugging
```

---

## Experience structure

The experience should eventually contain:

```text
Free Practice Sandbox
Mission 1: Cockpit orientation
Mission 2: Controls familiarization
Mission 3: Startup and cockpit scan
Mission 4: Hover intro
Mission 5: First lesson rehearsal
Mission 6: Throttle, governor, and rotor RPM familiarization
Final readiness result
Free Practice unlocked after completion
```

---

## Mission progression model

The app should use locked mission progression.

```text
Mission 1 → Mission 2 → Mission 3 → Mission 4 → Mission 5 → Mission 6 → Readiness Debrief
```

Users should be able to replay unlocked missions. After completion, a free-practice mode should remain available.

---

## Realism ladder

The app should progressively increase realism across several dimensions.

### Instruction realism

```text
Mission 1:
Voice + captions + strong highlights + labels

Mission 2:
Voice + captions + highlights

Mission 3:
Voice + captions + subtle highlights

Mission 4:
Voice + minimal captions + limited highlights

Mission 5:
Mostly voice, realistic cockpit, highlights only for safety-critical correction

Mission 6:
Safety-focused voice, throttle/governor highlight, rotor RPM scan emphasis
```

### Physics realism

```text
Mission 1:
Static cockpit trainer.
Controls move visually, gauges respond gently, but the helicopter does not really fly.

Mission 2:
Control-response trainer.
Cyclic, collective, and pedals create exaggerated visual cause/effect cues.

Mission 3:
Simplified lift, yaw, and drift.
The helicopter can feel light, rotate, and drift, but corrections are forgiving.

Mission 4:
Basic hover physics.
The user must coordinate cyclic, collective, and pedals to stay near a hover target.

Mission 5:
First-lesson rehearsal physics.
More realistic sensitivity, less damping, light wind/yaw effects, and instructor coaching.

Mission 6:
Adds throttle/governor/RPM behavior.
Governor-on flight keeps rotor RPM near the green arc with slight collective-load droop; governor-off familiarization lets manual throttle changes decay or recover rotor RPM.
```

### Environment realism

```text
Mission 1:
Simplified training pad, clear labels, obvious control-response visuals

Mission 2:
Training pad with hover/yaw references

Mission 3:
More realistic ramp/helipad environment

Mission 4:
Realistic training area with fewer artificial markers

Mission 5:
Realistic first-lesson scene: ramp, instructor voice, cockpit scan, basic hover intro

Mission 6:
Same first-lesson environment with the scan expanded to include throttle, governor, and rotor RPM.
```

### Weather and lighting realism

```text
Mission 1:
Clear day, no wind, high visibility

Mission 2:
Clear day, very light wind cue, mostly visual learning

Mission 3:
Slight wind awareness, windsock introduced

Mission 4:
Light crosswind or changing yaw tendency

Mission 5:
Realistic first-lesson conditions: safe, but not perfectly sterile

Mission 6:
Same conditions; the realism change is systems awareness rather than weather.
```

### Failure strictness

```text
Mission 1:
Very forgiving

Mission 2:
Forgiving

Mission 3:
Moderate

Mission 4:
Moderately strict

Mission 5:
Strict enough to matter

Mission 6:
Strict about rotor RPM limits, forgiving about manual throttle handling because it is only a caution demo
```

---

## Failure and retry model

When a user struggles or fails a mission, the mission should restart from the beginning.

Failure examples:

- too many missed prompts
- repeated wrong control use
- unsafe or invalid action
- failure to complete required sequence
- ignoring instructor correction

Failure tone should evolve:

```text
Mission 1–2:
Supportive and confidence-building

Mission 3:
Instructional and corrective

Mission 4:
Safety-focused

Mission 5:
Realistic aviation tone
```

---

## Instructor model

The instructor should be represented as a headset/intercom voice, not a visible avatar.

The instructor should provide:

- calm spoken prompts
- matching text captions
- visual highlights on controls or gauges
- more serious safety feedback in later missions

Example tone:

```text
“Welcome. Before your first real helicopter lesson, we’re going to make the cockpit feel familiar.”

“Your right hand controls the cyclic. Move it gently. Small movements matter.”

“Your left hand controls the collective. Raising it increases lift.”

“Your feet control yaw. Press the left or right pedal cue to turn the nose.”
```

---

## Final readiness result

At the end of Mission 5, the app should produce a simple readiness result:

```text
Not ready
Review recommended
Ready for first lesson
```

The app should be clear that this is not flight certification.

Suggested final language:

> You are not trained to fly a helicopter, but the cockpit, controls, instructor flow, and first-lesson rhythm should now feel familiar.

---

## Input model

### Static browser prototype

```text
Cyclic:
Mouse drag on cyclic control
Arrow keys

Collective:
Slider
W/S keys

Pedals:
Left/right buttons
A/D keys
```

### Quest 3 / WebXR target

```text
Right Quest controller: right hand 
grab a Cyclic input joystick

Left Quest controller: left hand
Collective input on as designed

Foot detection:
Left/right pedal intent using foot zones or EverythingController-style integration

Future:
Physical pedal support if available
```

The user specifically mentioned using:

```text
https://github.com/ARDings/EverythingController
```

for foot pedals and related controller input experiments.

---

## Rendering model

### Static browser stage

The app should include a control panel and a front window.

```text
Control panel:
Cyclic
Collective
Pedals
Gauges
Prompts

Front window:
3D outside scene
Training field / helipad
Horizon
Depth cues
Buildings/markers/ground grid
```

### WebXR mixed-reality stage

The same logical components should be spatialized:

```text
MR cockpit:
Placed relative to seated user

Virtual front window:
A simulated outside training view in front of the user

Controls:
Cyclic, collective, pedals aligned with the user’s body hand overlays on controller to interact with this 

Instruction:
Intercom-style voice, captions, visual highlights
```

---

## Proposed file structure for the next TypeScript/Vite version

```text
helicopter-mr/
  package.json
  index.html
  vite.config.ts
  src/
    main.ts
    app/
      AppState.ts
      MissionState.ts
      Storage.ts
    input/
      InputManager.ts
      KeyboardInput.ts
      MouseInput.ts
      XRControllerInput.ts
      PedalInput.ts
      EverythingControllerAdapter.ts
    render/
      ThreeRenderer.ts
      SceneFactory.ts
      CockpitRenderer.ts
      FrontWindowRenderer.ts
      EnvironmentRenderer.ts
      WebXRSession.ts
    cockpit/
      CockpitModel.ts
      Controls.ts
      Gauges.ts
      Highlights.ts
    physics/
      FakePhysics.ts
      HoverPhysics.ts
      WindModel.ts
    instructor/
      Instructor.ts
      VoiceLines.ts
      Captions.ts
      PromptSequencer.ts
    missions/
      Mission.ts
      Mission01Orientation.ts
      Mission02Controls.ts
      Mission03StartupScan.ts
      Mission04HoverIntro.ts
      Mission05FirstLesson.ts
    ui/
      HUD.ts
      ControlPanel.ts
      ReadinessDebrief.ts
    styles/
      main.css
  assets/
    audio/
    models/
    textures/
```

---

## Development phases

## Phase 0 — Static Three.js browser sandbox

Goal:

> Build a playable static browser version with a real Three.js front window and the same controls that will later drive WebXR.

Core requirements:

- static hosted app
- Three.js front-window renderer
- control panel below or overlaid on the cockpit
- cyclic, collective, and pedal input
- gauges respond to inputs
- front window responds to pitch, roll, yaw, and lift
- no WebXR yet

Acceptance criteria:

```text
[ ] App opens from static hosting
[ ] Three.js loads from remote CDN
[ ] Front window renders terrain/sky/helipad
[ ] Cyclic changes pitch/roll view
[ ] Collective changes altitude/lift cue
[ ] Pedals change yaw view
[ ] Gauges reflect state
[ ] Instruction prompts advance
[ ] Works in desktop browser with WebGL
[ ] Has graceful message/fallback if WebGL unavailable
```

---

## Phase 1 — Better 3D graphics

Goal:

> Make the static browser prototype visually credible enough to feel like a helicopter training environment.

Add:

- terrain plane with textures
- helipad/training pad
- runway/taxiway markings
- windsock
- hangar boxes
- parked helicopter silhouette or simple model
- cockpit window frame
- improved lighting
- simple sky/fog
- hover reference marker
- attitude reference visuals

Acceptance criteria:

```text
[ ] Scene looks like a fictional but realistic training field
[ ] User can clearly read the horizon and attitude changes
[ ] The view feels like it is from a seated cockpit
[ ] The graphics support training rather than distracting from it
```

---

## Phase 2 — Cockpit visual integration

Goal:

> Move from a separate control panel toward a cockpit-style interface.

Add:

- simplified instrument panel
- front window framed as cockpit windshield
- cyclic and collective visual models
- pedal indicators
- simple analog gauges
- highlighted controls
- instructor caption panel

Acceptance criteria:

```text
[ ] Cockpit feels like a trainer, not a generic webpage
[ ] Controls are visually located where expected
[ ] Highlights guide the user to the correct control
[ ] Gauges remain readable
```

---

## Phase 3 — Mission 1: Cockpit orientation

Goal:

> Build the first complete mission around the sandbox.

Mission 1 content:

- welcome
- explain this is familiarization, not certification
- identify cyclic
- identify collective
- identify pedals
- identify basic gauges
- show how highlights and captions work
- simple completion result

Acceptance criteria:

```text
[ ] Mission starts and ends cleanly
[ ] Prompts are clear
[ ] User can complete it without prior aviation knowledge
[ ] Mission completion is saved locally
```

---

## Phase 4 — Mission 2: Controls familiarization

Goal:

> Teach cause-and-effect relationships for cyclic, collective, and pedals.

Mission 2 content:

- cyclic forward/back/left/right
- collective up/down
- pedal left/right
- small movement emphasis
- exaggerated visual response early
- forgiving correction

Acceptance criteria:

```text
[ ] User can explain what each control affects
[ ] App detects basic correct input
[ ] App corrects obvious wrong input
[ ] Mission unlocks Mission 3
```

---

## Phase 5 — Mission 3: Startup and cockpit scan

Goal:

> Rehearse a simple cockpit scan and procedural flow.

Mission 3 content:

- seat/headset mindset
- cockpit scan
- instruments overview
- simplified startup/checklist flow
- fewer highlights
- moderate failure strictness

Acceptance criteria:

```text
[ ] User follows a sequence
[ ] App detects skipped or wrong steps
[ ] Instructor corrects mistakes
[ ] Repeated sequence errors restart the mission
```

---

## Phase 6 — Mission 4: Hover intro

Goal:

> Introduce coordinated control awareness without full realism.

Mission 4 content:

- hover reference marker
- basic drift
- basic yaw
- gentle lift response
- overcontrol warning
- light wind awareness

Acceptance criteria:

```text
[ ] User can keep approximate hover awareness
[ ] User sees how overcontrol destabilizes the helicopter
[ ] App gives useful corrective feedback
[ ] Failure restarts the mission
```

---

## Phase 7 — Mission 5: First lesson rehearsal

Goal:

> Combine everything into a realistic first-lesson rhythm.

Mission 5 content:

- realistic first-lesson scene
- cockpit scan
- controls check
- instructor callouts
- basic hover intro
- minimal aids
- strict but not punitive feedback
- readiness result

Acceptance criteria:

```text
[ ] User completes flow with minimal prompting
[ ] User recognizes controls and gauges
[ ] User follows instructor prompts calmly
[ ] User avoids unsafe/confused control behavior
[ ] App provides final readiness result
```

---

## Phase 8 — IWSDK MCP and WebXR test harness

Goal:

> Move the working static trainer into an IWSDK/Vite runtime so WebXR behavior can be tested by Copilot through IWSDK MCP and Playwright.

Add:

- `package.json` with IWSDK, Vite, and TypeScript dependencies
- `vite.config.ts` using `iwsdkDev()`
- `ai: { tools: ['copilot'], mode: 'collaborate' }` for initial MCP setup
- generated `.vscode/mcp.json` from `iwsdk adapter sync` or `npm run dev`
- scripts for `npm run dev`, `npm run dev:runtime`, `npm run dev:status`, and `npm run dev:down`
- module split for mission engine, input, physics, instructor, renderer, and storage
- desktop browser route that preserves the existing training loop
- minimal WebXR entry point with an `Enter XR` path
- test hooks for IWSDK MCP to accept XR sessions, move controllers, capture screenshots, and inspect scene state

Acceptance criteria:

```text
[ ] App runs through `npm run dev` using IWSDK CLI
[ ] IWSDK generates `.vscode/mcp.json` for Copilot
[ ] `npx iwsdk dev status` reports browser command readiness
[ ] Copilot can call IWSDK MCP tools after VS Code reload
[ ] Managed Playwright browser can screenshot the app
[ ] MCP can accept or inspect an XR session once WebXR entry exists
[ ] Existing desktop mission loop still passes sequential smoke test
[ ] Mission, input, physics, and scoring logic are no longer tied to global script tags
```

Runtime readiness commands:

```bash
npm run dev
npm run dev:status
npx iwsdk adapter sync
```

Expected generated MCP target for Copilot:

```text
.vscode/mcp.json
```

After this file is generated, reload VS Code so Copilot discovers the `iwsdk-runtime` MCP tools. The first runtime check should be the IWSDK session status tool, or the CLI fallback `npx iwsdk dev status` if tool schemas have not hydrated yet.

---

## Phase 9 — Quest 3 WebXR mixed-reality mode

Goal:

> Move the same training logic into Quest 3 mixed reality.

Add:

- WebXR immersive-ar session
- Quest Browser support
- local-floor reference space
- seated calibration
- cockpit placement
- virtual front window
- controller input mapping
- local storage for calibration
- spatial UI

Acceptance criteria:

```text
[ ] Quest 3 enters WebXR AR session
[ ] User can calibrate seated cockpit position
[ ] Cockpit appears at believable scale
[ ] Front window appears in the correct spatial location
[ ] Quest controllers map to cyclic/collective
[ ] Pedal zones or foot-input system works roughly
[ ] Reset calibration works
```

---

## Phase 10 — EverythingController / pedal integration

Goal:

> Experiment with foot-pedal style input.

Tasks:

- review EverythingController input model
- determine browser compatibility
- create adapter layer
- map left/right pedal intent
- support keyboard/controller fallback
- add calibration
- detect neutral/error states

Acceptance criteria:

```text
[ ] Left pedal intent is detected
[ ] Right pedal intent is detected
[ ] Neutral pedal state is detected
[ ] Conflicting/both-pedal input is handled
[ ] Pedal input can be swapped without changing mission logic
```

---

## Phase 11 — Testing and iteration

Start with solo developer testing.

Test checklist:

```text
[ ] App launches
[ ] Controls are understandable
[ ] Front window responds correctly
[ ] Text is readable
[ ] Mission prompts are clear
[ ] Gauges respond correctly
[ ] No nausea-inducing motion in static mode
[ ] Local progress saves
[ ] Reset works
[ ] Quest Browser can open the app
[ ] WebXR mode starts on Quest 3
```

After solo testing, move to one beginner tester, then a small beginner group.

---

## Local storage plan

For v1, use local-only saving.

Save:

```text
mission unlock status
last completed mission
readiness result
input calibration
audio/caption preferences
seated cockpit calibration
```

Use:

```text
localStorage for simple prototype
IndexedDB later if data grows
```

No backend is needed for v1.

---

## Data model draft

```ts
type ControlState = {
  cyclicX: number;      // -1 to 1
  cyclicY: number;      // -1 to 1
  collective: number;   // 0 to 100
  yaw: number;          // -1 left, 0 neutral, 1 right
};

type MissionProgress = {
  unlockedMission: number;
  completedMissions: number[];
  readinessResult?: "not_ready" | "review_recommended" | "ready_for_first_lesson";
};

type CalibrationState = {
  cockpitOrigin?: {
    x: number;
    y: number;
    z: number;
    yaw: number;
  };
  pedalLeftZone?: unknown;
  pedalRightZone?: unknown;
};
```

---

## First implementation tasks from here

### Task 1: Bootstrap IWSDK + Vite + TypeScript

- create `package.json`
- install Vite, TypeScript, IWSDK CLI, and IWSDK Vite plugin
- add `vite.config.ts` with `iwsdkDev()`
- configure `ai.tools: ['copilot']`
- start in `collaborate` mode for shared Playwright/DevUI visibility
- add `npm run dev`, `dev:runtime`, `dev:status`, and `dev:down` scripts

### Task 2: Preserve current desktop trainer behavior

- move current script-tag code into modules
- preserve locked mission progression
- preserve instructor speech and captions
- preserve Missions 1-5 and readiness debrief
- preserve keyboard and mouse controls
- preserve the sequential smoke test expectations

### Task 3: Split core logic into stable modules

- mission engine
- input manager
- flight physics
- instructor voice and correction system
- storage and progress
- Three.js renderer
- WebXR session adapter

### Task 4: Generate and verify Copilot MCP config

- run `npm run dev` through the IWSDK CLI
- confirm `.vscode/mcp.json` is generated
- run `npm run dev:status`
- confirm browser command readiness
- reload VS Code so Copilot discovers IWSDK MCP tools

### Task 5: Add minimal WebXR test harness

- add an `Enter XR` path
- expose Quest-controller-style cyclic and collective controls
- map temporary controller buttons or axes to pedal intent
- let IWSDK MCP accept XR sessions
- let IWSDK MCP move controllers and capture screenshots

### Task 6: Then build Quest 3 mixed-reality cockpit mode

- seated cockpit calibration
- local-floor reference space
- spatial cockpit placement
- virtual front window
- controller-to-control mapping
- pedal-zone or EverythingController adapter experiments

---

## Safety and product disclaimers

The app should clearly state:

```text
This is a familiarization trainer only.
It does not teach you to fly a helicopter.
It does not certify readiness to control an aircraft.
Always follow your certified flight instructor.
```

The final readiness result should be framed as emotional/cognitive preparedness for a first lesson, not actual pilot competency.

---

## Definition of success for Prototype 0

Prototype 0 succeeds if:

```text
[ ] The browser version is playable
[ ] The front window gives attitude/yaw/lift feedback
[ ] The controls feel understandable
[ ] The mission prompt flow works
[ ] The system can be refactored into WebXR later
```

Prototype 0 fails if:

```text
[ ] The user cannot understand what each control does
[ ] The visuals do not respond clearly
[ ] The control panel feels disconnected from the front window
[ ] The project structure blocks future WebXR integration
```

---

## Next recommended step

The next best step is to migrate the proven static trainer into an IWSDK + Vite + TypeScript project before adding Quest 3-specific behavior. The migration should preserve the current desktop mission loop while enabling Copilot to test WebXR through IWSDK MCP and Playwright.

The immediate implementation target should be:

```text
package.json with IWSDK/Vite scripts
vite.config.ts with iwsdkDev()
ai.tools = ['copilot']
collaborate mode for shared Playwright/DevUI testing
.vscode/mcp.json generated by IWSDK
module split for mission, input, physics, renderer, instructor, and storage
existing sequential mission smoke test still passing
minimal Enter XR path for MCP-driven WebXR checks
```

After the IWSDK runtime is working, add Quest-controller mappings for cyclic and collective, then experiment with pedal-zone or EverythingController-style input.
