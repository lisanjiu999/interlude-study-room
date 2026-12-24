import catalogue from './voice-lines.json';

export class CompanionVoice {
  constructor(sound, subtitle, formatCaption = (_event, text) => text) {
    this.sound=sound;
    this.subtitle=subtitle;
    this.formatCaption=formatCaption;
    this.audio=new Audio();
    this.audio.preload='none';
    this.last=new Map();
    this.bags=new Map();
    this.sequence=0;
    this.captionTimer=0;
    this.routed=false;
    this.complete=null;
    this.revokeUrl=null;
  }
  syncDucking() {
    const audible=this.sound.levels.voice>0 && this.sound.levels.master>0;
    this.sound.duck(audible && !this.audio.paused && !this.audio.ended && this.audio.readyState>=3);
  }
  choose(event) {
    const lines=catalogue[event];
    if(!lines?.length)throw new Error('Unknown companion dialogue');
    const previous=this.last.get(event);
    let bag=this.bags.get(event)??[];
    if(!bag.length){
      bag=[...lines];
      for(let i=bag.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[bag[i],bag[j]]=[bag[j],bag[i]];}
      const first=previous===undefined?lines[0][0]:null;
      if(first){const i=bag.findIndex(([id])=>id===first);[bag[0],bag[i]]=[bag[i],bag[0]];}
      else if(bag.length>1&&bag[0][0]===previous)[bag[0],bag[1]]=[bag[1],bag[0]];
      this.bags.set(event,bag);
    }
    const line=bag.shift();
    this.last.set(event,line[0]);
    return line;
  }
  say(event) {
    this.stop();
    if(document.hidden)return Promise.resolve();
    const token=this.sequence;
    let playbackActive=true;
    const [id,text]=this.choose(event);
    const caption=this.formatCaption(event,text)||text;
    const done=new Promise(resolve=>{this.complete=resolve});
    const clear=()=>{if(this.sequence===token)this.stop()};
    const display=()=>{if(this.sequence===token)this.subtitle('「'+caption+'」')};
    const fallback=()=>{
      if(this.sequence!==token||!playbackActive)return;
      playbackActive=false;
      this.audio.onplaying=this.audio.onwaiting=this.audio.onended=this.audio.onerror=null;
      this.audio.pause();
      this.sound.duck(false);
      display();
      clearTimeout(this.captionTimer);
      this.captionTimer=setTimeout(clear,Math.max(1700,text.length*190));
    };
    if(this.sound.levels.voice===0 || this.sound.levels.master===0){fallback();return done}
    this.captionTimer=setTimeout(fallback,6000);
    const play=async()=>{
      try {
        this.sound.init();
        if(!this.routed){this.sound.route(this.audio,'voice');this.routed=true;}
        this.audio.onplaying=()=>{
          if(this.sequence!==token || !playbackActive || this.audio.currentSrc!==this.audio.src || this.audio.paused)return;
          display();
          clearTimeout(this.captionTimer);
          // Bound broken media events without cutting a healthy clip at caption length.
          this.captionTimer=setTimeout(clear,Math.min(20000,Math.max(6000,(this.audio.duration||5)*1000+2000)));
          this.syncDucking();
        };
        this.audio.onwaiting=()=>{
          this.sound.duck(false);
          clearTimeout(this.captionTimer);this.captionTimer=setTimeout(fallback,5000);
        };
        this.audio.onended=clear;this.audio.onerror=fallback;
        this.audio.src='/voice/'+id+'.wav';
        await this.sound.ctx.resume();
        if(this.sequence!==token||!playbackActive)return;
        await this.audio.play();
      }catch{fallback()}
    };
    play();
    return done;
  }
  sayAudioUrl(url, caption, {revoke = false} = {}) {
    this.stop();
    if (document.hidden) {
      if (revoke) URL.revokeObjectURL(url);
      return Promise.resolve();
    }
    const token = this.sequence;
    let playbackActive = true;
    const text = String(caption ?? '').trim();
    if (revoke) this.revokeUrl = url;
    const done = new Promise(resolve => { this.complete = resolve; });
    const clear = () => { if (this.sequence === token) this.stop(); };
    const display = () => { if (this.sequence === token && text) this.subtitle('「' + text + '」'); };
    const fallback = () => {
      if (this.sequence !== token || !playbackActive) return;
      playbackActive = false;
      this.audio.onplaying = this.audio.onwaiting = this.audio.onended = this.audio.onerror = null;
      this.audio.pause();
      this.sound.duck(false);
      display();
      clearTimeout(this.captionTimer);
      this.captionTimer = setTimeout(clear, Math.max(2200, text.length * 180));
    };
    if (this.sound.levels.voice === 0 || this.sound.levels.master === 0) {
      fallback();
      return done;
    }
    this.captionTimer = setTimeout(fallback, 8000);
    const play = async () => {
      try {
        this.sound.init();
        if (!this.routed) {
          this.sound.route(this.audio, 'voice');
          this.routed = true;
        }
        this.audio.onplaying = () => {
          if (this.sequence !== token || !playbackActive || this.audio.paused) return;
          display();
          clearTimeout(this.captionTimer);
          this.captionTimer = setTimeout(clear, Math.min(25000, Math.max(6000, (this.audio.duration || 6) * 1000 + 2000)));
          this.syncDucking();
        };
        this.audio.onwaiting = () => {
          this.sound.duck(false);
          clearTimeout(this.captionTimer);
          this.captionTimer = setTimeout(fallback, 5000);
        };
        this.audio.onended = clear;
        this.audio.onerror = fallback;
        this.audio.src = url;
        await this.sound.ctx.resume();
        if (this.sequence !== token || !playbackActive) return;
        await this.audio.play();
      } catch {
        fallback();
      }
    };
    play();
    return done;
  }
  stop(){
    this.sequence++;
    clearTimeout(this.captionTimer);
    this.audio.onplaying=this.audio.onwaiting=this.audio.onended=this.audio.onerror=null;
    this.audio.pause();
    this.sound.stopVoiceBuffer?.();
    if(this.revokeUrl){URL.revokeObjectURL(this.revokeUrl);this.revokeUrl=null;}
    this.sound.duck(false);
    this.subtitle('');
    const complete=this.complete;this.complete=null;complete?.();
  }
}

