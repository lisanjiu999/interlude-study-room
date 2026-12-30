import {ObjectDetector} from '@mediapipe/tasks-vision';
import loader from '@mediapipe/tasks-vision/vision_wasm_module_internal.js?url';
import binary from '@mediapipe/tasks-vision/vision_wasm_module_internal.wasm?url';

let objectDetector = null;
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
      objectDetector = await ObjectDetector.createFromOptions({
        wasmLoaderPath: absolute(loader),
        wasmBinaryPath: absolute(binary)
      }, {
        baseOptions: {modelAssetPath: model, delegate: 'CPU'},
        runningMode: 'VIDEO',
        scoreThreshold: 0.35,
        maxResults: 3,
        categoryAllowlist: ['cell phone']
      });
      self.postMessage({type: 'ready'});
      return;
    }

    if (!objectDetector || !frame) return;
    const ts = nextTimestamp(time);
    const result = objectDetector.detectForVideo(frame, ts);
    const phone = result?.detections?.find(det =>
      det.categories?.some(c => c.categoryName === 'cell phone' && c.score >= 0.35)
    );
    self.postMessage({
      type: 'frame',
      phoneDetected: Boolean(phone),
      phoneScore: Math.round((phone?.categories?.[0]?.score ?? 0) * 100) / 100
    });
  } catch (error) {
    self.postMessage({type: 'error', message: String(error?.message || error)});
  } finally {
    frame?.close();
  }
};
