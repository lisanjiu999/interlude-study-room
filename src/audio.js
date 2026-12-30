import {read,write} from './session.js';
import {listFiles,storeFile,forgetFile} from './library.js';
import {analyzeVoiceFrame} from './motion-spring.js';
import {SYNTH_TRACKS, StudyMusicSynth, triggerStudyFoley} from './core/study-synth.js';
export const originals = [
  {id:'caffe', title:'Cat caffe', artist:'TAD', url:'/audio/cat-caffe.mp3'},
  {id:'piano', title:'Meditation Impromptu 01', artist:'Kevin MacLeod', url:'/audio/piano.mp3'},
  {id:'almost', title:'Almost in F', artist:'Kevin MacLeod', url:'/audio/almost-in-f.mp3'},
  ...SYNTH_TRACKS
];
export const layers = [
  ['rain','窗外的雨','cloud-rain'],['wind','树梢微风','wind'],['storm','远处雷雨','cloud-lightning'],
  ['stream','河岸流水','waves'],['birds','林间鸟鸣','bird']
];
const defaults={master:70,voice:74,music:54,rain:23,wind:12,storm:0,stream:0,birds:0};
export const mixes={
  '雨后窗边':{music:54,rain:23,wind:12,storm:0,stream:0,birds:0},
  '河畔晨读':{music:38,rain:0,wind:14,storm:0,stream:48,birds:22},
  '深夜听雨':{music:20,rain:54,wind:14,storm:17,stream:0,birds:0}
};
const clamp=v=>Math.max(0,Math.min(100,Number(v)||0));
export class SoundDesk {
  constructor(change,error) {
    this.change=change; this.error=error;
    this.tracks=[...originals]; this.levels={...defaults,...read('levels',{})};
    this.selected=read('track','caffe'); this.playing=false; this.epoch=0;
    this.music=new Audio(); this.music.preload='none';
    this.music.addEventListener('ended',()=>this.step(1));
    this.music.addEventListener('error',()=>{if(this.playing)this.error('这首曲目无法播放。可以换曲，环境声仍可使用。')});
    this.channels=new Map();
    this.loadedId=null;
    this.voiceSource=null;
    this.voiceBus=null;
    this.voiceGain=null;
    this.musicSynth=null;
    this.micDucked=false;
  }
  async loadLibrary() {
    try {for(const item of await listFiles()) this.tracks.push(this.fromRecord(item));}
    catch {this.error('浏览器无法读取本地曲库，内置音乐仍可使用。')}
    if(!this.tracks.some(x=>x.id===this.selected))this.selected=this.tracks[0].id;
    this.change();
  }
  fromRecord(r) {return {id:r.id,title:r.title,artist:'本地音乐',url:URL.createObjectURL(r.blob),local:true}}
  get track() {return this.tracks.find(t=>t.id===this.selected)??this.tracks[0]}
  route(element, name) {
    const source=this.ctx.createMediaElementSource(element);
    if(name==='voice'){
      source.connect(this.voiceBus);
      return;
    }
    const gain=this.ctx.createGain();
    source.connect(gain).connect(this.bed);
    gain.gain.value=this.levels[name]/100;
    this.gains.set(name,gain);
  }
  init() {
    if(this.ctx)return;
    this.ctx=new AudioContext();
    this.master=this.ctx.createGain(); this.master.gain.value=this.levels.master/100;
    this.bed=this.ctx.createGain();this.bed.connect(this.master);
    const limiter=this.ctx.createDynamicsCompressor();
    limiter.threshold.value=-9; limiter.ratio.value=6;
    this.master.connect(limiter).connect(this.ctx.destination);
    this.gains=new Map();
    // Unity-gain pre-fader voice bus feeds AnalyserNode so lip-sync stays expressive at any volume.
    this.voiceBus=this.ctx.createGain();
    this.voiceBus.gain.value=1;
    this.voiceGain=this.ctx.createGain();
    this.voiceGain.gain.value=this.levels.voice/100;
    this.voiceBus.connect(this.voiceGain);
    this.voiceGain.connect(this.master);
    this.meter=this.ctx.createAnalyser();
    this.meter.fftSize=256;
    this.meter.smoothingTimeConstant=0.55;
    this.samples=new Uint8Array(this.meter.fftSize);
    this.spectrum=new Uint8Array(this.meter.frequencyBinCount);
    this.voiceBus.connect(this.meter);
    this.gains.set('voice',this.voiceGain);
    this.route(this.music,'music');
    this.musicSynth=new StudyMusicSynth(this.ctx,this.gains.get('music'));
    for(const [id] of layers){
      const audio=new Audio();audio.preload='none';audio.loop=true;audio.src='/audio/'+id+'.ogg';
      audio.addEventListener('error',()=>this.error('环境录音加载失败，可重新开启声景。'));
      this.channels.set(id,audio);this.route(audio,id);
    }
  }
  unlock() {
    try {
      this.init();
      if(this.ctx.state==='suspended')return this.ctx.resume().catch(()=>{});
    } catch {}
    return Promise.resolve();
  }
  stopVoiceBuffer() {
    if(!this.voiceSource)return;
    const src=this.voiceSource;
    this.voiceSource=null;
    try{src.onended=null;src.stop();src.disconnect();}catch{}
    this.duck(false);
  }
  async playVoiceBuffer(arrayBuffer) {
    this.stopVoiceBuffer();
    this.init();
    if(this.ctx.state==='suspended')await this.ctx.resume();
    const audioBuffer=await this.ctx.decodeAudioData(arrayBuffer.slice(0));
    return new Promise((resolve,reject)=>{
      try {
        const src=this.ctx.createBufferSource();
        src.buffer=audioBuffer;
        src.connect(this.voiceBus);
        this.voiceSource=src;
        this.duck(this.levels.voice>0 && this.levels.master>0);
        src.onended=()=>{
          if(this.voiceSource===src){
            this.voiceSource=null;
            this.duck(false);
          }
          try{src.disconnect();}catch{}
          resolve();
        };
        src.start(0);
      } catch (e) {
        this.voiceSource=null;
        this.duck(false);
        reject(e);
      }
    });
  }
  async start() {
    const seq=++this.epoch;
    try {
      this.init(); await this.ctx.resume();
      if(seq!==this.epoch)return;
      this.playing=true;this.setSource();
      const results=await Promise.allSettled([this.sync('music'),...layers.map(([id])=>this.sync(id))]);
      if(seq!==this.epoch)return;
      if(results.some(r=>r.status==='rejected' && r.reason?.name!=='AbortError'))
        this.error('部分音轨无法启动，请换曲或再次播放。');
    }catch{if(seq===this.epoch){this.playing=false;this.error('浏览器未能启动音频设备。请再点一次播放。')}}
    this.change();
  }
  updateBedDuck(){
    if(!this.bed)return;
    const ducked=Boolean(this.speaking || this.micDucked);
    this.bed.gain.setTargetAtTime(ducked ? .60 : 1,this.ctx.currentTime,ducked ? .08 : .24);
  }
  duck(speaking){
    if(this.speaking===speaking)return;
    this.speaking=speaking;
    this.updateBedDuck();
  }
  setMicDuck(active){
    if(this.micDucked===active)return;
    this.micDucked=active;
    this.updateBedDuck();
  }
  voiceTelemetry(){
    if(!this.speaking || !this.meter || !this.levels.voice || !this.levels.master){
      return {open:0, round:0, active:false};
    }
    this.meter.getByteTimeDomainData(this.samples);
    this.meter.getByteFrequencyData(this.spectrum);
    return analyzeVoiceFrame(this.samples, this.spectrum, this.ctx?.sampleRate || 48000);
  }
  mouth(){
    return this.voiceTelemetry().open;
  }
  pause() {
    this.epoch++; this.playing=false; this.music.pause();
    this.musicSynth?.stop();
    for(const element of this.channels.values())element.pause();
    this.change();
  }
  setSource() {
    const t=this.track;
    if(t.synth){
      this.music.pause();
      this.loadedId=t.id;
      return;
    }
    this.musicSynth?.stop();
    if(this.loadedId===t.id)return;
    this.music.src=t.url;this.loadedId=t.id;
  }
  sync(id) {
    if(id==='music'){
      const t=this.track;
      if(t.synth){
        this.music.pause();
        if(this.playing && this.levels.music>0) this.musicSynth?.start(t.synth);
        else this.musicSynth?.stop();
        return;
      }
      this.musicSynth?.stop();
    }
    const element=id==='music'?this.music:this.channels.get(id);
    if(!element)return;
    if(this.playing && this.levels[id]>0)return element.play();
    element.pause();
  }
  setLevel(id,value) {
    if(!(id in defaults))return;
    this.levels[id]=clamp(value);
    write('levels',this.levels);
    const node=id==='master'?this.master:this.gains?.get(id);
    if(node)node.gain.setTargetAtTime(this.levels[id]/100,this.ctx.currentTime,.045);
    if(id!=='master' && id!=='voice' && this.playing)Promise.resolve(this.sync(id)).catch(e=>{if(e.name!=='AbortError')this.error('音轨暂时无法播放。')});
    this.change();
  }
  applyMix(mix) {
    if (!mix || typeof mix !== 'object') return;
    for (const [id, value] of Object.entries(mix)) {
      if (!(id in defaults) || id === 'master' || id === 'voice') continue;
      this.levels[id] = clamp(value);
      const gainNode = this.gains?.get(id);
      if (gainNode && this.ctx) {
        gainNode.gain.setTargetAtTime(this.levels[id] / 100, this.ctx.currentTime, 0.12);
      }
      if (this.playing) {
        Promise.resolve(this.sync(id)).catch(() => {});
      }
    }
    write('levels', this.levels);
    this.change();
  }
  playFoley(kind = 'click') {
    if (this.levels.master <= 0) return;
    try {
      this.init();
      if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
      triggerStudyFoley(this.ctx, this.master, kind);
    } catch {
      // AudioContext unavailable; silently ignore.
    }
  }
  playChime(kind = 'complete') {
    if (this.levels.master <= 0) return;
    if (kind === 'stamp') this.playFoley('stamp');
    try {
      this.init();
      if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
      const now = this.ctx.currentTime + 0.02;
      // Soft brass whale wind-chime harmonics (D-major pentatonic), calm & non-startling.
      const patterns = {
        start: [[587.33, 0, 0.75, 0.055], [739.99, 0.14, 0.9, 0.045]],
        stamp: [[659.25, 0, 0.7, 0.05]],
        complete: [[587.33, 0, 1.3, 0.075], [739.99, 0.18, 1.4, 0.065], [880.0, 0.38, 1.8, 0.08]]
      };
      const notes = patterns[kind] ?? patterns.complete;
      for (const [freq, offset, dur, peak] of notes) {
        const osc = this.ctx.createOscillator();
        const overtone = this.ctx.createOscillator();
        const env = this.ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, now + offset);
        overtone.type = 'triangle';
        overtone.frequency.setValueAtTime(freq * 2, now + offset);
        const overtoneGain = this.ctx.createGain();
        overtoneGain.gain.value = 0.14;
        env.gain.setValueAtTime(0.0001, now + offset);
        env.gain.exponentialRampToValueAtTime(peak, now + offset + 0.025);
        env.gain.exponentialRampToValueAtTime(0.0001, now + offset + dur);
        osc.connect(env);
        overtone.connect(overtoneGain).connect(env);
        env.connect(this.master);
        osc.start(now + offset);
        overtone.start(now + offset);
        osc.stop(now + offset + dur + 0.04);
        overtone.stop(now + offset + dur + 0.04);
      }
    } catch {
      // AudioContext unavailable in headless/restricted environments; silently ignore.
    }
  }
  choose(id) {
    if(!this.tracks.some(t=>t.id===id))return;
    this.selected=id;write('track',id); this.setSource();
    if(this.playing)Promise.resolve(this.sync('music')).catch(e=>{if(e.name!=='AbortError')this.error('这首曲目无法播放，请换一首。')});
    this.change();
  }
  step(dir){const i=this.tracks.findIndex(t=>t.id===this.track.id);this.choose(this.tracks[(i+dir+this.tracks.length)%this.tracks.length].id)}
  async import(files) {
    let first, failed=0;
    for(const file of files){
      try{
        const url=URL.createObjectURL(file);
        try { await probe(url); } finally {URL.revokeObjectURL(url)}
        const record={id:crypto.randomUUID(),title:file.name.replace(/\.[^.]+$/,''),blob:file};
        await storeFile(record);const track=this.fromRecord(record);this.tracks.push(track);first??=track.id;
      }catch{failed++}
    }
    if(first)this.choose(first);
    if(failed)this.error(failed+' 个文件无法解码或保存。请检查格式和浏览器存储空间。');
    this.change();
  }
  async remove(id) {
    const track=this.tracks.find(t=>t.id===id && t.local);if(!track)return;
    await forgetFile(id);
    if(this.selected===id)this.choose(originals[0].id);
    this.tracks=this.tracks.filter(t=>t.id!==id);URL.revokeObjectURL(track.url);this.change();
  }
}
function probe(url) {
  return new Promise((resolve,reject)=>{
    const a=new Audio();
    const done=success=>{clearTimeout(timeout);a.onloadedmetadata=a.onerror=null;a.removeAttribute('src');a.load();success?resolve():reject(new Error('decode'))};
    const timeout=setTimeout(()=>done(false),12000);
    a.onloadedmetadata=()=>done(Number.isFinite(a.duration) && a.duration>0);a.onerror=()=>done(false);a.src=url;
  });
}

