import test from 'node:test';
import assert from 'node:assert/strict';
import {drinkPhase,easeContact,drinkDuration} from '../src/drink-motion.js';

test('contacts settle with zero velocity and acceleration at pickup and release',()=>{
  assert.equal(easeContact(-1),0);assert.equal(easeContact(2),1);
  const h=.0001;
  assert.ok(easeContact(h)/h<1e-5);
  assert.ok((1-easeContact(1-h))/h<1e-5);
  for(let t=0;t<=drinkDuration;t+=.01){
    const p=drinkPhase(t);
    for(const key of ['book','reach','grip','carry','sip','lean','support'])assert.ok(p[key]>=0&&p[key]<=1,key);
    if(p.carry>.001)assert.ok(p.reach>.999&&p.grip>.999,'Cup must stay held whenever it leaves the table');
    if(p.sip>.001)assert.ok(p.carry>.999,'Raise the cup fully before sipping');
  }
});

test('book is on lap throughout pickup and cup returns before reading resumes',()=>{
  for(const t of [1.1,2.85,3.25,5.5,7.55,9.25,10.65])assert.equal(drinkPhase(t).book,1);
  const end=drinkPhase(drinkDuration);
  for(const key of ['book','reach','grip','carry','sip','lean','support'])assert.equal(end[key],0,key);
  assert.equal(drinkPhase(5.8).sip,1);
  assert.equal(drinkPhase(9.25).carry,0);
});

test('the sofa support hand joins the lift before the cup reaches the face',()=>{
  assert.ok(drinkPhase(3.7).support>0);
  assert.ok(drinkPhase(4.2).support>.8);
  assert.equal(drinkPhase(4.45).support,1);
  assert.ok(drinkPhase(3.7).carry>.1);
});
