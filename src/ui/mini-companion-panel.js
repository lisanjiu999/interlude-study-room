import {MINI_DEFAULT_SIZE, computeMiniCrop, detectMiniModeSupport, formatMiniStatus} from '../core/mini-companion.js';

const MINI_PIP_STYLES = `
  *, *::before, *::after { box-sizing: border-box; }
  html, body {
    margin: 0;
    width: 100%;
    height: 100%;
    overflow: hidden;
    background: #1b2430;
    color: #fff9ec;
    font-family: "PingFang SC", "Microsoft YaHei", system-ui, sans-serif;
    user-select: none;
    -webkit-user-select: none;
  }
  .mini-shell {
    position: relative;
    width: 100%;
    height: 100%;
    overflow: hidden;
    background: #1b2430;
  }
  .mini-canvas {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    display: block;
    cursor: pointer;
  }
  .mini-vignette {
    position: absolute;
    inset: 0;
    pointer-events: none;
    background:
      linear-gradient(to bottom, rgba(16, 24, 36, 0.50) 0%, transparent 28%, transparent 56%, rgba(16, 24, 36, 0.72) 100%);
  }
  .mini-top {
    position: absolute;
    top: 8px;
    left: 10px;
    right: 10px;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    transition: opacity 0.35s ease, transform 0.35s ease;
    z-index: 2;
  }
  .mini-badge {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    padding: 4px 9px;
    border-radius: 999px;
    background: rgba(251, 246, 236, 0.86);
    color: #312820;
    font-size: 11px;
    font-weight: 500;
    letter-spacing: 0.04em;
    max-width: 60%;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    box-shadow: 0 2px 10px rgba(14, 20, 30, 0.25);
  }
  .mini-badge .dot {
    width: 6px;
    height: 6px;
    border-radius: 50%;
    background: #5c9e84;
    flex: 0 0 6px;
  }
  .mini-badge[data-mode="idle"] .dot { background: #c59b6d; }
  .mini-badge[data-mode="paused"] .dot { background: #d28a58; }
  .mini-top-actions {
    display: inline-flex;
    align-items: center;
    gap: 5px;
  }
  .mini-chip {
    border: 1px solid rgba(255, 248, 232, 0.34);
    background: rgba(22, 32, 46, 0.66);
    color: #fff8ea;
    border-radius: 999px;
    padding: 4px 9px;
    font-size: 11px;
    cursor: pointer;
    backdrop-filter: blur(8px);
    transition: background 0.18s ease, border-color 0.18s ease;
  }
  .mini-chip:hover {
    background: rgba(34, 48, 66, 0.86);
    border-color: rgba(246, 218, 158, 0.68);
  }
  .mini-caption {
    position: absolute;
    left: 12px;
    right: 12px;
    bottom: 58px;
    text-align: center;
    pointer-events: none;
    z-index: 2;
    transition: opacity 0.28s ease;
  }
  .mini-caption span {
    display: inline-block;
    max-width: 100%;
    padding: 4px 10px;
    border-radius: 10px;
    background: rgba(22, 30, 42, 0.72);
    border: 1px solid rgba(255, 248, 232, 0.18);
    color: #fff9ec;
    font-size: 12px;
    line-height: 1.4;
    backdrop-filter: blur(6px);
  }
  .mini-caption:empty { display: none; }
  .mini-bottom {
    position: absolute;
    left: 10px;
    right: 10px;
    bottom: 9px;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    padding: 6px 10px;
    border-radius: 14px;
    background: rgba(251, 246, 236, 0.90);
    border: 1px solid rgba(196, 158, 114, 0.45);
    color: #2f261e;
    box-shadow: 0 6px 20px rgba(14, 20, 30, 0.30);
    backdrop-filter: blur(10px);
    z-index: 2;
    transition: opacity 0.35s ease, transform 0.35s ease, background 0.35s ease;
  }
  .mini-clock-col {
    display: flex;
    flex-direction: column;
    min-width: 0;
  }
  .mini-clock {
    font-family: Georgia, "Times New Roman", serif;
    font-size: 21px;
    line-height: 1.05;
    font-weight: 600;
    letter-spacing: 0.03em;
    color: #253342;
  }
  .mini-note {
    font-size: 10.5px;
    color: #6b5f52;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    max-width: 124px;
  }
  .mini-controls {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    flex-shrink: 0;
  }
  .mini-btn {
    border: 1px solid rgba(154, 128, 102, 0.35);
    background: #fffdf8;
    color: #362c22;
    border-radius: 999px;
    padding: 5px 9px;
    font-size: 11px;
    cursor: pointer;
    transition: background 0.16s ease, transform 0.12s ease;
  }
  .mini-btn:hover { background: #f4ead9; }
  .mini-btn:active { transform: scale(0.96); }
  .mini-btn.primary {
    background: #2f5b69;
    border-color: #2f5b69;
    color: #fffdf7;
    font-weight: 500;
    padding: 5px 11px;
  }
  .mini-btn.primary:hover { background: #264c58; }
  .mini-btn[data-active="true"] {
    background: #ead9be;
    border-color: #b48a58;
  }
  .mini-shell.calm .mini-top {
    opacity: 0;
    transform: translateY(-4px);
    pointer-events: none;
  }
  .mini-shell.calm .mini-bottom {
    background: rgba(251, 246, 236, 0.62);
    border-color: rgba(196, 158, 114, 0.24);
  }
  .mini-shell.calm .mini-controls {
    opacity: 0.24;
  }
  .mini-ripple {
    position: absolute;
    width: 32px;
    height: 32px;
    border-radius: 50%;
    border: 2px solid rgba(255, 244, 210, 0.85);
    transform: translate(-50%, -50%) scale(0.35);
    opacity: 0.9;
    pointer-events: none;
    z-index: 3;
    transition: transform 0.55s ease-out, opacity 0.55s ease-out;
  }
  .mini-ripple.go {
    transform: translate(-50%, -50%) scale(1.65);
    opacity: 0;
  }
`;

