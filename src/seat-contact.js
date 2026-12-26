import * as T from 'three';
import contacts from './seat-contact.json';

// The original seated cloth was solved against taller cushions. Keep the pelvis
// and hand targets fixed, settling the lower layers in world metres only once per seat.
function sunroomDrop(p,desk,legs){
  const smooth=T.MathUtils.smoothstep;
  const floor=desk ? .476 : .456;
  const drop=desk ? .13 : .103;
  // The reading chair faces a low round table. Its wooden foot is 33 mm high.
  const sole=desk ? .088 : .042;
  const hem=1-smooth(p.y,desk ? .62 : .58,.785);
  const lower=legs ? T.MathUtils.lerp(sole,drop,smooth(p.y,.21,.49)) : drop*hem;
  let y=p.y-lower;
  const forward=desk ? -4.704-p.z : p.z+1.634;
  if(!desk && p.y>.43){
    const radius=Math.hypot(p.x+.52,p.z+1.2);
    const underTable=1-smooth(radius,.278,.357);
    // Ease the folds under the apron, retaining their ordering and fine relief.
    if(y>.495)y=T.MathUtils.lerp(y,.495+.041*Math.tanh((y-.495)/.041),underTable);
  }
  if(forward<(desk ? .2 : .32)){
    const support=smooth(p.y,.46,.54)*(1-smooth(forward,desk ? .14 : .19,desk ? .2 : .31));
    y=T.MathUtils.lerp(y,Math.max(floor-.004,y),support);
  }
  return y-p.y;
}

export function seatedContacts(asset,group,roomId){
  const sunroom=roomId==='whale-sunroom';
  const surfaces=new Map();
  asset.traverse(mesh=>{
    if(!mesh.isSkinnedMesh)return;
    const cloth=sunroom && (/SkirtBow_|Acc_BB/.test(mesh.name)||mesh.material.name==='Web tripo_mat_2d0dc00d.001');
    if(!cloth && !/Tripo_legs|Tripo_skirt/.test(mesh.material.name))return;
    surfaces.set(mesh.material.name,{mesh,
      positions:new Float32Array(mesh.geometry.attributes.position.array),
      normals:new Float32Array(mesh.geometry.attributes.normal.array)});
  });
  let seat='sofa',dirty=true;
  return {
    configure(value){
      seat=value;dirty=true;
      for(const {mesh,positions,normals} of surfaces.values()){
        if(!/Tripo_legs/.test(mesh.material.name))continue;
        mesh.geometry.attributes.position.array.set(positions);
        mesh.geometry.attributes.normal.array.set(normals);
      }
    },
    update(){
      if(!dirty)return;
      asset.updateWorldMatrix(true,false);asset.updateMatrixWorld(true);
      const groupRotation=new T.Matrix3().setFromMatrix4(group.matrixWorld);
      for(const [material,surface] of surfaces){
        const row=contacts[seat].find(r=>r.material===material);
        if(!row&&!sunroom)continue;
        const {mesh}=surface,geometry=mesh.geometry,attributes=geometry.attributes;
        const original=new Float32Array(attributes.position.array),baseNormals=new Float32Array(attributes.normal.array);
        const prefix=mesh.matrixWorld.clone().multiply(mesh.bindMatrixInverse);
        const maps=mesh.skeleton.bones.map((bone,i)=>new T.Matrix3().setFromMatrix4(prefix.clone().multiply(bone.matrixWorld).multiply(mesh.skeleton.boneInverses[i]).multiply(mesh.bindMatrix)));
        const blend=new T.Matrix3(),delta=new T.Vector3(),influences=new Float32Array(attributes.position.count);
        function offset(vertex,x,y,z){
          blend.elements.fill(0);
          for(let j=0;j<4;j++){
            const weight=attributes.skinWeight.getComponent(vertex,j),map=maps[attributes.skinIndex.getComponent(vertex,j)];
            for(let k=0;k<9;k++)blend.elements[k]+=weight*map.elements[k];
          }
          delta.set(x,y,z).applyMatrix3(groupRotation).applyMatrix3(blend.invert());
          attributes.position.setXYZ(vertex,original[vertex*3]+delta.x,original[vertex*3+1]+delta.y,original[vertex*3+2]+delta.z);
          influences[vertex]=Math.min(1,delta.length()/.003);
        }
        for(const [vertex,x,y,z] of row?.vertices??[])offset(vertex,x,y,z);
        if(sunroom){
          const point=new T.Vector3(),legs=/Tripo_legs/.test(material);
          original.set(attributes.position.array);
          for(let i=0;i<attributes.position.count;i++){
            mesh.getVertexPosition(i,point).applyMatrix4(mesh.matrixWorld);
            const dy=sunroomDrop(point,seat==='computer',legs);
            // Clear the front of the rounded cushion and keep the heels on the
            // broad part of the wooden base, on opposite sides of the spindle.
            const y=point.y+dy;
            const reach=legs && seat==='sofa' ? T.MathUtils.smoothstep(point.z+1.634,.08,.25) : 0;
            const dz=reach*T.MathUtils.lerp(.023,.09,T.MathUtils.smoothstep(y,.02,.39));
            const dx=-.018*reach;
            if(Math.abs(dy)+dz>.00001)offset(i,dx,dy,dz);
          }
        }
        geometry.computeVertexNormals();
        // UV seams duplicate positions. Share the corrected shading normal across them.
        const normals=new Map(),keys=[];
        for(let i=0;i<attributes.position.count;i++){
          const key=[original[i*3],original[i*3+1],original[i*3+2]].map(value=>Math.round(value*1e6)).join(',');keys.push(key);
          const sum=normals.get(key)??new T.Vector3();
          sum.add(new T.Vector3().fromBufferAttribute(attributes.normal,i));normals.set(key,sum);
        }
        for(let i=0;i<attributes.position.count;i++){
          delta.fromArray(baseNormals,i*3).lerp(normals.get(keys[i]).clone().normalize(),influences[i]).normalize();
          attributes.normal.setXYZ(i,delta.x,delta.y,delta.z);
        }
        attributes.position.needsUpdate=true;attributes.normal.needsUpdate=true;
      }
      dirty=false;
    }
  };
}
