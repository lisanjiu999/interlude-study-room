export const actionDurations={wave:3.5,cheer:4.8,stretch:5.6,nod:2.9,lookOutside:4.8,breathe:7.6,listen:4.8,drink:11.8,bookDown:3.4,bookUp:3.6};

export const interactions={
  wave:{action:'wave',label:'招个手'},
  cheer:{action:'cheer',label:'一起加油'},
  stretch:{action:'stretch',label:'伸个懒腰'},
  drink:{action:'drink',label:'喝口水'},
  lookOutside:{action:'lookOutside',label:'看看窗外'},
  breathe:{action:'breathe',label:'慢慢呼吸'},
  listen:{action:'listen',label:'听一会儿'},
  bookDown:{action:'bookDown',voiceEvent:'listen',label:'暂时放下书'},
  bookUp:{action:'bookUp',voiceEvent:'resume',label:'继续阅读'},
  support:{action:'nod',label:'给我鼓励'},
  celebrate:{action:'cheer',label:'我完成啦'},
  sofa:{action:'nod',label:'沙发共读'},
  computer:{action:'nod',label:'书桌自习'},
  focus:{action:'nod',label:'开始专注'},
  free:{action:'nod',label:'按自己的节奏'},
  pause:{action:'nod',label:'稍作暂停'},
  resume:{action:'nod',label:'继续学习'},
  breakStart:{action:'nod',label:'休息一下'},
  focusDone:{action:'cheer',label:'本段完成'},
  focusReview:{action:'nod',label:'问问学习进度'},
  breakDone:{action:'nod',label:'休息结束'},
  end:{action:'nod',label:'保存这一段'},
  idle:{action:'nod',label:'陪你一会儿'}
};

const priority={user:30,timer:20,seat:15,welcome:10,proactive:10};
const lifecycle=new Set(['focus','free','pause','resume','breakStart','end']);
const automaticEvents=['idle','lookOutside','breathe','listen','stretch','support','cheer'];
const validMinutes=new Set([4,8,12,20]);

