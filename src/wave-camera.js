import {createFocusSupervisor, defaultSupervisionPref} from './core/focus-supervision.js';

const errors = {
  NotAllowedError: '摄像头权限未开启，请在浏览器中允许后重试。',
  NotFoundError: '未检测到摄像头设备。',
  NotReadableError: '摄像头暂不可用，请检查设备是否被其他软件占用。'
};

export function waveCamera({
  button,
  extraButtons = [],
  indicator,
  status,
  extraStatuses = [],
  video,
  extraVideos = [],
  onWave,
  onStretch,
  getSupervisionConfig = defaultSupervisionPref,
  isFocusActive = () => true,
  onSupervisionUpdate = () => {},
  onSupervisionRemind = () => {},
  onSupervisionRecover = () => {}
}) {
  let current = null;
  const defaultStatus = '画面仅在本机识别走神、离座、手机与手势，不会上传或保存。';
  const faceInterval = 200;
  const objectInterval = 700;
  const waveInterval = 85;
  const windowPollInterval = 2500;
  const supported = !!(navigator.mediaDevices?.getUserMedia && window.Worker &&
    window.OffscreenCanvas && window.createImageBitmap);

  const allButtons = [button, ...extraButtons].filter(Boolean);
  const allStatuses = [status, ...extraStatuses].filter(Boolean);
  const allVideos = [video, ...extraVideos].filter(Boolean);
  const supervisor = createFocusSupervisor(getSupervisionConfig());

  function setStatus(message, phase) {
    for (const el of allStatuses) {
      if (el.textContent !== message) el.textContent = message;
      if (phase) el.dataset.phase = phase;
      else delete el.dataset.phase;
    }
  }

  function updateIndicator(active, label = '监督已开启', state = 'focused') {
    if (!indicator) return;
    indicator.hidden = !active;
    indicator.dataset.supervisionState = state;
    const span = indicator.querySelector('span');
    if (span) span.textContent = label;
  }

  function setButtonsPressed(pressed) {
    for (const btn of allButtons) {
      btn.setAttribute('aria-pressed', String(pressed));
    }
  }

  function stop(message = defaultStatus, phase = message === defaultStatus ? 'idle' : 'error') {
    const session = current;
    current = null;
    if (session) {
      clearTimeout(session.bootTimer);
      clearTimeout(session.faceTimer);
      clearTimeout(session.objectTimer);
      clearTimeout(session.waveTimer);
      clearInterval(session.windowTimer);
      session.faceWorker?.terminate();
      session.objectWorker?.terminate();
      session.waveWorker?.terminate();
      session.stream?.getTracks().forEach(track => track.stop());
      if (session.captureVideo) {
        session.captureVideo.srcObject = null;
        session.captureVideo.remove();
      }
    }
    supervisor.reset();
    setButtonsPressed(false);
    updateIndicator(false);
    for (const v of allVideos) {
      v.hidden = true;
      v.srcObject = null;
    }
    setStatus(message, phase);
    onSupervisionUpdate({
      running: false,
      state: 'idle',
      label: '未开启',
      detail: message,
      windowInfo: null,
      windowClass: null,
      stats: null
    });
  }

  function buildVisionSnapshot(session) {
    if (!session.faceReady || !session.lastFace) return null;
    return {
      ...session.lastFace,
      phoneDetected: session.phoneDetected,
      phoneScore: session.phoneScore
    };
  }

  function applySupervisionTick(session) {
    if (session !== current) return null;
    supervisor.updateConfig(getSupervisionConfig());
    const visionPayload = buildVisionSnapshot(session);
    const result = supervisor.step({
      now: Date.now(),
      vision: visionPayload,
      windowInfo: session.lastWindowInfo,
      focusActive: Boolean(isFocusActive()),
      pageHidden: document.hidden
    });

    const isAlert = !['focused', 'standby'].includes(result.state);
    const pillLabel = result.state === 'standby'
      ? '监督待命中'
      : isAlert
        ? result.label
        : (document.hidden ? '后台监督中' : '专注监督中');
    updateIndicator(true, pillLabel, result.state);

    onSupervisionUpdate({
      running: true,
      ...result,
      vision: visionPayload,
      windowInfo: session.lastWindowInfo,
      capabilities: {
        face: session.faceReady,
        object: session.objectReady,
        gesture: session.waveReady
      }
    });

    if (result.shouldRemind && result.reminder) {
      onSupervisionRemind(result.reminder, result);
    } else if (result.recovered) {
      onSupervisionRecover(result);
    }

    return result;
  }

  async function pollActiveWindow(session) {
    if (session !== current) return;
    const cfg = getSupervisionConfig();
    if (!cfg.windowMonitor) {
      session.lastWindowInfo = null;
      if (document.hidden) applySupervisionTick(session);
      return;
    }
    try {
      const res = await fetch('/api/desktop/active-window', {cache: 'no-store'});
      if (session !== current) return;
      if (res.ok) {
        const data = await res.json();
        session.lastWindowInfo = data;
      }
    } catch {
      // Keep last known window info on transient network blip
    }
    if (session !== current) return;
    if (document.hidden || !session.faceReady) {
      applySupervisionTick(session);
    }
  }

  async function captureFrame(session, maxWidth) {
    const sourceVideo = session.captureVideo || allVideos[0];
    if (!sourceVideo || sourceVideo.readyState < 2 || !sourceVideo.videoWidth || !sourceVideo.videoHeight) {
      return null;
    }
    const resizeWidth = Math.min(maxWidth, sourceVideo.videoWidth);
    const resizeHeight = Math.max(1, Math.round(sourceVideo.videoHeight * resizeWidth / sourceVideo.videoWidth));
    return createImageBitmap(sourceVideo, {resizeWidth, resizeHeight});
  }

  async function pumpFace(session) {
    if (session !== current || !session.faceReady || !session.faceWorker) return;
    if (document.hidden) {
      session.faceTimer = setTimeout(() => pumpFace(session), 1000);
      return;
    }
    let frame = null;
    try {
      frame = await captureFrame(session, 480);
      if (session !== current) return;
      if (!frame) {
        session.faceTimer = setTimeout(() => pumpFace(session), faceInterval);
        return;
      }
      session.faceSentAt = performance.now();
      session.faceWorker.postMessage({frame, time: session.faceSentAt}, [frame]);
      frame = null;
    } catch {
      if (session === current) {
        session.faceTimer = setTimeout(() => pumpFace(session), faceInterval);
      }
    } finally {
      frame?.close();
    }
  }

  async function pumpObject(session) {
    if (session !== current || !session.objectReady || !session.objectWorker) return;
    if (document.hidden) {
      session.objectTimer = setTimeout(() => pumpObject(session), 1500);
      return;
    }
    let frame = null;
    try {
      frame = await captureFrame(session, 320);
      if (session !== current) return;
      if (!frame) {
        session.objectTimer = setTimeout(() => pumpObject(session), objectInterval);
        return;
      }
      session.objectSentAt = performance.now();
      session.objectWorker.postMessage({frame, time: session.objectSentAt}, [frame]);
      frame = null;
    } catch {
      if (session === current) {
        session.objectTimer = setTimeout(() => pumpObject(session), objectInterval);
      }
    } finally {
      frame?.close();
    }
  }

  async function pumpWave(session) {
    if (session !== current || !session.waveReady || !session.waveWorker) return;
    if (document.hidden) {
      session.waveTimer = setTimeout(() => pumpWave(session), 1000);
      return;
    }
    let frame = null;
    try {
      frame = await captureFrame(session, 320);
      if (session !== current) return;
      if (!frame) {
        session.waveTimer = setTimeout(() => pumpWave(session), waveInterval);
        return;
      }
      session.waveSentAt = performance.now();
      session.waveWorker.postMessage({frame, time: session.waveSentAt}, [frame]);
      frame = null;
    } catch {
      if (session === current) {
        session.waveTimer = setTimeout(() => pumpWave(session), waveInterval);
      }
    } finally {
      frame?.close();
    }
  }

  function refreshReadyBanner(session) {
    if (session !== current) return;
    const mods = [
      session.faceReady ? '人脸走神' : null,
      session.objectReady ? '手机' : null,
      session.waveReady ? '手势' : null
    ].filter(Boolean);
    if (mods.length) {
      setStatus(`伴学监督已开启（${mods.join('/')}），画面仅在本机分析。`, 'ready');
    }
  }

  async function start() {
    const session = {
      feedbackUntil: 0,
      lastWindowInfo: null,
      faceReady: false,
      objectReady: false,
      waveReady: false,
      lastFace: null,
      phoneDetected: false,
      phoneScore: 0
    };
    current = session;
    supervisor.reset();
    supervisor.updateConfig(getSupervisionConfig());
    setButtonsPressed(true);
    setStatus('等待摄像头权限…', 'requesting');

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: {width: {ideal: 640, max: 640}, height: {ideal: 480, max: 480}, facingMode: 'user'}
      });
      if (session !== current) {
        stream.getTracks().forEach(track => track.stop());
        return;
      }
      session.stream = stream;
      stream.getVideoTracks().forEach(track => {
        track.addEventListener('ended', () => {
          if (session === current) stop('摄像头已断开，可以重新开启。');
        }, {once: true});
      });

      updateIndicator(true, '正在加载人脸模型…', 'loading');
      // Keep a live rendered video element so closing the side sheet never stalls frame decoding.
      const captureVideo = document.createElement('video');
      captureVideo.muted = true;
      captureVideo.playsInline = true;
      captureVideo.setAttribute('aria-hidden', 'true');
      captureVideo.style.cssText = 'position:fixed;left:0;top:0;width:2px;height:2px;opacity:0.001;pointer-events:none;z-index:-1;';
      captureVideo.srcObject = stream;
      document.body.append(captureVideo);
      session.captureVideo = captureVideo;

      for (const v of allVideos) {
        v.hidden = false;
        v.srcObject = stream;
      }
      setStatus('正在加载本机视觉监督模型…', 'loading');
      session.bootTimer = setTimeout(() => {
        if (session === current && !session.faceReady) {
          stop('人脸视觉模型启动超时，请重试。');
        }
      }, 25000);

      await captureVideo.play();
      await Promise.all(allVideos.map(v => v.play().catch(() => {})));
      if (session !== current) return;

      // Start Windows active-window polling immediately alongside vision.
      pollActiveWindow(session);
      session.windowTimer = setInterval(() => pollActiveWindow(session), windowPollInterval);

      const base = import.meta.env.BASE_URL || '/';
      const faceModelUrl = new URL(`${base}vision/face_landmarker.task`, location.href).href;
      const objectModelUrl = new URL(`${base}vision/efficientdet_lite0.tflite`, location.href).href;
      const gestureModelUrl = new URL(`${base}vision/gesture_recognizer.task`, location.href).href;

      // 1. Primary worker: dedicated FaceLandmarker (starts in ~2s with zero WASM contention).
      const faceWorker = new Worker(new URL('./supervision-face-worker.js', import.meta.url), {type: 'module'});
      session.faceWorker = faceWorker;
      faceWorker.onerror = event => {
        if (session !== current) return;
        console.warn('Face worker error:', event.message);
        stop(`人脸视觉识别启动失败（${event.message || 'Worker 异常'}），请重试。`);
      };
      faceWorker.onmessage = ({data}) => {
        if (session !== current) return;
        if (data.type === 'error') {
          console.warn('Face worker error:', data.message);
          stop(`人脸视觉识别暂不可用（${data.message || '未知错误'}），请重试。`);
          return;
        }
        if (data.type === 'ready') {
          clearTimeout(session.bootTimer);
          session.faceReady = true;
          refreshReadyBanner(session);
          pumpFace(session);
          // Launch optional phone & gesture workers AFTER face worker is live so they never delay startup.
          startOptionalWorkers(session, objectModelUrl, gestureModelUrl);
          return;
        }
        if (data.type === 'frame') {
          session.lastFace = data.face;
          const now = performance.now();
          const supResult = applySupervisionTick(session);
          if (now >= session.feedbackUntil && supResult) {
            if (!['focused', 'standby'].includes(supResult.state)) {
              setStatus(`${supResult.label}：${supResult.detail}`, 'alert');
            } else {
              setStatus(`${supResult.label} · ${supResult.detail}`, supResult.state === 'standby' ? 'search' : 'ready');
            }
          }
          const delay = Math.max(0, faceInterval - (performance.now() - (session.faceSentAt || now)));
          session.faceTimer = setTimeout(() => pumpFace(session), delay);
        }
      };
      faceWorker.postMessage({model: faceModelUrl});
    } catch (error) {
      if (session === current) stop(errors[error.name] ?? '摄像头启动失败，请重试。');
    }
  }

  function startOptionalWorkers(session, objectModelUrl, gestureModelUrl) {
    if (session !== current) return;

    // 2. Optional phone detector worker (isolated thread; failure never stops face supervision).
    try {
      const objectWorker = new Worker(new URL('./supervision-object-worker.js', import.meta.url), {type: 'module'});
      session.objectWorker = objectWorker;
      objectWorker.onerror = event => {
        console.warn('Object worker disabled:', event.message);
        if (session === current) {
          session.objectReady = false;
          objectWorker.terminate();
          session.objectWorker = null;
        }
      };
      objectWorker.onmessage = ({data}) => {
        if (session !== current) return;
        if (data.type === 'error') {
          console.warn('Object worker error:', data.message);
          session.objectReady = false;
          objectWorker.terminate();
          session.objectWorker = null;
          return;
        }
        if (data.type === 'ready') {
          session.objectReady = true;
          refreshReadyBanner(session);
          pumpObject(session);
          return;
        }
        if (data.type === 'frame') {
          session.phoneDetected = Boolean(data.phoneDetected);
          session.phoneScore = data.phoneScore || 0;
          const delay = Math.max(0, objectInterval - (performance.now() - (session.objectSentAt || performance.now())));
          session.objectTimer = setTimeout(() => pumpObject(session), delay);
        }
      };
      objectWorker.postMessage({model: objectModelUrl});
    } catch (err) {
      console.warn('Object worker skipped:', err);
    }

    // 3. Optional hand wave/stretch worker (isolated thread; failure never stops face supervision).
    try {
      const waveWorker = new Worker(new URL('./wave-worker.js', import.meta.url), {type: 'module'});
      session.waveWorker = waveWorker;
      waveWorker.onerror = event => {
        console.warn('Wave worker disabled:', event.message);
        if (session === current) {
          session.waveReady = false;
          waveWorker.terminate();
          session.waveWorker = null;
        }
      };
      waveWorker.onmessage = ({data}) => {
        if (session !== current) return;
        if (data.type === 'error') {
          console.warn('Wave worker error:', data.message);
          session.waveReady = false;
          waveWorker.terminate();
          session.waveWorker = null;
          return;
        }
        if (data.type === 'ready') {
          session.waveReady = true;
          refreshReadyBanner(session);
          pumpWave(session);
          return;
        }
        if (data.type === 'frame') {
          const now = performance.now();
          if (data.stretch) {
            const response = onStretch?.();
            const message = response === 'full' ? '已识别伸展，伙伴队列已满。' : '已识别伸展，小深跟你一起活动。';
            session.feedbackUntil = now + 2400;
            setStatus(message, 'recognized');
          } else if (data.wave) {
            const response = onWave?.();
            const message = response === 'full' ? '已识别挥手，伙伴队列已满。' : '已识别挥手。';
            session.feedbackUntil = now + 2400;
            setStatus(message, 'recognized');
          }
          const delay = Math.max(0, waveInterval - (performance.now() - (session.waveSentAt || now)));
          session.waveTimer = setTimeout(() => pumpWave(session), delay);
        }
      };
      waveWorker.postMessage({model: gestureModelUrl});
    } catch (err) {
      console.warn('Wave worker skipped:', err);
    }
  }

  for (const btn of allButtons) {
    btn.disabled = !supported;
    btn.onclick = () => (current ? stop() : start());
  }
  if (!supported) setStatus('请在支持摄像头的浏览器中使用 HTTPS 或本机地址。', 'error');

  if (indicator) {
    indicator.onclick = () => {
      const partnerBtn = document.querySelector('.room-tools [data-open=partner]');
      if (partnerBtn) partnerBtn.click();
      else stop();
    };
  }

  document.addEventListener('visibilitychange', () => {
    if (!current) return;
    if (document.hidden) {
      // Keep supervision alive in background so switching to a game is still caught!
      pollActiveWindow(current);
    } else {
      clearTimeout(current.faceTimer);
      clearTimeout(current.objectTimer);
      clearTimeout(current.waveTimer);
      if (current.faceReady) current.faceTimer = setTimeout(() => pumpFace(current), 80);
      if (current.objectReady) current.objectTimer = setTimeout(() => pumpObject(current), 200);
      if (current.waveReady) current.waveTimer = setTimeout(() => pumpWave(current), 120);
      pollActiveWindow(current);
    }
  });

  window.addEventListener('pagehide', () => {
    if (current) stop();
  });

  return {
    start,
    stop,
    get running() { return Boolean(current); },
    refreshConfig() {
      supervisor.updateConfig(getSupervisionConfig());
    }
  };
}
