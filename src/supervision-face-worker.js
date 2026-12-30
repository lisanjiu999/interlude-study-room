import {FaceLandmarker} from '@mediapipe/tasks-vision';
import loader from '@mediapipe/tasks-vision/vision_wasm_module_internal.js?url';
import binary from '@mediapipe/tasks-vision/vision_wasm_module_internal.wasm?url';
import {extractFaceSignals} from './core/focus-supervision.js';

let faceLandmarker = null;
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
      faceLandmarker = await FaceLandmarker.createFromOptions({
        wasmLoaderPath: absolute(loader),
        wasmBinaryPath: absolute(binary)
      }, {
        baseOptions: {modelAssetPath: model, delegate: 'CPU'},
        runningMode: 'VIDEO',
        numFaces: 1,
        outputFaceBlendshapes: true,
        outputFacialTransformationMatrixes: false,
        minFaceDetectionConfidence: 0.35,
        minFacePresenceConfidence: 0.35,
        minTrackingConfidence: 0.35
      });
      self.postMessage({type: 'ready'});
      return;
    }

    if (!faceLandmarker || !frame) return;
    const ts = nextTimestamp(time);
    const result = faceLandmarker.detectForVideo(frame, ts);
    const face = extractFaceSignals(result);
    self.postMessage({type: 'frame', face});
  } catch (error) {
    self.postMessage({type: 'error', message: String(error?.message || error)});
  } finally {
    frame?.close();
  }
};
