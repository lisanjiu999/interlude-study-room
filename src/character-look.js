import * as T from 'three';

export function outfitMaterial(mat){
  mat.side=T.DoubleSide;
  mat.roughness=.91;
  mat.metalness=0;
  if(/Solid_Gold/.test(mat.name)){
    mat.roughness=.32;mat.metalness=.82;mat.envMapIntensity=1.2;
  }else if(/Solid_NavyButton/.test(mat.name)){
    mat.roughness=.43;mat.envMapIntensity=.65;
  }else if(/Tripo_legs/.test(mat.name)){
    // Stockings and pumps share a texture atlas. Isolate the dark leather in bind space.
    mat.envMapIntensity=.36;
    mat.onBeforeCompile=shader=>{
      shader.vertexShader='varying float footHeight;\n'+shader.vertexShader.replace(
        '#include <begin_vertex>','#include <begin_vertex>\nfootHeight=position.y;');
      shader.fragmentShader='varying float footHeight;\n'+shader.fragmentShader.replace(
        '#include <roughnessmap_fragment>',`#include <roughnessmap_fragment>
        float leather=(1.-smoothstep(.068,.095,footHeight))*
          (1.-smoothstep(.16,.33,max(max(diffuseColor.r,diffuseColor.g),diffuseColor.b)));
        roughnessFactor=mix(roughnessFactor,.40,leather);`);
    };
  }else if(/Tripo_torso|Tripo_sleeves|CuffHand|Tripo_skirt/.test(mat.name)&&mat.isMeshPhysicalMaterial){
    mat.sheen=.3;mat.sheenColor.set(0xa6a6b0);mat.sheenRoughness=.86;
    mat.envMapIntensity=.18;
  }
  return mat;
}

// Coordinates in the artist's bind mesh: +X faces forward and Z crosses the cheeks.
// A broad continuous cheek field removes triangle-sized patches in the facial shadow.
// The lip and jaw keep part of their sculpted normal and their original morph deltas.
export function skinMaterial(source) {
  const face=/Head_Skin/.test(source.name);
  const color=new T.Color(0xffe9da);
  if(!source.map)color.multiply(new T.Color(0xfbe6e0));
  const material=new T.MeshPhysicalMaterial({
    name:source.name,map:source.map,color:color.clone().multiplyScalar(face?.93:.89),
    roughness:.72,metalness:0,specularIntensity:.35,ior:1.4,envMapIntensity:.3,
    emissive:color,emissiveMap:source.map,emissiveIntensity:.035,side:T.DoubleSide
  });
  if(face){
    material.onBeforeCompile=shader=>{
      shader.vertexShader='varying float faceFillWeight;\n'+shader.vertexShader.replace('#include <beginnormal_vertex>',`
        #include <beginnormal_vertex>
        vec3 cheek=normalize(vec3(max(.45,(position.x-.033)/.05),
          (position.y-.874)/.18,(position.z-.0015)/.055));
        float faceWeight=smoothstep(.017,.056,position.x)*smoothstep(.795,.835,position.y);
        faceFillWeight=faceWeight;
        objectNormal=normalize(mix(objectNormal,cheek,.65*faceWeight));`);
      // Lift skin in shadow using its base color, fading out as the room lights take over.
      shader.fragmentShader='varying float faceFillWeight;\n'+shader.fragmentShader.replace(
        'vec3 totalDiffuse = reflectedLight.directDiffuse + reflectedLight.indirectDiffuse;',`
        vec3 totalDiffuse = reflectedLight.directDiffuse + reflectedLight.indirectDiffuse;
        const vec3 luma = vec3(.2126,.7152,.0722);
        float skinLight = dot(totalDiffuse,luma)/max(dot(diffuseColor.rgb,luma),.01);
        float fill = .24 * faceFillWeight * (1.-smoothstep(.16,.62,skinLight));
        totalDiffuse += diffuseColor.rgb * vec3(1.,1.02,1.07) * fill;`);
    };
  }
  return material;
}

// Bend from the bound roots toward the tips before skinning. The two hair meshes
// have different lengths and share the same source material, so use separate uniforms.
export function hairFollowThrough() {
  const bend={value:new T.Vector2()};
  const orientation=new T.Vector2(),trailing=new T.Vector2();
  let initialized=false;

  function materialFor(mesh,source){
    const material=source.clone();
    material.roughness=.68;
    material.metalness=0;
    material.envMapIntensity=.3;
    material.side=T.DoubleSide;
    const front=mesh.name==='Hair_Front';
    const shaderFunction=`
      uniform vec2 hairBend;
      mat3 strandRotation(vec3 bind) {
        float weight=1.0-smoothstep(${front?'.755, .867':'.585, .868'},bind.y);
        vec2 angle=hairBend*weight*${front?'.45':'1.0'};
        vec2 c=cos(angle),s=sin(angle);
        mat3 yaw=mat3(c.x,0.,-s.x, 0.,1.,0., s.x,0.,c.x);
        mat3 pitch=mat3(c.y,s.y,0., -s.y,c.y,0., 0.,0.,1.);
        return yaw*pitch;
      }`;
    material.onBeforeCompile=shader=>{
      shader.uniforms.hairBend=bend;
      shader.vertexShader=shader.vertexShader
        .replace('#include <common>','#include <common>\n'+shaderFunction)
        .replace('#include <morphnormal_vertex>',`
          #include <morphnormal_vertex>
          mat3 strand=strandRotation(position);
          objectNormal=strand*objectNormal;`)
        .replace('#include <morphtarget_vertex>',`
          #include <morphtarget_vertex>
          vec3 root=vec3(.025,.868,.0015);
          transformed=root+strand*(transformed-root);`);
    };
    material.customProgramCacheKey=()=>front?'bangs':'long-hair';
    return material;
  }

  function update(forward,dt,enabled){
    orientation.set(Math.atan2(forward.x,forward.z),Math.asin(T.MathUtils.clamp(forward.y,-1,1)));
    if(!initialized||!enabled){trailing.copy(orientation);initialized=true;}
    trailing.lerp(orientation,1-Math.exp(-7*dt));
    bend.value.set(
      T.MathUtils.clamp(trailing.x-orientation.x,-.12,.12),
      T.MathUtils.clamp(trailing.y-orientation.y,-.085,.085)
    );
  }
  return {materialFor,update,reset(){initialized=false;bend.value.set(0,0)}};
}
