import * as T from 'three';
import {RectAreaLightUniformsLib} from 'three/addons/lights/RectAreaLightUniformsLib.js';
import {softenShadow} from './lighting-shadow.js';
import ceilingLights from './ceiling-lights.json';

// Draw a shadow-only pass on the furniture already visible in the Cycles plate.
// Picking and the normal depth pass keep using the full room.
function seatReceiver(depth,centre,staticShadow){
  const positions=depth.getAttribute('position'),indices=depth.index.array;
  const selected=[];
  const min=[centre.x-1.6,-.15,centre.z-1.45],max=[centre.x+1.6,1.8,centre.z+1.45];
  for(let i=0;i<indices.length;i+=3){
    const a=indices[i]*3,b=indices[i+1]*3,c=indices[i+2]*3,xyz=positions.array;
    let intersects=true;
    for(let axis=0;axis<3;axis++){
      if(Math.min(xyz[a+axis],xyz[b+axis],xyz[c+axis])>max[axis] ||
         Math.max(xyz[a+axis],xyz[b+axis],xyz[c+axis])<min[axis]){
        intersects=false;break;
      }
    }
    if(intersects)selected.push(indices[i],indices[i+1],indices[i+2]);
  }
  const geometry=new T.BufferGeometry();
  geometry.setAttribute('position',positions);
  geometry.setAttribute('normal',depth.getAttribute('normal'));
  geometry.setIndex(selected);
  const material=new T.ShadowMaterial({color:0x312c29,opacity:.3,side:T.DoubleSide,depthWrite:false,depthFunc:T.EqualDepth});
  material.onBeforeCompile=shader=>{
    shader.uniforms.staticRoomShadow=staticShadow;
    shader.fragmentShader='uniform highp sampler2DShadow staticRoomShadow;\n'+shader.fragmentShader.replace(
      '#include <shadowmask_pars_fragment>',
      T.ShaderChunk.shadowmask_pars_fragment.replace('float getShadowMask()', 'float getFullShadowMask()')+`
      float getShadowMask() {
        float combined=getFullShadowMask();
        #if defined(USE_SHADOWMAP) && NUM_DIR_LIGHT_SHADOWS > 0
          DirectionalLightShadow source=directionalLightShadows[0];
          float roomShadow=getShadow(staticRoomShadow,source.shadowMapSize,source.shadowIntensity,
            source.shadowBias,source.shadowRadius,vDirectionalShadowCoord[0]);
          float added=max(0.,roomShadow-combined);
          return 1.-smoothstep(.025,.12,added)*clamp(added/max(roomShadow,.1),0.,1.);
        #else
          return combined;
        #endif
      }`);
  };
  softenShadow(material);
  material.forceSinglePass=true;
  const mesh=new T.Mesh(geometry,material);
  mesh.castShadow=true;mesh.receiveShadow=true;mesh.renderOrder=-2;
  return mesh;
}

