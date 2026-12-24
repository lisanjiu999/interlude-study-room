import * as T from 'three';
import {roomContact} from './room-contact.js';

export function armClearance(asset,bones,reach,roomGeometry){
  const room=roomGeometry?roomContact(roomGeometry):()=>0;
  const at=name=>bones[name].getWorldPosition(new T.Vector3());
  const chest=bones.Spine1;
  const right=at('LeftArm').sub(at('RightArm')).normalize();
  const up=at('Neck').sub(at('Hips')).normalize();
  right.addScaledVector(up,-right.dot(up)).normalize();
  const forward=right.clone().cross(up).normalize();
  const origin=at('Spine1'),inverse=chest.getWorldQuaternion(new T.Quaternion()).invert();
  const localAxes=[right,up,forward].map(axis=>axis.clone().applyQuaternion(inverse));
  const wristFrames=Object.fromEntries(['Left','Right'].map(side=>[side,
    bones[side+'ForeArm'].getWorldQuaternion(new T.Quaternion()).invert().multiply(bones[side+'Hand'].getWorldQuaternion(new T.Quaternion()))]));
  const previousElbows={};
  const samples=[];
  asset.traverse(mesh=>{
    if(!mesh.isSkinnedMesh||!/Tripo_torso/.test(mesh.material.name))return;
    const attributes=mesh.geometry.attributes,point=new T.Vector3();
    for(let i=0;i<attributes.position.count;i++){
      let weight=0,joint=null;
      for(let j=0;j<4;j++){
        const value=attributes.skinWeight.getComponent(i,j);
        if(value>weight){weight=value;joint=mesh.skeleton.bones[attributes.skinIndex.getComponent(i,j)]}
      }
      if(/Arm|Shoulder/.test(joint?.name??''))continue;
      mesh.getVertexPosition(i,point).applyMatrix4(mesh.matrixWorld).sub(origin);
      samples.push(new T.Vector3(point.dot(right),point.dot(up),point.dot(forward)));
    }
  });
  // Supporting planes enclose the actual bodice, including its non-elliptical bust.
  const directions=[new T.Vector3(0,1,0),new T.Vector3(0,-1,0)];
  for(const elevation of [-.9,-.45,0,.45,.9])for(let i=0;i<8;i++){
    const angle=i*Math.PI/4;
    directions.push(new T.Vector3(Math.cos(angle)*Math.cos(elevation),Math.sin(elevation),Math.sin(angle)*Math.cos(elevation)));
  }
  const planes=directions.map(normal=>({normal,limit:Math.max(...samples.map(point=>point.dot(normal)))+.016}));
  function frame(){
    const orientation=chest.getWorldQuaternion(new T.Quaternion());
    const origin=at('Spine1'),axes=localAxes.map(axis=>axis.clone().applyQuaternion(orientation));
    const worldPlanes=planes.map(plane=>{
      const normal=axes[0].clone().multiplyScalar(plane.normal.x).addScaledVector(axes[1],plane.normal.y).addScaledVector(axes[2],plane.normal.z);
      return {normal,limit:plane.limit+origin.dot(normal),localNormal:plane.normal};
    });
    return {origin,axes,planes:worldPlanes};
  }
  function contact(point,body){
    let distance=-Infinity,normal=null;
    for(const plane of body.planes){
      const gap=point.dot(plane.normal)-plane.limit;
      if(gap>distance){distance=gap;normal=plane.localNormal}
    }
    return {distance,normal};
  }
  function distance(point,body){
    let gap=-Infinity;
    for(const plane of body.planes)gap=Math.max(gap,point.dot(plane.normal)-plane.limit);
    return gap;
  }
  const surfaces=[];
  asset.traverse(mesh=>{
    if(!mesh.isSkinnedMesh||!/Tripo_sleeves|CuffHand|Arm_Skin|Hand_Skin/.test(mesh.material.name))return;
    surfaces.push({mesh,positions:new Float32Array(mesh.geometry.attributes.position.array)});
  });
  function resolveContacts(typing=false){
    asset.updateWorldMatrix(true,false);
    asset.updateMatrixWorld(true);
    const body=frame(),shoulders=[at('LeftArm'),at('RightArm')];
    for(const {mesh,positions} of surfaces){
      const attributes=mesh.geometry.attributes;
      const handSkin=typing&&/Hand_Skin/.test(mesh.material.name);
      attributes.position.array.set(positions);
      const prefix=mesh.matrixWorld.clone().multiply(mesh.bindMatrixInverse);
      const maps=mesh.skeleton.bones.map((bone,i)=>new T.Matrix3().setFromMatrix4(prefix.clone().multiply(bone.matrixWorld).multiply(mesh.skeleton.boneInverses[i]).multiply(mesh.bindMatrix)));
      const point=new T.Vector3(),blend=new T.Matrix3();
      for(let i=0;i<attributes.position.count;i++){
        mesh.getVertexPosition(i,point).applyMatrix4(mesh.matrixWorld);
        const hit=contact(point,body);
        const margin=/Tripo_sleeves/.test(mesh.material.name)?.005:.003;
        const bodyDepth=Math.min(...shoulders.map(shoulder=>shoulder.distanceTo(point)))<.040?0:Math.max(0,margin-hit.distance);
        const displacement=body.axes[0].clone().multiplyScalar(hit.normal.x)
          .addScaledVector(body.axes[1],hit.normal.y).addScaledVector(body.axes[2],hit.normal.z)
          .multiplyScalar(bodyDepth);
        const projected=point.clone().add(displacement);
        const overKeys=handSkin&&projected.x>-.362&&projected.x<-.038&&projected.z<-5.035&&projected.z>-5.162;
        displacement.y+=room(projected,overKeys?.00045:undefined);
        if(displacement.lengthSq()<1e-12)continue;
        blend.elements.fill(0);
        for(let j=0;j<4;j++){
          const weight=attributes.skinWeight.getComponent(i,j),map=maps[attributes.skinIndex.getComponent(i,j)];
          for(let k=0;k<9;k++)blend.elements[k]+=map.elements[k]*weight;
        }
        displacement.applyMatrix3(blend.invert());
        attributes.position.setXYZ(i,positions[i*3]+displacement.x,positions[i*3+1]+displacement.y,positions[i*3+2]+displacement.z);
      }
      attributes.position.needsUpdate=true;
    }
  }
  function clearArm(side,dt,contactWeight=0,reachProgress=0,wristFollow=0){
    const shoulder=at(side+'Arm'),elbow=at(side+'ForeArm'),wrist=at(side+'Hand');
    const upper=shoulder.distanceTo(elbow),lower=elbow.distanceTo(wrist);
    const body=frame(),outward=body.axes[0].clone().multiplyScalar(side==='Left'?1:-1);
    const axis=wrist.clone().sub(shoulder);
    const span=axis.length();if(span<.0001)return;
    axis.divideScalar(span);
    const along=(upper*upper-lower*lower+span*span)/(2*span);
    const radius=Math.sqrt(Math.max(0,upper*upper-along*along));
    if(radius<.001)return;
    const preferred=outward.clone().multiplyScalar(.9).addScaledVector(body.axes[1],-1).addScaledVector(body.axes[2],.10);
    const pole=preferred.addScaledVector(axis,-preferred.dot(axis)).normalize();
    const tangent=axis.clone().cross(pole).normalize();
    const centre=shoulder.clone().addScaledVector(axis,along);
    const hand=bones[side+'Hand'],orientation=hand.getWorldQuaternion(new T.Quaternion());
    const fingers=at(side+'HandMiddle1').sub(wrist).normalize();
    const freeHand=T.MathUtils.smoothstep(reachProgress,0,.037)*(1-T.MathUtils.smoothstep(reachProgress,.81,1));
    const candidate=angle=>centre.clone().addScaledVector(pole,radius*Math.cos(angle)).addScaledVector(tangent,radius*Math.sin(angle));
    const score=angle=>{
      const bend=candidate(angle);
      let collision=0;
      for(const t of [.25,.40,.55,.70,.85,1]){
        const clearance=distance(shoulder.clone().lerp(bend,t),body)-(t<.4?.048:.066);
        collision+=Math.min(clearance,0)**2;
      }
      for(const t of [.15,.30,.45,.60,.75]){
        const clearance=distance(bend.clone().lerp(wrist,t),body)-.033;
        collision+=Math.min(clearance,0)**2;
      }
      for(const t of [.85,.95,1.05]){
        const clearance=distance(bend.clone().lerp(wrist,t),body)-.052;
        collision+=Math.min(clearance,0)**2;
      }
      const forearm=wrist.clone().sub(bend).normalize();
      const inward=Math.min(0,bend.clone().sub(shoulder).dot(outward)+.008);
      const elevation=bend.clone().sub(shoulder).dot(body.axes[1]);
      const wristHeight=wrist.clone().sub(shoulder).dot(body.axes[1]);
      const raised=Math.max(0,elevation-Math.max(-.10,wristHeight-.13));
      const wristAngle=Math.acos(T.MathUtils.clamp(forearm.dot(fingers),-1,1));
      const wristExcess=Math.max(0,wristAngle-T.MathUtils.degToRad(28));
      // A contact may move the elbow, but must not fold the wrist to clear the torso.
      return collision*10+inward*inward*10+raised*raised*T.MathUtils.lerp(100,1,contactWeight)
        +(1-forearm.dot(fingers))*(.0003+.08*contactWeight)
        +wristExcess*wristExcess*25*contactWeight*(1-.83*freeHand)+(1-Math.cos(angle))*.005;
    };
    const step=Math.PI/24;
    let best=0,value=Infinity;
    for(let i=-24;i<24;i++){
      const angle=i*step,next=score(angle);
      if(next<value){best=angle;value=next}
    }
    let low=best-step,high=best+step;
    for(let i=0;i<12;i++){
      const left=low+(high-low)/3,right=high-(high-low)/3;
      if(score(left)<score(right))high=right;else low=left;
    }
    let direction=candidate((low+high)/2).sub(centre).normalize();
    if(previousElbows[side]){
      const previous=previousElbows[side].clone().sub(centre);
      previous.addScaledVector(axis,-previous.dot(axis)).normalize();
      if(previous.lengthSq()>.5){
        // Blend around the elbow circle so opposite poles never flatten the bend.
        const angle=Math.atan2(axis.dot(previous.clone().cross(direction)),previous.dot(direction));
        direction=previous.applyAxisAngle(axis,angle*(1-Math.exp(-14*dt)));
      }
    }
    const target=centre.clone().addScaledVector(direction,radius);
    previousElbows[side]=target.clone();
    reach(side+'Arm',side+'ForeArm',side+'Hand',wrist,target.sub(shoulder));
    const forearmAxis=at(side+'Hand').sub(at(side+'ForeArm')).normalize();
    const alignment=Math.max(.79*freeHand,wristFollow*.91);
    if(alignment>0){
      // Use the solved forearm to guide the open hand while preserving its palm roll.
      const correction=new T.Quaternion().setFromUnitVectors(fingers,forearmAxis);
      orientation.premultiply(new T.Quaternion().slerp(correction,alignment));
    }
    const forearm=bones[side+'ForeArm'],forearmOrientation=forearm.getWorldQuaternion(new T.Quaternion());
    const desired=orientation.clone().multiply(wristFrames[side].clone().invert());
    const difference=desired.multiply(forearmOrientation.clone().invert());
    if(difference.w<0)difference.set(-difference.x,-difference.y,-difference.z,-difference.w);
    const angle=T.MathUtils.clamp(2*Math.atan2(new T.Vector3(difference.x,difference.y,difference.z).dot(forearmAxis),difference.w),-1.4,1.4);
    forearmOrientation.premultiply(new T.Quaternion().setFromAxisAngle(forearmAxis,angle));
    forearm.quaternion.copy(forearm.parent.getWorldQuaternion(new T.Quaternion()).invert().multiply(forearmOrientation));
    forearm.updateWorldMatrix(false,true);
    hand.quaternion.copy(hand.parent.getWorldQuaternion(new T.Quaternion()).invert().multiply(orientation));
  }
  return {clearArm,resolveContacts,reset(){delete previousElbows.Left;delete previousElbows.Right}};
}
