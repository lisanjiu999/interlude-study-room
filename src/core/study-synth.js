// Warm procedural study music synthesizer (Acoustic Guitar, Felt Piano, Lo-Fi Rhodes, Harp, Tide Pad)
// + tactile cozy Foley sound effects (paper turn, wood/brass click, porcelain cup, pencil note, wax stamp).
// Zero external network dependencies; routes directly into SoundDesk's WebAudio buses.

export const SYNTH_TRACKS = [
  {id: 'synth-guitar-afternoon', title: '海盐午后 · 木吉他', artist: '鲸歌花房 · 原声指弹', synth: 'guitar-afternoon'},
  {id: 'synth-felt-rain', title: '窗台细雨 · 毡音钢琴', artist: '鲸歌花房 · 柔光钢琴', synth: 'felt-rain'},
  {id: 'synth-lofi-rhodes', title: '晚风书屋 · Lo-Fi 电钢', artist: '鲸歌花房 · 轻量 Lo-Fi', synth: 'lofi-rhodes'},
  {id: 'synth-night-guitar', title: '灯塔夜航 · 暖木吉他', artist: '鲸歌花房 · 深夜指弹', synth: 'night-guitar'},
  {id: 'synth-morning-harp', title: '绣球晨露 · 竖琴轻语', artist: '鲸歌花房 · 晨读器乐', synth: 'morning-harp'},
  {id: 'synth-tide-pad', title: '潮汐深读 · 极简暖垫', artist: '鲸歌花房 · 深度专注', synth: 'tide-pad'}
];

