import * as T from 'three';
import cages from './seat-drape.json';

// Transfer the baked cloth surface to the original skirt, apron, bows, and lace in bind space.
export function seatedDrape(asset,hip){
  const shapes=[];
  const point=new T.Vector3(),tau=Math.PI*2;
  asset.traverse(mesh=>{
    if(!mesh.isSkinnedMesh || !/Skirt_Vellum|SkirtBow_|Acc_BB/.test(mesh.name) && mesh.material.name!=='Web tripo_mat_2d0dc00d.001')return;
    const geometry=mesh.geometry, pos=geometry.attributes.position;
    const hipIndex=mesh.skeleton.bones.findIndex(b=>b.name.endsWith('Hips'));
    const inverse=mesh.matrixWorld.clone().invert();
    const poses={};
    for(const seat of ['sofa','computer']){
      const data=cages[seat],result=new Float32Array(pos.array);
      for(let i=0;i<pos.count;i++){
        point.fromBufferAttribute(pos,i).applyMatrix4(mesh.matrixWorld).sub(hip);
        if(point.y>=.119)continue;
        const angle=(Math.atan2(point.x,point.z)+tau)%tau;
        const u=angle/tau*cages.sectors;
        const t=T.MathUtils.clamp((.119-point.y)/.555,0,1),v=t*cages.rings;
        const row=Math.min(cages.rings-1,Math.floor(v)),col=Math.floor(u);
        const sample=axis=>{
          const get=(j,k)=>data[(j*cages.sectors+(k%cages.sectors))*3+axis]/10000;
          return T.MathUtils.lerp(T.MathUtils.lerp(get(row,col),get(row,col+1),u-col),
            T.MathUtils.lerp(get(row+1,col),get(row+1,col+1),u-col),v-row);
        };
        const radius=Math.hypot(point.x,point.z);
        // Retain the source's box pleats, outer embroidery and layer spacing.
        const baseline=.097+.195*Math.sin(Math.min(t/.70,1)*Math.PI*.5);
        const relief=T.MathUtils.clamp(radius-baseline,-.033,.035);
        const blend=T.MathUtils.smoothstep(t,0,.16);
        const nx=sample(0)+Math.sin(angle)*relief*.44;
        const ny=sample(1)+relief*.32+(mesh.name.includes('Bow')?.005:0);
        const nz=sample(2)+Math.cos(angle)*relief*.48;
        point.lerp(new T.Vector3(nx,ny,nz),blend).add(hip).applyMatrix4(inverse);
        result.set(point.toArray(),i*3);
        // Seated legs already support these baked vertices. Parent them to the pelvis once.
        geometry.attributes.skinIndex.setXYZW(i,hipIndex,0,0,0);
        geometry.attributes.skinWeight.setXYZW(i,1,0,0,0);
      }
      poses[seat]=result;
    }
    shapes.push({geometry,poses});
  });
  return seat=>{
    for(const {geometry,poses} of shapes){
      geometry.attributes.position.array.set(poses[seat]);geometry.attributes.position.needsUpdate=true;
      geometry.computeVertexNormals();geometry.computeBoundingSphere();
    }
  };
}
