import * as T from 'three';
// Cup-space grasp keys store positive MCP, PIP and DIP flexion in degrees.
import handlePoses from './cup-grasp.json';
import {armClearance} from './arm-clearance.js';
import {stretchCurve} from './motion-spring.js';
const vec=(x,y,z)=>new T.Vector3(x,y,z);
const fingers=['Index','Middle','Ring','Pinky'];
const fistFlexion=[[80,94,49],[82,96,51],[84,97,52],[85,98,53]];
// Each stroke has a start time, finger, and reach toward the back of its key.
const typingPhrases={
  Left:[[.13,0,0],[.57,2,1],[.89,1,0],[1.56,0,1],[1.94,3,0],[2.28,1,1],[2.81,0,0],[3.16,2,0],[3.85,1,0]],
  Right:[[.35,1,0],[.75,0,0],[1.24,2,1],[1.68,0,1],[2.13,3,0],[2.53,1,1],[2.98,0,0],[3.42,2,0],[3.98,1,0]]
};
export function handCupping(asset,bones){
  const surfaces=[];
  asset.updateWorldMatrix(true,true);
  asset.traverse(mesh=>{
    if(!mesh.isSkinnedMesh||!/Hand_Skin/.test(mesh.material.name))return;
    const geometry=mesh.geometry,positions=geometry.attributes.position;
    for(const side of ['Left','Right']){
      const hand=bones[side+'Hand'],wrist=hand.getWorldPosition(new T.Vector3());
      const forward=bones[side+'HandMiddle1'].getWorldPosition(new T.Vector3()).sub(wrist);
      const length=forward.length();forward.normalize();
      const across=bones[side+'HandIndex1'].getWorldPosition(new T.Vector3()).sub(bones[side+'HandPinky1'].getWorldPosition(new T.Vector3())).normalize();
      const inward=forward.clone().cross(across).normalize().multiplyScalar(side==='Left'?1:-1);
      const inverse=mesh.matrixWorld.clone().invert(),offsets=new Float32Array(positions.count*3);
      const vertex=new T.Vector3();
      for(let i=0;i<positions.count;i++){
        let weight=0;
        for(let j=0;j<4;j++){
          if(mesh.skeleton.bones[geometry.attributes.skinIndex.getComponent(i,j)]===hand)weight+=geometry.attributes.skinWeight.getComponent(i,j);
        }
        if(weight<=0)continue;
        mesh.getVertexPosition(i,vertex).applyMatrix4(mesh.matrixWorld);
        const relative=vertex.clone().sub(wrist),along=relative.dot(forward)/length;
        if(along<=0||along>=1)continue;
        const lateral=relative.dot(across),arch=Math.min(1,Math.abs(lateral)/.026);
        // A shallow transverse palm arch follows the closing fingers. Fade at
        // the wrist and knuckles so contact anchors and finger lengths stay fixed.
        const amount=Math.sin(Math.PI*along)**2*weight;
        const displacement=inward.clone().multiplyScalar(.0012*arch*arch*amount)
          .addScaledVector(across,-lateral*.025*amount);
        const origin=vertex.clone().applyMatrix4(inverse);
        vertex.add(displacement).applyMatrix4(inverse).sub(origin);
        offsets.set(vertex.toArray(),i*3);
      }
      const channel=geometry.morphAttributes.position.length;
      geometry.morphAttributes.position.push(new T.BufferAttribute(offsets,3));
      if(geometry.morphAttributes.normal)geometry.morphAttributes.normal.push(new T.BufferAttribute(new Float32Array(offsets.length),3));
      const previous=mesh.morphTargetInfluences.slice(),names={...mesh.morphTargetDictionary};
      mesh.updateMorphTargets();Object.assign(mesh.morphTargetDictionary,names);
      previous.forEach((value,i)=>mesh.morphTargetInfluences[i]=value);
      surfaces.push({mesh,channel,side});
    }
  });
  return phase=>{for(const {mesh,channel,side} of surfaces)mesh.morphTargetInfluences[channel]=side==='Right'?phase.reach*phase.grip:phase.support};
}
export function handContacts(bones, keyRows,asset,roomGeometry){
  const caps=keyRows.map(row=>row.map(p=>new T.Vector3(...p)));
  const pos=n=>bones[n].getWorldPosition(new T.Vector3());
  function turn(name,from,to){
    if(from.lengthSq()<1e-10 || to.lengthSq()<1e-10)return;
    const joint=bones[name],parent=joint.parent.getWorldQuaternion(new T.Quaternion());
    const delta=new T.Quaternion().setFromUnitVectors(from.normalize(),to.normalize());
    joint.quaternion.premultiply(parent.clone().invert().multiply(delta).multiply(parent));
    joint.updateWorldMatrix(false,true);
  }
  function point(name,child,dir){turn(name,pos(child).sub(pos(name)),dir)}
  function reach(a,b,end,target,pole){
    const origin=pos(a),mid=pos(b),tip=pos(end),dir=target.clone().sub(origin);
    const lenA=origin.distanceTo(mid),lenB=mid.distanceTo(tip);
    const d=T.MathUtils.clamp(dir.length(),Math.abs(lenA-lenB)+.00001,lenA+lenB-.00001);
    dir.normalize();
    const along=(lenA*lenA-lenB*lenB+d*d)/(2*d);
    pole.addScaledVector(dir,-dir.dot(pole)).normalize();
    point(a,b,dir.multiplyScalar(along).addScaledVector(pole,Math.sqrt(Math.max(0,lenA*lenA-along*along))));
    point(b,end,target.clone().sub(pos(b)));
  }
  function palm(hand,forward,across){
    const basis=(f,a)=>{
      f.normalize();a.addScaledVector(f,-a.dot(f)).normalize();
      return new T.Matrix4().makeBasis(a,f,a.clone().cross(f));
    };
    const old=basis(pos(hand+'Middle1').sub(pos(hand)),pos(hand+'Index1').sub(pos(hand+'Pinky1')));
    const next=basis(forward,across);
    const q=new T.Quaternion().setFromRotationMatrix(next.multiply(old.invert()));
    const parent=bones[hand].parent.getWorldQuaternion(new T.Quaternion());
    bones[hand].quaternion.premultiply(parent.clone().invert().multiply(q).multiply(parent));
    bones[hand].updateWorldMatrix(false,true);
  }
  // Couple the distal bend to the middle joint so a fingertip target preserves a smooth arc.
  function curledFinger(finger,target,flexion){
    const origin=pos(finger+'1');
    const lengths=[1,2,3].map(i=>pos(finger+i).distanceTo(pos(finger+(i+1))));
    const direction=target.clone().sub(origin);
    const distance=Math.min(direction.length(),lengths.reduce((sum,n)=>sum+n,0)*.995);
    direction.normalize();
    const bend=flexion.clone().addScaledVector(direction,-flexion.dot(direction)).normalize();
    const resultant=angle=>vec(lengths[0]+lengths[1]*Math.cos(angle)+lengths[2]*Math.cos(angle*1.62),
      lengths[1]*Math.sin(angle)+lengths[2]*Math.sin(angle*1.62),0);
    let low=0,high=1.60;
    for(let i=0;i<16;i++){
      const mid=(low+high)/2;
      if(resultant(mid).length()>distance)low=mid;else high=mid;
    }
    const bendAngle=(low+high)/2,arc=resultant(bendAngle);
    const initial=-Math.atan2(arc.y,arc.x);
    for(const [i,angle] of [initial,initial+bendAngle,initial+bendAngle*1.62].entries()){
      point(finger+(i+1),finger+(i+2),direction.clone().multiplyScalar(Math.cos(angle)).addScaledVector(bend,Math.sin(angle)));
    }
  }
  function keyFinger(finger,target){
    const root=pos(finger+'1');
    const [proximal,middleLength,distalLength]=[1,2,3].map(i=>pos(finger+i).distanceTo(pos(finger+(i+1))));
    const offset=target.clone().sub(root);
    const horizontal=vec(offset.x,0,offset.z).normalize();
    const depth=Math.hypot(offset.x,offset.z);
    const drop=-offset.y;
    const clamp=T.MathUtils.clamp;
    // Keep the first segment near the palm axis. Solve the middle and distal
    // joints in the same flexion plane to reach the key with the finger pad.
    function solve(base){
      const x=depth-proximal*Math.cos(base),y=drop-proximal*Math.sin(base);
      const gap=Math.hypot(x,y);
      const b=middleLength,c=distalLength;
      const distance=clamp(gap,Math.abs(b-c)+.0001,b+c-.0001);
      const centre=Math.atan2(y,x);
      const middle=centre-Math.acos(clamp((distance*distance+b*b-c*c)/(2*distance*b),-1,1));
      const distal=centre+Math.acos(clamp((distance*distance+c*c-b*b)/(2*distance*c),-1,1));
      const pip=middle-base,dip=distal-middle;
      const fit=(gap-distance)*2400+Math.max(0,.12-pip)*8
        +Math.max(0,dip-1.10)*5+Math.abs(dip-.80*pip-.20)+.3*Math.abs(base-.13);
      return {fit,angles:[base,middle,distal]};
    }
    let sum=0,weighted=0;
    for(let i=0;i<=12;i++){
      const base=T.MathUtils.degToRad(2*i);
      const weight=Math.exp(-8*solve(base).fit);
      weighted+=weight*base;
      sum+=weight;
    }
    for(const [i,angle] of solve(sum>0?weighted/sum:.13).angles.entries()){
      point(finger+(i+1),finger+(i+2),horizontal.clone().multiplyScalar(Math.cos(angle)).add(vec(0,-Math.sin(angle),0)));
    }
  }
  function keyboard(side,k,time,motion){
    const hand=side+'Hand';
    const centre=caps[2][6];
    const cycle=time%4.7;
    const active=motion&&typingPhrases[side].find(([start])=>cycle>=start&&cycle<start+.26);
    const elapsed=active?cycle-active[0]:0;
    const arc=(start,peak,hold,end)=>T.MathUtils.smoothstep(elapsed,start,peak)*(1-T.MathUtils.smoothstep(elapsed,hold,end));
    const press=active?arc(.043,.112,.143,.225):0;
    const travel=active?arc(0,.085,.170,.26):0;
    const left=side==='Left';
    const wrist=centre.clone().add(vec(-k*.081+k*.0015*travel,.028-.0007*press,(left?.105:.114)+.0015*travel));
    const forward=vec(k*.17,.06,-1),across=vec(k,.09,.17);
    reachGrip(side,wrist,forward.clone().normalize());
    palm(hand,forward,across);

    // Independent fingertip targets keep the striking finger on its key while the hand stays low.
    const columns=left?[4,3,2,2]:[8,9,10,10];
    const rowByFinger=[2,2,2,1];
    const insideEdge=[-.006,0,.007,-.009];
    for(let j=0;j<fingers.length;j++){
      const finger=hand+fingers[j];
      const key=caps[rowByFinger[j]][columns[j]];
      const strike=active&&active[1]===j;
      const neighbour=active&&Math.abs(active[1]-j)===1;
      const target=key.clone();
      target.x+=k*insideEdge[j];
      target.z+=(j===3?.003:.004)-(strike?active[2]*.003*travel:0);
      const stroke=(left?[.010,.010,.0104,.0106]:[.0091,.010,.0096,.0102])[j];
      target.y+=.009-(strike?stroke*press:neighbour?.00055*press:0);
      keyFinger(finger,target);
    }
    const thumb=hand+'Thumb';
    graspFinger(thumb,vec(k*.65,-.07,-.76).normalize(),vec(0,-1,0),[0,8,11]);
  }
  function reading(side,k,book,rest=0,frame=null){
    const hand=side+'Hand',leaf=book.children[k===1?1:0];
    const target=p=>leaf.localToWorld(vec(...p));
    const axis=p=>target(p).sub(target([0,0,0])).normalize();
    const forward=axis([-k*.84,-.05,.55]);
    const across=axis([k*.55,.52,.84]);
    const middle=vec(k*.123,-.024,-.022);
    const relax=T.MathUtils.smoothstep(rest,.14,.58);
    const roll=T.MathUtils.smoothstep(rest,.22,.82);
    if(rest>0){
      middle.lerp(vec(k*.125,-.012,-.022),rest);
      const relaxedForward=k===-1?axis([.24,.34,.91]):axis([-.24,-.20,.95]);
      forward.lerp(relaxedForward,roll).normalize();
      const start=across.clone().addScaledVector(forward,-across.dot(forward)).normalize();
      const end=axis([0,-k,0]).cross(forward).normalize();
      const angle=Math.atan2(forward.dot(start.clone().cross(end)),start.dot(end));
      across.copy(start).applyAxisAngle(forward,angle*roll);
    }
    palm(hand,forward.clone(),across.clone());
    const wrist=target(middle.toArray()).sub(pos(hand+'Middle1').sub(pos(hand)));
    if(rest>0&&frame){
      const upper=pos(side+'Arm'),elbow=pos(side+'ForeArm'),forearmLength=elbow.distanceTo(pos(hand));
      const readingPole=wrist.clone().addScaledVector(forward,-forearmLength).sub(upper);
      const restingPole=vec(k*.78,-.95,.08).applyQuaternion(frame);
      reach(side+'Arm',side+'ForeArm',hand,wrist,readingPole.lerp(restingPole,roll));
    }else reachGrip(side,wrist,forward);
    palm(hand,forward.clone(),across);
    // Support the cover with shallow flexion, leaving the thumb free to hold the page.
    const along=axis([-k*.84,0,.55]),normal=axis([0,1,0]);
    if(rest>0){
      along.lerp(forward,relax).normalize();
      normal.lerp(forward.clone().cross(across).multiplyScalar(k),roll);
      normal.addScaledVector(along,-normal.dot(along)).normalize();
    }
    const curves=[[k===1?5:3,6,10],[8,12,13],[k===1?14:12,18,18],[27,23,21]];
    for(const [j,name] of fingers.entries()){
      const [a,b,c]=curves[j],mix=T.MathUtils.lerp;
      const restingCurl=k===1?[[13,20,14],[12,19,13],[11,18,12],[10,16,11]][j]:[2+j*2,4+j*2,3+j];
      graspFinger(hand+name,along,normal,[mix(a,restingCurl[0],relax),mix(b,restingCurl[1],relax),mix(c,restingCurl[2],relax)]);
    }
    const thumb=hand+'Thumb';
    const thumbTip=target([k*.120,.0185,-.018]);
    const thumbBend=axis([-k*.82,-1,.1]);
    if(rest>0){
      const relaxedThumb=pos(thumb+'1').addScaledVector(forward,.037).addScaledVector(across,.022);
      thumbTip.lerp(relaxedThumb,relax);
      thumbBend.lerp(normal,relax);
    }
    curledFinger(thumb,thumbTip,thumbBend);
  }
  function turnPage(book,corner,weight,pinch,withdraw){
    if(weight<=.001)return;
    const hand='RightHand';
    const fingerNames=[...fingers,'Thumb'];
    const joints=['RightArm','RightForeArm',hand,...fingerNames.flatMap(name=>[1,2,3].map(i=>hand+name+i))].map(name=>bones[name]);
    const baseline=joints.map(joint=>joint.quaternion.clone());
    const orientation=book.getWorldQuaternion(new T.Quaternion());
    const toward=vec(0,0,-1).applyQuaternion(orientation);
    const normal=corner.normal;
    const contact=corner.point;
    const lift=vec(0,1,0).applyQuaternion(orientation);
    const palmForward=vec(.88,.10,.67).applyQuaternion(orientation);
    const palmAcross=lift.clone().addScaledVector(normal,.46).addScaledVector(toward,.55);
    const start=armPose('Right');
    palm(hand,palmForward.clone(),palmAcross.clone());
    const separation=1-pinch;
    const wrist=contact.clone().addScaledVector(lift,.009+.021*separation).addScaledVector(toward,-.002)
      .sub(pos(hand+'Index1').sub(pos(hand))).addScaledVector(palmForward,-.016);
    reachGrip('Right',wrist,palmForward);
    palm(hand,palmForward.clone(),palmAcross);
    const turn=armPose('Right');
    const flex=palmForward.clone().cross(palmAcross).negate().normalize();
    curledFinger(hand+'Index',contact.clone().addScaledVector(normal,.004+.010*separation),flex);
    curledFinger(hand+'Thumb',contact.clone().addScaledVector(normal,-.004-.006*separation).addScaledVector(toward,.003),flex);
    for (const [i,name] of fingers.slice(1).entries()) {
      graspFinger(hand+name,palmForward,flex,[10+3*i,22,18]);
    }
    joints.forEach((joint,i)=>joint.quaternion.slerp(baseline[i],1-weight));
    const arc=Math.sin(Math.PI*weight);
    const target=start.wrist.clone().lerp(turn.wrist,weight)
      .addScaledVector(toward,T.MathUtils.lerp(.012,-.048,withdraw)*arc)
      .addScaledVector(lift,T.MathUtils.lerp(.039,.042,withdraw)*arc);
    reach('RightArm','RightForeArm',hand,target,start.elbow.lerp(turn.elbow,weight).sub(pos('RightArm')));
    const world=start.orientation.slerp(turn.orientation,weight);
    bones[hand].quaternion.copy(bones[hand].parent.getWorldQuaternion(new T.Quaternion()).invert().multiply(world));
  }
  function clearKeyboard(side,k,lift){
    if(lift<=0 || lift>=1)return;
    const hand=side+'Hand',joint=bones[hand];
    const wrist=pos(hand),orientation=joint.getWorldQuaternion(new T.Quaternion());
    // Lift the fingers clear of the keycaps as the wrist turns on its way to or from a gesture.
    wrist.y+=.064*Math.sin(Math.PI*lift)**.65;
    reach(side+'Arm',side+'ForeArm',hand,wrist,vec(-k*.55,-1,.28));
    joint.quaternion.copy(joint.parent.getWorldQuaternion(new T.Quaternion()).invert().multiply(orientation));
  }
  function gesture(side,k,action,t,frame,dur=5.6){
    const hand=side+'Hand', shoulder=pos(side+'Arm');
    const dir=(x,y,z)=>vec(x,y,z).applyQuaternion(frame);
    let target,forward,across,pole,stretchState=null;
    if(action==='wave'){
      const freq=6.6;
      const swing=Math.sin(t*freq),follow=Math.sin(t*freq-.45);
      // Soft arc: slight vertical float at the outer sweep and gentler wrist roll.
      target=dir(-.165+.038*swing,.132+.014*Math.abs(swing)+.008*follow,.092+.010*follow);
      forward=dir(-.08+.28*follow,.97,.08+.04*swing);
      across=dir(1,.06*swing,-.18);
      pole=dir(-1,-.82,-.14);
    }else{
      stretchState=stretchCurve(t,dur);
      const {arch,twist}=stretchState;
      const sway=twist*.024;
      target=dir(k*(.095+.042*arch)+sway,.278+.052*arch+k*twist*.014,.064-.036*arch);
      forward=dir(k*(.16+.12*arch)+sway*.5,.97,.12-.06*arch);
      across=dir(-k*.87,.18+.08*arch,-.40);
      pole=dir(k*(1+.18*arch),.10+.10*arch,-.55);
    }
    reach(side+'Arm',side+'ForeArm',hand,shoulder.add(target),pole);
    palm(hand,forward,across);

    // Anatomical finger cascade with follow-through so wave & stretch hands feel alive.
    const palmFwd=pos(hand+'Middle1').sub(pos(hand)).normalize();
    const palmAcross=pos(hand+'Index1').sub(pos(hand+'Pinky1')).normalize();
    const inward=palmAcross.clone().cross(palmFwd).multiplyScalar(-k).normalize();
    if(action==='wave'){
      const lag=Math.sin(t*6.6-.88);
      const waveAngles=[[6,8,5],[8,10,6],[12,15,9],[17,20,13]];
      for(let j=0;j<fingers.length;j++){
        const [a,b,c]=waveAngles[j];
        const flex=lag*(2.4+j*.55);
        graspFinger(hand+fingers[j],palmFwd,inward,[a+flex*.5,b+flex,c+flex*.8]);
      }
      const thumbDir=palmFwd.clone().addScaledVector(palmAcross,.48).addScaledVector(inward,.14).normalize();
      graspFinger(hand+'Thumb',thumbDir,inward,[6,9,7]);
    }else{
      const open=stretchState?.fingers??0;
      const relaxed=[[16,22,14],[18,24,15],[22,28,17],[26,31,19]];
      const extended=[[3,5,3],[4,6,3],[7,9,5],[10,12,7]];
      for(let j=0;j<fingers.length;j++){
        const angles=relaxed[j].map((r,idx)=>T.MathUtils.lerp(r,extended[j][idx],open));
        graspFinger(hand+fingers[j],palmFwd,inward,angles);
      }
      const thumbDir=palmFwd.clone().addScaledVector(palmAcross,.42+.18*open).addScaledVector(inward,.16*(1-open)).normalize();
      graspFinger(hand+'Thumb',thumbDir,inward,[T.MathUtils.lerp(14,4,open),T.MathUtils.lerp(16,5,open),T.MathUtils.lerp(10,3,open)]);
    }
  }
  function cheer(side,t,frame,lift,grip,desk){
    const hand=side+'Hand';
    const sign=side==='Left'?1:-1;
    const dir=(x,y,z)=>vec(x,y,z).applyQuaternion(frame);
    const smooth=T.MathUtils.smoothstep;
    const preparation=smooth(t,.37,.63)*(1-smooth(t,.69,.95));
    const beat=smooth(t,.69,1.03)*(1-smooth(t,1.17,1.65));
    const start=armPose(side);
    const shoulder=pos(side+'Arm');
    const arc=Math.sin(Math.PI*lift);
    // Move sideways off the cover before turning the wrist, or up off the keys.
    const coverClearance=desk?0:.065*Math.sin(Math.PI*Math.sqrt(lift));
    const target=dir(sign*(.048+.013*beat),-.054+.038*beat-.018*preparation,.165);
    const wrist=start.wrist.clone().lerp(shoulder.clone().add(target),lift)
      .add(dir(sign*(.071*arc+coverClearance),(desk?.084:.030)*arc,.026*arc));
    const pole=start.elbow.sub(shoulder).normalize().lerp(dir(sign*.58,-1,.08).normalize(),lift);
    reach(side+'Arm',side+'ForeArm',hand,wrist,pole);

    const forearm=pos(hand).sub(pos(side+'ForeArm')).normalize();
    const forward=forearm.clone().lerp(dir(-sign*.27,.96,.11).normalize(),.18).normalize();
    const palmNormal=pos('Spine2').sub(pos(hand)).normalize().addScaledVector(dir(0,0,-1),.36);
    const across=forward.clone().cross(palmNormal).multiplyScalar(-sign).normalize();
    palm(hand,forward.clone(),across);
    const joint=bones[hand];
    const upright=joint.getWorldQuaternion(new T.Quaternion());
    // Roll after the hand clears its support. Blend its pointing direction separately.
    const roll=smooth(lift,.13,.73);
    const handOrientation=start.orientation.clone().slerp(upright,roll);
    const handAxis=start.direction.clone().applyQuaternion(start.orientation.invert())
      .applyQuaternion(handOrientation);
    const handDirection=start.direction.lerp(forward,lift).normalize();
    handOrientation.premultiply(new T.Quaternion().setFromUnitVectors(handAxis,handDirection));
    joint.quaternion.copy(joint.parent.getWorldQuaternion(new T.Quaternion()).invert()
      .multiply(handOrientation));
    joint.updateWorldMatrix(false,true);

    const towardKnuckles=pos(hand+'Middle1').sub(pos(hand)).normalize();
    const towardIndex=pos(hand+'Index1').sub(pos(hand+'Pinky1')).normalize();
    // The mirrored hand has the opposite cross-product direction.
    const inward=towardIndex.clone().cross(towardKnuckles).multiplyScalar(-sign).normalize();
    function closeFinger(name,close,weight=grip){
      const chain=[1,2,3].map(i=>bones[hand+name+i]);
      const open=chain.map(bone=>bone.quaternion.clone());
      close(hand+name);
      chain.forEach((bone,i)=>bone.quaternion.slerp(open[i],1-weight));
      chain[0].updateWorldMatrix(false,true);
    }
    fingers.forEach((name,i)=>closeFinger(name,finger=>graspFinger(finger,towardKnuckles,inward,fistFlexion[i])));
    const thumbRest=pos(hand+'Index2').lerp(pos(hand+'Middle2'),.50)
      .addScaledVector(inward,.018).addScaledVector(towardKnuckles,.007);
    const thumbGrip=smooth(grip,.08,1);
    closeFinger('Thumb',thumb=>curledFinger(thumb,thumbRest,towardIndex),thumbGrip);
  }
  function armPose(side){
    const hand=side+'Hand';
    const wrist=pos(hand);
    return {wrist,elbow:pos(side+'ForeArm'),direction:pos(hand+'Middle1').sub(wrist).normalize(),
      orientation:bones[hand].getWorldQuaternion(new T.Quaternion())};
  }
  function transitionToCup(side,start,end,weight,cup,fromBook){
    // Interpolate in world space: rotating a long finger chain between local poses
    // alone sweeps the fingertips down through the keyboard on the way to the cup.
    const wrist=start.wrist.lerp(end.wrist,weight);
    const arc=Math.sin(Math.PI*weight);
    if(fromBook&&side==='Right'){
      // Leave the book at its outer edge, then move directly toward the handle.
      const clearance=Math.sin(Math.PI*weight**.55);
      const outward=vec(1,0,0).applyQuaternion(cup.getWorldQuaternion(new T.Quaternion()));
      wrist.addScaledVector(outward,.104*clearance);
      const lift=T.MathUtils.smoothstep(weight,.009,.052);
      const height=T.MathUtils.lerp(-.023,.038,lift)*(1-T.MathUtils.smoothstep(weight,.38,.78));
      wrist.y+=.043*arc+height*clearance;
    }else{
      // Clear the keyboard or enter below the cup as the support palm turns up.
      wrist.y+=side==='Left'?.072*arc*(1-weight)**2-.045*arc*T.MathUtils.smoothstep(weight,.35,.9):.105*arc;
      if(side==='Right')wrist.addScaledVector(vec(1,0,0).applyQuaternion(cup.getWorldQuaternion(new T.Quaternion())),.18*arc);
    }
    const elbow=start.elbow.lerp(end.elbow,weight).sub(pos(side+'Arm'));
    reach(side+'Arm',side+'ForeArm',side+'Hand',wrist,elbow);
    const joint=bones[side+'Hand'];
    const forwardLocal=start.direction.clone().applyQuaternion(start.orientation.clone().invert());
    const orientation=start.orientation.slerp(end.orientation,weight);
    // Keep the fingers pointing along the approach as the palm rolls face up.
    // A pure wrist slerp takes a shorter rotational path with the fingers pointing skyward.
    const forward=start.direction.lerp(end.direction,weight).normalize();
    const wristForward=side==='Left'?forward.lerp(pos(side+'Hand').sub(pos(side+'ForeArm')).normalize(),.45).normalize():forward;
    orientation.premultiply(new T.Quaternion().setFromUnitVectors(forwardLocal.applyQuaternion(orientation),wristForward));
    joint.quaternion.copy(joint.parent.getWorldQuaternion(new T.Quaternion()).invert().multiply(orientation));
  }
  function leaveBook(side,book,weight){
    if(weight<=0||weight>=1)return;
    const hand=side+'Hand',joint=bones[hand];
    const sign=side==='Left'?1:-1;
    // Separate from the cover before turning the fingers toward the next contact.
    const amount=Math.sin(Math.PI*weight**.55);
    const offset=vec(sign*.087,-.032,0).applyQuaternion(book.getWorldQuaternion(new T.Quaternion()));
    const wrist=pos(hand),orientation=joint.getWorldQuaternion(new T.Quaternion());
    const pole=pos(side+'ForeArm').sub(pos(side+'Arm'));
    reach(side+'Arm',side+'ForeArm',hand,wrist.addScaledVector(offset,amount),pole);
    joint.quaternion.copy(joint.parent.getWorldQuaternion(new T.Quaternion()).invert().multiply(orientation));
  }
  function graspFinger(name,forward,inward,angles,weight=1){
    // MCP, PIP and DIP flex in one palm-facing plane. Positive values close the hand.
    let angle=0;
    for(const [i,degrees] of angles.entries()){
      angle+=T.MathUtils.degToRad(degrees)*weight;
      point(name+(i+1),name+(i+2),forward.clone().multiplyScalar(Math.cos(angle)).addScaledVector(inward,Math.sin(angle)));
    }
  }
  function reachGrip(side,wrist,forward){
    const forearmLength=pos(side+'ForeArm').distanceTo(pos(side+'Hand'));
    const elbow=wrist.clone().addScaledVector(forward,-forearmLength).sub(pos(side+'Arm'));
    reach(side+'Arm',side+'ForeArm',side+'Hand',wrist,elbow);
  }
  function cupHandle(side,cup,grip,carry=1,desk=false){
    const hand=side+'Hand',at=p=>cup.localToWorld(vec(...p));
    const axis=p=>vec(...p).applyQuaternion(cup.getWorldQuaternion(new T.Quaternion()));
    const degrees=T.MathUtils.lerp(desk?0:-60,50,carry);
    const upper=Math.max(1,handlePoses.findIndex(pose=>pose.roll>=degrees));
    const low=handlePoses[upper-1],high=handlePoses[upper];
    const blend=T.MathUtils.clamp((degrees-low.roll)/(high.roll-low.roll),0,1);
    const roll=T.MathUtils.degToRad(degrees);
    const f=vec(0,Math.sin(roll),-Math.cos(roll)),a=vec(0,Math.cos(roll),Math.sin(roll));
    const forward=axis(f.toArray()),across=axis(a.toArray());
    palm(hand,forward.clone(),across.clone());
    // Fingers go through the handle aperture; the thumb opposes them on its outside.
    const entry=desk?0:.022*(1-grip);
    const knuckle=at([.087,T.MathUtils.lerp(low.y,high.y,blend),.006-entry]);
    const wrist=knuckle.clone().sub(pos(hand+'Middle1').sub(pos(hand)));
    reachGrip(side,wrist,forward);
    palm(hand,forward,across);
    for(let j=0;j<4;j++){
      const direction=axis(f.toArray()),inward=axis([-1,0,0]);
      graspFinger(hand+fingers[j],direction,inward,low.angles[j].map((angle,i)=>T.MathUtils.lerp(angle,high.angles[j][i],blend)),grip);
    }
    const thumb=hand+'Thumb';
    const thumbHeight=T.MathUtils.lerp(.068,.046,(degrees+60)/110)-.002*Math.sin(Math.PI*carry);
    curledFinger(thumb,at([.072,thumbHeight,.0085-entry]),axis([0,-1,-.5*T.MathUtils.smoothstep(carry,0,.25)]));
    return pos(hand+'Middle1').distanceTo(knuckle);
  }
  function cupSupport(side,cup){
    const turn=new T.Quaternion().setFromAxisAngle(vec(0,1,0),T.MathUtils.degToRad(-25));
    const hand=side+'Hand',at=p=>cup.localToWorld(vec(...p).applyQuaternion(turn));
    const axis=p=>vec(...p).applyQuaternion(turn).applyQuaternion(cup.getWorldQuaternion(new T.Quaternion()));
    // Enter from the side opposite the handle, palm up, with the forearm below the foot.
    const forward=axis([.85,0,-.45]),across=axis([-.45,0,-.85]);
    palm(hand,forward.clone(),across.clone());
    const knuckle=at([-.025,-.0156,.008]);
    const wrist=knuckle.clone().sub(pos(hand+'Middle1').sub(pos(hand)));
    reachGrip(side,wrist,forward);
    palm(hand,forward,across);
    // Keep a shallow, palm-facing arc under the base with the little finger closing further.
    const along=axis([.85,0,-.45]).normalize(),up=axis([0,1,0]);
    for(const [j,finger] of fingers.entries()){
      graspFinger(hand+finger,along,up,[[8,8,5],[8,8,5],[11,10,6],[15,13,7]][j]);
    }
    curledFinger(hand+'Thumb',at([-.0425,.013,-.014]),axis([.2,.9,.22]));
    return pos(hand+'Middle1').distanceTo(knuckle);
  }
  function supportApproach(side,weight){
    const hand=side+'Hand',wrist=pos(hand);
    const forward=pos(hand+'Middle1').sub(wrist).normalize();
    const across=pos(hand+'Index1').sub(pos(hand+'Pinky1')).normalize();
    const inward=forward.clone().cross(across).normalize();
    const blend=T.MathUtils.smoothstep(weight,0,.35);
    for(const [j,finger] of fingers.entries()){
      const joints=[1,2,3].map(i=>bones[hand+finger+i]);
      const baseline=joints.map(joint=>joint.quaternion.clone());
      graspFinger(hand+finger,forward,inward,[[8,8,5],[8,8,5],[11,10,6],[15,13,7]][j]);
      joints.forEach((joint,i)=>joint.quaternion.slerp(baseline[i],1-blend));
    }
  }
  function relaxCupApproach(side,progress){
    const weight=T.MathUtils.smoothstep(progress,.025,.24)*(1-T.MathUtils.smoothstep(progress,.67,.95));
    if(weight<=0)return;
    const hand=side+'Hand';
    const forward=pos(hand+'Middle1').sub(pos(hand)).normalize();
    const across=pos(hand+'Index1').sub(pos(hand+'Pinky1')).normalize();
    const inward=across.cross(forward).normalize();
    const flexion=[[8,14,8],[10,17,10],[12,20,12],[15,23,15]];
    for(const [i,finger] of fingers.entries()){
      const name=hand+finger;
      const joints=[1,2,3].map(j=>bones[name+j]);
      const contactPose=joints.map(joint=>joint.quaternion.clone());
      graspFinger(name,forward,inward,flexion[i]);
      joints.forEach((joint,j)=>joint.quaternion.slerp(contactPose[j],1-weight));
    }
  }
  const clearance=armClearance(asset,bones,reach,roomGeometry);
  return {keyboard,reading,turnPage,clearKeyboard,gesture,cheer,cupHandle,cupSupport,armPose,transitionToCup,supportApproach,leaveBook,relaxCupApproach,
    clearBody:clearance.clearArm,resolveBody:clearance.resolveContacts,resetClearance:clearance.reset};
}
