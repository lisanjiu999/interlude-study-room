import {GestureRecognizer} from '@mediapipe/tasks-vision';
import loader from '@mediapipe/tasks-vision/vision_wasm_module_internal.js?url';
import binary from '@mediapipe/tasks-vision/vision_wasm_module_internal.wasm?url';
import {waveGesture} from './wave-gesture.js';
import {stretchGesture} from './stretch-gesture.js';
import {openPalmConfidence} from './open-palm.js';

const waveDetectors = [waveGesture(), waveGesture()];
const detectStretch = stretchGesture();
let recognizer = null;
let lastTs = 0;

function nextTimestamp(rawTime) {
  const candidate = Math.max(1, Math.round(rawTime));
  lastTs = candidate > lastTs ? candidate : lastTs + 1;
  return lastTs;
}

self.onmessage = async ({data}) => {
  const {frame, time, model} = data;
  try {
    if (model) {
      const absolute = path => new URL(path, self.location.href).href;
      recognizer = await GestureRecognizer.createFromOptions({
        wasmLoaderPath: absolute(loader),
        wasmBinaryPath: absolute(binary)
      }, {
        baseOptions: {modelAssetPath: model, delegate: 'CPU'},
        runningMode: 'VIDEO',
        numHands: 2
      });
      self.postMessage({type: 'ready'});
      return;
    }

    if (!recognizer || !frame) return;
    const ts = nextTimestamp(time);
    const result = recognizer.recognizeForVideo(frame, ts);
    const hands = result.landmarks.map((points, index) => {
      const openPalm = result.gestures[index]?.find(({categoryName}) => categoryName === 'Open_Palm');
      const score = openPalmConfidence(openPalm?.score, points, result.worldLandmarks[index], frame.width / frame.height);
      const palm = {x: 0, y: 0, width: 0, score: 0};
      if (score >= 0.75 && points) {
        const {width, height} = frame;
        const across = Math.hypot((points[5].x - points[17].x) * width, (points[5].y - points[17].y) * height);
        const length = Math.hypot((points[0].x - points[9].x) * width, (points[0].y - points[9].y) * height);
        const size = Math.max(across, length * 0.75);
        if (size >= 8) {
          Object.assign(palm, {
            x: ((points[0].x + points[5].x + points[9].x + points[17].x) / 8 + points[12].x / 2) * width,
            y: (points[0].y + points[5].y + points[9].y + points[17].y) / 4 * height,
            width: size,
            score
          });
        }
      }
      return {x: points?.[0]?.x ?? 0.5, y: points?.[0]?.y ?? 1, score, palm};
    });

    const bySide = [null, null];
    for (const hand of hands) {
      const side = hand.x < 0.5 ? 0 : 1;
      if (!bySide[side] || hand.score > bySide[side].score) bySide[side] = hand;
    }
    const wave = waveDetectors.map((detect, index) => detect(bySide[index]?.palm, time)).some(Boolean);
    const stretch = detectStretch(hands, time);
    const waveArmed = waveDetectors.some(detect => detect.armed);
    const hand = hands.length > 0;
    const tracking = hands.some(value => value.score >= 0.75);
    self.postMessage({
      type: 'frame',
      wave,
      stretch: stretch.triggered,
      stretchTracking: stretch.tracking,
      armed: waveArmed,
      tracking,
      hand
    });
  } catch (error) {
    self.postMessage({type: 'error', message: String(error?.message || error)});
  } finally {
    frame?.close();
  }
};
