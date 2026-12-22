import test from 'node:test';
import assert from 'node:assert/strict';
import {CompanionDirector} from '../src/director.js';

const deferred=()=>{let resolve;const promise=new Promise(done=>{resolve=done});return {promise,resolve}};
const settle=async()=>{for(let i=0;i<4;i++)await Promise.resolve()};

function harness(overrides={}){
  let now=new Date(2026,11,3,12,0).getTime();
  const options={companion:'active',proactiveEnabled:true,proactiveMinutes:4,proactiveLimit:2,...overrides};
  const motions=[],lines=[],timers=new Map();
  let serial=0,saves=0,cancelled=0;
  const voice={
    say(event){const item={event,...deferred()};lines.push(item);return item.promise},
    stop(){lines.at(-1)?.resolve()}
  };
  const scene={
    perform(action){const item={action,...deferred()};motions.push(item);return item.promise},
    cancelInteraction(){cancelled++;motions.at(-1)?.resolve()}
  };
  const director=new CompanionDirector({voice,scene:()=>scene,preferences:()=>options,
    now:()=>now,schedule:fn=>{timers.set(++serial,fn);return serial},unschedule:id=>timers.delete(id),
    onProactive:()=>saves++});
  director.setReady();
  return {director,scene,options,motions,lines,setTime:value=>{now=value},advance:ms=>{now+=ms},
    saved:()=>saves,cancelled:()=>cancelled,
    async complete(){motions.at(-1)?.resolve();lines.at(-1)?.resolve();await settle()},
    async drain(){const callbacks=[...timers.values()];timers.clear();callbacks.forEach(fn=>fn());await settle()}};
}

test('a queued response waits for both the action and its voice, then respects priority',async()=>{
  const h=harness(),d=h.director;
  assert.equal(d.request('stretch'),'started');
  assert.equal(d.request('stretch'),'merged');
  d.request('focusDone',{source:'timer'});
  d.request('wave');
  for(let i=0;i<10;i++)assert.equal(d.request('wave'),'merged');
  h.lines[0].resolve();await settle();await h.drain();
  assert.equal(d.status().active,'stretch');
  h.motions[0].resolve();await settle();await h.drain();
  assert.equal(d.status().active,'wave');
  assert.deepEqual(h.lines.map(x=>x.event),['stretch','wave']);
  await h.complete();await h.drain();
  assert.equal(d.status().active,'focusDone');
  assert.deepEqual(h.motions.map(x=>x.action),['stretch','wave','cheer']);
});

test('putting down the cup gates both the next gesture and voice and drops a cancelled request',async()=>{
  const h=harness(),returning=deferred();
  h.director.request('drink');
  assert.equal(h.director.request('drink'),'merged');
  h.director.cancel();
  h.scene.whenSettled=()=>returning.promise;
  h.director.request('wave');
  h.director.cancel();
  h.director.request('cheer');
  await settle();
  assert.deepEqual(h.lines.map(x=>x.event),['drink']);
  assert.deepEqual(h.motions.map(x=>x.action),['drink']);
  returning.resolve();await settle();
  assert.deepEqual(h.lines.map(x=>x.event),['drink','cheer']);
  assert.deepEqual(h.motions.map(x=>x.action),['drink','cheer']);
});

test('timer completion supersedes a queued start and repeated pause-resume announcements',async()=>{
  const h=harness(),d=h.director;d.request('stretch');
  d.request('focus',{source:'timer'});d.request('pause',{source:'timer'});d.request('resume',{source:'timer'});
  d.request('focusDone',{source:'timer'});
  assert.deepEqual(d.status().queued.map(x=>x.event),['focusDone']);
  await h.complete();await h.drain();assert.equal(d.status().active,'focusDone');
});

test('toggling back to the timer state already being announced removes an obsolete queued opposite state',()=>{
  const h=harness(),d=h.director;
  d.request('pause',{source:'timer'});d.request('resume',{source:'timer'});
  assert.equal(d.status().queued[0].event,'resume');
  assert.equal(d.request('pause',{source:'timer'}),'merged');
  assert.deepEqual(d.status().queued,[]);
});

test('hiding cancels audio, action and pending responses, and stale completions cannot advance them',async()=>{
  const h=harness(),d=h.director;d.request('stretch');d.request('wave');
  d.setHidden(true);await settle();await h.drain();
  assert.equal(d.status().active,null);assert.deepEqual(d.status().queued,[]);assert.equal(h.cancelled(),1);
  assert.equal(d.request('cheer'),'ignored');
  d.setHidden(false);assert.equal(d.request('support'),'started');
  assert.deepEqual(h.lines.map(x=>x.event),['stretch','support']);
});

