import {initial} from './session.js';

const key='interlude.session';
function failure(error){
  return error.name==='QuotaExceededError'?'本地存储空间不足':'浏览器未允许本地存储';
}
function load(){
  try{
    const raw=localStorage.getItem(key);
    if(raw===null)return {state:initial()};
    const state=JSON.parse(raw);
    if(Array.isArray(state?.history) && state.history.every(r=>r && typeof r.id==='string' && (!r.tasks || Array.isArray(r.tasks))) &&
      (!state.active || typeof state.active.id==='string') && (!state.draftTasks || Array.isArray(state.draftTasks)))return {state};
  }catch(e){
    if(!(e instanceof SyntaxError))return {error:failure(e)};
  }
  return {error:'无法读取本地计时数据'};
}

// A renderer may still see an older localStorage snapshot after acquiring the lock.
// The IndexedDB counter lets it wait for that write before applying another edit.
let connection;
function revisions(){
  if(!connection)connection=new Promise((resolve,reject)=>{
    const open=indexedDB.open('interlude-session-sync',1);
    open.onupgradeneeded=()=>open.result.createObjectStore('versions');
    open.onsuccess=()=>{
      const db=open.result;
      db.onclose=()=>{connection=null};
      db.onversionchange=()=>{db.close();connection=null};
      resolve(db);
    };
    open.onerror=()=>reject(open.error);
  }).catch(()=>{connection=null;return null});
  return connection;
}

async function serialize(action){
  const db=await revisions();
  if(!db)return action(load());
  for(let attempt=0;attempt<4;attempt++){
    const result=await new Promise((resolve,reject)=>{
      let tx;
      try{tx=db.transaction('versions','readwrite')}
      catch{connection=null;resolve(action(load()));return}
      const versions=tx.objectStore('versions');
      const request=versions.get(key);
      let result;
      request.onsuccess=()=>{
        try{
          const disk=load();
          const version=disk.state?.revision??0;
          // Give the first commit time to propagate too. A cleared or legacy
          // store has no revision, so a persistent zero starts a new sequence.
          if(!disk.error && version<request.result && (version!==0||attempt<3))return;
          result=action(disk);
          if(result.revision)versions.put(result.revision,key);
        }catch(error){reject(error)}
      };
      tx.oncomplete=()=>resolve(result);
      tx.onabort=()=>{
        connection=null;
        try{resolve(result??action(load()))}catch(error){reject(error)}
      };
    });
    if(result)return result;
    await new Promise(resolve=>setTimeout(resolve,15));
  }
  return action({error:'另一页正在同步，请稍后重试'});
}

function withLock(action){
  let entered=false;
  try{
    if(navigator.locks)return navigator.locks.request(key,()=>{
      entered=true;
      return serialize(action);
    }).catch(error=>{
      if(entered)throw error;
      return serialize(action);
    });
  }catch{ /* Some restricted contexts disable Web Locks. */ }
  return serialize(action);
}

function sameTimer(a,b){
  return JSON.stringify([a.active,a.draftTasks])===JSON.stringify([b.active,b.draftTasks]);
}

export function sessionStore(){
  const first=load();
  let state=first.state??initial(),base=state,dirty=false,error=first.error;

  // Keep in-memory changes on a failed save. A retry can safely pick up other
  // tabs' imports, but must never roll back a newer timer or checklist.
  function latest(disk){
    if(disk.error)return {state,error:disk.error};
    if(!dirty)return disk;
    if(!sameTimer(disk.state,base)&&!sameTimer(disk.state,state)){
      const histories=new Map(disk.state.history.map(record=>[record.id,record]));
      for(const record of state.history)histories.set(record.id,record);
      return {state:{...state,history:[...histories.values()].sort((a,b)=>b.ended-a.ended)},
        error:'另一页已更改计时或清单，请从两页分别导出手记'};
    }
    const ids=new Set(disk.state.history.map(r=>r.id));
    const own=state.history.filter(r=>!ids.has(r.id));
    return {state:{...state,history:[...own,...disk.state.history].sort((a,b)=>b.ended-a.ended)}};
  }
  function update(edit,{atomic=false,retry=false}={}){
    return withLock(disk=>{
      const current=latest(disk);
      let next=edit(current.state);
      if(next===current.state&&!retry){
        if(!dirty&&!current.error)state=base=current.state;
        return {changed:false,error:current.error};
      }
      let issue=current.error;
      if(!issue){
        next={...next,revision:(disk.state.revision??0)+1};
        try{localStorage.setItem(key,JSON.stringify(next))}
        catch(e){issue=failure(e)}
      }
      if(issue && atomic)return {changed:false,error:issue};
      if(!dirty&&!current.error)base=current.state;
      state=next;
      error=issue;
      dirty=!!issue;
      if(!dirty)base=state;
      return {changed:true,error,revision:issue?undefined:next.revision};
    });
  }
  return {
    get state(){return state},
    get error(){return error},
    get dirty(){return dirty},
    update,
    retry:()=>update(s=>s,{retry:true}),
    sync(){
      if(dirty)return;
      const disk=load();
      error=disk.error;
      if(!error)state=base=disk.state;
    }
  };
}
