// Wall-clock anchors survive refresh and suspend. History and active state share one write.
export const initial = () => ({ active: null, history: [], weeklyReviews: {} });
export function elapsed(s, now) {
  const live = s.since === null ? 0 : Math.max(0, now - s.since);
  const value = s.banked + live;
  return s.limit ? Math.min(value, s.limit) : value;
}
export function createSession(kind, minutes, note, now = Date.now()) {
  return {id: crypto.randomUUID(), kind, note, started: now, since: now, banked: 0,
    limit: kind === 'free' ? 0 : minutes * 60000, pauses: 0};
}
export function togglePause(s, now = Date.now()) {
  if (s.since === null) return {...s, since: now};
  return {...s, banked: elapsed(s, now), since: null, pauses: s.pauses + 1};
}
export function finish(state, now = Date.now()) {
  const s = state.active;
  if (!s) return state;
  const ms = elapsed(s, now);
  const end = s.limit && ms >= s.limit && s.since !== null ? s.since + s.limit - s.banked : now;
  const record = {id:s.id, kind:s.kind, started:s.started, ended:end, ms, note:s.note, pauses:s.pauses,
    completed: Boolean(s.limit && ms >= s.limit)};
  if (s.tasks?.length) record.tasks = s.tasks.map(task => ({...task}));
  return {...state, active:null, history:[record, ...state.history.filter(r=>r.id!==s.id)]};
}
export function formatTime(seconds) {
  const s = Math.max(0, Math.floor(seconds));
  return [Math.floor(s/60), s%60].map(v=>String(v).padStart(2,'0')).join(':');
}
export function read(key, fallback) {
  try { return JSON.parse(localStorage.getItem('interlude.'+key)) ?? fallback; }
  catch { return fallback; }
}

export function write(key, value) {
  try { localStorage.setItem('interlude.'+key, JSON.stringify(value)); return true; }
  catch { return false; }
}

export function expired(s, now) {
  return Boolean(s?.limit && s.since !== null && elapsed(s,now) >= s.limit);
}

export function settleTimer(state, preferences, now) {
  const s=state.active;
  if(!expired(s,now))return state;
  const done=finish(state,now);
  if(s.kind!=='focus'||!preferences.autoBreak)return done;
  const next=createSession('break',preferences.break,'',done.history[0].ended);
  // Both tabs derive the same break even on browsers without Web Locks.
  next.id=s.id+'-break';
  done.active=next;
  return expired(next,now)?finish(done,now):done;
}

const validId=id=>typeof id==='string' && id.trim().length>0 && id.length<=200;
const natural=n=>Number.isSafeInteger(n) && n>=0;
function importRecord(record) {
  if(!record || !validId(record.id) || !['focus','break','free'].includes(record.kind))return null;
  const {id,kind,started,ended,ms,note='',pauses=0,completed=false,tasks=[]}=record;
  if(!natural(started)||!natural(ended)||ended>8.64e15||!natural(ms)||ms>ended-started ||
    typeof note!=='string'||note.length>4000||!natural(pauses)||typeof completed!=='boolean' ||
    !Array.isArray(tasks)||tasks.length>1000)return null;
  const clean={id,kind,started,ended,ms,note,pauses,completed};
  if(tasks.length){
    clean.tasks=[];
    for(const task of tasks){
      if(typeof task?.text!=='string'||!task.text.trim()||task.text.length>1000)return null;
      clean.tasks.push({id:validId(task.id)?task.id:id+'-task-'+clean.tasks.length,text:task.text,done:task.done===true});
    }
  }
  return clean;
}

// Validate only the file. A stricter backup format must never prune older local entries.
export function inspectHistory(state, incoming) {
  const ids=new Set(state.history.map(r=>r.id));
  if(state.active){
    ids.add(state.active.id);
    if(state.active.kind==='focus')ids.add(state.active.id+'-break');
  }
  const additions=[];
  let invalid=0,duplicates=0;
  for(const entry of incoming){
    const record=importRecord(entry);
    if(!record){invalid++;continue}
    if(ids.has(record.id)){duplicates++;continue}
    ids.add(record.id);
    additions.push(record);
  }
  const history=additions.length?[...state.history,...additions].sort((a,b)=>b.ended-a.ended):state.history;
  return {history,added:additions.length,invalid,duplicates};
}

export function mergeHistory(current,incoming) {
  return inspectHistory({history:current},incoming).history;
}

export async function readBackup(file) {
  if(file.size>10*1024*1024)return {error:'文件超过 10 MB，请分成较小的手记文件。'};
  let text;
  try{text=await file.text()}catch{return {error:'无法读取文件，请检查文件权限后重试。'}}
  let records;
  try{records=JSON.parse(text.replace(/^\uFEFF/,''))}
  catch{return {error:'JSON 格式不完整，请重新选择导出的手记。'}}
  if(!Array.isArray(records))return {error:'文件里没有手记列表，请选择导出的 JSON 手记。'};
  if(records.length>10000)return {error:'一次最多导入 10,000 条，请拆分后重试。'};
  return {records};
}

