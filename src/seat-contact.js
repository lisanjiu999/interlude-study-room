import * as T from 'three';
import contacts from './seat-contact.json';

export function seatedContacts(asset,group){
  const surfaces=new Map();
  asset.traverse(mesh=>{
    if(!mesh.isSkinnedMesh||!/Tripo_legs|Tripo_skirt/.test(mesh.material.name))return;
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
      for(const row of contacts[seat]){
        const surface=surfaces.get(row.material);if(!surface)continue;
        const {mesh}=surface,geometry=mesh.geometry,attributes=geometry.attributes;
        const original=new Float32Array(attributes.position.array),baseNormals=new Float32Array(attributes.normal.array);
        const prefix=mesh.matrixWorld.clone().multiply(mesh.bindMatrixInverse);
        const maps=mesh.skeleton.bones.map((bone,i)=>new T.Matrix3().setFromMatrix4(prefix.clone().multiply(bone.matrixWorld).multiply(mesh.skeleton.boneInverses[i]).multiply(mesh.bindMatrix)));
        const blend=new T.Matrix3(),delta=new T.Vector3(),influences=new Float32Array(attributes.position.count);
        for(const [vertex,x,y,z] of row.vertices){
          blend.elements.fill(0);
          for(let j=0;j<4;j++){
            const weight=attributes.skinWeight.getComponent(vertex,j),map=maps[attributes.skinIndex.getComponent(vertex,j)];
            for(let k=0;k<9;k++)blend.elements[k]+=weight*map.elements[k];
          }
          delta.set(x,y,z).applyMatrix3(groupRotation).applyMatrix3(blend.invert());
          attributes.position.setXYZ(vertex,original[vertex*3]+delta.x,original[vertex*3+1]+delta.y,original[vertex*3+2]+delta.z);
          influences[vertex]=Math.min(1,delta.length()/.003);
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
