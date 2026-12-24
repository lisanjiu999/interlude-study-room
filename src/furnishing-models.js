import * as T from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {furnishingCatalog} from './room-furnishing.js';
import {softenShadow} from './lighting-shadow.js';

export function furnishingModels(){
  const loader=new GLTFLoader();
  const templates=new Map();
  let disposed=false;
  function disposeModel(model){
    const resources=new Set();
    model.traverse(mesh=>{
      if(!mesh.isMesh)return;
      resources.add(mesh.geometry);
      for(const material of [].concat(mesh.material)){
        resources.add(material);
        for(const value of Object.values(material))if(value?.isTexture)resources.add(value);
      }
    });
    resources.forEach(resource=>resource.dispose());
  }
  function load(type){
    if(templates.has(type))return templates.get(type);
    const entry=furnishingCatalog.find(item=>item.type===type);
    const promise=loader.loadAsync('/scene/furnishings/'+entry.asset+'.gltf').then(({scene})=>{
      if(disposed){disposeModel(scene);throw new Error('Room disposed')}
      const omitted=entry.omit&&scene.getObjectByName(entry.omit);
      if(omitted){
        // Keep the shared materials and textures alive for the meshes that still use them.
        omitted.removeFromParent();
        omitted.traverse(mesh=>mesh.geometry?.dispose());
      }
      const bounds=new T.Box3().setFromObject(scene,true);
      const size=bounds.getSize(new T.Vector3()),center=bounds.getCenter(new T.Vector3());
      const scale=entry.size/(type==='book'?Math.max(size.x,size.z):size.y);
      scene.scale.multiplyScalar(scale);
      scene.position.addScaledVector(center.setY(bounds.min.y),-scale);
      scene.traverse(mesh=>{
        if(!mesh.isMesh)return;
        mesh.castShadow=mesh.receiveShadow=true;
        for(const material of [].concat(mesh.material)){
          softenShadow(material);
          if(material.name==='alarm_clock_01_Glass'){
            material.transparent=true;
            material.opacity=.13;
            material.depthWrite=false;
            mesh.castShadow=false;
          }
        }
      });
      return scene;
    }).catch(error=>{templates.delete(type);throw error});
    templates.set(type,promise);
    return promise;
  }
  return {
    load,
    dispose(){
      disposed=true;
      for(const promise of templates.values())promise.then(disposeModel,()=>{});
      templates.clear();
    }
  };
}
