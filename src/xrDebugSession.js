const status = {
  supported: false,
  state: 'idle',
  mode: 'immersive-ar',
  error: '',
  session: null,
};

window.xrDebugSession = status;

function setState(nextState, error = '') {
  status.state = nextState;
  status.error = error;
  updateEntryUi();
  const detail = { ...status, session: undefined };
  window.dispatchEvent(new CustomEvent('xr-debug-session-change', { detail }));
  window.dispatchEvent(new CustomEvent('xr-cockpit-session-change', { detail }));
}

async function detectSupport() {
  if (!navigator.xr || typeof navigator.xr.isSessionSupported !== 'function') {
    status.supported = false;
    return;
  }
  try {
    status.supported = await navigator.xr.isSessionSupported(status.mode);
  } catch (error) {
    status.supported = false;
    status.error = error instanceof Error ? error.message : String(error);
  }
}

function entryButton() {
  return document.getElementById('xr-cockpit-toggle');
}

function entryStatus() {
  return document.getElementById('xr-cockpit-status');
}

function uiText() {
  if (!status.supported) {
    return { label: 'XR unavailable', description: 'XR unavailable', disabled: true, active: false, error: false };
  }
  if (status.state === 'requesting') {
    return { label: 'Entering XR', description: 'Entering cockpit', disabled: true, active: false, error: false };
  }
  if (status.state === 'active') {
    return { label: 'Exit XR cockpit', description: 'XR cockpit active', disabled: false, active: true, error: false };
  }
  if (status.state === 'error') {
    return { label: 'Retry XR cockpit', description: status.error || 'XR error', disabled: false, active: false, error: true };
  }
  return { label: 'Enter XR cockpit', description: 'XR ready', disabled: false, active: false, error: false };
}

function updateEntryUi() {
  const button = entryButton();
  const statusEl = entryStatus();
  if (!button || !statusEl) {
    return;
  }
  const text = uiText();
  button.textContent = text.label;
  button.disabled = text.disabled;
  button.classList.toggle('active', text.active);
  button.classList.toggle('error', text.error);
  button.setAttribute('aria-pressed', String(text.active));
  statusEl.textContent = text.description;
  document.body.classList.toggle('xr-cockpit-active', text.active);
}

async function startXrCockpit() {
  if (!navigator.xr || status.state === 'requesting' || status.state === 'active') {
    return status;
  }
    setState('requesting');
    try {
      const session = await navigator.xr.requestSession(status.mode, {
        optionalFeatures: ['local-floor', 'bounded-floor', 'hand-tracking'],
      });
      status.session = session;
      const { startXrScene } = await import('./xrScene.js');
      await startXrScene(session);
      setState('active');
      session.addEventListener('end', () => {
        status.session = null;
        setState('ended');
      });
    } catch (error) {
      setState('error', error instanceof Error ? error.message : String(error));
    }
  return status;
}

async function endXrCockpit() {
  if (status.session) {
    await status.session.end();
  }
  return status;
}

function bindEntryButton() {
  const button = entryButton();
  if (!button) {
    return;
  }
  button.addEventListener('click', async () => {
    if (status.state === 'active') {
      await endXrCockpit();
      return;
    }
    await startXrCockpit();
  });
}

window.startXrCockpit = startXrCockpit;
window.endXrCockpit = endXrCockpit;

document.addEventListener('DOMContentLoaded', async () => {
  bindEntryButton();
  updateEntryUi();
  await detectSupport();
  updateEntryUi();
});
