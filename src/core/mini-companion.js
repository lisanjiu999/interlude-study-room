// Pure framing math, capability detection, and status formatting for
// the Mini Desktop Companion / Picture-in-Picture widget mode.

export const MINI_DEFAULT_SIZE = Object.freeze({width: 396, height: 256});

export function detectMiniModeSupport(win = typeof window !== 'undefined' ? window : null, doc = typeof document !== 'undefined' ? document : null) {
  if (typeof win?.documentPictureInPicture?.requestWindow === 'function') {
    return 'document-pip';
  }
  if (doc?.pictureInPictureEnabled && typeof HTMLCanvasElement !== 'undefined' && typeof HTMLCanvasElement.prototype?.captureStream === 'function') {
    return 'video-pip';
  }
  return 'dock-overlay';
}

/**
 * Computes a pixel-locked source crop rectangle in main-stage CSS pixel coordinates
 * so both the Cycles plate image and the WebGL canvas mirror cleanly onto the mini widget.
 */
export function computeMiniCrop({
  view = 'sofa',
  stageW = 1280,
  stageH = 720,
  targetW = MINI_DEFAULT_SIZE.width,
  targetH = MINI_DEFAULT_SIZE.height,
  focusCompanion = true
} = {}) {
  const swStage = Math.max(1, Number(stageW) || 1280);
  const shStage = Math.max(1, Number(stageH) || 720);
  const tw = Math.max(1, Number(targetW) || MINI_DEFAULT_SIZE.width);
  const th = Math.max(1, Number(targetH) || MINI_DEFAULT_SIZE.height);
  const targetAspect = tw / th;
  const stageAspect = swStage / shStage;

  // Base cover crop preserving the target aspect ratio inside the stage
  let baseW = swStage;
  let baseH = shStage;
  if (stageAspect > targetAspect) {
    baseW = shStage * targetAspect;
  } else {
    baseH = swStage / targetAspect;
  }

  // Close-up framing gently zooms toward Xiaoshen + tabletop cup + outer bay horizon
  const zoom = focusCompanion ? (view === 'computer' ? 1.32 : 1.38) : 1.0;
  const sw = Math.min(swStage, Math.max(1, baseW / zoom));
  const sh = Math.min(shStage, Math.max(1, baseH / zoom));

  const anchorX = focusCompanion ? (view === 'computer' ? 0.48 : 0.49) : 0.50;
  const anchorY = focusCompanion ? (view === 'computer' ? 0.47 : 0.45) : 0.50;

  const sx = Math.max(0, Math.min(swStage - sw, anchorX * swStage - sw / 2));
  const sy = Math.max(0, Math.min(shStage - sh, anchorY * shStage - sh / 2));

  return {sx, sy, sw, sh};
}

export function formatMiniStatus({
  mode = 'idle',
  clock = '25:00',
  note = '',
  slotLabel = '午后',
  weatherLabel = '晴空',
  caption = '',
  muted = false,
  seat = 'sofa'
} = {}) {
  const isRunning = mode === 'focus' || mode === 'break';
  const isPaused = mode === 'paused';
  const stateLabel = mode === 'focus'
    ? '专注中'
    : mode === 'break'
      ? '短休中'
      : isPaused
        ? '已暂停'
        : '准备就绪';

  const primaryLabel = isRunning ? '暂停' : isPaused ? '继续' : '开始专注';
  const seatLabel = seat === 'computer' ? '书桌' : '花房';
  const cleanCaption = String(caption || '').replace(/^[「『]+|[」』]+$/g, '').trim();

  return {
    mode,
    clock: String(clock || '25:00'),
    note: String(note || '').trim(),
    stateLabel,
    primaryLabel,
    atmoBadge: `${seatLabel} · ${slotLabel} · ${weatherLabel}`,
    caption: cleanCaption,
    muted: Boolean(muted),
    isRunning,
    isPaused
  };
}
