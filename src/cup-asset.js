import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {DRACOLoader} from 'three/addons/loaders/DRACOLoader.js';

let pending=null;
// Room and close view share one download, decode and set of immutable buffers.
export function loadCupAsset(){
  if(!pending){
    const decoder=new DRACOLoader().setDecoderPath('/scene/draco/');
    pending=new GLTFLoader().setDRACOLoader(decoder).loadAsync('/scene/whale-cup.glb')
      .then(asset=>{decoder.dispose();return asset})
      .catch(error=>{decoder.dispose();pending=null;throw error});
  }
  return pending;
}
export async function cloneCupAsset(){
  const asset=await loadCupAsset();
  const clone=asset.scene.clone(true);
  clone.traverse(object=>{
    if(object.material)object.material=Array.isArray(object.material)?object.material.map(m=>m.clone()):object.material.clone();
  });
  return clone;
}
