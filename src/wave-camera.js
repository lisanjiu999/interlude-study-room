const errors = {
  NotAllowedError: '摄像头权限未开启，请在浏览器中允许后重试。',
  NotFoundError: '未检测到摄像头。',
  NotReadableError: '摄像头暂不可用，请检查设备是否被占用。',
};

export function waveCamera({button, indicator, status, video, onWave, onStretch}) {
  let current = null;
  const defaultStatus = '画面仅在本机识别，不会上传或保存。';
  const frameInterval = 1000 / 15;
  const supported = !!(navigator.mediaDevices?.getUserMedia && window.Worker &&
    window.OffscreenCanvas && window.createImageBitmap);

  function setStatus(message, phase) {
    if (status.textContent !== message) status.textContent = message;
    if (phase) status.dataset.phase = phase;
    else delete status.dataset.phase;
  }

  function stop(message = defaultStatus, phase = message === defaultStatus ? 'idle' : 'error') {
    const session = current;
    current = null;
    if (session) {
      clearTimeout(session.timer);
      session.worker?.terminate();
      session.stream?.getTracks().forEach(track => track.stop());
    }
    button.setAttribute('aria-pressed', 'false');
    indicator.hidden = true;
    video.hidden = true;
    video.srcObject = null;
    setStatus(message, phase);
  }

  async function takeFrame(session) {
    if (session !== current) return;
    session.timer = setTimeout(() => takeFrame(session), frameInterval);
    const {worker} = session;
    if (video.readyState < 2 || video.currentTime === session.lastFrame) return;
    clearTimeout(session.timer);
    session.lastFrame = video.currentTime;
    const time = session.frameTime = performance.now();
    let frame;
    try {
      const resizeWidth = Math.min(320, video.videoWidth);
      frame = await createImageBitmap(video, {
        resizeWidth, resizeHeight: Math.round(video.videoHeight * resizeWidth / video.videoWidth),
      });
      if (session !== current) return;
      worker.postMessage({frame, time}, [frame]);
      frame = null;
      session.timer = setTimeout(() => stop('识别响应超时，请重新开启。'), 5000);
    } catch {
      if (session === current) stop('无法读取摄像头画面，请重试。');
    } finally {
      frame?.close();
    }
  }

  async function start() {
    const session = {feedbackUntil: 0};
    current = session;
    button.setAttribute('aria-pressed', 'true');
    setStatus('等待摄像头权限…', 'requesting');

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: false, video: {width: {ideal: 640, max: 640}, height: {ideal: 480, max: 480}, facingMode: 'user'},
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
      indicator.hidden = false;
      video.hidden = false;
      setStatus('正在加载本地互动识别…', 'loading');
      video.srcObject = stream;
      session.timer = setTimeout(() => stop('识别启动超时，请重新开启。'), 45000);
      await video.play();
      if (session !== current) return;

      const worker = new Worker(new URL('./wave-worker.js', import.meta.url), {type: 'module'});
      session.worker = worker;
      function failure(detail) {
        if (session !== current) return;
        console.warn('Wave recognition', detail);
        stop('摄像头互动识别暂不可用，请重试。');
      }
      worker.onerror = event => failure(event.message);
      worker.onmessage = ({data}) => {
        if (session !== current) return;
        clearTimeout(session.timer);
        if (data.type === 'error') return failure(data.message);
        const now = performance.now();
        let message;
        if (data.stretch) {
          const response = onStretch?.();
          message = response === 'full' ? '已识别伸展，伙伴队列已满。' : '已识别伸展，小深跟你一起活动。';
          session.feedbackUntil = now + 2400;
          setStatus(message, 'recognized');
        } else if (data.wave) {
          const response = onWave();
          message = response === 'full' ? '已识别挥手，伙伴队列已满。' : '已识别挥手。';
          session.feedbackUntil = now + 2400;
          setStatus(message, 'recognized');
        } else if (now >= session.feedbackUntil) {
          if (data.stretchTracking) {
            message = '看到双手张开举起，保持一下可邀请小深伸展。';
            setStatus(message, 'arming');
          } else if (data.armed) {
            message = '张掌稳定，可以左右挥动。';
            setStatus(message, 'ready');
          } else if (data.tracking) {
            message = '手掌已识别，请保持张掌约半秒。';
            setStatus(message, 'arming');
          } else if (data.hand) {
            message = '已看到手，请掌心朝镜头、张开五指并保持。';
            setStatus(message, 'hand');
          } else {
            message = '等待手掌进入画面。';
            setStatus(message, 'search');
          }
        }
        const delay = data.type === 'ready' ? 0 : Math.max(0, frameInterval - (performance.now() - session.frameTime));
        session.timer = setTimeout(() => takeFrame(session), delay);
      };
      const model = new URL(`${import.meta.env.BASE_URL}vision/gesture_recognizer.task`, location.href).href;
      worker.postMessage({model});
    } catch (error) {
      if (session === current) stop(errors[error.name] ?? '摄像头启动失败，请重试。');
    }
  }

  button.disabled = !supported;
  if (!supported) setStatus('请在支持摄像头的浏览器中使用 HTTPS 或本地地址。', 'error');
  button.onclick = () => current ? stop() : start();
  indicator.onclick = () => {
    stop();
    document.querySelector('.room-tools [data-open=partner]').focus();
  };
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && current) stop('离开页面时已关闭摄像头。');
  });
  window.addEventListener('pagehide', () => {
    if (current) stop();
  });
}