export function roomLight(renderer,scene,depth,companion,coefficients,seatCentres=null){
  depth.computeVertexNormals();
  const staticTarget=new T.WebGLRenderTarget(2048,2048,{
    minFilter:T.NearestFilter,magFilter:T.NearestFilter,generateMipmaps:false});
  staticTarget.depthTexture=new T.DepthTexture(2048,2048,T.UnsignedIntType);
  staticTarget.depthTexture.compareFunction=T.LessEqualCompare;
  staticTarget.depthTexture.minFilter=T.LinearFilter;
  staticTarget.depthTexture.magFilter=T.LinearFilter;
  const staticShadow={value:staticTarget.depthTexture};
  const centres={
    sofa:new T.Vector3(...(seatCentres?.sofa??[-.48,.65,-1.62])),
    computer:new T.Vector3(...(seatCentres?.computer??[-.19,.73,-4.76]))
  };
  const catchers=Object.fromEntries(Object.entries(centres).map(([name,point])=>[name,seatReceiver(depth,point,staticShadow)]));
  RectAreaLightUniformsLib.init();
  const windowLight=new T.DirectionalLight(0xffedda,.88);
  const windowSky=new T.RectAreaLight(0xd8e8f5,1.08,3.8,2.2);
  // Match the position, color and emitting area of the baked disk lights.
  const lampWidth=ceilingLights.diameter*Math.sqrt(Math.PI)/2;
  const ceilingFixtures=[];
  for(const fixture of ceilingLights.fixtures){
    const lamp=new T.RectAreaLight(new T.Color(...ceilingLights.color),5.4,lampWidth,lampWidth);
    lamp.position.fromArray(fixture.position);
    lamp.rotation.x=-Math.PI/2;
    scene.add(lamp);
    ceilingFixtures.push(lamp);
  }
  windowLight.castShadow=true;
  const shadow=windowLight.shadow;
  shadow.mapSize.set(2048,2048);shadow.radius=13;shadow.bias=-.00018;shadow.normalBias=.0015;
  Object.assign(shadow.camera,{left:-1.45,right:1.45,bottom:-1.45,top:1.45,near:.2,far:9});
  shadow.camera.updateProjectionMatrix();
  const staticScene=new T.Scene();
  const staticMaterial=new T.MeshDepthMaterial({depthPacking:T.RGBADepthPacking,side:T.DoubleSide});
  const staticMesh=new T.Mesh(catchers.sofa.geometry,staticMaterial);
  staticScene.add(staticMesh);
  const clearColor=new T.Color();
  function bakeStaticShadow(seat){
    // Divide out furniture-only shadows, already present in the Cycles plate.
    // The live character still receives the complete room + character shadow map.
    staticMesh.geometry=catchers[seat].geometry;
    scene.updateMatrixWorld(true);
    shadow.updateMatrices(windowLight);
    renderer.getClearColor(clearColor);
    const alpha=renderer.getClearAlpha(),target=renderer.getRenderTarget();
    renderer.setRenderTarget(staticTarget);renderer.setClearColor(0xffffff,1);
    renderer.render(staticScene,shadow.camera);
    renderer.setRenderTarget(target);renderer.setClearColor(clearColor,alpha);
    renderer.info.render.frame++;
  }
  const bounce=new T.LightProbe(),fill=new T.HemisphereLight(0xd9e8f0,0x9b8368);
  bounce.intensity=.76;
  scene.add(windowLight,windowLight.target,windowSky,bounce,fill,...Object.values(catchers));
  renderer.shadowMap.enabled=true;renderer.shadowMap.type=T.PCFShadowMap;
  shadow.autoUpdate=false;
  let lastShadow=-Infinity;
  let baseFillIntensity=1.25;
  const daySunColor=new T.Color(0xffedda),nightSunColor=new T.Color(0x6d8fc4);
  const daySkyColor=new T.Color(0xd8e8f5),nightSkyColor=new T.Color(0x2c4b75),flashSkyColor=new T.Color(0xaecbff);
  const dayFillSky=new T.Color(0xd9e8f0),nightFillSky=new T.Color(0x304564);
  const dayFillGround=new T.Color(0x9b8368),nightFillGround=new T.Color(0x88623d);
  companion.group.traverse(o=>{
    if(!o.isMesh)return;
    for(const material of [].concat(o.material??[]))softenShadow(material);
    const mainSurface=o.isSkinnedMesh?!/Iris_|EyeWhite_|mouth_contour|lash/i.test(o.name):
      o.geometry.parameters?.height>.003;
    o.castShadow=mainSurface&&o.material.visible!==false;
    o.receiveShadow=o.castShadow;
  });
  return {
    setSeat(seat){
      for(const [name,mesh] of Object.entries(catchers))mesh.visible=name===seat;
      windowLight.target.position.copy(centres[seat]);
      windowLight.position.copy(centres[seat]).add(new T.Vector3(-2.54,2.18,2.18));
      windowSky.position.set(-2.05,1.65,centres[seat].z+.1);
      windowSky.lookAt(centres[seat]);
      const local=coefficients?.[seat];
      baseFillIntensity=local?.length===27 ? .34 : 1.25;
      fill.intensity=baseFillIntensity;
      if(local?.length===27)bounce.sh.fromArray(local);else bounce.sh.zero();
      bakeStaticShadow(seat);
      shadow.needsUpdate=true;
    },
    setAtmosphere(night,lightning=0){
      windowLight.color.copy(daySunColor).lerp(nightSunColor,night);
      windowLight.intensity=T.MathUtils.lerp(.88,.32,night)+lightning*.55;
      windowSky.color.copy(daySkyColor).lerp(nightSkyColor,night).lerp(flashSkyColor,lightning*.65);
      windowSky.intensity=T.MathUtils.lerp(1.08,.36,night)+lightning*2.2;
      fill.color.copy(dayFillSky).lerp(nightFillSky,night);
      fill.groundColor.copy(dayFillGround).lerp(nightFillGround,night);
      fill.intensity=baseFillIntensity*T.MathUtils.lerp(1,.62,night);
      bounce.intensity=T.MathUtils.lerp(.76,.28,night);
      const ceilingIntensity=T.MathUtils.lerp(5.4,1.65,night);
      for(const lamp of ceilingFixtures)lamp.intensity=ceilingIntensity;
    },
    update(now,acting,moving){
      const interval=acting?1000/30:moving?1000/15:500;
      if(now-lastShadow>=interval){shadow.needsUpdate=true;lastShadow=now}
    },
    refresh(){shadow.needsUpdate=true},
    dispose(){shadow.dispose();staticTarget.dispose();staticMaterial.dispose();for(const mesh of Object.values(catchers)){mesh.geometry.dispose();mesh.material.dispose()}}
  };
}
