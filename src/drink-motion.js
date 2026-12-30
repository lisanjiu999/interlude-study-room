import * as T from 'three';

const v=(x=0,y=0,z=0)=>new T.Vector3(x,y,z);
const q=()=>new T.Quaternion();
const clamp=T.MathUtils.clamp;
// Minimum-jerk interpolation gives zero velocity and acceleration at each contact.
export function easeContact(t){t=clamp(t,0,1);return clamp(t*t*t*(10+t*(-15+6*t)),0,1)}
const ramp=(t,a,b)=>easeContact((t-a)/(b-a));
// Measured upper-rim vertex leaves space for the handle-side arm beside the chest.
const cupRim=v(-.02095153,.08621260,.03347592);
export const drinkDuration=11.8;
export function drinkPhase(t,seat='sofa'){
  const desk=seat==='computer';
  return {
    book:ramp(t,0,.95)*(1-ramp(t,10.7,11.8)),
    reach:ramp(t,1.05,2.85)*(1-ramp(t,9.7,10.7)),
    grip:ramp(t,2.7,3.25)*(1-ramp(t,9.25,9.7)),
    carry:ramp(t,3.25,4.55)*(1-ramp(t,7.55,9.25)),
    sip:desk?ramp(t,5.12,5.72)*(1-ramp(t,6.37,6.98)):ramp(t,4.55,5.35)*(1-ramp(t,6.65,7.55)),
    lean:ramp(t,.75,2.8)*(1-ramp(t,3.35,4.7))+ramp(t,7.45,9.1)*(1-ramp(t,9.5,10.7)),
    // Eyes glance toward the cup before the reach starts, and check the coaster before setting it down.
    gaze:ramp(t,.52,1.15)*(1-ramp(t,3.55,4.65))+ramp(t,7.15,8.05)*(1-ramp(t,9.45,10.55)),
    support:desk?ramp(t,3.88,4.94)*(1-ramp(t,7.38,8.25)):ramp(t,3.4,4.45)*(1-ramp(t,7.35,8.1)),
    label:t<1.05?(desk?'停下打字':'放下书本'):t<2.85?'伸手':t<3.25?'握住杯把':t<(desk?5.12:4.55)?'拿起':t<(desk?6.98:6.65)?'喝水':t<7.55?'放下杯口':t<9.25?'放回桌面':t<10.7?'松开杯把':'继续学习'
  };
}

