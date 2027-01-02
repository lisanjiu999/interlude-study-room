import * as T from 'three';
import {seatedDrape} from './drape.js';
import {seatedContacts} from './seat-contact.js';
import {handContacts,handCupping} from './hands.js';
import {actionDurations} from './director.js';
import {buildDrinkMotion} from './drink-motion.js';
import {bookGesture,pageTurn,readingBook,readingDuration,readingPose} from './reading-book.js';
import {skinMaterial,hairFollowThrough,outfitMaterial,createOutfitPalette,createCharacterAtmosphere} from './character-look.js';
import {SpringDamper,breatheCurve,createEyeController,createFocusPresence,createSpeakingMotion,nodCurve,organicBreath,organicNoise,stretchCurve,typingRhythm} from './motion-spring.js';
import {createAmbientLifeController} from './core/ambient-life.js';

const V = (x,y,z)=>new T.Vector3(x,y,z);
const smooth = T.MathUtils.smoothstep;
const envelope = (t,start,peak,hold,end)=>smooth(t,start,peak)*(1-smooth(t,hold,end));
const damp = (a,b,dt,rate)=>T.MathUtils.damp(a,b,rate,dt);
export function buildCompanion(asset, keyboard, cupPlacements,roomGeometry,roomId) {
  const model=new T.Group();model.add(asset);
  asset.rotation.y=-Math.PI/2;asset.updateMatrixWorld(true);
  const bounds=new T.Box3().setFromObject(asset);
  model.scale.setScalar(1.58/bounds.getSize(V(0,0,0)).y);
  const bones={},morphs=[],eyeSurfaces=[];
  const charAtmo=createCharacterAtmosphere();
  const hair=hairFollowThrough(charAtmo);
  const outfitPalette=createOutfitPalette();
  asset.traverse(o=>{
    if(o.isBone)bones[o.name.replace(/^mixamorig_?/,'')]=o;
    if(!o.isMesh)return;
    o.frustumCulled=false;
    if(/^(EyeWhite_|Iris_)/.test(o.name)){
      // The source blink lowers the eye surface without pulling it behind the lid.
      // Recess both layers in bind space so head turns retain the same occlusion.
      const geometry=o.geometry;
      const recess=new Float32Array(geometry.attributes.position.count*3);
      for(let i=0;i<recess.length;i+=3)recess[i]=-.0045;
      const index=geometry.morphAttributes.position.length;
      const channels={...o.morphTargetDictionary};
      const weights=o.morphTargetInfluences.slice();
      const correction=new T.BufferAttribute(recess,3);
      correction.name='Interlude_eye_recess';
      geometry.morphAttributes.position.push(correction);
      if(geometry.morphAttributes.normal){
        geometry.morphAttributes.normal.push(new T.BufferAttribute(new Float32Array(recess.length),3));
      }
      const gaze={};
      if(o.name.startsWith('Iris_')){
        for(const [name,axis,distance] of [['scan',2,.0007],['down',1,-.0005]]){
          const offset=new Float32Array(recess.length);
          for(let i=axis;i<offset.length;i+=3)offset[i]=distance;
          gaze[name]=geometry.morphAttributes.position.length;
          geometry.morphAttributes.position.push(new T.BufferAttribute(offset,3));
          if(geometry.morphAttributes.normal){
            geometry.morphAttributes.normal.push(new T.BufferAttribute(new Float32Array(recess.length),3));
          }
        }
      }
      o.updateMorphTargets();
      o.morphTargetDictionary={...channels,Interlude_eye_recess:index};
      weights.forEach((weight,i)=>{o.morphTargetInfluences[i]=weight});
      eyeSurfaces.push({mesh:o,index,gaze});
    }
    if(o.morphTargetDictionary)morphs.push(o);
    const adapt=mat=>{
      if(/No duplicated mouth outline/.test(mat.name))return new T.MeshBasicMaterial({visible:false});
      if(/Head_Skin|Hand_Skin|Arm_Skin/.test(mat.name))return skinMaterial(mat,charAtmo);
      if(o.name==='Hair'||o.name==='Hair_Front')return hair.materialFor(o,mat);
      if(/Iris|EyeWhite/.test(mat.name)){mat.alphaTest=.25;mat.transparent=false;mat.depthWrite=true;}
      return outfitMaterial(mat,roomId,outfitPalette,charAtmo);
    };
    o.material=Array.isArray(o.material)?o.material.map(adapt):adapt(o.material);
  });
  const at=b=>b.getWorldPosition(new T.Vector3());
  model.updateMatrixWorld(true);
  const drape=seatedDrape(asset,at(bones.Hips));
  for(const [side,sign] of [['Left',1],['Right',-1]]){
    const shoulder=bones[side+'Shoulder'];
    shoulder.position.copy(shoulder.parent.worldToLocal(at(shoulder).add(V(sign*.050,0,0))));
    shoulder.updateWorldMatrix(false,true);
  }
  for(const side of ['Left','Right'])bones[side+'HandThumb1'].scale.multiplyScalar(.80);
  const contacts=handContacts(bones,keyboard,asset,roomGeometry);
  const cupPalms=handCupping(asset,bones);
  function aim(a,b,direction){
    const joint=bones[a], child=bones[b]; if(!joint || !child)return;
    const delta=new T.Quaternion().setFromUnitVectors(at(child).sub(at(joint)).normalize(),direction.normalize());
    const parent=joint.parent.getWorldQuaternion(new T.Quaternion());
    joint.quaternion.premultiply(parent.clone().invert().multiply(delta).multiply(parent));
    joint.updateWorldMatrix(false,true);
  }
  // Pose against the modelled lounge chair. Camera-facing directions use metres, Y up.
  for(const [side,sign] of [['Left',1],['Right',-1]]){
    aim(side+'UpLeg',side+'Leg',V(sign*.16,-.095,1));
    aim(side+'Leg',side+'Foot',V(sign*.07,-1,.12));
    aim(side+'Foot',side+'ToeBase',V(0,-.1,1));
  }
  const hips=at(bones.Hips);
  model.position.add(V(-.53-hips.x,.61-hips.y,-1.74-hips.z));
  const base=new Map(Object.values(bones).map(j=>[j,j.quaternion.clone()]));
  const holding=V(-.53,.871,-1.495);
  const book=readingBook(),prop=book.binding;
  prop.position.copy(holding);prop.rotation.x=-.66;
  const group=new T.Group();group.add(model,prop);
  const seatContact=seatedContacts(asset,group,roomId);
  group.updateMatrixWorld(true);
  let contour=null;
  asset.traverse(o=>{if(o.name==='DeepSeek_mouth_contour')contour=o;if(o.isSkinnedMesh)o.skeleton.update()});
  const lipBounds=new T.Box3(),lipVertex=new T.Vector3();
  for(let i=0;i<contour.geometry.attributes.position.count;i++){
    contour.getVertexPosition(i,lipVertex);
    lipBounds.expandByPoint(bones.Head.worldToLocal(contour.localToWorld(lipVertex)));
  }
  const mouthLocal=lipBounds.getCenter(new T.Vector3());
  const faceForwardLocal=V(0,0,1).applyQuaternion(bones.Head.getWorldQuaternion(new T.Quaternion()).invert());
  const facing=V(0,0,1),headOrientation=new T.Quaternion(),seatOrientation=new T.Quaternion();
  const worldUp=V(0,1,0),eyeTarget=new T.Vector3();
  const pageHeadTarget=new T.Vector3();
  const drink=buildDrinkMotion({bones,group,contacts,mouthLocal,faceForwardLocal,placements:cupPlacements??{
    sofa:{position:[-.62,.568,-1.25],rotation:Math.PI},computer:{position:[.085,.7834,-5.005],rotation:0}
  }});
  const expression=(name,weight)=>{for(const mesh of morphs){const idx=mesh.morphTargetDictionary[name];if(idx!==undefined)mesh.morphTargetInfluences[idx]=weight}};
  const running={time:0,start:-20,type:'read',priority:0,motion:true,focus:false,
    nextBlink:2.7,blinkAt:-1,gaze:0,head:0,side:0,replies:0};
  const eyeCtrl=createEyeController();
  const speakingCtrl=createSpeakingMotion();
  const focusCtrl=createFocusPresence();
  const ambientCtrl=createAmbientLifeController();
  const headSpring=new SpringDamper(0,{frequency:6.2,damping:.84});
  const windowHeadSpring=new SpringDamper(0,{frequency:4.8,damping:.86});
  const windowTorsoSpring=new SpringDamper(0,{frequency:3.4,damping:.92});
  const pointerYawSpring=new SpringDamper(0,{frequency:3.6,damping:.90});
  const pointerPitchSpring=new SpringDamper(0,{frequency:3.6,damping:.90});
  let pointerX=0,pointerY=0,pointerLastAt=-10;
  let patEndAt=-10,patStartAt=-10;
  let ambientNight=0,ambientActive=false;
  const focusContext={mode:'idle',sessionId:'',remainingSec:Infinity,totalSec:0,idleSec:0};
  let peeking=false,speakingLive=false;
  let seat, bookRest=0,bookDown=false,bookStart=0,actionEpoch=0;
  let holdingForSeat=false, bookWait=null;
  let typingTime=0,typingSpeed=1;
  let readingTime=0,readingBlend=0,turnTime=null,spread=0,trackingBook=false;
  let turnWait=null,turnComplete=null;
  function finishTurn(){
    if(turnTime!==null && turnTime>=pageTurn.release)spread++;
    turnTime=null;readingTime=0;
    book.update(spread,0);
    const resolve=turnComplete;turnComplete=null;turnWait=null;resolve?.();
  }
  function setSeat(value){
    if(value===seat)return;
    actionEpoch++;
    drink.reset();
    hair.reset();
    contacts.resetClearance();
    seat=value;const atDesk=value==='computer';
    if(turnTime!==null)finishTurn();
    readingBlend=0;trackingBook=false;running.head=running.gaze=0;
    headSpring.reset(0);windowHeadSpring.reset(0);windowTorsoSpring.reset(0);
    pointerYawSpring.reset(0);pointerPitchSpring.reset(0);eyeCtrl.reset(running.time);
    speakingCtrl.reset();focusCtrl.reset();ambientCtrl.reset(running.time);peeking=false;speakingLive=false;ambientActive=false;
    typingTime=running.time;typingSpeed=1;
    group.rotation.y=atDesk?Math.PI:0;
    group.position.copy(atDesk?V(-.20,.668,-4.704).sub(V(-.53,.61,-1.74).applyAxisAngle(V(0,1,0),Math.PI)):V(.05,.045,.106));
    for(const [joint,q] of base)joint.quaternion.copy(q);
    drape(seat);seatContact.configure(seat);
    prop.visible=!atDesk;bookRest=Number(bookDown&&!atDesk);
    running.start=-20;running.priority=0;drink.configure(value);completeAction();
  }
  const durations=actionDurations;
  let actionComplete=null;
  function completeAction(){const complete=actionComplete;actionComplete=null;bookWait=null;complete?.()}
  function whenSettled(){
    if(drink.returning)return drink.whenDone();
    if(turnTime!==null){
      turnWait??=new Promise(resolve=>{turnComplete=resolve});
      return turnWait;
    }
    return bookWait;
  }
  function cancelInteraction(){
    actionEpoch++;
    if(document.hidden&&turnTime!==null)finishTurn();
    if(bookWait&&!document.hidden)return bookWait;
    const recovery=drink.cancel(document.hidden);
    if(document.hidden)bookRest=Number(bookDown);
    if(!drink.active){completeAction();running.start=-20;running.priority=0}
    return recovery;
  }
  function act(type,priority=3) {
    if(type==='drink'&&!drink.ready)return false;
    const movingBook=type==='bookDown'||type==='bookUp';
    if(movingBook && (seat!=='sofa'||bookDown===(type==='bookDown')))return false;
    const t=running.time-running.start;
    if(t<(durations[running.type]??0) && (priority<running.priority || (t<.65 && type===running.type)))return false;
    if(turnTime!==null||drink.returning||holdingForSeat)return false;
    completeAction();
    if(movingBook){
      bookStart=bookRest;
      bookDown=type==='bookDown';
    }
    Object.assign(running,{type,start:running.time,priority,replies:running.replies+1});
    // Instinctive gaze-shift blink when turning head toward user or outside window.
    if(type==='wave'||type==='lookOutside'||type==='cheer')eyeCtrl.triggerBlink(running.time);
    if(type==='drink')drink.start();
    if(movingBook)bookWait=new Promise(resolve=>{actionComplete=resolve});
    return true;
  }
  async function perform(type){
    const epoch=actionEpoch;
    const settled=whenSettled();
    if(settled)await settled;
    if(epoch!==actionEpoch)return false;
    if(!durations[type] || !act(type))return Promise.resolve(false);
    return bookWait??new Promise(resolve=>{actionComplete=resolve});
  }
  const limbs=Object.fromEntries(['Left','Right'].map(side=>[side,Object.entries(bones).filter(([name])=>name.startsWith(side) && /Arm|Hand/.test(name))]));
  let jaw=0,lipRound=0;
  function update(dt, voiceInput=0) {
    running.time+=dt;const now=running.time;
    const t=now-running.start, dur=durations[running.type]??0;
    const voiceOpen=typeof voiceInput==='number'?voiceInput:(voiceInput?.open??0);
    const voiceRound=typeof voiceInput==='number'?0:(voiceInput?.round??0);
    const voiceActive=typeof voiceInput==='number'?voiceInput>.04:Boolean(voiceInput?.active||voiceOpen>.04);
    const phase=drink.advance(dt*1.32);
    cupPalms(phase);
    const live=drink.active||(running.type!=='drink'&&t<dur),action=drink.active?'drink':live?running.type:'read';
    const movingBook=action==='bookDown'||action==='bookUp';
    const w=live?envelope(t,.16,.82,dur-.83,dur):0;
    const energy=running.motion?1:.28;
    const desk=seat==='computer';
    const deskDrink=desk&&drink.active;
    const h=bones.Head,sp=bones.Spine2;
    h.quaternion.copy(base.get(h));sp.quaternion.copy(base.get(sp));
    const speakMotion=speakingCtrl.update({open:voiceOpen,active:voiceActive,dt,now,enabled:running.motion});
    if(speakMotion.shouldBlink)eyeCtrl.triggerBlink(now);
    speakingLive=speakMotion.presence>.02||voiceActive;
    const focusState=focusCtrl.update({
      now,dt,enabled:running.motion,
      busy:live||drink.active||movingBook||turnTime!==null||speakingLive,
      ...focusContext
    });
    if(focusState.shouldBlink)eyeCtrl.triggerBlink(now);
    peeking=focusState.peek>.02;
    running.focus=focusState.focusDepth>.5;
    running.gaze=damp(running.gaze,live||speakingLive||peeking?1:0,dt,15);
    const patActive=running.time<patEndAt;
    const hourNow=new Date().getHours();
    const isLateNight=ambientNight>=0.96 || (hourNow>=0 && hourNow<5);
    const ambient=ambientCtrl.update({
      now,dt,enabled:running.motion,
      busy:live||drink.active||movingBook||turnTime!==null||speakingLive||patActive,
      mode:focusContext.mode,
      isLateNight,
      canSilentSip:drink.ready&&!bookDown&&!holdingForSeat
    });
    ambientActive=Boolean(ambient.activeKind);
    if(ambient.shouldBlink)eyeCtrl.triggerBlink(now);
    if(ambient.requestSilentSip)act('drink',1);
    const gestureHead=live && !drink.active && !movingBook && action!=='lookOutside' && t>.10 && t<dur-.38?1:0;
    const speechHead=!drink.active && !movingBook && action!=='lookOutside'?speakMotion.presence*.88:0;
    const wantHead=Math.max(gestureHead,speechHead);
    running.head=headSpring.step(wantHead,dt);
    const wantWindow=Math.max(action==='lookOutside'&&live&&t>.12&&t<dur-.48?1:0,ambient.windowLook);
    const winHead=windowHeadSpring.step(wantWindow,dt);
    const winTorso=windowTorsoSpring.step(Math.max(action==='lookOutside'&&live&&t>.22&&t<dur-.38?1:0,ambient.windowLook*.55),dt);
    const quiet=running.motion?1:0;
    const reading=!desk&&!live&&running.motion&&!bookDown&&!speakingLive;
    readingBlend=damp(readingBlend,Number(reading),dt,10);
    const readFor=readingDuration(spread);
    if(turnTime!==null){
      turnTime+=dt;
      if(turnTime>=pageTurn.end)finishTurn();
    }else if(reading&&!holdingForSeat&&!peeking){
      readingTime=Math.min(readFor,readingTime+dt);
      if(readingTime>=readFor)turnTime=0;
    }
    const pagePose=readingPose(readingTime,turnTime,readingDuration(spread));
    const bookMove=movingBook?bookGesture(t,dur,action==='bookDown',bookStart):null;
    const resp=organicBreath(now);
    const breath=resp.centered;
    const driftA=organicNoise(now,1),driftB=organicNoise(now,2);
    const idleSway=driftA*.028*quiet;
    const deskRhythm=desk&&!live&&!drink.active&&running.motion?typingRhythm(now):{speed:1,thinking:0,resumeNod:0};
    // Subtle cursor awareness only while calmly idling (fades out after 3.5s without movement).
    const pointerFresh=running.motion&&!live&&!drink.active&&turnTime===null&&!peeking&&(now-pointerLastAt)<3.5;
    const pYaw=pointerYawSpring.step(pointerFresh?T.MathUtils.clamp(pointerX,-.85,.85):0,dt);
    const pPitch=pointerPitchSpring.step(pointerFresh?T.MathUtils.clamp(pointerY,-.75,.75):0,dt);
    const lower=bones.Spine;
    lower.quaternion.copy(base.get(lower));
    lower.rotation.x+=(desk?.10:-.055)+(.015*breath+.024*driftA)*quiet;
    if(bookMove)lower.rotation.x+=.043*bookMove.follow;
    const stretch=action==='stretch'?stretchCurve(t,dur):{raise:0,arch:0,twist:0,fingers:0};
    const stretchEnergy=stretch.raise*energy;
    lower.rotation.z+=.024*driftA*quiet+.085*stretchEnergy+.072*stretch.twist*energy;
    lower.rotation.x-=.048*stretch.arch*energy;
    if(desk){
      // Roll forward from the waist so the shoulder can follow the hand to the far row.
      const axis=V(1,0,0).applyQuaternion(group.quaternion)
        .applyQuaternion(lower.parent.getWorldQuaternion(new T.Quaternion()).invert());
      const deskLean=deskDrink?.235+.045*phase.lean+.025*phase.carry:.235*(1-.70*w)-.025*deskRhythm.thinking+.018*focusState.focusDepth*(1-focusState.peek);
      lower.quaternion.premultiply(new T.Quaternion().setFromAxisAngle(axis,deskLean));
    }
    if(drink.active&&!desk){
      const axis=V(1,0,0).applyQuaternion(group.quaternion)
        .applyQuaternion(lower.parent.getWorldQuaternion(new T.Quaternion()).invert());
      lower.quaternion.premultiply(new T.Quaternion().setFromAxisAngle(axis,.59*phase.lean+.12*phase.carry));
    }
    const breatheState=action==='breathe'?breatheCurve(t,dur):{inhale:0,exhale:0,eyes:0};
    sp.rotation.z+=.058*stretchEnergy+.055*stretch.twist*energy;
    sp.rotation.x-=.085*stretch.arch*energy+.072*breatheState.inhale*energy-.026*breatheState.exhale*energy;
    sp.rotation.x+=(desk?.075:.048)+(.018*breath+.014*driftB)*quiet+(!desk?.026*focusState.focusDepth*(1-w)*(1-focusState.peek):0);
    sp.rotation.y+=driftB*.044*quiet+(desk?-.065:-.075)*winTorso;
    for(const [side,sign] of [['Left',1],['Right',-1]]){
      const shoulder=bones[side+'Shoulder'];
      shoulder.quaternion.copy(base.get(shoulder));
      shoulder.rotation.z+=sign*(.035+.016*resp.shoulder*quiet+.054*breatheState.inhale*energy-.038*breatheState.exhale*energy+.028*stretch.arch*energy-.010*focusState.breakCalm-ambient.shoulderDrop);
    }
    const patWeight=patActive?envelope(running.time-patStartAt,0,.28,1.55,2.35)*energy:0;
    const nodMotion=action==='nod'?nodCurve(t,dur)*energy:0;
    h.rotation.x+=(desk?.08:.24)*(1-running.head)+.125*nodMotion+.042*deskRhythm.resumeNod-.055*deskRhythm.thinking+ambient.headPitch*energy;
    h.rotation.x-=.075*stretch.arch*energy-.042*breatheState.exhale*energy+.035*breatheState.inhale*energy+.048*patWeight;
    h.rotation.x+=pPitch*.055+speakMotion.nodPitch*energy-(desk?.08:.18)*focusState.peek;
    h.rotation.y+=-.09*(1-running.head)+(desk?-.58:.34)*running.head+driftB*.022*quiet+(desk?-pYaw*.095:pYaw*.085)+speakMotion.yawY*energy+(desk?-.46:.30)*focusState.peek;
    h.rotation.z+=idleSway+(action==='cheer'?.034*w:0)-(action==='wave'?.068*w*energy:0)+.028*deskRhythm.thinking-.045*stretch.twist*energy+speakMotion.tiltZ*energy+(desk?-.025:.035)*focusState.peek+.105*patWeight*Math.cos((running.time-patStartAt)*3.1)+ambient.headTilt*energy;
    if(action==='cheer')h.rotation.x+=.038*envelope(t,.87,1.10,1.16,1.52)*energy;
    if(winHead>.001){
      h.rotation.y+=(desk?-.48:-.42)*winHead;
      h.rotation.x-=.068*winHead;
      h.rotation.z-=.032*winHead;
    }
    if(action==='listen')h.rotation.z+=.082*w;
    if(deskDrink){
      // Look down to the actual placement before either reach, then lift the chin at the rim.
      const eyeLine=at(bones.LeftEye).lerp(at(bones.RightEye),.5);
      const target=drink.homePosition.clone().sub(eyeLine);target.y+=.055;
      const forward=faceForwardLocal.clone().applyQuaternion(h.getWorldQuaternion(headOrientation));
      const yaw=Math.atan2(forward.x,forward.z),pitch=Math.asin(T.MathUtils.clamp(forward.y,-1,1));
      const turn=Math.atan2(target.x,target.z)-yaw;
      const glance=Math.max(phase.lean,.58*phase.book*(1-phase.carry));
      const azimuth=yaw+T.MathUtils.clamp(Math.atan2(Math.sin(turn),Math.cos(turn)),-.42,.42)*glance;
      const elevation=pitch+T.MathUtils.clamp(Math.atan2(target.y,Math.hypot(target.x,target.z))-pitch,-.48,.12)*glance+.08*phase.sip;
      const direction=V(Math.sin(azimuth)*Math.cos(elevation),Math.sin(elevation),Math.cos(azimuth)*Math.cos(elevation));
      const delta=new T.Quaternion().setFromUnitVectors(forward,direction);
      const parent=h.parent.getWorldQuaternion(new T.Quaternion());
      h.quaternion.premultiply(parent.clone().invert().multiply(delta).multiply(parent));
    }else if(drink.active){
      // Eyes and head lead toward the cup on the side table before reaching and before setting it down.
      const cupLook=Math.max(phase.lean,(phase.gaze??0)*.72);
      h.rotation.x+=.22*cupLook-.095*phase.sip;
      h.rotation.y+=-.48*cupLook-.07*phase.sip;
    }
    const eyeState=eyeCtrl.update(now,dt,running.motion);
    const blink=eyeState.blink;
    const restful=Math.max(breatheState.eyes*.72,stretch.arch*.42,action==='listen'?.25*w:0,patWeight*.62,ambient.eyelid)+.37*phase.sip;
    const eyeClosure=Math.min(1,Math.max(blink,restful));
    const gazeFreedom=1-smooth(eyeClosure,.05,.78);
    for(const eye of ['LeftEye','RightEye']){
      // These imported pivots have different local axes from the head. Keep their
      // bind orientation and scan with small iris offsets inside the eye opening.
      const j=bones[eye];if(j)j.quaternion.copy(base.get(j));
    }
    // A book already on the lap stays there through gestures and drinking.
    let resting=0;
    if(bookMove){
      resting=bookMove.rest;
    }else if(!desk){
      if(bookDown||action==='cheer')resting=1;
      else if(drink.active)resting=phase.book;
      else if(action==='stretch')resting=envelope(t,0,.63,dur-.68,dur);
    }
    bookRest=bookMove?resting:damp(bookRest,resting,dt,22);
    const lapHandRest=bookMove?.relax??(bookDown?1:0);
    prop.position.copy(holding);
    prop.position.y+=.006*breath*quiet*(1-bookRest)-.207*bookRest;
    const turnLift=turnTime===null?0:envelope(turnTime,.12,.60,1.46,pageTurn.end);
    const pageSettle=pagePose.settle??0;
    prop.position.z+=.016*turnLift+.0035*pageSettle-.027*bookRest;
    prop.rotation.x=T.MathUtils.lerp(-.71+.014*breath*quiet+.19*turnLift-.024*pageSettle,.32,bookRest);
    prop.rotation.z=.015*driftA*quiet*(1-bookRest)+.014*pageSettle;
    if(bookMove){
      prop.position.z+=.018*bookMove.arc;
      prop.rotation.z+=.042*bookMove.arc;
    }
    prop.updateWorldMatrix(true,false);
    const bookAttention=Math.max(readingBlend*(1-focusState.peek*.92),bookMove?.look??0);
    if(bookAttention>.001){
      prop.localToWorld(eyeTarget.copy(pagePose.gaze).lerp(V(0,.02,.025),bookMove?.look??0));
      if(trackingBook)pageHeadTarget.lerp(eyeTarget,1-Math.exp(-dt*7));
      else pageHeadTarget.copy(eyeTarget);
      const eyeLine=at(bones.LeftEye).lerp(at(bones.RightEye),.5);
      const forward=faceForwardLocal.clone().applyQuaternion(h.getWorldQuaternion(headOrientation));
      const target=pageHeadTarget.clone().sub(eyeLine).normalize();
      const yaw=Math.atan2(forward.x,forward.z);
      const pitch=Math.asin(T.MathUtils.clamp(forward.y,-1,1));
      const turn=Math.atan2(target.x,target.z)-yaw;
      const azimuth=yaw+T.MathUtils.clamp(Math.atan2(Math.sin(turn),Math.cos(turn))*.52,-.21,.21)*bookAttention;
      const elevation=pitch+T.MathUtils.clamp((Math.asin(T.MathUtils.clamp(target.y,-1,1))-pitch)*.48,-.23,.12)*bookAttention;
      const direction=V(Math.sin(azimuth)*Math.cos(elevation),Math.sin(elevation),Math.cos(azimuth)*Math.cos(elevation));
      const delta=new T.Quaternion().setFromUnitVectors(forward,direction);
      const parent=h.parent.getWorldQuaternion(new T.Quaternion());
      h.quaternion.premultiply(parent.clone().invert().multiply(delta).multiply(parent));
    }
    trackingBook=bookAttention>.001;
    // Measure in seat space so switching between opposing camera angles never swings the hair.
    h.getWorldQuaternion(headOrientation);
    group.getWorldQuaternion(seatOrientation);
    const forward=facing.copy(faceForwardLocal).applyQuaternion(headOrientation);
    const right=bookAttention>.001?forward.clone().cross(worldUp).normalize():null;
    const up=right?.clone().cross(forward);
    forward.applyQuaternion(seatOrientation.invert());
    hair.update(forward,dt,running.motion);
    book.update(spread,pagePose.progress);
    drink.worldPose();
    if(desk){
      // Coast to rest on the current phrase; restart the same beat once the hand returns.
      const speed=deskDrink?1-phase.book:deskRhythm.speed*(1+.12*focusState.focusDepth)*(1-focusState.peek*.55);
      const previousSpeed=typingSpeed;
      typingSpeed=damp(typingSpeed,speed,dt,10);
      typingTime+=dt*(previousSpeed+typingSpeed)*.5;
    }
    for(const [side,k] of [['Left',1],['Right',-1]]){
      const limb=limbs[side];
      const cheering=action==='cheer';
      let lift=0;
      if(action==='stretch')lift=(desk?w:envelope(t,.69,1.32,dur-1.39,dur-.70))*energy;
      else if(side==='Right'&&action==='wave')lift=w*energy;
      else if(cheering)lift=envelope(t,.72,1.22,dur-1.05,dur-.32)*energy
        *(desk?1:T.MathUtils.smoothstep(bookRest,.90,.99));
      for(const [,joint] of limb)joint.quaternion.copy(base.get(joint));
      let gestures;
      if(lift>0&&!cheering){
        contacts.gesture(side,k,action,t,group.quaternion,dur);
        gestures=limb.map(([,joint])=>joint.quaternion.clone());
        for(const [,joint] of limb)joint.quaternion.copy(base.get(joint));
      }
      if(desk)contacts.keyboard(side,k,typingTime,quiet);
      else contacts.reading(side,k,prop,lapHandRest,group.quaternion);
      if(!desk&&side==='Right'&&pagePose.hand>0){
        const corner=book.corner(pagePose.gripProgress);
        contacts.turnPage(prop,corner,pagePose.hand,pagePose.pinch,pagePose.withdraw);
      }
      if(gestures){
        limb.forEach(([,joint],i)=>joint.quaternion.slerp(gestures[i],lift));
        if(desk)contacts.clearKeyboard(side,k,lift);
      }
      if(cheering&&lift>0){
        const grip=T.MathUtils.smoothstep(lift,.20,.68);
        contacts.cheer(side,t,group.quaternion,lift,grip,desk);
      }
      if(drink.active)drink.applyHand(side);
      const cupContact=side==='Right'?phase.reach:phase.support;
      const reachingFromBook=!desk&&side==='Right'&&cupContact>0&&cupContact<1;
      if(!desk&&!reachingFromBook&&!cheering)contacts.leaveBook(side,prop,Math.max(lift,cupContact));
      const bookContact=desk?0:(1-lift)*(1-cupContact);
      const typingContact=desk?.85*(1-lift)*(1-cupContact):0;
      contacts.clearBody(side,dt,Math.max(bookContact,cupContact,typingContact),reachingFromBook?cupContact:0,cheering?lift:0);
      if(reachingFromBook)contacts.relaxCupApproach(side,cupContact);
    }
    contacts.resolveBody(desk&&phase.reach<.001&&phase.support<.001);seatContact.update();
    for(const {mesh,index,gaze} of eyeSurfaces){
      mesh.morphTargetInfluences[index]=smooth(eyeClosure,.18,.86);
      if(gaze.scan!==undefined){
        const scan=Math.tanh(3*Math.sin(now*(desk?1.42:.71)))*(1-running.gaze)*quiet;
        const cupEyeLead=drink.active?(phase.gaze??0):0;
        const down=Math.max(1-running.gaze,phase.lean,cupEyeLead*.85,.64*phase.sip)-.28*deskRhythm.thinking;
        // Eyes lead the head when glancing out the window, peeking at the user, reaching for the cup, or re-reading at desk.
        const windowEyeLead=action==='lookOutside'&&live?envelope(t,.03,.20,dur-.55,dur-.18):0;
        const deskRereadX=desk?-.26*deskRhythm.thinking:0;
        const cupEyeX=drink.active?(desk?.28:-.36)*cupEyeLead*(1-phase.sip):0;
        const saccadeScale=1-.22*focusState.focusDepth*(1-focusState.peek);
        const peekEyeX=(desk?-.34:.30)*focusState.eyeLead*(1-focusState.peek*.55);
        const peekEyeY=-.42*focusState.eyeLead;
        let horizontal=scan+eyeState.saccadeX*saccadeScale+(desk?-1:1)*(windowEyeLead*.55+ambient.eyeX)+(desk?-pYaw:pYaw)*.32+peekEyeX+deskRereadX+cupEyeX;
        let vertical=down+eyeState.saccadeY*saccadeScale-windowEyeLead*.38+ambient.eyeY+pPitch*.22+peekEyeY;
        if(right){
          const eye=bones[mesh.name.endsWith('_L')?'LeftEye':'RightEye'];
          const direction=eyeTarget.clone().sub(at(eye)).normalize();
          const pageScan=T.MathUtils.clamp(direction.dot(right)*4,-1.25,1.25);
          const pageDown=T.MathUtils.clamp(-direction.dot(up)*2.7,-.28,1.35);
          horizontal=T.MathUtils.lerp(horizontal,pageScan+eyeState.saccadeX*.5*saccadeScale,bookAttention);
          vertical=T.MathUtils.lerp(vertical,pageDown+eyeState.saccadeY*.4*saccadeScale,bookAttention);
        }
        mesh.morphTargetInfluences[gaze.scan]=T.MathUtils.clamp(horizontal,-1.35,1.35)*gazeFreedom;
        mesh.morphTargetInfluences[gaze.down]=T.MathUtils.clamp(vertical,-.45,1.35)*gazeFreedom;
      }
    }
    expression('QC_mix_blink_l',eyeClosure);expression('QC_mix_blink_r',eyeClosure);
    const gentleSmile=.28*w+.16*breatheState.exhale*energy+.12*winHead+focusState.smile+.12*speakMotion.presence+.46*patWeight+ambient.smile+(action==='cheer'?.22*w:action==='wave'?.18*w:0);
    expression('QC_mix_smile_l',Math.min(1,gentleSmile));expression('QC_mix_smile_r',Math.min(1,gentleSmile*1.06));
    const thought=Math.min(1,Math.max(quiet*(1-running.gaze)*smooth(Math.sin(now*.36+.9),.35,.99),deskRhythm.thinking*.85)+focusState.focusDepth*.35*(1-focusState.peek)*(1-speakMotion.presence));
    const readingSmile=.15*bookAttention*(1-phase.sip)*(1-speakMotion.presence);
    const warmth=readingSmile+(action==='cheer'?.82:action==='wave'?.68:action==='nod'?.48:action==='lookOutside'?.38:.28)*w+.24*breatheState.exhale*energy+focusState.smile+.52*patWeight+ambient.smile*1.2+(speakMotion.browLift+ambient.browLift)*.65;
    expression('QC_serious',thought*(desk?.19:.11));
    expression('QC_brow_down',thought*.16);
    expression('QC_brow_smile',Math.min(1,warmth*.86+.07*(1-thought)+(speakMotion.browLift+ambient.browLift)*.45));
    expression('OD_corner_up',Math.min(1,warmth+.09*(1-thought)));
    expression('OD_smile',Math.min(1,warmth*.38));
    jaw=damp(jaw,voiceOpen,dt,voiceOpen>jaw?30:19);
    lipRound=damp(lipRound,voiceRound,dt,voiceRound>lipRound?24:16);
    expression('OD_aa',jaw*(1-phase.sip));
    expression('OD_ou',Math.max(.22*phase.sip,lipRound*(1-phase.sip)));
    if(!live){running.priority=0;completeAction()}
  }
  return {group,model,bones,bookProp:prop,act,perform,cancelInteraction,whenSettled,update,setSeat,state:running,drink,
    setOutfit(spec){outfitPalette.apply(spec)},
    setAtmosphere(params){
      charAtmo.update(params);
      ambientNight=Number(params?.night)||0;
      if((params?.lightning??0)>0.22)ambientCtrl.notifyThunder(running.time);
    },
    notifyWonder(){ambientCtrl.notifyWonder(running.time)},
    setPointer(nx,ny){pointerX=nx;pointerY=ny;pointerLastAt=running.time},
    setFocusState(next){if(next&&typeof next==='object')Object.assign(focusContext,next)},
    triggerHeadPat(){
      patStartAt=running.time;
      patEndAt=running.time+2.35;
      eyeCtrl.triggerBlink(running.time);
    },
    triggerPageTurn(){
      if(seat!=='sofa'||bookDown||drink.active||turnTime!==null||holdingForSeat)return false;
      turnTime=0;
      return true;
    },
    holdForSeat(value){holdingForSeat=value},
    get turningPage(){return turnTime!==null},
    get bookDown(){return bookDown},
    get lively(){return speakingLive||peeking||running.time<patEndAt||ambientActive},
    seekDrink(seconds){
      drink.reset();hair.reset();contacts.resetClearance();completeAction();
      headSpring.reset(0);windowHeadSpring.reset(0);windowTorsoSpring.reset(0);
      pointerYawSpring.reset(0);pointerPitchSpring.reset(0);eyeCtrl.reset(0);
      speakingCtrl.reset();focusCtrl.reset();ambientCtrl.reset(0);peeking=false;speakingLive=false;ambientActive=false;
      pointerLastAt=-10;
      Object.assign(running,{start:-20,time:0,priority:0,head:0,gaze:0,nextBlink:Infinity,blinkAt:-1});
      jaw=0;lipRound=0;bookRest=0;bookDown=false;typingTime=0;typingSpeed=1;
      finishTurn();spread=0;readingBlend=0;
      update(1/60,0);act('drink',99);
      const steps=Math.floor(seconds*60);
      for(let i=0;i<steps;i++)update(1/60,0);
      if(seconds-steps/60>1e-8)update(seconds-steps/60,0);
      running.nextBlink=running.time+2.7;
    },
    inspect(){return {seat,...drink.inspect(),reading:{time:readingTime,turn:turnTime,spread,bookRest,bookDown,action:running.type,elapsed:running.time-running.start},
      bones:Object.fromEntries(['Head','RightArm','RightForeArm','RightHand','RightHandMiddle1','LeftHand'].map(n=>[n,at(bones[n]).toArray()]))}}
  };
}
