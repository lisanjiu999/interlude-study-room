// Optional localhost bridge connecting the web study room with the Windows system tray
// & always-on-top mini focus floating window (`scripts/desktop-server.js`).
// Fails silently when opened via Vite dev/preview or static web hosting.

export function createDesktopBridge({getStatus, onCommand = () => {}}) {
  const isLocal = typeof window !== 'undefined'
    && /^(127\.0\.0\.1|localhost)$/i.test(window.location.hostname);
  if (!isLocal || typeof EventSource === 'undefined') {
    return {pushStatus() {}, dispose() {}};
  }

  let source = null;
  let desktopAvailable = false;
  let lastDigest = '';
  let lastPushAt = 0;

  function pushStatus(force = false) {
    if (!desktopAvailable) return;
    const now = Date.now();
    const payload = getStatus();
    const digest = JSON.stringify(payload);
    if (!force && digest === lastDigest && now - lastPushAt < 4000) return;
    lastDigest = digest;
    lastPushAt = now;
    fetch('/api/desktop/status', {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: digest,
      keepalive: true
    }).catch(() => {});
  }

  // Probe once before opening EventSource so pure Vite preview doesn't log noisy SSE 404s.
  fetch('/api/desktop/health')
    .then(r => (r.ok ? r.json() : null))
    .then(info => {
      if (!info?.ok) return;
      desktopAvailable = true;
      pushStatus(true);
      source = new EventSource('/api/desktop/events');
      source.onmessage = event => {
        try {
          const msg = JSON.parse(event.data);
          if (msg.type === 'command' && msg.action) {
            onCommand(msg.action, msg.payload || {});
            setTimeout(() => pushStatus(true), 120);
          }
        } catch {}
      };
    })
    .catch(() => {});

  return {
    pushStatus,
    dispose() {
      source?.close();
      source = null;
      desktopAvailable = false;
    }
  };
}
