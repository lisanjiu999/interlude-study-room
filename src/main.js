import './style.css';
import {roomUI} from './room-ui.js';
import {icon,loadIcons} from './icons.js';
import {SoundDesk,layers,mixes} from './audio.js';
import {CompanionVoice} from './voice.js';
import {CompanionDirector} from './director.js';
import {waveCamera} from './wave-camera.js';
import {createSession,elapsed,finish,togglePause,formatTime,read,write,expired,settleTimer,inspectHistory,readBackup} from './session.js';
import {sessionStore} from './session-store.js';
import {activityLevel,dayKey,journalReview,weeklyProgress} from './journal-review.js';
import {furnishingCatalog,maxFurnishings,validateLayout} from './room-furnishing.js';
const $=id=>document.getElementById(id),all=q=>Array.from(document.querySelectorAll(q));
const node=(tag,text,className)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(className)n.className=className;return n};
function button(label,glyph){
  const b=node('button');b.type='button';b.title=b.ariaLabel=label;b.append(icon(glyph));return b;
}
function labelButton(b,name,glyph,label=true){
  if(b.title===name && b.dataset.symbol===glyph)return;
  b.replaceChildren(icon(glyph));if(label)b.append(node('span',name));b.title=b.ariaLabel=name;b.dataset.symbol=glyph;
}
loadIcons();
let toastTimer,scene=null,mode='focus',activePage='study',cupViewer=null,cupLoading=null;
function showCup(active){
  if(cupViewer){cupViewer.setActive(active);return}
  if(!active||cupLoading)return;
  cupLoading=import('./cup-viewer.js').then(({createCupViewer})=>{
    cupViewer=createCupViewer($('cup-viewer'));cupViewer.setActive(activePage==='cup');
  }).catch(()=>{
    const host=$('cup-viewer');host.querySelector('[role=status]').textContent='近看暂未加载，点击重新试一次。';
    const retry=host.querySelector('[data-cup-retry]');retry.hidden=false;retry.onclick=()=>showCup(true);
  }).finally(()=>{cupLoading=null});
}
const store=sessionStore();
let state=store.state;
let savedLayout=validateLayout(read('room-layout',[])),draftLayout=[],furnishingUndo=[],selectedFurnishing=null,furnishingEditing=false;
let pendingFurnishing=null;
let pref={focus:25,break:5,companion:'gentle',motion:!matchMedia('(prefers-reduced-motion: reduce)').matches,autoBreak:false,
  proactiveEnabled:true,proactiveMinutes:12,proactiveLimit:4,quietHours:false,quietStart:'22:00',quietEnd:'08:00',celebration:true,...read('preferences',{})};