export function createMiniCompanionPanel({
  getScene,
  getStatus,
  getCaption = () => '',
  onToggleTimer = () => {},
  onToggleMute = () => {},
  onPatCompanion = () => {},
  onWaveCompanion = () => {},
  onDrinkCompanion = () => {},
  onStateChange = () => {},
  toast = () => {}
}) {
  let mode = null; // 'document-pip' | 'video-pip' | 'dock-overlay' | null
  let focusCompanion = true;
  let pipWindow = null;
  let pipCanvas = null;
  let pipCtx = null;
  let pipShell = null;
  let pipElements = null;
  let pipRafId = 0;
  let calmTimer = 0;

  // Video PiP fallback objects
  let videoEl = null;
  let videoCanvas = null;
  let videoCtx = null;
  let videoStream = null;
  let videoTimer = 0;

  // In-page draggable mini dock fallback
  let dockEl = null;
  let dockCanvas = null;
  let dockCtx = null;
  let dockElements = null;

  let lastMirrorAt = 0;

  function isActive() {
    return mode !== null;
  }

  function currentFormattedStatus() {
    const raw = getStatus?.() ?? {};
    return formatMiniStatus({...raw, caption: getCaption?.() ?? ''});
  }

  function drawMirroredFrame(ctx, targetCanvas, frame, {drawHudOverlay = false} = {}) {
    if (!ctx || !targetCanvas || !frame?.canvas) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const cssW = Math.max(120, Math.round(targetCanvas.clientWidth || targetCanvas.width || MINI_DEFAULT_SIZE.width));
    const cssH = Math.max(80, Math.round(targetCanvas.clientHeight || targetCanvas.height || MINI_DEFAULT_SIZE.height));
    const pixelW = drawHudOverlay ? targetCanvas.width : Math.round(cssW * dpr);
    const pixelH = drawHudOverlay ? targetCanvas.height : Math.round(cssH * dpr);

    if (!drawHudOverlay && (targetCanvas.width !== pixelW || targetCanvas.height !== pixelH)) {
      targetCanvas.width = pixelW;
      targetCanvas.height = pixelH;
    }

    const src = computeMiniCrop({
      view: frame.view,
      stageW: frame.width,
      stageH: frame.height,
      targetW: pixelW,
      targetH: pixelH,
      focusCompanion
    });

    const scaleX = pixelW / src.sw;
    const scaleY = pixelH / src.sh;

    ctx.save();
    ctx.globalAlpha = 1;
    ctx.fillStyle = '#1b2430';
    ctx.fillRect(0, 0, pixelW, pixelH);

    // 1. Draw calibrated day plate aligned with main stage projection
    const dx = (frame.cropLeft - src.sx) * scaleX;
    const dy = (frame.cropTop - src.sy) * scaleY;
    const dw = frame.cropW * scaleX;
    const dh = frame.cropH * scaleY;

    if (frame.plate?.complete && frame.plate.naturalWidth > 0) {
      ctx.drawImage(frame.plate, dx, dy, dw, dh);
    }

    // 2. Blend baked night plate smoothly when dusk/night is active
    if (frame.nightPlate?.complete && frame.nightPlate.naturalWidth > 0 && frame.nightOpacity > 0.005) {
      ctx.globalAlpha = Math.max(0, Math.min(1, frame.nightOpacity));
      ctx.drawImage(frame.nightPlate, dx, dy, dw, dh);
      ctx.globalAlpha = 1;
    }

    // 3. Composite live WebGL canvas synchronously (character + cup + ocean + wonders + rain)
    const glCanvas = frame.canvas;
    if (glCanvas.width > 0 && glCanvas.height > 0 && frame.width > 0 && frame.height > 0) {
      const glScaleX = glCanvas.width / frame.width;
      const glScaleY = glCanvas.height / frame.height;
      ctx.drawImage(
        glCanvas,
        src.sx * glScaleX,
        src.sy * glScaleY,
        src.sw * glScaleX,
        src.sh * glScaleY,
        0,
        0,
        pixelW,
        pixelH
      );
    }

    // 4. For Video PiP fallback (which cannot hold HTML controls), paint crisp cozy HUD directly on canvas
    if (drawHudOverlay) {
      const st = currentFormattedStatus();
      const grad = ctx.createLinearGradient(0, pixelH * 0.62, 0, pixelH);
      grad.addColorStop(0, 'rgba(16, 24, 36, 0)');
      grad.addColorStop(1, 'rgba(16, 24, 36, 0.72)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, pixelH * 0.62, pixelW, pixelH * 0.38);

      // Warm stationery clock pill at top-right
      const pillW = 136;
      const pillH = 52;
      const px = pixelW - pillW - 14;
      const py = 14;
      ctx.fillStyle = 'rgba(251, 246, 236, 0.90)';
      ctx.beginPath();
      ctx.roundRect(px, py, pillW, pillH, 12);
      ctx.fill();
      ctx.fillStyle = '#253342';
      ctx.font = '600 24px Georgia, serif';
      ctx.textAlign = 'right';
      ctx.fillText(st.clock, px + pillW - 14, py + 30);
      ctx.fillStyle = '#6b5f52';
      ctx.font = '12px "Microsoft YaHei", sans-serif';
      ctx.fillText(st.stateLabel, px + pillW - 14, py + 45);

      if (st.caption) {
        ctx.fillStyle = 'rgba(22, 30, 42, 0.76)';
        ctx.font = '14px "Microsoft YaHei", sans-serif';
        ctx.textAlign = 'center';
        const text = st.caption.slice(0, 26);
        const tw = Math.min(pixelW - 36, ctx.measureText(text).width + 24);
        ctx.beginPath();
        ctx.roundRect((pixelW - tw) / 2, pixelH - 42, tw, 28, 10);
        ctx.fill();
        ctx.fillStyle = '#fff9ec';
        ctx.fillText(text, pixelW / 2, pixelH - 23);
      }
    }

    ctx.restore();
  }

  function onMirrorFrame(frame) {
    const now = performance.now();
    // Cap mirror copy to ~24fps to stay ultra-light on laptop batteries
    if (now - lastMirrorAt < 38) return;
    lastMirrorAt = now;

    if (mode === 'document-pip' && pipCtx && pipCanvas) {
      drawMirroredFrame(pipCtx, pipCanvas, frame, {drawHudOverlay: false});
    } else if (mode === 'video-pip' && videoCtx && videoCanvas) {
      drawMirroredFrame(videoCtx, videoCanvas, frame, {drawHudOverlay: true});
    } else if (mode === 'dock-overlay' && dockCtx && dockCanvas) {
      drawMirroredFrame(dockCtx, dockCanvas, frame, {drawHudOverlay: false});
    }
  }

  function syncElements(els) {
    if (!els) return;
    const st = currentFormattedStatus();
    if (els.badgeText) els.badgeText.textContent = st.atmoBadge;
    if (els.badge) els.badge.dataset.mode = st.mode;
    if (els.clock) els.clock.textContent = st.clock;
    if (els.note) els.note.textContent = st.note || st.stateLabel;
    if (els.primaryBtn) els.primaryBtn.textContent = st.primaryLabel;
    if (els.muteBtn) {
      els.muteBtn.textContent = st.muted ? '开声' : '静音';
      els.muteBtn.dataset.active = String(st.muted);
    }
    if (els.zoomBtn) {
      els.zoomBtn.textContent = focusCompanion ? '全景' : '特写';
    }
    if (els.caption) {
      if (st.caption) {
        els.caption.innerHTML = '';
        const span = els.caption.ownerDocument.createElement('span');
        span.textContent = st.caption;
        els.caption.append(span);
      } else {
        els.caption.textContent = '';
      }
    }
  }

  function syncUI() {
    if (mode === 'document-pip') syncElements(pipElements);
    else if (mode === 'dock-overlay') syncElements(dockElements);
  }

  function buildInteractiveShell(doc, {isDock = false} = {}) {
    const shell = doc.createElement('div');
    shell.className = 'mini-shell';
    const canvas = doc.createElement('canvas');
    canvas.className = 'mini-canvas';
    canvas.title = '点击小深摸摸头或打招呼';

    const vignette = doc.createElement('div');
    vignette.className = 'mini-vignette';

    const top = doc.createElement('div');
    top.className = 'mini-top';
    const badge = doc.createElement('span');
    badge.className = 'mini-badge';
    const dot = doc.createElement('i');
    dot.className = 'dot';
    const badgeText = doc.createElement('span');
    badge.append(dot, badgeText);

    const topActions = doc.createElement('div');
    topActions.className = 'mini-top-actions';
    const zoomBtn = doc.createElement('button');
    zoomBtn.type = 'button';
    zoomBtn.className = 'mini-chip';
    zoomBtn.title = '切换特写 / 全景画面';
    const backBtn = doc.createElement('button');
    backBtn.type = 'button';
    backBtn.className = 'mini-chip';
    backBtn.textContent = isDock ? '关闭' : '回大窗';
    topActions.append(zoomBtn, backBtn);
    top.append(badge, topActions);

    const caption = doc.createElement('div');
    caption.className = 'mini-caption';

    const bottom = doc.createElement('div');
    bottom.className = 'mini-bottom';
    const clockCol = doc.createElement('div');
    clockCol.className = 'mini-clock-col';
    const clock = doc.createElement('span');
    clock.className = 'mini-clock';
    const note = doc.createElement('small');
    note.className = 'mini-note';
    clockCol.append(clock, note);

    const controls = doc.createElement('div');
    controls.className = 'mini-controls';
    const primaryBtn = doc.createElement('button');
    primaryBtn.type = 'button';
    primaryBtn.className = 'mini-btn primary';
    const waveBtn = doc.createElement('button');
    waveBtn.type = 'button';
    waveBtn.className = 'mini-btn';
    waveBtn.textContent = '招手';
    const drinkBtn = doc.createElement('button');
    drinkBtn.type = 'button';
    drinkBtn.className = 'mini-btn';
    drinkBtn.textContent = '喝水';
    const muteBtn = doc.createElement('button');
    muteBtn.type = 'button';
    muteBtn.className = 'mini-btn';
    controls.append(primaryBtn, waveBtn, drinkBtn, muteBtn);
    bottom.append(clockCol, controls);

    shell.append(canvas, vignette, top, caption, bottom);

    // Clicking the live canvas gently pats or waves at Xiaoshen with a subtle warm ripple
    canvas.addEventListener('pointerup', e => {
      if (e.button !== 0) return;
      const rect = canvas.getBoundingClientRect();
      const x = e.clientX - rect.left;
      const y = e.clientY - rect.top;
      const ripple = doc.createElement('span');
      ripple.className = 'mini-ripple';
      ripple.style.left = x + 'px';
      ripple.style.top = y + 'px';
      shell.append(ripple);
      requestAnimationFrame(() => ripple.classList.add('go'));
      setTimeout(() => ripple.remove(), 600);

      if (y < rect.height * 0.56) onPatCompanion();
      else onWaveCompanion();
    });

    zoomBtn.onclick = () => {
      focusCompanion = !focusCompanion;
      syncUI();
      getScene?.()?.renderMirrorFrame?.();
    };
    backBtn.onclick = () => {
      close();
      if (!isDock) {
        try { window.focus(); } catch {}
      }
    };
    primaryBtn.onclick = () => {
      onToggleTimer();
      setTimeout(syncUI, 30);
    };
    waveBtn.onclick = () => onWaveCompanion();
    drinkBtn.onclick = () => onDrinkCompanion();
    muteBtn.onclick = () => {
      onToggleMute();
      setTimeout(syncUI, 30);
    };

    const elements = {badge, badgeText, clock, note, primaryBtn, muteBtn, zoomBtn, caption};
    return {shell, canvas, elements};
  }

  function armCalmFade(shell) {
    clearTimeout(calmTimer);
    shell?.classList.remove('calm');
    calmTimer = setTimeout(() => {
      shell?.classList.add('calm');
    }, 2800);
  }

  async function openDocumentPiP() {
    const win = await window.documentPictureInPicture.requestWindow({
      width: MINI_DEFAULT_SIZE.width,
      height: MINI_DEFAULT_SIZE.height
    });
    pipWindow = win;
    const doc = win.document;
    doc.title = '间奏 · 小深伴学挂件';
    const style = doc.createElement('style');
    style.textContent = MINI_PIP_STYLES;
    doc.head.append(style);

    const built = buildInteractiveShell(doc, {isDock: false});
    pipShell = built.shell;
    pipCanvas = built.canvas;
    pipCtx = pipCanvas.getContext('2d', {alpha: false});
    pipElements = built.elements;
    doc.body.append(pipShell);

    const wake = () => armCalmFade(pipShell);
    pipShell.addEventListener('pointermove', wake, {passive: true});
    pipShell.addEventListener('pointerdown', wake, {passive: true});
    pipShell.addEventListener('pointerleave', () => {
      clearTimeout(calmTimer);
      calmTimer = setTimeout(() => pipShell?.classList.add('calm'), 900);
    });
    armCalmFade(pipShell);

    mode = 'document-pip';
    syncUI();

    const scene = getScene?.();
    scene?.setFrameMirror?.(onMirrorFrame);

    // Keep 3D companion animated inside the floating PiP window even while the main browser tab is backgrounded!
    const pump = now => {
      if (mode !== 'document-pip' || !pipWindow || pipWindow.closed) return;
      if (document.hidden) {
        getScene?.()?.renderMirrorFrame?.(now);
      }
      pipRafId = pipWindow.requestAnimationFrame(pump);
    };
    pipRafId = pipWindow.requestAnimationFrame(pump);

    win.addEventListener('pagehide', () => {
      if (mode === 'document-pip') close({fromPageHide: true});
    }, {once: true});

    onStateChange(true, mode);
    toast('已开启置顶迷你挂件，切去写代码或看文档时小深也会一直陪着你。');
  }

  async function openVideoPiP() {
    videoCanvas = document.createElement('canvas');
    videoCanvas.width = 640;
    videoCanvas.height = 400;
    videoCtx = videoCanvas.getContext('2d', {alpha: false});

    videoEl = document.createElement('video');
    videoEl.muted = true;
    videoEl.playsInline = true;
    videoEl.style.cssText = 'position:fixed;left:-9999px;top:-9999px;width:2px;height:2px;opacity:0;pointer-events:none;';
    document.body.append(videoEl);

    mode = 'video-pip';
    getScene?.()?.setFrameMirror?.(onMirrorFrame);
    getScene?.()?.renderMirrorFrame?.();

    videoStream = videoCanvas.captureStream(20);
    videoEl.srcObject = videoStream;
    await videoEl.play();
    await videoEl.requestPictureInPicture();

    videoTimer = setInterval(() => {
      if (mode !== 'video-pip') return;
      if (document.hidden) getScene?.()?.renderMirrorFrame?.();
    }, 50);

    videoEl.addEventListener('leavepictureinpicture', () => {
      if (mode === 'video-pip') close({fromPageHide: true});
    }, {once: true});

    onStateChange(true, mode);
    toast('已开启画中画挂件模式。');
  }

  function openDockOverlay() {
    const host = document.createElement('aside');
    host.id = 'mini-dock-overlay';
    host.className = 'mini-dock-overlay';
    host.setAttribute('aria-label', '小深迷你伴学挂件');

    const style = document.createElement('style');
    style.textContent = MINI_PIP_STYLES;
    host.append(style);

    const built = buildInteractiveShell(document, {isDock: true});
    dockEl = host;
    dockCanvas = built.canvas;
    dockCtx = dockCanvas.getContext('2d', {alpha: false});
    dockElements = built.elements;
    host.append(built.shell);

    // Make the fallback dock draggable around the viewport
    let dragging = false;
    let startX = 0, startY = 0, origRight = 24, origBottom = 88;
    built.shell.querySelector('.mini-top')?.addEventListener('pointerdown', e => {
      if (e.target.closest('button')) return;
      dragging = true;
      startX = e.clientX;
      startY = e.clientY;
      const cs = getComputedStyle(host);
      origRight = parseFloat(cs.right) || 24;
      origBottom = parseFloat(cs.bottom) || 88;
      e.currentTarget.setPointerCapture?.(e.pointerId);
    });
    window.addEventListener('pointermove', e => {
      if (!dragging || !dockEl) return;
      const dx = e.clientX - startX;
      const dy = e.clientY - startY;
      dockEl.style.right = Math.max(8, Math.min(window.innerWidth - 340, origRight - dx)) + 'px';
      dockEl.style.bottom = Math.max(8, Math.min(window.innerHeight - 230, origBottom - dy)) + 'px';
    }, {passive: true});
    window.addEventListener('pointerup', () => { dragging = false; }, {passive: true});

    document.body.append(host);
    mode = 'dock-overlay';
    syncUI();
    getScene?.()?.setFrameMirror?.(onMirrorFrame);
    onStateChange(true, mode);
    toast('当前浏览器不支持独立置顶小窗，已开启页内可拖拽迷你挂件。');
  }

  async function open() {
    if (isActive()) return;
    if (!getScene?.()) {
      toast('三维花房还在加载中，稍等一秒再开迷你小窗吧。');
      return;
    }
    const preferred = detectMiniModeSupport(window, document);
    try {
      if (preferred === 'document-pip') {
        await openDocumentPiP();
        return;
      }
      if (preferred === 'video-pip') {
        await openVideoPiP();
        return;
      }
    } catch (err) {
      // Gracefully fall back if Document PiP or Video PiP is rejected/unavailable
      close({silent: true});
      if (preferred === 'document-pip' && document.pictureInPictureEnabled) {
        try {
          await openVideoPiP();
          return;
        } catch {
          close({silent: true});
        }
      }
      console.warn('Mini PiP fallback:', err);
    }
    openDockOverlay();
  }

  function close({fromPageHide = false, silent = false} = {}) {
    const prevMode = mode;
    mode = null;
    clearTimeout(calmTimer);
    calmTimer = 0;
    getScene?.()?.setFrameMirror?.(null);

    if (pipWindow) {
      if (pipRafId) {
        try { pipWindow.cancelAnimationFrame(pipRafId); } catch {}
        pipRafId = 0;
      }
      if (!fromPageHide && !pipWindow.closed) {
        try { pipWindow.close(); } catch {}
      }
      pipWindow = null;
    }
    pipCanvas = null;
    pipCtx = null;
    pipShell = null;
    pipElements = null;

    if (videoTimer) {
      clearInterval(videoTimer);
      videoTimer = 0;
    }
    if (!fromPageHide && document.pictureInPictureElement && document.pictureInPictureElement === videoEl) {
      document.exitPictureInPicture().catch(() => {});
    }
    if (videoStream) {
      for (const track of videoStream.getTracks()) track.stop();
      videoStream = null;
    }
    if (videoEl) {
      videoEl.srcObject = null;
      videoEl.remove();
      videoEl = null;
    }
    videoCanvas = null;
    videoCtx = null;

    if (dockEl) {
      dockEl.remove();
      dockEl = null;
    }
    dockCanvas = null;
    dockCtx = null;
    dockElements = null;

    if (prevMode && !silent) {
      onStateChange(false, null);
    }
  }

  async function toggle() {
    if (isActive()) {
      close();
    } else {
      await open();
    }
  }

  return {
    get active() { return isActive(); },
    get mode() { return mode; },
    open,
    close,
    toggle,
    syncUI
  };
}
