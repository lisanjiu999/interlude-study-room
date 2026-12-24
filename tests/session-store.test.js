import test from 'node:test';
import assert from 'node:assert/strict';
import {sessionStore} from '../src/session-store.js';

function environment(t){
  const descriptor=Object.getOwnPropertyDescriptor(globalThis,'localStorage');
  const nav=Object.getOwnPropertyDescriptor(globalThis,'navigator');
  const values=new Map();
  let rejectWrites=false;
  Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{
    getItem:key=>values.get(key)??null,
    removeItem:key=>values.delete(key),
    setItem(key,value){
      if(rejectWrites)throw new DOMException('storage full','QuotaExceededError');
      values.set(key,String(value));
    },
  }});
  Object.defineProperty(globalThis,'navigator',{configurable:true,value:{}});
  t.after(()=>{
    if(descriptor)Object.defineProperty(globalThis,'localStorage',descriptor);else delete globalThis.localStorage;
    if(nav)Object.defineProperty(globalThis,'navigator',nav);else delete globalThis.navigator;
  });
  return {values,set reject(value){rejectWrites=value}};
}
const record=id=>({id,kind:'free',started:100,ended:200,ms:100,note:''});

test('separate stores read the latest journal even without browser APIs',async t=>{
  const env=environment(t),left=sessionStore(),right=sessionStore();
  const [a,b]=await Promise.all([
    left.update(s=>({...s,history:[record('left'),...s.history]})),
    right.update(s=>({...s,history:[record('right'),...s.history]})),
  ]);
  assert.equal(a.changed,true);
  assert.equal(b.changed,true);
  assert.deepEqual(JSON.parse(env.values.get('interlude.session')).history.map(r=>r.id),['right','left']);
});

test('failed atomic imports never leak into a subsequent ordinary save',async t=>{
  const env=environment(t),store=sessionStore();
  await store.update(s=>({...s,history:[record('original')]}));
  const original=store.state;
  env.reject=true;
  const result=await store.update(s=>({...s,history:[record('blocked'),...s.history]}),{atomic:true});
  assert.match(result.error,/空间不足/);
  assert.equal(store.state,original);
  assert.equal(store.dirty,false);
  env.reject=false;
  await store.update(s=>({...s,draftTasks:[]}));
  assert.deepEqual(JSON.parse(env.values.get('interlude.session')).history,original.history);
});

test('malformed storage is not overwritten by an import',async t=>{
  const env=environment(t);
  env.values.set('interlude.session','{');
  const store=sessionStore();
  assert.match(store.error,/无法读取/);
  const result=await store.update(s=>({...s,history:[record('ignored')]}),{atomic:true});
  assert.equal(result.changed,false);
  assert.equal(env.values.get('interlude.session'),'{');
});

test('failed writes keep page changes in memory and a later retry persists them',async t=>{
  const env=environment(t),store=sessionStore();
  env.reject=true;
  const failed=await store.update(s=>({...s,history:[record('kept')]}));
  assert.match(failed.error,/空间不足/);
  assert.equal(store.dirty,true);
  assert.equal(env.values.has('interlude.session'),false);
  env.reject=false;
  await store.retry();
  assert.equal(store.error,undefined);
  assert.equal(store.dirty,false);
  assert.deepEqual(JSON.parse(env.values.get('interlude.session')).history,[record('kept')]);
});

test('retry detects a timer changed by another page and keeps both journals exportable',async t=>{
  const env=environment(t),local=sessionStore();
  await local.update(s=>({...s,active:{id:'timer-a'},history:[record('local')]}));
  env.reject=true;
  await local.update(s=>({...s,history:[record('remote-draft'),...s.history]}));
  env.reject=false;
  env.values.set('interlude.session',JSON.stringify({active:{id:'timer-b'},history:[record('remote')]}));
  const result=await local.retry();
  assert.match(result.error,/计时或清单/);
  assert.match(result.error,/两页分别导出/);
  assert.deepEqual(local.state.history.map(r=>r.id),['remote','remote-draft','local']);
  assert.equal(JSON.parse(env.values.get('interlude.session')).active.id,'timer-b');
});
