import io
import json
import os
import threading
import time
from collections import OrderedDict
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

os.environ['HF_HUB_OFFLINE'] = '1'
os.environ['TRANSFORMERS_OFFLINE'] = '1'
os.environ['TOKENIZERS_PARALLELISM'] = 'false'

import numpy as np
import soundfile as sf
import torch
from qwen_tts import Qwen3TTSModel

PROJECT_ROOT = Path(__file__).resolve().parent.parent
DEFAULT_MODEL_DIR = Path(os.environ.get('INTERLUDE_TTS_MODEL', r'D:\AIvideo\.tmp\interlude-voice\model'))
DEFAULT_REF_AUDIO = Path(os.environ.get('INTERLUDE_TTS_REF', str(PROJECT_ROOT / 'public' / 'voice' / 'hello.wav')))
REF_TEXT = '你来啦。这道题，我刚好也在看。'
HOST = os.environ.get('INTERLUDE_TTS_HOST', '127.0.0.1')
PORT = int(os.environ.get('INTERLUDE_TTS_PORT', '4179'))

state = {
    'ready': False,
    'loading': True,
    'error': None,
    'device': 'initializing',
    'model': None,
    'conditioning': None,
}
infer_lock = threading.Lock()
wav_cache = OrderedDict()
MAX_CACHE = 48


