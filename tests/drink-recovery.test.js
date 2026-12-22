import test from 'node:test';
import assert from 'node:assert/strict';
import {Bone,Group,Vector3} from 'three';
import {buildDrinkMotion} from '../src/drink-motion.js';

test('desk cup travels through chest height and tilts around the lip before returning',()=>{
  const head=new Bone(); head.position.set(-.15,1.18,-4.8);
  const home=[.085,.7834,-5.005],cup=new Group();
  const motion=buildDrinkMotion({group:new Group(),bones:{Head:head},contacts:{},
    mouthLocal:new Vector3(0,-.06,-.08),faceForwardLocal:new Vector3(0,0,-1),
    placements:{computer:{position:home,rotation:-Math.PI/2}}});
  motion.configure('computer');motion.attach(cup);motion.start();
  const sample=time=>{motion.seek(time);motion.worldPose();return motion.inspect()};
  const distance=(a,b)=>new Vector3(...a).distanceTo(new Vector3(...b));
  for(const t of [4.48,4.52,4.56,4.60]){
    assert.ok(distance(sample(t).position,sample(t+.04).position)>.002,'cup stalled mid-lift');
  }
  for(const t of [5.12,5.4,5.8,6.67,6.98]){
    const {rim,lip}=sample(t);
    assert.ok(distance(rim,lip)<.002,'rim lost lip contact during tilt');
  }
  assert.ok(sample(6.98).phase.sip<1e-9);
  assert.ok(distance(sample(9.25).position,home)<1e-9);
});

test('cancelling a sip lands the cup before the grasp and reading layers release',async()=>{
  const head=new Bone();
  head.position.y=1.2;
  const motion=buildDrinkMotion({
    group:new Group(),bones:{Head:head},contacts:{},
    mouthLocal:new Vector3(0,0,.08),faceForwardLocal:new Vector3(0,0,1),
    placements:{sofa:{position:[.17,.57,.45],rotation:1.57}}
  });
  const cup=new Group(),home=new Vector3(.17,.57,.45);
  motion.attach(cup);
  motion.start();
  motion.advance(5.8);
  motion.worldPose();
  const settled=motion.cancel();
  motion.advance(1.65);
  motion.worldPose();
  assert.ok(cup.position.distanceTo(home)>0);
  assert.equal(motion.phase.grip,1);
  assert.equal(motion.phase.reach,1);
  motion.advance(.10);
  motion.worldPose();
  assert.ok(cup.position.distanceTo(home)<1e-10);
  motion.advance(.70);
  motion.worldPose();
  assert.equal(motion.phase.reach,0);
  assert.ok(motion.phase.book<.5&&motion.phase.book>0);
  assert.equal(motion.phase.carry,0);
  motion.advance(.5);
  await settled;
  assert.equal(motion.active,false);
});