const sound=new SoundDesk(renderAudio,toast);
const voice=new CompanionVoice(sound,text=>{$('partner-state').textContent=text});
function syncBookControl(status){
  const control=$('book-control'),down=scene?.bookDown??false;
  control.hidden=!scene||$('stage').dataset.seat!=='sofa';
  control.disabled=['bookDown','bookUp'].includes(status.active)||
    status.queued.some(item=>item.event==='bookDown'||item.event==='bookUp');
  control.dataset.act=down?'bookUp':'bookDown';
  labelButton(control,down?'继续阅读':'暂时放下书',down?'book-open':'book-marked');
}
const director=new CompanionDirector({voice,scene:()=>scene,preferences:()=>pref,onProactive:saveCues,change:status=>{
  const pending=status.queued.map(item=>item.label);
  $('interaction-status').textContent=status.active?(pending.length?'正在'+status.label+'，接着'+pending.join('、'):'正在'+status.label):'可以和小深打个招呼';
  $('cancel-interaction').hidden=!status.active&&!pending.length;
  $('stage').dataset.interaction=status.active??'idle';
  $('stage').dataset.queued=String(pending.length);
  syncBookControl(status);
}});
function toast(s){clearTimeout(toastTimer);$('toast').textContent=s;$('toast').hidden=false;toastTimer=setTimeout(()=>$('toast').hidden=true,3800)}
function adopt(){
  if(state.active&&!store.state.active)$('note').value='';
  state=store.state;
  $('storage-note').hidden=!store.error;
  $('storage-reason').textContent=store.error??'';
  $('storage-detail').textContent=store.dirty?'更改仅留在此页。关闭前请重试保存，或导出已结束的记录。':'请检查浏览器的存储权限后重试。';
  $('save-state').hidden=!store.error;
  $('save-state').lastChild.textContent=store.dirty?'未保存':'存储受限';
  refresh();
}
async function commit(edit){
  const result=await store.update(edit);
  adopt();
  if(result.error){
    $('import-result').replaceChildren();
    if(activePage!=='journal')toast(result.error+'。更改仅留在此页，请在手记中重试保存。');
  }
  return result;
}
function saveCues(){
  const {id,companionCues}=director.session;
  commit(s=>s.active?.id===id && (s.active.companionCues?.count??0)<companionCues.count
    ?{...s,active:{...s.active,companionCues}}:s);
}
$('retry-save').onclick=async()=>{
  if(store.dirty)await store.retry();
  else store.sync();
  adopt();
  toast(store.error?'仍无法保存，请检查空间和权限。':'本地存储已恢复。');
};
function respond(event,source='user') {
  const result=director.request(event,{source,sessionId:state.active?.id??null});
  if(source==='user'&&result==='full')toast('小深还有几件事要回应，稍等一下吧。');
  return result;
}
const ui=roomUI(seat=>{
  scene?.setView(seat);
  updateFurnishControls();
  syncBookControl(director.status());
},id=>{
  activePage=id??'study';
  if(id==='journal'){
    if(store.error)$('toast').hidden=true;
    journal();
  }
  if(id==='timer')renderSessionReview();
  if(id==='task-review')renderTaskReview();
  if(id==='furnish'){
    if(state.active?.since!=null||!scene?.setLayout){ui.close();return}
    beginFurnishing();
    renderFurnishing();
  }
  updateFurnishControls();
  showCup(id==='cup');
},{
  beforeSwap(){
    scene?.holdForSeat?.(true);
    director.setSeatChanging(true);
    director.cancel();
    return scene?.whenSettled?.();
  },
  afterSwap(seat){
    scene?.holdForSeat?.(false);
    if(seat)respond(seat,'seat');
    director.setSeatChanging(false);
  }
});
waveCamera({
  button:$('wave-camera-toggle'),indicator:$('wave-camera-stop'),status:$('wave-camera-status'),
  video:$('wave-camera-preview'),
  onWave:()=>respond('wave'),onStretch:()=>respond('stretch'),
});
all('[data-act]').forEach(b=>b.onclick=()=>{ui.close();respond(b.dataset.act)});
$('cancel-interaction').onclick=()=>director.cancel();
const names={focus:'专注',break:'短休',free:'自由计时'};
const taskCount=tasks=>tasks.filter(task=>task.done).length+' / '+tasks.length+' 项完成';
const emptyTasks=[];
const studyTasks=()=>state.active ? state.active.tasks??emptyTasks : state.draftTasks??emptyTasks;
const copyLayout=items=>items.map(item=>({...item}));
function updateFurnishControls(){
  const visible=furnishingEditing;
  $('furnish-controls').hidden=!visible||activePage!=='study';
  scene?.setLayoutEditing?.(visible);
  scene?.setPlacing?.(visible&&activePage==='study'&&!!pendingFurnishing?.ready);
  $('stage').classList.toggle('furnishing-placing',visible&&!!pendingFurnishing?.ready);
  $('furnish-open').disabled=!scene?.setLayout||state.active?.since!=null;
  $('furnish-undo').disabled=!furnishingUndo.length;
  $('furnish-rotate-left').disabled=$('furnish-rotate-right').disabled=!selectedFurnishing;
  $('furnish-scale-down').disabled=$('furnish-scale-up').disabled=$('furnish-remove').disabled=!selectedFurnishing;
}
function renderFurnishing(){
  $('furnish-catalog').replaceChildren(...furnishingCatalog.map(item=>{
    const add=button('添加'+item.label,item.icon);
    add.className='furnish-add';add.append(node('span',item.label));
    add.disabled=!furnishingEditing||draftLayout.length>=maxFurnishings;
    add.onclick=()=>addFurnishing(item.type);
    return add;
  }));
  $('furnish-count').textContent=draftLayout.length+' / '+maxFurnishings;
  const items=furnishingEditing?draftLayout:savedLayout;
  $('furnish-list').replaceChildren(...items.map((item,index)=>{
    const row=node('li'),label=furnishingCatalog.find(entry=>entry.type===item.type).label;
    const select=button(label,'map-pin');
    select.className='furnish-select';select.setAttribute('aria-pressed',String(selectedFurnishing===item.id));
    select.append(node('span',label+' '+(index+1)));
    select.onclick=()=>{selectFurnishing(item.id);ui.close()};
    const remove=button('移除摆件 '+(index+1),'trash-2');
    remove.onclick=()=>changeFurnishing(layout=>layout.filter(entry=>entry.id!==item.id));
    remove.disabled=!furnishingEditing;row.append(select,remove);return row;
  }));
  $('furnish-reset').disabled=!furnishingEditing||!draftLayout.length;
  updateFurnishControls();
}
function beginFurnishing(){
  if(furnishingEditing)return;
  furnishingEditing=true;draftLayout=copyLayout(savedLayout);furnishingUndo=[];selectedFurnishing=draftLayout.at(-1)?.id??null;
  scene.setLayout(draftLayout);selectFurnishing(selectedFurnishing);
}
function selectFurnishing(id){
  selectedFurnishing=id;
  scene?.selectLayout?.(id);
  updateFurnishControls();
}
function rememberFurnishing(){
  furnishingUndo=[...furnishingUndo.slice(-19),copyLayout(draftLayout)];
}
function changeFurnishing(edit){
  if(!furnishingEditing)return;
  const next=validateLayout(edit(copyLayout(draftLayout)));
  if(JSON.stringify(next)===JSON.stringify(draftLayout))return;
  rememberFurnishing();draftLayout=next;
  if(!draftLayout.some(item=>item.id===selectedFurnishing))selectFurnishing(draftLayout.at(-1)?.id??null);
  scene.setLayout(draftLayout);renderFurnishing();
}
async function addFurnishing(type){
  if(!furnishingEditing||draftLayout.length>=maxFurnishings)return;
  const pending={type,ready:false};
  pendingFurnishing=pending;
  ui.close();
  toast('正在加载摆件…');
  try{await scene.loadFurnishing(type)}
  catch{
    if(pendingFurnishing!==pending)return;
    pendingFurnishing=null;updateFurnishControls();toast('摆件加载失败，请重试。');return;
  }
  if(pendingFurnishing!==pending)return;
  pending.ready=true;updateFurnishControls();toast('请选择落点');
}
function placeFurnishing({x,y,z}){
  if(!pendingFurnishing?.ready)return;
  const type=pendingFurnishing.type;
  pendingFurnishing=null;
  const item={id:crypto.randomUUID(),type,x,y,z,rotation:type==='clock'?Math.PI/2:0,scale:1};
  changeFurnishing(layout=>[...layout,item]);
  selectFurnishing(item.id);
  $('toast').hidden=true;
}
function adjustFurnishing(edit){
  if(!selectedFurnishing)return;
  changeFurnishing(items=>items.map(item=>item.id===selectedFurnishing?edit(item):item));
}
function undoFurnishing(){
  const previous=furnishingUndo.pop();
  if(!previous)return;
  draftLayout=previous;
  if(!draftLayout.some(item=>item.id===selectedFurnishing))selectFurnishing(draftLayout.at(-1)?.id??null);
  scene.setLayout(draftLayout);renderFurnishing();
}
function cancelFurnishing(restoreFocus=true){
  pendingFurnishing=null;
  draftLayout=copyLayout(savedLayout);furnishingUndo=[];selectedFurnishing=null;furnishingEditing=false;
  scene?.setLayout?.(draftLayout);
  updateFurnishControls();
  ui.wake();
  if(restoreFocus)$('furnish-open').focus({preventScroll:true});
}
function saveFurnishing(){
  if(!furnishingEditing)return;
  if(!write('room-layout',draftLayout)){toast('保存失败，请检查浏览器存储权限。');return}
  savedLayout=copyLayout(draftLayout);
  cancelFurnishing();
  toast('房间布置已保存。');
}
$('furnish-swap').onclick=()=>ui.swap();
$('furnish-reset').onclick=()=>changeFurnishing(()=>[]);
$('furnish-undo').onclick=undoFurnishing;
$('furnish-rotate-left').onclick=()=>adjustFurnishing(item=>({...item,rotation:item.rotation-Math.PI/12}));
$('furnish-rotate-right').onclick=()=>adjustFurnishing(item=>({...item,rotation:item.rotation+Math.PI/12}));
$('furnish-scale-down').onclick=()=>adjustFurnishing(item=>({...item,scale:Math.max(.65,+(item.scale-.1).toFixed(2))}));
$('furnish-scale-up').onclick=()=>adjustFurnishing(item=>({...item,scale:Math.min(1.45,+(item.scale+.1).toFixed(2))}));
$('furnish-remove').onclick=()=>changeFurnishing(items=>items.filter(item=>item.id!==selectedFurnishing));
$('furnish-save').onclick=saveFurnishing;
$('furnish-cancel').onclick=()=>cancelFurnishing();
$('furnish-catalog-open').onclick=()=>ui.open('furnish');
let renderedTasks,editingTask;
const checklistInput=$('checklist-input');
async function saveTasks(edit){
  if(mode==='break')return;
  const id=state.active?.id;
  const result=await commit(s=>{
    if(id!==s.active?.id||expired(s.active,Date.now()))return s;
    const tasks=s.active?s.active.tasks??emptyTasks:s.draftTasks??emptyTasks;
    const next=edit(tasks);
    if(next===tasks)return s;
    if(s.active)return {...s,active:{...s.active,tasks:next}};
    return {...s,draftTasks:next};
  });
  return result.changed;
}
function editTask(task){
  editingTask={id:task.id,sessionId:state.active?.id,draft:editingTask?.draft??checklistInput.value};
  checklistInput.value=task.text;
  checklistInput.setCustomValidity('');
  checklistInput.setAttribute('aria-label','修改任务名称');
  $('save-task').textContent='保存';
  $('cancel-task-edit').hidden=false;
  checklistInput.focus();
  checklistInput.select();
}
function endTaskEdit(restoreFocus=false){
  const {id,draft}=editingTask;
  editingTask=null;
  checklistInput.value=draft;
  checklistInput.setCustomValidity('');
  checklistInput.setAttribute('aria-label','任务名称');
  $('save-task').textContent='添加';
  $('cancel-task-edit').hidden=true;
  if(restoreFocus){
    const row=[...$('checklist-items').children].find(row=>row.dataset.task===id);
    (row?.querySelector('.edit-task')??checklistInput).focus({preventScroll:true});
  }
}
function renderChecklist(){
  $('study-checklist').hidden=mode==='break';
  const tasks=studyTasks();
  if(editingTask&&(mode==='break'||editingTask.sessionId!==state.active?.id||!tasks.some(task=>task.id===editingTask.id))){
    endTaskEdit();
  }
  if(mode==='break')return;
  const list=$('checklist-items'),count=$('checklist-count');
  if(tasks===renderedTasks)return;
  renderedTasks=tasks;
  count.hidden=list.hidden=tasks.length===0;
  count.textContent=taskCount(tasks);
  const rows=[...list.children];
  if(rows.length===tasks.length && rows.every((row,i)=>row.dataset.task===tasks[i].id)){
    rows.forEach((row,i)=>{
      const task=tasks[i],label=row.querySelector('label span');
      row.querySelector('input').checked=task.done;
      if(label.textContent===task.text)return;
      label.textContent=task.text;
      const edit=row.querySelector('.edit-task'),remove=row.querySelector('.remove-task');
      edit.title=edit.ariaLabel='编辑任务：'+task.text;
      remove.title=remove.ariaLabel='删除任务：'+task.text;
    });
    return;
  }
  const focused=document.activeElement;
  const focusedRow=focused?.closest('#checklist-items li');
  const focusedIndex=rows.indexOf(focusedRow);
  list.replaceChildren(...tasks.map(task=>{
    const row=node('li'),label=node('label'),check=node('input');
    row.dataset.task=task.id;
    check.type='checkbox';check.checked=task.done;
    check.onchange=()=>{
      const done=check.checked;
      saveTasks(tasks=>tasks.map(item=>item.id===task.id?{...item,done}:item));
    };
    label.append(check,node('span',task.text));
    const edit=button('编辑任务：'+task.text,'pencil-line');
    edit.className='edit-task';
    edit.onclick=()=>{const current=studyTasks().find(item=>item.id===task.id);if(current)editTask(current)};
    const remove=button('删除任务：'+task.text,'trash-2');
    remove.className='remove-task';
    remove.onclick=()=>saveTasks(tasks=>tasks.filter(item=>item.id!==task.id));
    row.append(label,edit,remove);
    return row;
  }));
  if(focusedIndex>=0){
    const next=[...list.children].find(row=>row.dataset.task===focusedRow.dataset.task)??list.children[Math.min(focusedIndex,tasks.length-1)];
    const control=focused.matches('button')?'.'+focused.className:'input';
    (next?.querySelector(control)??checklistInput).focus();
  }
}
$('cancel-task-edit').onclick=()=>endTaskEdit(true);
checklistInput.oninput=()=>checklistInput.setCustomValidity('');
$('checklist-form').onkeydown=event=>{
  if(event.key!=='Escape'||event.isComposing||!editingTask)return;
  event.preventDefault();event.stopPropagation();endTaskEdit(true);
};
$('checklist-form').onsubmit=async event=>{
  event.preventDefault();
  const input=checklistInput,text=input.value.trim();
  if(!text){input.setCustomValidity('请输入任务名称。');input.reportValidity();return}
  const edit=editingTask;
  if(edit){
    const current=studyTasks().find(task=>task.id===edit.id);
    if(current?.text===text){endTaskEdit(true);return}
    const changed=await saveTasks(tasks=>tasks.some(task=>task.id===edit.id)
      ?tasks.map(task=>task.id===edit.id?{...task,text}:task):tasks);
    if(editingTask===edit)endTaskEdit(activePage==='timer');
    if(!changed&&studyTasks().find(task=>task.id===edit.id)?.text!==text)toast('任务已移除或计时已结束。');
    return;
  }
  const task={id:crypto.randomUUID(),text,done:false};
  input.value='';input.focus();
  if(!await saveTasks(tasks=>[...tasks,task])&&!input.value)input.value=text;
};
const journalDate=new Intl.DateTimeFormat('zh-CN',{month:'long',day:'numeric',weekday:'short'});
let selectedDay=null, review,recordLimit=30;
const when=new Intl.DateTimeFormat('zh-CN',{month:'short',day:'numeric',hour:'2-digit',minute:'2-digit'});
$('more-records').onclick=()=>{recordLimit+=30;selectJournalDay(selectedDay)};
function studyMinutes(ms){
  if(ms>0 && ms<60000)return '不足 1 分钟';
  return Math.floor(ms/60000)+' 分钟';
}
function previousStudy(state){
  return state.history.find(record=>record.kind==='focus'||record.kind==='free');
}
function canReviewTasks(record){
  return record?.kind==='focus'&&Boolean(record.tasks?.length);
}
let taskReviewId=null;
function taskReviewRecord(){
  return state.history.find(record=>record.id===taskReviewId);
}
function openTaskReview(record,trigger){
  if(!canReviewTasks(record))return;
  taskReviewId=record.id;
  ui.open('task-review',trigger);
}
function renderTaskReview(){
  const record=taskReviewRecord(),tasks=record?.tasks??[];
  const count=$('task-review-count'),list=$('task-review-items');
  const progress=tasks.length?taskCount(tasks):'找不到这轮的任务清单。';
  if(count.textContent!==progress)count.textContent=progress;
  $('view-reviewed-record').hidden=!record;
  const rows=[...list.children];
  if(list.dataset.record===record?.id&&rows.length===tasks.length){
    rows.forEach((row,index)=>{row.querySelector('input').checked=tasks[index].done});
    return;
  }
  list.dataset.record=record?.id??'';
  list.replaceChildren(...tasks.map((task,index)=>{
    const row=node('li'),label=node('label'),check=node('input');
    check.type='checkbox';check.checked=task.done;
    check.onchange=async()=>{
      const done=check.checked;
      const result=await store.update(s=>{
        const current=s.history.find(item=>item.id===record.id);
        const saved=current?.tasks?.[index];
        if(!saved||saved.id!==task.id||saved.done===done)return s;
        const tasks=current.tasks.map((item,i)=>i===index?{...item,done}:item);
        return {...s,history:s.history.map(item=>item===current?{...current,tasks}:item)};
      },{atomic:true});
      adopt();
      if(result.error)toast('任务状态未保存。'+result.error+'，请重试。');
    };
    label.append(check,node('span',task.text));
    row.append(label);
    return row;
  }));
}
function remainingTasks(record,draftTasks=[]){
  const ids=new Set(draftTasks.map(task=>task.id));
  return (record.tasks??[]).filter(task=>{
    if(task.done||ids.has(task.id))return false;
    ids.add(task.id);
    return true;
  });
}
function renderSessionReview(){
  const record=previousStudy(state);
  const panel=$('session-review');
  panel.hidden=!record||Boolean(state.active&&state.active.kind!=='break');
  if(panel.hidden)return;
  const summary=[when.format(new Date(record.ended)),names[record.kind],formatTime(record.ms/1000)];
  if(record.tasks?.length)summary.push(taskCount(record.tasks));
  $('session-review-summary').textContent=summary.join(' · ');
  $('review-session-tasks').hidden=!canReviewTasks(record);
  const carry=$('carry-session-tasks');
  carry.hidden=!(record.tasks??[]).some(task=>!task.done);
  carry.disabled=!remainingTasks(record,state.draftTasks).length;
}
function openJournalRecord(record,trigger){
  if(!record)return;
  ui.open('journal',trigger);
  if(activePage!=='journal')return;
  const date=dayKey(new Date(record.ended));
  const day=date<=review.today?review.days.get(date):null;
  selectJournalDay(day?date:null,record.id);
}
$('view-session-record').onclick=()=>openJournalRecord(previousStudy(state));
$('review-session-tasks').onclick=()=>openTaskReview(previousStudy(state));
$('view-reviewed-record').onclick=()=>openJournalRecord(taskReviewRecord());
$('carry-session-tasks').onclick=async()=>{
  const record=previousStudy(state);
  if(!record)return;
  let added=0;
  const result=await commit(s=>{
    if((s.active&&s.active.kind!=='break')||previousStudy(s)?.id!==record.id)return s;
    const tasks=remainingTasks(record,s.draftTasks);
    if(!tasks.length)return s;
    added=tasks.length;
    return {...s,draftTasks:[...(s.draftTasks??[]),...tasks]};
  });
  if(activePage==='timer'&&document.activeElement===$('carry-session-tasks'))$('view-session-record').focus();
  if(result.changed&&!result.error)toast('已将 '+added+' 项未完成任务带入下一轮。');
};
function journal(){
  today();
  const calendar=$('study-calendar');
  review=journalReview(state.history);
  if(!review.days.has(selectedDay) || selectedDay>review.today)selectedDay=null;
  $('week-summary').textContent='本周学习 '+studyMinutes(review.week.ms)+' · 完成 '+review.week.done+' 项任务';
  renderWeeklyProgress();
  const focusedDay=document.activeElement?.dataset.day;
  const tabDay=focusedDay??selectedDay??review.today;
  calendar.replaceChildren();
  const weekdays=node('div',undefined,'calendar-weekdays');
  weekdays.setAttribute('aria-hidden','true');
  for(const [i,label] of [[2,'一'],[4,'三'],[6,'五']]){
    const text=node('span',label);
    text.style.gridRow=i;
    weekdays.append(text);
  }
  calendar.append(weekdays);
  let previousMonth;
  for(const week of review.weeks){
    const column=node('div',undefined,'calendar-week');
    const month=week[0].date.getMonth();
    const caption=node('span',month!==previousMonth?(month+1)+'月':'','calendar-month');
    caption.setAttribute('aria-hidden','true');
    column.append(caption);
    previousMonth=month;
    for(const day of week){
      if(day.key>review.today){column.append(node('span',undefined,'calendar-future'));continue}
      const cell=node('button',undefined,'calendar-day');
      cell.type='button';
      cell.dataset.day=day.key;
      cell.dataset.level=activityLevel(day.ms);
      cell.tabIndex=day.key===tabDay?0:-1;
      const details=journalDate.format(day.date)+' · 学习 '+studyMinutes(day.ms)+' · 完成 '+day.done+' 项任务';
      cell.title=details;
      cell.setAttribute('aria-label',details);
      if(day.key===review.today)cell.setAttribute('aria-current','date');
      cell.onclick=()=>selectJournalDay(selectedDay===day.key?null:day.key);
      column.append(cell);
    }
    calendar.append(column);
  }
  selectJournalDay(selectedDay);
  if(focusedDay)calendar.querySelector('[data-day="'+focusedDay+'"]')?.focus({preventScroll:true});
}
$('study-calendar').onkeydown=event=>{
  if(!event.target.matches('button'))return;
  const offset={ArrowUp:-1,ArrowDown:1,ArrowLeft:-7,ArrowRight:7}[event.key];
  if(!offset)return;
  event.preventDefault();
  const cells=[...$('study-calendar').querySelectorAll('button')];
  const next=cells[cells.indexOf(event.target)+offset];
  if(next)next.focus();
};
$('study-calendar').onfocusin=event=>{
  if(!event.target.matches('button'))return;
  const prev=$('study-calendar').querySelector('button[tabindex="0"]');
  if(prev)prev.tabIndex=-1;
  event.target.tabIndex=0;
};
function renderWeeklyProgress(){
  const weeks=weeklyProgress(state.history);
  const current=weeks.at(-1);
  const previous=weeks.at(-2);
  const weekKey=dayKey(current.start);
  const note=state.weeklyReviews?.[weekKey]??{};
  const hours=(ms)=>{
    const value=ms/3600000;
    return value>=10?Math.round(value)+' 小时':value>=1?value.toFixed(1)+' 小时':studyMinutes(ms);
  };
  const percentage=week=>week.completion===null?'暂无清单':Math.round(week.completion*100)+'% 清单完成';
  const taskCount=week=>week.planned?`（${week.completed}/${week.planned} 项）`:'';
  $('insights-summary').textContent=current.ms||current.planned
    ?`本周学习 ${hours(current.ms)} · ${current.sessions} 次 · ${percentage(current)}${taskCount(current)}`
    :'记录几次学习后，这里会显示时长趋势和清单完成率。';
  const host=$('weekly-trend');host.replaceChildren();
  const max=Math.max(1,...weeks.map(week=>week.ms));
  for(const week of weeks){
    const row=node('div',undefined,'trend-week'+(week.current?' is-current':''));
    row.setAttribute('role','listitem');
    const start=week.start;
    const label=week.current?'本周':`${start.getMonth()+1}/${start.getDate()}`;
    const name=node('span',label,'trend-label');
    const track=node('span',undefined,'trend-track');
    track.setAttribute('aria-hidden','true');
    const bar=node('span',undefined,'trend-bar');
    bar.style.width=(week.ms/max*100)+'%';
    track.append(bar);
    const info=node('span',`${hours(week.ms)} · ${week.completion===null?'—':Math.round(week.completion*100)+'%'}`,'trend-value');
    row.append(name,track,info);
    host.append(row);
  }
  const difference=current.ms-previous.ms;
  const timeComparison=difference===0?'学习时长和上周持平':`比上周${difference>0?'多':'少'} ${studyMinutes(Math.abs(difference))}`;
  const comparison=previous.ms||previous.planned
    ?`${timeComparison}，清单完成率${completionChange(current,previous)}`
    :'积累一周记录后，可以和上周对照。';
  $('weekly-review-summary').textContent=`本周 ${current.sessions} 次学习 · ${hours(current.ms)} · ${current.planned?`${current.completed}/${current.planned} 项清单完成`: '暂无清单记录'}。${comparison}`;
  $('weekly-reflection').value=note.reflection??'';
  $('weekly-plan').value=note.plan??'';
}