test('proactive cues honor active elapsed time, recent interaction silence and per-session persisted cap',async()=>{
  const h=harness(),d=h.director,s={id:'session-a',kind:'focus',since:1};
  d.tick(s,0);h.advance(240000);d.tick(s,240000);
  assert.equal(d.status().active,'idle');assert.equal(s.companionCues.count,1);assert.equal(h.saved(),1);
  await h.complete();await h.drain();
  d.tick(s,480000);assert.equal(d.status().active,null);
  h.advance(240000);d.tick(s,480000);assert.equal(d.status().active,'lookOutside');
  await h.complete();await h.drain();h.advance(240000);d.tick(s,720000);
  assert.equal(d.status().active,null);assert.equal(s.companionCues.count,2);
  for(const elapsed of [960000,1200000,1440000]){
    h.advance(240000);d.tick(s,elapsed);
    assert.equal(d.status().active,null);
    assert.equal(s.companionCues.count,2);
  }
  const restored=harness();restored.director.tick(JSON.parse(JSON.stringify(s)),720000);
  restored.advance(1000000);restored.director.tick(s,1720000);
  assert.equal(restored.lines.length,0);
});

test('a four-minute cadence reaches six cues in a 25-minute focus when the cap allows it',async()=>{
  const h=harness({proactiveMinutes:4,proactiveLimit:8}),d=h.director,s={id:'session-25m',kind:'focus',since:1};
  d.tick(s,0);
  for(let count=1;count<=6;count++){
    h.advance(240000);
    d.tick(s,count*240000);
    assert.equal(s.companionCues.count,count);
    await h.complete();await h.drain();
  }
  assert.deepEqual(h.lines.map(item=>item.event),['idle','lookOutside','breathe','listen','stretch','support']);
  h.advance(59000);d.tick(s,1499000);
  assert.equal(d.status().active,null);
  assert.equal(s.companionCues.count,6);
});

test('choosing active mode responds before a timer starts and queues behind an ongoing interaction',async()=>{
  const h=harness({companion:'gentle'}),d=h.director;
  d.request('wave');
  h.options.companion='active';
  d.preferencesChanged({enteredActive:true});
  assert.equal(d.status().active,'wave');
  assert.deepEqual(d.status().queued.map(item=>item.event),['idle']);
  d.tick(null,0);
  await h.complete();await h.drain();
  assert.deepEqual(h.lines.map(item=>item.event),['wave','idle']);
  assert.equal(d.status().automaticCount,0);
  assert.equal(h.saved(),0);
  await h.complete();await h.drain();
  d.preferencesChanged();
  assert.equal(d.status().active,null);
});

test('active mode does not respond while quiet hours are in effect',()=>{
  const h=harness({quietHours:true,quietStart:'22:00',quietEnd:'08:00'}),d=h.director;
  h.setTime(new Date(2026,11,3,23,30).getTime());
  d.preferencesChanged({enteredActive:true});
  assert.equal(h.lines.length,0);
  assert.equal(d.status().queued.length,0);
});

test('quiet hours cross midnight and quiet mode still permits user-triggered responses',()=>{
  const h=harness({quietHours:true,quietStart:'22:00',quietEnd:'08:00'}),d=h.director;
  h.setTime(new Date(2026,11,3,23,30).getTime());
  assert.equal(d.request('idle',{source:'proactive'}),'ignored');
  h.setTime(new Date(2026,11,4,7,30).getTime());assert.equal(d.inQuietHours(),true);
  h.setTime(new Date(2026,11,4,9,0).getTime());assert.equal(d.inQuietHours(),false);
  h.options.companion='quiet';
  assert.equal(d.request('focusDone',{source:'timer'}),'ignored');
  assert.equal(d.request('support'),'started');
});

test('rejected media and unavailable 3D complete without blocking the next response',async()=>{
  const spoken=[];
  const d=new CompanionDirector({voice:{say:event=>{spoken.push(event);return Promise.reject(new Error('decode'))},stop(){}},
    preferences:()=>({companion:'gentle'}),schedule:fn=>{queueMicrotask(fn);return 1},unschedule:()=>{}});
  d.request('support');d.request('listen');d.setReady();
  for(let i=0;i<20;i++)await Promise.resolve();
  assert.deepEqual(spoken,['support','listen']);assert.equal(d.status().active,null);
});

test('book release and pickup use supported dialogue and preserve queue order',async()=>{
  const h=harness(),d=h.director;
  assert.equal(d.request('bookDown'),'started');
  d.request('bookUp');
  assert.equal(h.motions[0].action,'bookDown');
  assert.equal(h.lines[0].event,'listen');
  await h.complete();await h.drain();
  assert.equal(h.motions[1].action,'bookUp');
  assert.equal(h.lines[1].event,'resume');
});
