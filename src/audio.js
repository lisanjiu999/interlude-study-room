import {read,write} from './session.js';
import {listFiles,storeFile,forgetFile} from './library.js';
export const originals = [
  {id:'caffe', title:'Cat caffe', artist:'TAD', url:'/audio/cat-caffe.mp3'},
  {id:'piano', title:'Meditation Impromptu 01', artist:'Kevin MacLeod', url:'/audio/piano.mp3'},
  {id:'almost', title:'Almost in F', artist:'Kevin MacLeod', url:'/audio/almost-in-f.mp3'}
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
    const gain=this.ctx.createGain();
    source.connect(gain).connect(name==='voice'?this.master:this.bed);
    if(name==='voice'){
      this.meter=this.ctx.createAnalyser();
      this.meter.fftSize=256;
      this.samples=new Uint8Array(this.meter.fftSize);
      source.connect(this.meter);
    }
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
    this.gains=new Map(); this.route(this.music,'music');
    for(const [id] of layers){
      const audio=new Audio();audio.preload='none';audio.loop=true;audio.src='/audio/'+id+'.ogg';
      audio.addEventListener('error',()=>this.error('环境录音加载失败，可重新开启声景。'));
      this.channels.set(id,audio);this.route(audio,id);
    }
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
  duck(speaking){
    if(!this.bed || this.speaking===speaking)return;
    this.speaking=speaking;
    this.bed.gain.setTargetAtTime(speaking ? .60 : 1,this.ctx.currentTime,speaking ? .08 : .24);
  }
  mouth(){
    if(!this.speaking || !this.levels.voice || !this.levels.master)return 0;
    this.meter.getByteTimeDomainData(this.samples);
    let power=0;
    for(const sample of this.samples)power+=((sample-128)/128)**2;
    return Math.min(.68,Math.sqrt(power/this.samples.length)*2.8);
  }
  pause() {
    this.epoch++; this.playing=false; this.music.pause();
    for(const element of this.channels.values())element.pause();
    this.change();
  }
  setSource() {
    if(this.loadedId===this.track.id)return;
    this.music.src=this.track.url;this.loadedId=this.track.id;
  }
  sync(id) {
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