export class CompanionDirector {
  constructor({voice,scene=()=>null,preferences=()=>({}),change=()=>{},now=()=>Date.now(),schedule=(fn,ms)=>setTimeout(fn,ms),unschedule=id=>clearTimeout(id),onProactive=()=>{}}){
    Object.assign(this,{voice,scene,preferences,change,now,schedule,unschedule,onProactive});
    this.queue=[];
    this.active=null;
    this.last=new Map();
    this.hidden=false;
    this.ready=false;
    this.seatChanging=false;
    this.wakeTimer=null;
    this.lastActivity=now();
    this.sessionId=null;
    this.session=null;
    this.automaticCount=0;
    this.nextAutomatic=Infinity;
    this.lastElapsed=0;
  }
  status(){
    return {active:this.active?.event??null,label:this.active?interactions[this.active.event].label:'',
      queued:this.queue.map(item=>({event:item.event,label:interactions[item.event].label})),
      automaticCount:this.automaticCount};
  }
  notify(){this.change(this.status())}
  interval(){
    const pref=this.preferences();
    const minutes=Number(pref.proactiveMinutes);
    return (validMinutes.has(minutes)?minutes:(pref.companion==='active'?8:12))*60000;
  }
  automaticAllowed(){
    const p=this.preferences();
    return p.companion!=='quiet' && (p.proactiveEnabled??p.companion==='active') && !this.inQuietHours();
  }
  inQuietHours(){
    const p=this.preferences();
    if(!p.quietHours)return false;
    const parse=value=>{
      const match=/^([0-9]{2}):([0-9]{2})$/.exec(value??'');
      return match?Number(match[1])*60+Number(match[2]):NaN;
    };
    const start=parse(p.quietStart),end=parse(p.quietEnd),date=new Date(this.now());
    const minute=date.getHours()*60+date.getMinutes();
    if(!Number.isFinite(start+end))return false;
    return start===end || (start<end?minute>=start&&minute<end:minute>=start||minute<end);
  }
  allowed(item){
    if(this.hidden)return false;
    const p=this.preferences();
    if(item.source!=='user' && p.companion==='quiet')return false;
    if(item.source==='welcome')return p.companion==='active' && this.automaticAllowed();
    if(item.source==='proactive')return this.automaticAllowed();
    if(item.source==='timer' && ['focusDone','focusReview','breakDone'].includes(item.event) && p.celebration===false)return false;
    return true;
  }
  request(event,{source='user',sessionId=null}={}){
    if(!interactions[event] || !(source in priority))return 'ignored';
    const now=this.now(),item={event,source,sessionId,created:now,priority:priority[source]};
    if(!this.allowed(item))return 'ignored';
    // Reflect the newest timer state even when it matches the line already playing.
    if(source==='timer'){
      const count=this.queue.length;
      this.queue=this.queue.filter(x=>!(x.source==='timer'&&lifecycle.has(x.event)));
      if(count!==this.queue.length)this.notify();
    }
    if(this.active?.event===event || this.queue.some(x=>x.event===event))return 'merged';
    if(source!=='timer'&&now-(this.last.get(event)??-Infinity)<1800)return 'merged';
    if(source==='proactive' && (this.active || this.queue.length))return 'busy';
    if(source==='seat')this.queue=this.queue.filter(x=>x.source!=='seat');
    if(source!=='proactive')this.queue=this.queue.filter(x=>x.source!=='proactive');
    this.queue.push(item);
    this.queue.sort((a,b)=>b.priority-a.priority||a.created-b.created);
    if(this.queue.length>4){
      const removed=this.queue.pop();
      if(removed===item){this.notify();return 'full'}
    }
    this.last.set(event,now);
    this.notify();this.pump();
    return this.active?.item===item?'started':'queued';
  }
  setReady(){this.ready=true;this.pump()}
  setSeatChanging(value){
    this.seatChanging=value;
    if(!value)this.pump();
  }
  pump(){
    if(!this.ready || this.hidden || this.active || this.seatChanging)return;
    this.unschedule(this.wakeTimer);this.wakeTimer=null;
    const now=this.now();
    this.queue=this.queue.filter(item=>this.allowed(item)&&now-item.created<(item.source==='timer'?90000:item.source==='user'?60000:20000));
    if(!this.queue.length){this.notify();return}
    const item=this.queue.shift(),definition=interactions[item.event];
    const active={item,event:item.event,cancelled:false};
    this.active=active;this.notify();
    const scene=this.scene();
    const start=()=>{
    if(this.active!==active||active.cancelled)return;
    let action=Promise.resolve();
    try{action=Promise.resolve(scene?.perform(definition.action))}catch{}
    let speech=Promise.resolve();
    try{speech=Promise.resolve(this.voice.say(definition.voiceEvent??item.event))}catch{}
    if(item.source==='proactive'){
      this.automaticCount++;
      if(this.session){
        this.session.companionCues={count:this.automaticCount,nextAt:this.nextAutomatic};
        this.onProactive();
      }
    }
    Promise.allSettled([action,speech]).then(()=>{
      if(this.active!==active || active.cancelled)return;
      this.active=null;this.lastActivity=this.now();this.notify();
      this.wakeTimer=this.schedule(()=>{this.wakeTimer=null;this.pump()},320);
    });
    };
    let settled=null;
    try{settled=scene?.whenSettled?.()}catch{}
    if(settled)Promise.resolve(settled).then(start,start);else start();
  }
  cancel(){
    this.unschedule(this.wakeTimer);this.wakeTimer=null;
    if(this.active)this.active.cancelled=true;
    this.active=null;this.queue=[];
    this.voice.stop();this.scene()?.cancelInteraction();this.lastActivity=this.now();this.notify();
  }
  setHidden(hidden){
    this.hidden=hidden;
    if(hidden)this.cancel();
    else{this.lastActivity=this.now();this.nextAutomatic=Math.max(this.nextAutomatic,this.lastElapsed+this.interval())}
  }
  preferencesChanged({enteredActive=false}={}){
    this.queue=this.queue.filter(item=>this.allowed(item));
    if(this.active && !this.allowed(this.active.item))this.cancel();
    this.nextAutomatic=this.lastElapsed+this.interval();
    if(enteredActive)this.request('idle',{source:'welcome'});
    this.notify();this.pump();
  }
  tick(session,elapsed){
    this.session=session;
    this.lastElapsed=elapsed;
    if((session?.id??null)!==this.sessionId){
      this.sessionId=session?.id??null;
      this.automaticCount=session?.companionCues?.count??0;
      this.nextAutomatic=Math.max(session?.companionCues?.nextAt??0,elapsed+this.interval());
      this.queue=this.queue.filter(item=>item.source!=='proactive');
    }
    const configured=Number(this.preferences().proactiveLimit??4);
    const max=[2,4,8].includes(configured)?configured:4;
    if(!session || session.since===null || session.kind==='break' || !this.automaticAllowed() || this.hidden || this.active || this.queue.length || this.automaticCount>=max || elapsed<this.nextAutomatic || this.now()-this.lastActivity<45000)return;
    this.nextAutomatic=elapsed+this.interval();
    const event=automaticEvents[this.automaticCount%automaticEvents.length];
    this.request(event,{source:'proactive',sessionId:session.id});
  }
}
