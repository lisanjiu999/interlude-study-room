import * as T from 'three';
import {cloneCupAsset} from './cup-asset.js';
import {HDRLoader} from 'three/addons/loaders/HDRLoader.js';
import {softenShadow} from './lighting-shadow.js';

export async function roomCup(renderer,sunroom=false){
  const cup=await cloneCupAsset();cup.name='Whale cup | live prop';
  const anisotropy=Math.min(8,renderer.capabilities.getMaxAnisotropy());
  const surfaces=new Set();
  const deskShade={value:0};
  cup.traverse(object=>{
    if(object.isMesh){object.castShadow=true;object.receiveShadow=true}
    for(const material of [].concat(object.material??[])){
      material.roughness=Math.max(.32,material.roughness);
      if(material.map)material.map.anisotropy=anisotropy;
      surfaces.add(material);
    }
  });
  for(const material of surfaces){
    material.envMapIntensity=sunroom ? .58 : .75;
    // The sunroom cup sits beside the keyboard, clear of the screen's shadow.
    if(sunroom){softenShadow(material);continue}
    // The desk cup rests in the laptop's shadow. Reproduce the local Cycles
    // response in linear light and release it as the cup leaves the tabletop.
    material.onBeforeCompile=shader=>{
      shader.uniforms.deskShade=deskShade;
      shader.fragmentShader='uniform float deskShade;\n'+shader.fragmentShader.replace(
        '#include <opaque_fragment>',`float glazeLight=dot(outgoingLight,vec3(.2126,.7152,.0722));
        float shadeResponse=mix(.14,.52,smoothstep(.045,.27,glazeLight));
        outgoingLight*=mix(1.,shadeResponse,deskShade);
        #include <opaque_fragment>`);
    };
    softenShadow(material);
  }
  const pixels=new Uint8Array(64*64*4);
  for(let y=0;y<64;y++)for(let x=0;x<64;x++){
    const i=(y*64+x)*4,r=Math.hypot((x-31.5)/32,(y-31.5)/32);
    pixels[i]=pixels[i+1]=pixels[i+2]=255;pixels[i+3]=Math.round(255*Math.max(0,1-r)**2);
  }
  const map=new T.DataTexture(pixels,64,64);map.needsUpdate=true;
  const material=new T.MeshBasicMaterial({color:0x21190e,map,transparent:true,opacity:.5,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-1});
  const shadow=new T.Mesh(new T.PlaneGeometry(.18,.16),material);shadow.rotation.x=-Math.PI/2;
  shadow.renderOrder=-1;
  let floor=0,atDesk=false;
  return {cup,shadow,
    surfaces,
    setHome(position,seat){floor=position[1];atDesk=seat==='computer';deskShade.value=Number(atDesk);shadow.position.set(position[0],floor+.0012,position[2])},
    update(){const lift=Math.max(0,cup.position.y-floor);shadow.visible=lift<.14;material.opacity=.5*Math.exp(-lift*30);
      deskShade.value=atDesk?1-T.MathUtils.smoothstep(lift,.012,.22):0},
    dispose(){surfaces.forEach(m=>m.dispose());shadow.geometry.dispose();material.dispose();map.dispose()}
  };
}

export function seatReflections(companion,cup,prefix='/scene/',sunroom=false){
  const surfaces=new Set(cup?.surfaces);
  companion.group.traverse(mesh=>{
    for(const material of [].concat(mesh.material??[])){
      if(/Solid_Gold|Solid_NavyButton|Tripo_legs|Tripo_sleeves|Tripo_torso|Tripo_skirt|CuffHand|Skin|Hair/i.test(material.name))surfaces.add(material);
    }
  });
  let seat,disposed=false,night=false;
  const probes=new Map();
  function apply(){
    const probe=(night && probes.get(seat+'-night') || probes.get(seat)) ?? null;
    for(const material of surfaces){
      if(material.envMap===probe)continue;
      material.envMap=probe;material.needsUpdate=true;
    }
  }
  const loader=new HDRLoader();
  const names=['sofa','computer'];
  if(sunroom)names.push('sofa-night','computer-night');
  for(const name of names){
    loader.loadAsync(prefix+name+'-cup.hdr').then(probe=>{
      if(disposed){probe.dispose();return}
      probe.mapping=T.EquirectangularReflectionMapping;
      probes.set(name,probe);if(seat)apply();
    }).catch(error=>console.warn('Seat reflection probe',name,error));
  }
  return {
    setSeat(name){seat=name;apply()},
    setNight(value){if(sunroom && night!==value){night=value;apply()}},
    dispose(){disposed=true;probes.forEach(probe=>probe.dispose())}
  };
}
