import * as T from 'three';
import {RectAreaLightUniformsLib} from 'three/addons/lights/RectAreaLightUniformsLib.js';
import {softenShadow} from './lighting-shadow.js';
import ceilingLights from './ceiling-lights.json';

// Draw a shadow-only pass on the furniture already visible in the Cycles plate.
// Picking and the normal depth pass keep using the full room.
function seatReceiver(depth,centre,staticShadow,contactStrength){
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
  const material=new T.ShadowMaterial({color:0x312c29,opacity:.19,side:T.DoubleSide,depthWrite:false,depthFunc:T.EqualDepth});
  material.onBeforeCompile=shader=>{
    shader.uniforms.staticRoomShadow=staticShadow;
    shader.uniforms.seatCentre={value:centre};
    shader.uniforms.contactStrength=contactStrength;
    shader.vertexShader='varying vec3 receiverPosition;\n'+shader.vertexShader.replace(
      '#include <begin_vertex>', '#include <begin_vertex>\nreceiverPosition = position;'
    );
    // The cushion is lit by broad sky bounce even when the frame blocks direct sun.
    // Soften the contact footprint on its curved surface, excluding the table and back.
    shader.fragmentShader='varying vec3 receiverPosition;\nuniform vec3 seatCentre;\nuniform float contactStrength;\n'+shader.fragmentShader.replace(
      '#include <tonemapping_fragment>', `
      vec3 offset = receiverPosition - seatCentre;
      vec2 distanceToSeat = offset.xz / vec2(.285,.255);
      float contact = exp(-1.55 * dot(distanceToSeat,distanceToSeat));
      contact *= 1. - smoothstep(.032,.088,abs(receiverPosition.y - .46));
      // Soft backrest ambient occlusion behind seated torso on the lounge chair
      if (seatCentre.z > -2.) {
        vec2 backD = vec2((receiverPosition.x - seatCentre.x) / .24, (receiverPosition.y - .82) / .30);
        float backContact = exp(-1.8 * dot(backD, backD)) * smoothstep(-.16, -.36, receiverPosition.z - seatCentre.z);
        contact += 0.42 * backContact;
      }
      if (receiverPosition.y < .04 && seatCentre.z > -2.) {
        vec2 foot = vec2(abs(receiverPosition.x+.498)-.133,receiverPosition.z+1.165)/vec2(.065,.128);
        contact += 1.45 * exp(-dot(foot,foot));
      }
      gl_FragColor.a += contactStrength * contact * (1. - gl_FragColor.a);
      #include <tonemapping_fragment>`
    );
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

export function roomLight(renderer,scene,depth,companion,coefficients,seatCentres=null,lamps=null,nightCoefficients=null){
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
  const contactStrength={value:0};
  const catchers=Object.fromEntries(Object.entries(centres).map(([name,point])=>[name,seatReceiver(depth,point,staticShadow,contactStrength)]));
  RectAreaLightUniformsLib.init();
  const windowLight=new T.DirectionalLight(0xffedda,.88);
  const windowSky=new T.RectAreaLight(0xcde8ff,1.17,3.8,2.2);
  // Match the position, color and emitting area of the baked disk lights.
  const lampWidth=ceilingLights.diameter*Math.sqrt(Math.PI)/2;
  const ceilingFixtures=[];
  for(const fixture of ceilingLights.fixtures){
    const lamp=new T.RectAreaLight(new T.Color(...ceilingLights.color),2.6,lampWidth,lampWidth);
    lamp.position.fromArray(fixture.position);
    lamp.rotation.x=-Math.PI/2;
    scene.add(lamp);
    ceilingFixtures.push(lamp);
  }
  windowLight.castShadow=true;
  const shadow=windowLight.shadow;
  shadow.mapSize.set(2048,2048);shadow.radius=7;shadow.bias=-.00030;shadow.normalBias=.0034;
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
  const daySH=new T.SphericalHarmonics3(),nightSH=new T.SphericalHarmonics3();
  let hasNightSH=false;
  bounce.intensity=.76;
  scene.add(windowLight,windowLight.target,windowSky,bounce,fill,...Object.values(catchers));
  renderer.shadowMap.enabled=true;renderer.shadowMap.type=T.PCFShadowMap;
  shadow.autoUpdate=false;
  let lastShadow=-Infinity;
  let baseFillIntensity=1.25;
  const sunDirection=lamps ? new T.Vector3(-8,6.1,-2.2).normalize() : new T.Vector3(-2.54,2.18,2.18).normalize();
  const daySunColor=new T.Color(0xffeed7),nightSunColor=new T.Color(lamps?0xffce96:0x6d8fc4);
  const readingSun=new T.Vector3(-8,4.8,-3.45).normalize();
  const readingColor=new T.Color(0xffecd2);
  let seatName, lampShadow=false;
  function aimShadow(){
    const centre=centres[seatName];
    const direction=lampShadow
      ? new T.Vector3().fromArray(lamps[seatName]).sub(centre).normalize()
      : lamps && seatName==='sofa' ? readingSun : sunDirection;
    windowLight.target.position.copy(centre);
    windowLight.position.copy(centre).addScaledVector(direction,4);
    shadow.radius=lampShadow?15:(lamps && seatName==='sofa'?10:7);
    bakeStaticShadow(seatName);
    shadow.needsUpdate=true;
  }
  const daySkyColor=new T.Color(0xcde8ff),nightSkyColor=new T.Color(0x2c4b75),flashSkyColor=new T.Color(0xaecbff);
  const dayFillSky=new T.Color(0xd9e8f0),nightFillSky=new T.Color(0x304564);
  const dayFillGround=new T.Color(0x9b8368),nightFillGround=new T.Color(0x88623d);
  companion.group.traverse(o=>{
    if(!o.isMesh)return;
    for(const material of [].concat(o.material??[]))softenShadow(material);
    const mainSurface=o.isSkinnedMesh?!/Iris_|EyeWhite_|mouth_contour|lash/i.test(o.name):
      o.geometry.parameters?.height>.003;
    o.castShadow=mainSurface&&o.material.visible!==false;
    // Layered cloth and hair use their calibrated material shading, avoiding self-shadow speckle.
    o.receiveShadow=o.castShadow&&(!o.isSkinnedMesh || (!!lamps && /Tripo_legs/.test(o.material.name)));
  });
  return {
    setSeat(seat){
      for(const [name,mesh] of Object.entries(catchers))mesh.visible=name===seat;
      seatName=seat;
      windowSky.position.set(-2.05,1.65,centres[seat].z+.1);
      windowSky.lookAt(centres[seat]);
      const local=coefficients?.[seat];
      baseFillIntensity=local?.length===27 ? .34 : 1.25;
      fill.intensity=baseFillIntensity;
      if(local?.length===27)daySH.fromArray(local);else daySH.zero();
      hasNightSH=nightCoefficients?.[seat]?.length===27;
      if(hasNightSH)nightSH.fromArray(nightCoefficients[seat]);
      bounce.sh.copy(daySH);
      aimShadow();
    },
    setAtmosphere(night,lightning=0){
      // Rebuild the static depth reference only when the dominant source changes.
      if(lamps && lampShadow !== (night >= .5)){
        lampShadow=night >= .5;
        aimShadow();
      }
      const reading=lamps && seatName==='sofa';
      const visibility=lamps?T.MathUtils.smoothstep(Math.abs(night-.5),0,.28):1;
      catchers[seatName].material.opacity=visibility*(lampShadow ? .33 : reading ? .16 : .21);
      contactStrength.value=lamps && companion.group.visible ? (reading ? T.MathUtils.lerp(.56, .72, night) : T.MathUtils.lerp(.44, .58, night)) : 0;
      windowLight.color.copy(reading ? readingColor : daySunColor).lerp(nightSunColor,night);
      const direct=T.MathUtils.lerp(reading?1.08:.88,.32,night);
      windowLight.intensity=direct*visibility+lightning*.55;
      windowSky.color.copy(daySkyColor).lerp(nightSkyColor,night).lerp(flashSkyColor,lightning*.65);
      windowSky.intensity=T.MathUtils.lerp(1.17,.36,night)+lightning*2.2;
      fill.color.copy(dayFillSky).lerp(nightFillSky,night);
      fill.groundColor.copy(dayFillGround).lerp(nightFillGround,night);
      // Trade the fading key for diffuse fill at dusk so the light can switch sides.
      fill.intensity=baseFillIntensity*T.MathUtils.lerp(1,.62,night)+direct*(1-visibility)*.45;
      if(hasNightSH)bounce.sh.copy(daySH).lerp(nightSH,night);
      bounce.intensity=hasNightSH ? .76 : T.MathUtils.lerp(.76,.28,night);
      const ceilingIntensity=T.MathUtils.lerp(2.6,1.65,night);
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