function midiToHz(midi) {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

const PROGRAMS = {
  'guitar-afternoon': {
    bpm: 74,
    mode: 'guitar',
    chords: [
      [48, 55, 60, 64, 67, 71], // Cmaj7
      [41, 48, 53, 57, 60, 64], // Fmaj7
      [45, 52, 57, 60, 64, 67], // Am7
      [43, 50, 55, 59, 62, 64]  // G6
    ],
    pattern: [0, 2, 3, 4, 5, 3, 4, 2]
  },
  'felt-rain': {
    bpm: 64,
    mode: 'felt',
    chords: [
      [50, 57, 61, 64, 66, 69], // Dmaj9
      [47, 54, 59, 62, 66, 69], // Bm7
      [43, 50, 55, 59, 62, 66], // Gmaj7
      [45, 52, 57, 61, 64, 66]  // A6
    ],
    pattern: [0, 3, 4, -1, 2, 5, 3, -1]
  },
  'lofi-rhodes': {
    bpm: 70,
    mode: 'rhodes',
    chords: [
      [51, 55, 58, 62, 65], // Ebmaj9
      [48, 55, 58, 62, 67], // Cm9
      [44, 51, 55, 58, 63], // Abmaj7
      [46, 53, 56, 60, 65]  // Bb9sus4
    ],
    pattern: [0, -1, 2, 4, -1, 3, -1, 1]
  },
  'night-guitar': {
    bpm: 60,
    mode: 'guitar',
    chords: [
      [40, 47, 52, 55, 59, 66], // Em9
      [48, 55, 60, 64, 67, 71], // Cmaj7
      [43, 50, 55, 59, 62, 66], // Gmaj7
      [50, 57, 62, 66, 69, 71]  // D6
    ],
    pattern: [0, 1, 3, 4, 2, 5, 3, -1]
  },
  'morning-harp': {
    bpm: 78,
    mode: 'harp',
    chords: [
      [53, 57, 60, 64, 69, 72], // Fmaj7
      [50, 57, 60, 64, 65, 69], // Dm9
      [46, 53, 57, 60, 62, 65], // Bbmaj7
      [48, 55, 58, 62, 65, 67]  // C9sus4
    ],
    pattern: [0, 1, 2, 3, 4, 5, 4, 2]
  },
  'tide-pad': {
    bpm: 52,
    mode: 'pad',
    chords: [
      [48, 55, 62, 64, 67], // Cadd9
      [45, 52, 59, 60, 64], // Am9
      [41, 48, 55, 57, 60], // Fadd9
      [43, 50, 57, 59, 62]  // Gadd9
    ],
    pattern: [0, -1, -1, -1, 2, -1, -1, -1]
  }
};

export class StudyMusicSynth {
  constructor(ctx, destination) {
    this.ctx = ctx;
    this.destination = destination;
    this.activeKey = null;
    this.timer = null;
    this.stepIndex = 0;
    this.chordIndex = 0;

    // Warm studio bus: tape low-pass + subtle dual-tap space delay
    this.bus = ctx.createGain();
    this.bus.gain.value = 0.85;

    this.tone = ctx.createBiquadFilter();
    this.tone.type = 'lowpass';
    this.tone.frequency.value = 2300;
    this.tone.Q.value = 0.65;

    this.delayL = ctx.createDelay(1.0);
    this.delayR = ctx.createDelay(1.0);
    this.delayL.delayTime.value = 0.27;
    this.delayR.delayTime.value = 0.41;

    this.delayFilter = ctx.createBiquadFilter();
    this.delayFilter.type = 'lowpass';
    this.delayFilter.frequency.value = 1350;

    this.delayFeedback = ctx.createGain();
    this.delayFeedback.gain.value = 0.22;

    this.wetGain = ctx.createGain();
    this.wetGain.gain.value = 0.28;

    this.bus.connect(this.tone);
    this.tone.connect(this.destination);

    this.tone.connect(this.delayL);
    this.delayL.connect(this.delayFilter);
    this.delayFilter.connect(this.delayR);
    this.delayR.connect(this.delayFeedback);
    this.delayFeedback.connect(this.delayL);
    this.delayFilter.connect(this.wetGain);
    this.delayR.connect(this.wetGain);
    this.wetGain.connect(this.destination);
  }

  start(programKey) {
    const prog = PROGRAMS[programKey];
    if (!prog) return;
    if (this.activeKey === programKey && this.timer) return;
    this.stop();
    this.activeKey = programKey;
    this.stepIndex = 0;
    this.chordIndex = 0;
    this.tone.frequency.setTargetAtTime(
      prog.mode === 'pad' ? 1150 : prog.mode === 'felt' ? 1750 : prog.mode === 'rhodes' ? 2100 : 2550,
      this.ctx.currentTime,
      0.08
    );

    const stepMs = (60 / prog.bpm) * 500; // eighth-note pulse
    const tick = () => {
      if (this.activeKey !== programKey) return;
      this.scheduleStep(prog);
      this.timer = setTimeout(tick, stepMs);
    };
    tick();
  }

  stop() {
    this.activeKey = null;
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
  }

  scheduleStep(prog) {
    const chord = prog.chords[this.chordIndex % prog.chords.length];
    const pat = prog.pattern;
    const slot = pat[this.stepIndex % pat.length];
    const now = this.ctx.currentTime + 0.03 + (Math.random() - 0.5) * 0.016;

    // Gentle chord bed on beat 1 of each bar
    if (this.stepIndex % pat.length === 0) {
      if (prog.mode === 'rhodes' || prog.mode === 'pad') {
        chord.forEach((midi, idx) => {
          this.playVoice(prog.mode, midiToHz(midi), now + idx * 0.038, prog.mode === 'pad' ? 5.2 : 3.2, prog.mode === 'pad' ? 0.032 : 0.044);
        });
      } else {
        // Warm bass root anchor on bar start
        this.playVoice(prog.mode, midiToHz(chord[0]), now, 2.8, 0.085);
      }
    }

    if (slot >= 0 && slot < chord.length) {
      const midi = chord[slot];
      // Occasional delicate octave shimmer on sparse notes
      const lift = (this.stepIndex % 16 === 11 && Math.random() < 0.45) ? 12 : 0;
      const velocity = (slot === 0 ? 0.075 : 0.056) * (0.86 + Math.random() * 0.24);
      const dur = prog.mode === 'pad' ? 4.4 : prog.mode === 'felt' ? 2.6 : 1.9;
      this.playVoice(prog.mode, midiToHz(midi + lift), now, dur, velocity);
    }

    this.stepIndex += 1;
    if (this.stepIndex % pat.length === 0) {
      this.chordIndex = (this.chordIndex + 1) % prog.chords.length;
    }
  }

  playVoice(mode, freq, startTime, duration, peak) {
    const ctx = this.ctx;
    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, startTime);

    const filt = ctx.createBiquadFilter();
    filt.type = 'lowpass';

    const osc1 = ctx.createOscillator();
    const osc2 = ctx.createOscillator();
    const osc2Gain = ctx.createGain();

    if (mode === 'guitar') {
      osc1.type = 'triangle';
      osc1.frequency.setValueAtTime(freq, startTime);
      osc2.type = 'sine';
      osc2.frequency.setValueAtTime(freq * 2, startTime);
      osc2Gain.gain.value = 0.22;
      filt.frequency.setValueAtTime(Math.min(3400, freq * 6.5), startTime);
      filt.frequency.exponentialRampToValueAtTime(Math.max(420, freq * 1.9), startTime + 0.55);
      env.gain.linearRampToValueAtTime(peak, startTime + 0.012);
      env.gain.exponentialRampToValueAtTime(peak * 0.36, startTime + 0.28);
      env.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);
    } else if (mode === 'felt') {
      osc1.type = 'sine';
      osc1.frequency.setValueAtTime(freq, startTime);
      osc2.type = 'triangle';
      osc2.frequency.setValueAtTime(freq * 2, startTime);
      osc2Gain.gain.value = 0.10;
      filt.frequency.setValueAtTime(Math.min(2000, freq * 4.2), startTime);
      filt.frequency.exponentialRampToValueAtTime(Math.max(360, freq * 1.5), startTime + 0.9);
      env.gain.linearRampToValueAtTime(peak, startTime + 0.032);
      env.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);
    } else if (mode === 'rhodes') {
      osc1.type = 'sine';
      osc1.frequency.setValueAtTime(freq, startTime);
      osc2.type = 'sine';
      osc2.frequency.setValueAtTime(freq * 3, startTime);
      osc2Gain.gain.setValueAtTime(0.18, startTime);
      osc2Gain.gain.exponentialRampToValueAtTime(0.008, startTime + 0.22);
      filt.frequency.setValueAtTime(2200, startTime);
      env.gain.linearRampToValueAtTime(peak, startTime + 0.018);
      env.gain.exponentialRampToValueAtTime(peak * 0.55, startTime + 0.45);
      env.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);
    } else if (mode === 'harp') {
      osc1.type = 'triangle';
      osc1.frequency.setValueAtTime(freq, startTime);
      osc2.type = 'sine';
      osc2.frequency.setValueAtTime(freq * 2, startTime);
      osc2Gain.gain.value = 0.26;
      filt.frequency.setValueAtTime(3200, startTime);
      filt.frequency.exponentialRampToValueAtTime(900, startTime + 0.7);
      env.gain.linearRampToValueAtTime(peak, startTime + 0.009);
      env.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);
    } else {
      // pad
      osc1.type = 'sine';
      osc1.frequency.setValueAtTime(freq, startTime);
      osc2.type = 'triangle';
      osc2.frequency.setValueAtTime(freq * 1.003, startTime);
      osc2Gain.gain.value = 0.28;
      filt.frequency.setValueAtTime(960, startTime);
      env.gain.linearRampToValueAtTime(peak, startTime + 1.25);
      env.gain.linearRampToValueAtTime(peak * 0.75, startTime + duration * 0.6);
      env.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);
    }

    osc1.connect(filt);
    osc2.connect(osc2Gain).connect(filt);
    filt.connect(env).connect(this.bus);

    osc1.start(startTime);
    osc2.start(startTime);
    osc1.stop(startTime + duration + 0.05);
    osc2.stop(startTime + duration + 0.05);
  }
}