export function buildDrinkMotion({bones,group,contacts,placements,mouthLocal,faceForwardLocal}){
  let cup=null,seat='sofa',time=0,active=false,recovery=null,done=null,completion=null;
  const home={position:v(),quaternion:q()};
  const deskPath=new T.CubicBezierCurve3();
  let phase=drinkPhase(-1),lip=v(),gripError=0,supportError=0;
  const limbs=Object.fromEntries(['Left','Right'].map(side=>[side,Object.entries(bones)
    .filter(([name])=>name.startsWith(side)&&/Arm|Hand/.test(name)).map(([,bone])=>bone)]));
  const restRotations=Object.fromEntries(Object.entries(limbs).map(([side,joints])=>[side,joints.map(q)]));
  function configure(value){
    seat=value;const data=placements[seat];
    home.position.fromArray(data.position);home.quaternion.setFromAxisAngle(v(0,1,0),data.rotation);
    if(cup){cup.position.copy(home.position);cup.quaternion.copy(home.quaternion);cup.updateMatrixWorld(true)}
  }
  function attach(object){cup=object;configure(seat)}
  function reset(){
    active=false;recovery=null;time=0;phase=drinkPhase(-1);configure(seat);
    const resolve=done;done=null;completion=null;resolve?.();
  }
  function start(){
    if(!cup)throw new Error('Cup is not ready');
    reset();active=true;time=0;
    completion=new Promise(resolve=>{done=resolve});
    return completion;
  }
  const whenDone=()=>completion;
  function cancel(immediate=false){
    if(!active)return Promise.resolve();
    if(immediate){reset();return Promise.resolve()}
    if(!recovery)recovery={time:0,position:cup.position.clone(),quaternion:cup.quaternion.clone(),phase:{...phase},
      held:cup.position.distanceToSquared(home.position)>1e-10||cup.quaternion.angleTo(home.quaternion)>1e-4};
    return completion;
  }
  function advance(dt){
    if(!active)return phase=drinkPhase(-1);
    if(recovery){
      recovery.time+=dt;const r=recovery.time;
      if(!recovery.held){
        const fade=1-ramp(r,0,1.25);
        phase={...recovery.phase,book:recovery.phase.book*fade,reach:recovery.phase.reach*fade,grip:recovery.phase.grip*fade,lean:recovery.phase.lean*fade,support:0,sip:0,label:'回到学习'};
        if(r>=1.4)reset();return phase;
      }
      phase={...recovery.phase,book:recovery.phase.book*(1-ramp(r,1.9,2.9)),
        carry:recovery.phase.carry*(1-ramp(r,0,1.75)),
        reach:recovery.phase.reach*(1-ramp(r,1.8,2.45)),
        grip:recovery.phase.grip*(1-ramp(r,1.75,2)),sip:recovery.phase.sip*(1-ramp(r,0,.6)),
        lean:T.MathUtils.lerp(recovery.phase.lean,1,ramp(r,.25,1.4))*(1-ramp(r,1.8,2.7)),
        support:recovery.phase.support*(1-ramp(r,.26,1.05)),label:'放稳杯子'};
      if(r>=2.9)reset();return phase;
    }
    time+=dt;phase=drinkPhase(time,seat);
    if(time>=drinkDuration)reset();return phase;
  }
  function worldPose(){
    if(!cup)return;
    if(!active){configure(seat);return}
    const frame=group.getWorldQuaternion(q()),forward=faceForwardLocal.clone().applyQuaternion(bones.Head.getWorldQuaternion(q()));
    forward.y=0;forward.normalize();
    const right=v(-1,0,0).applyQuaternion(frame);
    lip=bones.Head.localToWorld(mouthLocal.clone());
    // The near rim is the constraint: cup centre follows it throughout the sip tilt.
    const carryQ=q().setFromAxisAngle(v(0,1,0),Math.atan2(-forward.x,-forward.z));
    const sipQ=carryQ.clone().multiply(q().setFromAxisAngle(v(1,0,0),.43*phase.sip));
    const sipP=lip.clone().addScaledVector(forward,.0015).sub(cupRim.clone().applyQuaternion(sipQ));
    const carryP=lip.clone().addScaledVector(forward,.155).addScaledVector(right,.042).add(v(0,-.17,0));
    const rest=home.position.clone();
    if(recovery){
      const t=ramp(recovery.time,0,1.75);
      cup.position.copy(recovery.position).lerp(rest,t);
      if(recovery.held)cup.position.y+=.065*Math.sin(Math.PI*t);
      // Level the cup during the first half of the descent, before it reaches the table.
      cup.quaternion.copy(recovery.quaternion).slerp(home.quaternion,ramp(recovery.time,0,1.25));
    }else if(seat==='computer'){
      // Leave the table vertically, then approach the lip from in front of the face.
      // The same path reverses after the vessel has rolled back upright at the lip.
      const travel=ramp(time,3.25,5.12)*(1-ramp(time,6.98,9.25));
      deskPath.v0.copy(rest);
      deskPath.v1.copy(rest);deskPath.v1.y+=.115;
      deskPath.v2.copy(sipP).addScaledVector(forward,.085);deskPath.v2.y-=.042;
      deskPath.v3.copy(sipP);
      deskPath.getPoint(travel,cup.position);
      cup.quaternion.copy(home.quaternion).slerp(sipQ,travel);
    }else{
      cup.position.copy(rest).lerp(carryP,phase.carry);
      // A small clearance arc clears the table edge before bringing the cup inward.
      cup.position.y+=.055*Math.sin(Math.PI*phase.carry);
      cup.position.lerp(sipP,phase.sip);
      cup.quaternion.copy(home.quaternion).slerp(carryQ,phase.carry).slerp(sipQ,phase.sip);
    }
    cup.updateMatrixWorld(true);
  }
  function applyHand(side){
    if(!active||!cup)return;
    const weight=side==='Right'?phase.reach:phase.support;
    if(weight<=0)return;
    const joints=limbs[side],baseline=restRotations[side];
    const desk=seat==='computer',startPose=weight<1?contacts.armPose(side):null;
    if(weight<1)joints.forEach((j,i)=>baseline[i].copy(j.quaternion));
    const error=side==='Right'?contacts.cupHandle(side,cup,phase.grip,phase.carry,desk):contacts.cupSupport(side,cup);
    const cupPose=startPose?contacts.armPose(side):null;
    if(weight<1)joints.forEach((joint,i)=>joint.quaternion.slerp(baseline[i],1-weight));
    if(startPose)contacts.transitionToCup(side,startPose,cupPose,weight,cup,!desk);
    if(side==='Left'&&weight<1)contacts.supportApproach(side,weight);
    if(side==='Right')gripError=error;else supportError=error;
  }
  return {attach,configure,reset,start,cancel,whenDone,advance,worldPose,
    get active(){return active},get returning(){return !!recovery},get ready(){return !!cup},get phase(){return phase},
    get cup(){return cup},get homePosition(){return home.position},
    inspect(){return {active,returning:!!recovery,time,phase:{...phase},lip:lip.toArray(),position:cup?.position.toArray(),quaternion:cup?.quaternion.toArray(),home:home.position.toArray(),rim:cup?.localToWorld(cupRim.clone()).toArray(),gripError,supportError}},
    seek(t){if(!active)start();time=t;recovery=null;phase=drinkPhase(time,seat)},
    applyHand
  };
}