function completionChange(current,previous){
  if(current.completion===null||previous.completion===null)return '暂无可比较数据';
  const change=Math.round((current.completion-previous.completion)*100);
  return change===0?'和上周持平':`${change>0?'提升':'降低'} ${Math.abs(change)} 个百分点`;
}

$('save-weekly-review').onclick=async()=>{
  const current=weeklyProgress(state.history).at(-1);
  const weekKey=dayKey(current.start);
  const reflection=$('weekly-reflection').value.trim();
  const plan=$('weekly-plan').value.trim();
  const result=await commit(s=>({
    ...s,
    weeklyReviews:{...(s.weeklyReviews??{}),[weekKey]:{reflection,plan}},
  }));
  if(result.error){
    toast('复盘笔记暂未保存，请检查本地存储后重试。');
    return;
  }
  toast('本周复盘已保存。');
};

function selectJournalDay(key,recordId){
  if(key!==selectedDay)recordLimit=30;
  selectedDay=key;
  const day=review.days.get(key);
  const records=day?day.records:review.records;
  if(recordId!==undefined){
    const index=records.findIndex(record=>record.id===recordId);
    if(index>=recordLimit)recordLimit=Math.ceil((index+1)/30)*30;
  }
  for(const cell of $('study-calendar').querySelectorAll('button'))cell.setAttribute('aria-pressed',String(cell.dataset.day===key));
  $('clear-journal-day').hidden=!day;
  $('record-range').textContent=day?journalDate.format(day.date):'全部记录';
  $('day-summary').hidden=!day;
  if(day)$('day-summary').textContent='学习 '+studyMinutes(day.ms)+' · 完成 '+day.done+' 项任务';
  const host=$('records');host.replaceChildren();$('export').disabled=!state.history.length;
  $('more-records').hidden=records.length<=recordLimit;
  if(!records.length){
    const empty=node('div',undefined,'empty');
    empty.append(icon('book-marked'),node('p',day?'当天没有计时记录。':'手记还是空白的'));
    host.append(empty);return;
  }
  let target;
  for(const r of records.slice(0,recordLimit)){
    const row=node('div',undefined,'record');
    const started=new Date(r.started),ended=new Date(r.ended);
    const crossDay=dayKey(started)!==dayKey(ended);
    const time=crossDay?node('div','跨夜记录','night'):node('time',when.format(started));
    if(crossDay){
      time.prepend(icon('moon-star'));
      const timeline=node('span',undefined,'record-timeline');
      timeline.append(node('time',when.format(started)),node('i'),node('time',when.format(ended)));
      time.append(timeline);
    }
    const desc=node('span',r.note||names[r.kind]); const length=node('small',names[r.kind]+' · '+formatTime(r.ms/1000));row.append(time,desc,length);
    if(r.tasks?.length){
      const list=node('ul',undefined,'record-tasks');
      for(const task of r.tasks){
        const item=node('li');
        const label=node('span',task.text);
        label.prepend(node('span',task.done?'已完成：':'未完成：','task-status-text'));
        item.append(icon(task.done?'circle-check':'circle'),label);
        list.append(item);
      }
      row.append(node('small','学习清单 · '+taskCount(r.tasks)),list);
    }
    host.append(row);
    if(r.id===recordId)target=row;
  }
  if(target){
    target.tabIndex=-1;
    target.focus({preventScroll:true});
    target.scrollIntoView({block:'nearest'});
  }
}
$('clear-journal-day').onclick=()=>{
  const cell=$('study-calendar').querySelector('[aria-pressed=true]');
  selectJournalDay(null);
  cell?.focus({preventScroll:true});
};
function today(){
  const now=new Date();
  const records=state.history.filter(r=>r.kind!=='break' && new Date(r.ended).toDateString()===now.toDateString());
  $('today-count').textContent=records.length;$('today-min').textContent=Math.floor(records.reduce((s,r)=>s+r.ms,0)/60000);
}
function focusHandoff(state){
  if(state.active&&state.active.kind!=='break')return null;
  const record=state.history[0];
  return record?.kind==='focus'&&(record.completed||canReviewTasks(record))?record:null;
}
function refresh(){
  const s=state.active;if(s)mode=s.kind;
  all('[data-mode]').forEach(b=>{b.setAttribute('aria-pressed',String(b.dataset.mode===mode));b.disabled=!!s});
  if(s?.since!=null&&furnishingEditing){
    cancelFurnishing(false);
    if(activePage==='furnish')ui.close();
    toast('计时已开始，已恢复保存的布置。');
  }
  updateFurnishControls();
  $('note').readOnly=!!s;$('stop-session').hidden=!s;
  const paused=s && s.since===null;
  labelButton($('toggle-session'),s?(paused?'继续'+names[mode]:'暂停'):'开始'+names[mode],s&&!paused?'pause':'play');
  const completed=focusHandoff(state);
  const timerStatus=s?(paused?'已暂停':(mode==='break'?'休息中':'专注中')):completed?(completed.completed?'专注完成':'本轮已保存'):'开始'+names[mode];
  if($('timer-state').textContent!==timerStatus)$('timer-state').textContent=timerStatus;
  $('clock-open').ariaLabel=completed?timerStatus+'，打开专注计时':'打开专注计时';
  $('stage').classList.toggle('running',!!s && !paused);
  if(s)$('note').value=s.note;
  renderChecklist();
  if(activePage==='timer')renderSessionReview();
  if(activePage==='task-review')renderTaskReview();
  if(activePage==='journal')journal();clock();
}
let settling=false,pauseAt=null;
async function changeTimer(action){
  const expected=state.active,requestedMode=mode,note=$('note').value.trim();
  if(action==='toggle'&&expected?.since==null&&furnishingEditing){toast('请先保存或取消布置。');return}
  const now=Date.now();
  if(action==='toggle'&&expected?.since!=null&&!expired(expected,now)){
    pauseAt={id:expected.id,now};
    clock();
  }
  let reply,ended;
  const result=await commit(s=>{
    const active=s.active;
    if(active?.id!==expected?.id)return s;
    if(expired(active,now)){
      reply=canReviewTasks(active)?'focusReview':active.kind==='focus'?'focusDone':'breakDone';
      ended=active.since+active.limit-active.banked;
      const prefs={...pref,...read('preferences',{})};
      const next=settleTimer(s,prefs,now);
      mode=active.kind==='focus'&&(!prefs.autoBreak||next.active)?'break':'focus';
      return next;
    }
    if(action==='expire')return s;
    if(action==='stop'){
      if(!active)return s;
      reply=canReviewTasks(active)?'focusReview':'end';
      if(active.kind==='break')mode='focus';
      return finish(s,now);
    }
    if(active){
      if(active.since!==expected.since||active.pauses!==expected.pauses)return s;
      reply=active.since===null?'resume':'pause';
      return {...s,active:togglePause(active,now)};
    }
    const session=createSession(requestedMode,pref[requestedMode],note,now);
    const next={...s,active:session};
    if(requestedMode!=='break' && s.draftTasks?.length){
      session.tasks=s.draftTasks;
      delete next.draftTasks;
    }
    reply=requestedMode==='break'?'breakStart':requestedMode;
    return next;
  });
  if(pauseAt?.now===now){pauseAt=null;clock()}
  if(!result.changed)return;
  if(!ended||Date.now()-ended<8000)respond(reply,'timer');
  if(!result.error&&(ended||action==='stop'))toast(ended?'计时完成，已写入学习手记。':'本段计时已保存。');
  if(action==='toggle'&&!ended&&state.active?.since!=null&&activePage==='timer')ui.close();
}
function clock(){
  const s=state.active,now=pauseAt&&s?.id===pauseAt.id?pauseAt.now:Date.now();
  if(expired(s,now)){
    if(!settling){
      settling=true;
      changeTimer('expire').finally(()=>{settling=false});
    }
    return;
  }
  const ms=s?(s.limit?s.limit-elapsed(s,now):elapsed(s,now)):(pref[mode]??0)*60000;
  const display=formatTime(mode==='free'?Math.floor(ms/1000):Math.ceil(ms/1000));
  if($('detail-clock').textContent!==display)$('detail-clock').textContent=display;
  const completed=!s&&focusHandoff(state);
  const roomDisplay=completed?formatTime(completed.ms/1000):display;
  if($('clock').textContent!==roomDisplay)$('clock').textContent=roomDisplay;
  director.tick(s,s?elapsed(s,now):0);
  if(activePage==='journal' && review?.today!==dayKey(new Date(now))){
    journal();
  }
}
all('[data-mode]').forEach(b=>b.onclick=()=>{if(!state.active){mode=b.dataset.mode;refresh()}});
$('toggle-session').onclick=()=>changeTimer('toggle');
$('stop-session').onclick=()=>changeTimer('stop');
$('export').onclick=()=>{const url=URL.createObjectURL(new Blob([JSON.stringify(state.history,null,2)],{type:'application/json'}));const a=node('a');a.href=url;a.download='间奏学习手记.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1500)};
function receipt(title,detail='',kind='ok'){
  const host=$('import-result');
  host.dataset.kind=kind;
  host.replaceChildren(icon(kind==='error'?'book-alert':kind==='busy'?'book-open':'bookmark-check'),node('strong',title));
  if(detail)host.append(node('p',detail));
  if(activePage==='journal')host.scrollIntoView({block:'nearest'});
}
$('import-journal').onchange=async event=>{
  const input=event.currentTarget,file=input.files?.[0];
  input.value='';
  if(!file)return;
  input.disabled=true;
  try{
    receipt('正在核对手记…','','busy');
    const parsed=await readBackup(file);
    if(parsed.error)return receipt('未导入手记',parsed.error,'error');
    let report;
    const result=await store.update(s=>{
      report=inspectHistory(s,parsed.records);
      return report.added?{...s,history:report.history}:s;
    },{atomic:true});
    adopt();
    if(result.error)return receipt('未导入手记',result.error+'。原手记未变，请检查空间和权限后重新导入。','error');
    const {added,duplicates,invalid}=report;
    const skipped=[duplicates&&('重复 '+duplicates+' 条'),invalid&&('无效 '+invalid+' 条')].filter(Boolean).join(' · ');
    receipt(added?'已收好 '+added+' 条手记':'手记保持原样',skipped||(!added?'文件中没有记录。':''),invalid&&!added?'error':'ok');
  }finally{input.disabled=false}
};
$('focus-min').value=pref.focus;$('break-min').value=pref.break;$('mode').value=pref.companion;
$('motion').checked=pref.motion;$('auto-break').checked=pref.autoBreak;
for(const [id,key] of [['proactive-enabled','proactiveEnabled'],['quiet-hours','quietHours'],['celebration','celebration']])$(id).checked=pref[key];
for(const [id,key] of [['proactive-minutes','proactiveMinutes'],['proactive-limit','proactiveLimit'],['quiet-start','quietStart'],['quiet-end','quietEnd']])$(id).value=pref[key];
function partnerOptions(){
  const quiet=pref.companion==='quiet';
  const cadence=director.interval()/60000;
  const expected=Math.max(0,Math.ceil(pref.focus/cadence)-1);
  const scheduled=Math.min(expected,pref.proactiveLimit);
  $('proactive-enabled').disabled=quiet;
  for(const id of ['proactive-minutes','proactive-limit','quiet-hours'])$(id).disabled=quiet||!pref.proactiveEnabled;
  for(const id of ['quiet-start','quiet-end'])$(id).disabled=quiet||!pref.proactiveEnabled||!pref.quietHours;
  $('proactive-note').textContent=quiet?'安静陪读时，只回应你主动发起的互动。':
    !pref.proactiveEnabled?'主动互动已关闭。':
    pref.focus+' 分钟专注 · 预计 '+scheduled+' 次'+(scheduled<expected?'（受每段上限限制）':'')+'。';
}
partnerOptions();
for(const id of ['focus-min','break-min','mode','motion','auto-break','proactive-enabled','proactive-minutes','proactive-limit','quiet-hours','quiet-start','quiet-end','celebration'])$(id).onchange=()=>{
  if(!$('focus-min').value || !$('break-min').value || !$('focus-min').checkValidity() || !$('break-min').checkValidity()){toast('请输入范围内的分钟数。');$('focus-min').value=pref.focus;$('break-min').value=pref.break;return}
  if(!$('quiet-start').checkValidity()||!$('quiet-end').checkValidity()){toast('请选择有效的勿扰时间。');return}
  const companion=$('mode').value;
  const enteredActive=id==='mode'&&companion==='active'&&pref.companion!=='active';
  if(id==='mode'&&companion!=='quiet'){
    $('proactive-enabled').checked=true;
    $('proactive-minutes').value=companion==='active'?'8':'12';
    $('proactive-limit').value=companion==='active'?'8':'4';
  }
  pref={...pref,focus:+$('focus-min').value,break:+$('break-min').value,companion,motion:$('motion').checked,autoBreak:$('auto-break').checked,
    proactiveEnabled:$('proactive-enabled').checked,proactiveMinutes:+$('proactive-minutes').value,proactiveLimit:+$('proactive-limit').value,
    quietHours:$('quiet-hours').checked,quietStart:$('quiet-start').value,quietEnd:$('quiet-end').value,celebration:$('celebration').checked};
  if(!write('preferences',pref))toast('偏好只在此页生效，请检查浏览器存储空间和权限。');
  scene?.setMotion(pref.motion);director.preferencesChanged({enteredActive});partnerOptions();refresh();
};
function playback(){sound.playing?sound.pause():sound.start()}
document.querySelector('.audio-toggle').onclick=playback;
$('quick-play').onclick=playback;
$('previous').onclick=()=>sound.step(-1);$('next').onclick=()=>sound.step(1);

for(const [id,label,glyph] of [['master','总音量','volume-2'],['voice','小深的声音','audio-lines'],['music','音乐','music-2'],...layers]){
  const row=node('div',undefined,'fader');const name=node('label');name.htmlFor='level-'+id;name.append(icon(glyph),label);
  const input=node('input');input.id='level-'+id;input.type='range';input.min=0;input.max=100;
  input.oninput=()=>{
    sound.setLevel(id,input.value);
    if(id==='voice' || id==='master')voice.syncDucking();
  };
  const value=node('output');value.id='value-'+id;value.htmlFor=input.id;row.append(name,input,value);$('faders').append(row);
}
for(const [name,preset] of Object.entries(mixes)){
  const b=node('button',name);b.onclick=()=>{for(const [key,value] of Object.entries(preset))sound.setLevel(key,value)};$('presets').append(b);
}
let playlistSignature='';
function renderAudio(){
  const track=sound.track;
  $('track-name').textContent=$('sleeve-title').textContent=track.title;
  $('artist').textContent=track.artist;
  
  const name=sound.playing?'暂停声景':'播放声景',glyph=sound.playing?'pause':'play';
  labelButton(document.querySelector('.audio-toggle'),name,glyph,false);labelButton($('quick-play'),name,glyph,false);
  
  for(const [k,v] of Object.entries(sound.levels)){if($('level-'+k)){$('level-'+k).value=v;$('value-'+k).textContent=v+'%'}}
  for(const b of $('presets').children)b.setAttribute('aria-pressed',String(Object.entries(mixes[b.textContent]).every(([k,v])=>sound.levels[k]===v)));
  const sig=JSON.stringify(sound.tracks.map(t=>t.id))+track.id;
  if(sig===playlistSignature)return;playlistSignature=sig;$('playlist').replaceChildren();
  for(const t of sound.tracks){
    const row=node('div',undefined,'track'+(t.id===track.id?' selected':''));
    const b=button('选择 '+t.title,t.id===track.id?'audio-lines':'music-2');b.setAttribute('aria-pressed',String(t.id===track.id));
    const info=node('span',undefined,'track-info');info.append(node('b',t.title),node('small',t.artist));b.append(info);b.onclick=()=>sound.choose(t.id);row.append(b);
    if(t.local){const rm=button('移除 '+t.title,'trash-2');rm.className='icon';rm.onclick=()=>sound.remove(t.id).catch(()=>toast('移除失败，请再试一次。'));row.append(rm)}
    $('playlist').append(row);
  }
}
$('import-music').onchange=async e=>{const input=e.target;input.disabled=true;try{await sound.import(Array.from(input.files))}finally{input.value='';input.disabled=false}};
$('attributions').innerHTML=`<p>Kevin MacLeod，<a href="https://incompetech.com/music/royalty-free/index.html?isrc=USUAN1100163">Meditation Impromptu 01</a>、<a href="https://incompetech.com/music/royalty-free/index.html?isrc=USUAN1100394">Almost in F</a>。原曲以 <a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a> 提供。</p>
<p>《Cat caffe》由 TAD 创作，收录于 <a href="https://opengameart.org/content/lofi-compilation">lofi Compilation</a>，以 CC0 发布。</p>\n<p>自然录音来自 <a href="https://github.com/rafaelmardojai/blanket/blob/master/SOUNDS_LICENSING.md">Blanket 署名清单</a>。雨声 <a href="https://freesound.org/s/524605/">alex36917</a>、雷雨 <a href="https://freesound.org/s/41739/">Digifish music</a> 使用 <a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a>。风声 <a href="https://freesound.org/s/217506/">felix.blume</a>、鸟鸣 <a href="https://freesound.org/s/156826/">kvgarlic</a>、溪流 <a href="https://freesound.org/s/333987/">gluckose</a> 使用 <a href="https://creativecommons.org/publicdomain/zero/1.0/">CC0</a>。除溪流外，环境音由 Porrumentzio 编辑。本地随附上游录音，播放时调节增益。</p>`;
function synchronize(){store.sync();adopt()}
document.addEventListener('visibilitychange',()=>{
  director.setHidden(document.hidden);
  if(!document.hidden)synchronize();
});
window.addEventListener('pageshow',e=>{if(e.persisted)synchronize()});
window.addEventListener('storage',e=>{
  if(e.key==='interlude.session'||e.key===null)synchronize();
  if(e.key==='interlude.room-layout'||e.key===null){
    try{savedLayout=validateLayout(JSON.parse(e.newValue??'[]'))}catch{savedLayout=[]}
    if(!furnishingEditing){draftLayout=copyLayout(savedLayout);scene?.setLayout?.(savedLayout)}
    if(activePage==='furnish')renderFurnishing();
  }
});
adopt();renderAudio();sound.loadLibrary();setInterval(clock,250);
import('./scene.js').then(m=>m.startScene($('stage'),()=>respond('wave'),()=>sound.mouth(),
  ()=>document.querySelector('.room-tools [data-open=cup]').click(),{
    initial:savedLayout,
    select:selectFurnishing,
    place:placeFurnishing,
    move:(id,{x,y,z})=>changeFurnishing(items=>items.map(item=>item.id===id?{...item,x,y,z}:item)),
    assetError:()=>toast('有摆件未加载，可重新打开布置重试。')
  })).then(s=>{
  scene=s;scene.setMotion(pref.motion);scene.setView(ui.seat);scene.setLayout?.(savedLayout);
  $('stage').dataset.ready='true';syncBookControl(director.status());director.setReady();ui.wake();updateFurnishControls();
  all('[data-act=drink]').forEach(button=>{button.disabled=!s.canDrink;button.title=s.canDrink?'喝口水':'杯子暂未加载，请刷新后再试'});
  if(import.meta.env.DEV&&new URLSearchParams(location.search).has('inspect'))window.interludeInspect=s.debug;
}).catch(e=>{
  console.error('3D scene',e);$('stage').dataset.ready='fallback';
  $('scene-msg').textContent='3D 未能启动，已切换静态房间。';
  director.setReady();
});