def finish_audio(x, sr):
    x = np.asarray(x, dtype=np.float32).flatten()
    if not len(x) or not np.isfinite(x).all():
        raise ValueError('invalid samples')
    active = np.flatnonzero(np.abs(x) > 0.009)
    if len(active) == 0:
        raise ValueError('silence')
    x = x[max(0, active[0] - int(sr * 0.055)):active[-1] + int(sr * 0.10) + 1].copy()
    n = sr // 100
    blocks = len(x) // n
    if blocks > 0:
        amp = np.sqrt(np.mean(x[:blocks * n].reshape(-1, n) ** 2, axis=1))
        result = []
        start = 0
        quiet = np.r_[False, amp < 0.003, False]
        for lo, hi in zip(np.flatnonzero(~quiet[:-1] & quiet[1:]), np.flatnonzero(quiet[:-1] & ~quiet[1:])):
            if hi - lo > 42:
                result.append(x[start:(lo + 16) * n])
                start = (hi - 10) * n
        result.append(x[start:])
        x = np.concatenate(result)
    loud = x[np.abs(x) > 0.018]
    power = np.sqrt(np.mean(loud ** 2)) if len(loud) else 0.01
    x *= min(0.187 / max(0.001, power), 0.93 / max(0.001, float(np.max(np.abs(x)))))
    fade = min(int(sr * 0.006), len(x) // 2)
    if fade > 1:
        x[:fade] *= np.linspace(0.0, 1.0, fade)
        x[-fade:] *= np.linspace(1.0, 0.0, fade)
    return x


def load_model():
    try:
        started = time.time()
        torch.set_num_threads(6)
        use_gpu = torch.cuda.is_available()
        if use_gpu:
            torch.backends.cuda.matmul.allow_tf32 = True
            torch.backends.cudnn.allow_tf32 = True
        device_name = torch.cuda.get_device_name(0) if use_gpu else 'CPU'
        state['device'] = device_name
        print(f'[Qwen3-TTS] Loading model from {DEFAULT_MODEL_DIR} on {device_name}...', flush=True)
        model = Qwen3TTSModel.from_pretrained(
            str(DEFAULT_MODEL_DIR),
            device_map='cuda:0' if use_gpu else 'cpu',
            dtype=torch.bfloat16 if use_gpu else torch.float32,
            attn_implementation='sdpa',
        )
        ref, fs = sf.read(str(DEFAULT_REF_AUDIO), dtype='float32')
        use_icl = os.environ.get('INTERLUDE_TTS_ICL', '0') == '1'
        conditioning = model.create_voice_clone_prompt(
            ref_audio=(ref, fs),
            ref_text=REF_TEXT,
            x_vector_only_mode=not use_icl,
        )
        state['model'] = model
        state['conditioning'] = conditioning
        # Warm up CUDA kernels with a tiny utterance so the first user reply is fast.
        with torch.inference_mode():
            model.generate_voice_clone(
                text='我在呢。',
                language='Chinese',
                voice_clone_prompt=conditioning,
                non_streaming_mode=True,
                subtalker_dosample=False,
                max_new_tokens=32,
                temperature=0.7,
                top_k=40,
                top_p=0.9,
            )
        state['ready'] = True
        state['loading'] = False
        print(f'[Qwen3-TTS] Ready in {time.time() - started:.1f}s ({device_name}, fast_clone={not use_icl})', flush=True)
    except Exception as exc:
        state['error'] = str(exc)
        state['loading'] = False
        print(f'[Qwen3-TTS] Failed to load: {exc}', flush=True)


def synthesize_wav(text):
    key = text.strip()
    if key in wav_cache:
        wav_cache.move_to_end(key)
        return wav_cache[key]

    with infer_lock:
        if key in wav_cache:
            wav_cache.move_to_end(key)
            return wav_cache[key]
        started = time.time()
        max_tokens = min(140, max(44, int(len(key) * 3.8)))
        with torch.inference_mode():
            waves, sr = state['model'].generate_voice_clone(
                text=key,
                language='Chinese',
                voice_clone_prompt=state['conditioning'],
                non_streaming_mode=True,
                subtalker_dosample=False,
                max_new_tokens=max_tokens,
                temperature=0.72,
                top_k=45,
                top_p=0.92,
            )
        audio = finish_audio(waves[0], sr)
        buf = io.BytesIO()
        sf.write(buf, audio, sr, format='WAV', subtype='PCM_16')
        payload = buf.getvalue()
        wav_cache[key] = payload
        if len(wav_cache) > MAX_CACHE:
            wav_cache.popitem(last=False)
        print(f'[Qwen3-TTS] Synthesized {len(key)} chars ({len(audio)/sr:.2f}s) in {time.time() - started:.2f}s', flush=True)
        return payload


class TTSHandler(BaseHTTPRequestHandler):
    def log_message(self, format, *args):
        return

    def _cors(self):
        self.send_header('Access-Control-Allow-Origin', '*')
        self.send_header('Access-Control-Allow-Methods', 'GET, POST, OPTIONS')
        self.send_header('Access-Control-Allow-Headers', 'Content-Type, Authorization')

    def _json(self, status, body):
        data = json.dumps(body, ensure_ascii=False).encode('utf-8')
        self.send_response(status)
        self._cors()
        self.send_header('Content-Type', 'application/json; charset=utf-8')
        self.send_header('Content-Length', str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def do_OPTIONS(self):
        self.send_response(204)
        self._cors()
        self.end_headers()

    def do_GET(self):
        if self.path.split('?')[0] == '/health':
            self._json(200, {
                'ok': True,
                'ready': state['ready'],
                'loading': state['loading'],
                'device': state['device'],
                'error': state['error'],
                'model': 'Qwen3-TTS (小深原声)',
            })
            return
        self._json(404, {'error': 'Not found'})

    def do_POST(self):
        if self.path.split('?')[0] != '/tts':
            self._json(404, {'error': 'Not found'})
            return
        if not state['ready']:
            status = 503 if state['loading'] else 500
            self._json(status, {'error': state['error'] or 'Model is still loading'})
            return
        try:
            length = int(self.headers.get('Content-Length', '0'))
            body = json.loads(self.rfile.read(length).decode('utf-8')) if length > 0 else {}
            text = str(body.get('text', '')).strip()[:200]
            if not text:
                self._json(400, {'error': 'Empty text'})
                return
            wav_bytes = synthesize_wav(text)
            self.send_response(200)
            self._cors()
            self.send_header('Content-Type', 'audio/wav')
            self.send_header('Content-Length', str(len(wav_bytes)))
            self.end_headers()
            self.wfile.write(wav_bytes)
        except (ConnectionAbortedError, BrokenPipeError):
            return
        except Exception as exc:
            print(f'[Qwen3-TTS] Error: {exc}', flush=True)
            try:
                self._json(500, {'error': str(exc)})
            except OSError:
                pass


if __name__ == '__main__':
    threading.Thread(target=load_model, daemon=True).start()
    server = ThreadingHTTPServer((HOST, PORT), TTSHandler)
    print(f'[Qwen3-TTS] Listening on http://{HOST}:{PORT}', flush=True)
    server.serve_forever()
