import test from 'node:test';
import assert from 'node:assert/strict';
import {createSession,elapsed,finish,togglePause,formatTime,mergeHistory,settleTimer,readBackup,inspectHistory,read,write} from '../src/session.js';
import {journalReview,dayKey} from '../src/journal-review.js';

test('background expiry credits only the planned interval, ending at the real deadline',()=>{
  let focus=createSession('focus',1,'读书',1000);
  focus=togglePause(focus,11000);
  assert.equal(elapsed(focus,30000),10000);
  focus=togglePause(focus,31000);
  const result=finish({active:focus,history:[]},200000);
  assert.equal(result.history[0].ended,81000);
  assert.equal(result.history[0].ms,60000);
  assert.equal(result.history[0].completed,true);
  assert.deepEqual(finish(result,200001),result);
});
test('a paused free session excludes idle time after restore',()=>{
  const s=togglePause(createSession('free',0,'笔记',1000),75500);
  const restored=JSON.parse(JSON.stringify(s));
  assert.equal(formatTime(elapsed(restored,100000)/1000),'01:14');
  assert.equal(finish({active:restored,history:[]},100000).history[0].pauses,1);
});

test('a running session survives crossing midnight and a long suspended tab',()=>{
  const start=new Date('2026-12-13T23:59:30+08:00').getTime();
  const s=createSession('focus',5,'跨夜阅读',start);
  const restored=JSON.parse(JSON.stringify(s));
  const after=new Date('2026-12-14T00:03:10+08:00').getTime();
  assert.equal(elapsed(restored,after),220000);
  const result=finish({active:restored,history:[]},after);
  assert.equal(result.history[0].started,start);
  assert.equal(result.history[0].ended,after);
  assert.equal(result.history[0].completed,false);
});

test('a completed session restores its exact deadline after the tab sleeps',()=>{
  const start=10_000,s=createSession('focus',1,'',start);
  const wake=10_000+17*60_000;
  assert.equal(elapsed(s,wake),60_000);
  assert.equal(finish({active:s,history:[]},wake).history[0].ended,70_000);
});

test('restored tasks keep their status in the journal after the timer expires',()=>{
  const tasks=[{id:'read',text:'读一章',done:true},{id:'notes',text:'整理笔记',done:false}];
  const active=JSON.parse(JSON.stringify(togglePause({...createSession('focus',1,'读书',1000),tasks},11000)));
  const state={active:togglePause(active,31000),history:[]};
  const result=finish(state,200000);
  assert.deepEqual(result.history[0].tasks,tasks);
  assert.equal(result.history[0].ended,81000);
  active.tasks[0].done=false;
  assert.equal(result.history[0].tasks[0].done,true);
});

test('finishing a break preserves the next study checklist and existing records',()=>{
  const draftTasks=[{id:'read',text:'读一章',done:false}];
  const previous={id:'old',kind:'focus',note:'读书'};
  const result=finish({active:createSession('break',1,'',1000),history:[previous],draftTasks},11000);
  assert.deepEqual(result.draftTasks,draftTasks);
  assert.equal('tasks' in result.history[0],false);
  assert.deepEqual(result.history[1],previous);
});

test('merging an imported journal retains local records and skips invalid and duplicate entries',()=>{
  const existing={id:'existing',kind:'focus',started:1000,ended:2000,ms:1000,note:'保留本地记录'};
  const imported=[
    {...existing,note:'重复文件中的旧内容'},
    {id:'imported',kind:'free',started:3000,ended:5000,ms:2000,tasks:[{text:'笔记',done:1},{text:'阅读',done:true}]},
    {id:'broken',kind:'focus',started:0,ended:1,ms:-1},
    {id:'missing-time',kind:'break',started:'yesterday',ended:4,ms:4},
    {id:'backwards',kind:'free',started:90,ended:4,ms:4},
    {id:'long-note',kind:'free',started:6,ended:7,ms:1,note:'x'.repeat(5000)},
  ];
  const merged=mergeHistory([existing],imported);
  assert.equal(merged.length,2);
  assert.equal(merged[0].id,'imported');
  assert.deepEqual(merged[0].tasks,[{id:'imported-task-0',text:'笔记',done:false},{id:'imported-task-1',text:'阅读',done:true}]);
  assert.equal(merged[1].note,'保留本地记录');
});

test('sleep across Sunday midnight settles focus and automatic break once on their end day',()=>{
  const start=+new Date(2026,11,13,23,58),wake=start+8*3600000;
  const prefs={autoBreak:true,break:5};
  const state={active:createSession('focus',3,'',start),history:[]};
  const midway=settleTimer(state,prefs,start+4*60000);
  assert.equal(elapsed(midway.active,start+4*60000),60000);
  const done=settleTimer(state,prefs,wake);
  assert.deepEqual(settleTimer(midway,prefs,wake),done);
  assert.equal(settleTimer(done,prefs,wake),done);
  assert.deepEqual(done.history.map(r=>r.ended),[start+480000,start+180000]);
  const review=journalReview(done.history,new Date(wake));
  assert.equal(review.week.ms,180000);
  assert.equal(review.days.get(dayKey(new Date(start))).sessions,0);
  assert.equal(review.days.get(review.today).sessions,1);
});

test('file limits and parse errors are distinct and oversize files are never read',async()=>{
  const file=text=>({text:async()=>text,size:text.length});
  assert.match((await readBackup({size:10485761})).error,/10 MB/);
  assert.match((await readBackup(file('['))).error,/JSON/);
  assert.match((await readBackup(file('{}'))).error,/列表/);
  assert.match((await readBackup(file(JSON.stringify(Array(10001).fill(null))))).error,/10,000/);
  assert.deepEqual((await readBackup(file('\uFEFF[]'))).records,[]);
});

test('import excludes invalid fields, duplicate and active IDs without rewriting local data',()=>{
  const state={active:{id:'active'},history:[{id:'legacy',note:'原文'}]};
  const row={id:'valid',kind:'free',started:1,ended:5,ms:3,extra:'ignored'};
  const bad=[{id:' '},{ended:9e15},{ms:5},{ms:1.5},{completed:'false'},{pauses:-1},{note:2},{tasks:[null]},{tasks:'x'}];
  const report=inspectHistory(state,[row,row,{...row,id:'active'},...bad.map(fields=>({...row,...fields}))]);
  assert.equal(report.invalid,bad.length);
  assert.equal(report.duplicates,2);
  assert.equal(report.added,1);
  assert.equal(report.history.find(r=>r.id==='legacy'),state.history[0]);
  assert.ok(!('extra' in report.history.find(r=>r.id==='valid')));
  assert.equal(inspectHistory(state,[]).history,state.history);
});

test('storage helpers tolerate storage APIs that are missing or denied',()=>{
  assert.deepEqual(read('missing',[]),[]);
  assert.equal(write('missing',{value:true}),false);
});