let cachedNoiseBuffer = null;

function getNoiseBuffer(ctx) {
  if (cachedNoiseBuffer && cachedNoiseBuffer.sampleRate === ctx.sampleRate) return cachedNoiseBuffer;
  const length = Math.floor(ctx.sampleRate * 0.35);
  const buf = ctx.createBuffer(1, length, ctx.sampleRate);
  const data = buf.getChannelData(0);
  let last = 0;
  for (let i = 0; i < length; i++) {
    const white = Math.random() * 2 - 1;
    // Soft pink-ish tilt so foley sounds warm and natural
    last = (last + 0.14 * white) / 1.14;
    data[i] = last * 2.2;
  }
  cachedNoiseBuffer = buf;
  return buf;
}

export function triggerStudyFoley(ctx, destination, kind = 'click') {
  const now = ctx.currentTime + 0.008;

  if (kind === 'paper') {
    const src = ctx.createBufferSource();
    src.buffer = getNoiseBuffer(ctx);
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(1100, now);
    filter.frequency.exponentialRampToValueAtTime(2400, now + 0.09);
    filter.Q.value = 1.4;
    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, now);
    env.gain.linearRampToValueAtTime(0.055, now + 0.025);
    env.gain.exponentialRampToValueAtTime(0.0001, now + 0.12);
    src.connect(filter).connect(env).connect(destination);
    src.start(now);
    src.stop(now + 0.14);
    return;
  }

  if (kind === 'cup') {
    // Porcelain clink + warm wood coaster tap
    const ping = ctx.createOscillator();
    const pingEnv = ctx.createGain();
    ping.type = 'sine';
    ping.frequency.setValueAtTime(1540, now);
    ping.frequency.exponentialRampToValueAtTime(1480, now + 0.12);
    pingEnv.gain.setValueAtTime(0.0001, now);
    pingEnv.gain.linearRampToValueAtTime(0.042, now + 0.006);
    pingEnv.gain.exponentialRampToValueAtTime(0.0001, now + 0.16);
    ping.connect(pingEnv).connect(destination);
    ping.start(now);
    ping.stop(now + 0.18);

    const thud = ctx.createOscillator();
    const thudEnv = ctx.createGain();
    thud.type = 'triangle';
    thud.frequency.setValueAtTime(195, now + 0.015);
    thud.frequency.exponentialRampToValueAtTime(92, now + 0.065);
    thudEnv.gain.setValueAtTime(0.0001, now + 0.015);
    thudEnv.gain.linearRampToValueAtTime(0.05, now + 0.022);
    thudEnv.gain.exponentialRampToValueAtTime(0.0001, now + 0.075);
    thud.connect(thudEnv).connect(destination);
    thud.start(now + 0.015);
    thud.stop(now + 0.09);
    return;
  }

  if (kind === 'pen') {
    for (const offset of [0, 0.065]) {
      const src = ctx.createBufferSource();
      src.buffer = getNoiseBuffer(ctx);
      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.value = 2650;
      filter.Q.value = 2.6;
      const env = ctx.createGain();
      env.gain.setValueAtTime(0.0001, now + offset);
      env.gain.linearRampToValueAtTime(0.032, now + offset + 0.014);
      env.gain.exponentialRampToValueAtTime(0.0001, now + offset + 0.052);
      src.connect(filter).connect(env).connect(destination);
      src.start(now + offset);
      src.stop(now + offset + 0.06);
    }
    return;
  }

  if (kind === 'stamp') {
    const thump = ctx.createOscillator();
    const env = ctx.createGain();
    thump.type = 'sine';
    thump.frequency.setValueAtTime(168, now);
    thump.frequency.exponentialRampToValueAtTime(76, now + 0.07);
    env.gain.setValueAtTime(0.0001, now);
    env.gain.linearRampToValueAtTime(0.075, now + 0.008);
    env.gain.exponentialRampToValueAtTime(0.0001, now + 0.09);
    thump.connect(env).connect(destination);
    thump.start(now);
    thump.stop(now + 0.11);
    return;
  }

  if (kind === 'chime') {
    // Delicate brass whale mobile wind-chime triad (A5 -> B5 -> E6)
    const tones = [[880, 0, 1.05, 0.045], [987.77, 0.09, 1.15, 0.036], [1318.5, 0.21, 1.35, 0.032]];
    for (const [freq, offset, dur, peak] of tones) {
      const osc = ctx.createOscillator();
      const overtone = ctx.createOscillator();
      const overGain = ctx.createGain();
      const env = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + offset);
      overtone.type = 'triangle';
      overtone.frequency.setValueAtTime(freq * 2.01, now + offset);
      overGain.gain.value = 0.18;
      env.gain.setValueAtTime(0.0001, now + offset);
      env.gain.linearRampToValueAtTime(peak, now + offset + 0.012);
      env.gain.exponentialRampToValueAtTime(0.0001, now + offset + dur);
      osc.connect(env);
      overtone.connect(overGain).connect(env);
      env.connect(destination);
      osc.start(now + offset);
      overtone.start(now + offset);
      osc.stop(now + offset + dur + 0.04);
      overtone.stop(now + offset + dur + 0.04);
    }
    return;
  }

  if (kind === 'lamp') {
    // Crisp vintage brass pull-chain / tactile desk lamp switch click
    for (const [offset, startF, endF, peak] of [[0, 1480, 520, 0.048], [0.034, 980, 340, 0.038]]) {
      const osc = ctx.createOscillator();
      const env = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(startF, now + offset);
      osc.frequency.exponentialRampToValueAtTime(endF, now + offset + 0.022);
      env.gain.setValueAtTime(0.0001, now + offset);
      env.gain.linearRampToValueAtTime(peak, now + offset + 0.003);
      env.gain.exponentialRampToValueAtTime(0.0001, now + offset + 0.03);
      osc.connect(env).connect(destination);
      osc.start(now + offset);
      osc.stop(now + offset + 0.04);
    }
    return;
  }

  if (kind === 'leaves') {
    // Soft hydrangea petals & foliage rustle
    const src = ctx.createBufferSource();
    src.buffer = getNoiseBuffer(ctx);
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(1650, now);
    filter.frequency.exponentialRampToValueAtTime(920, now + 0.24);
    filter.Q.value = 1.1;
    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, now);
    env.gain.linearRampToValueAtTime(0.048, now + 0.045);
    env.gain.exponentialRampToValueAtTime(0.0001, now + 0.26);
    src.connect(filter).connect(env).connect(destination);
    src.start(now);
    src.stop(now + 0.28);
    return;
  }

  if (kind === 'foghorn') {
    // Very soft distant harbor ferry / lighthouse horn resonance
    const osc = ctx.createOscillator();
    const harmonic = ctx.createOscillator();
    const harmGain = ctx.createGain();
    const filt = ctx.createBiquadFilter();
    const env = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(146.83, now); // D3
    harmonic.type = 'sine';
    harmonic.frequency.setValueAtTime(220.0, now); // A3 fifth
    harmGain.gain.value = 0.28;
    filt.type = 'lowpass';
    filt.frequency.setValueAtTime(340, now);
    env.gain.setValueAtTime(0.0001, now);
    env.gain.linearRampToValueAtTime(0.036, now + 0.22);
    env.gain.linearRampToValueAtTime(0.028, now + 0.95);
    env.gain.exponentialRampToValueAtTime(0.0001, now + 1.55);
    osc.connect(filt);
    harmonic.connect(harmGain).connect(filt);
    filt.connect(env).connect(destination);
    osc.start(now);
    harmonic.start(now);
    osc.stop(now + 1.6);
    harmonic.stop(now + 1.6);
    return;
  }

  // Default warm wood/brass micro-click
  const osc = ctx.createOscillator();
  const env = ctx.createGain();
  osc.type = 'triangle';
  osc.frequency.setValueAtTime(520, now);
  osc.frequency.exponentialRampToValueAtTime(210, now + 0.028);
  env.gain.setValueAtTime(0.0001, now);
  env.gain.linearRampToValueAtTime(0.036, now + 0.004);
  env.gain.exponentialRampToValueAtTime(0.0001, now + 0.036);
  osc.connect(env).connect(destination);
  osc.start(now);
  osc.stop(now + 0.045);
}
