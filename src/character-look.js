import * as T from 'three';

const ROOM_AMBIENT_TINT = new T.Color(0xe7e5dc);
const harmonizedMaterials = new WeakSet();

export function createOutfitPalette() {
  const uniforms = {
    outfitBlend: {value: 0},
    outfitTarget: {value: new T.Color(0.30, 0.45, 0.65)},
    outfitLightTint: {value: new T.Color(1, 1, 1)}
  };
  return {
    uniforms,
    apply(spec) {
      const s = spec?.shader ?? {blend: 0, fabricTarget: [0.30, 0.45, 0.65], lightTint: [1, 1, 1]};
      uniforms.outfitBlend.value = T.MathUtils.clamp(Number(s.blend) || 0, 0, 1);
      uniforms.outfitTarget.value.setRGB(...(s.fabricTarget ?? [0.30, 0.45, 0.65]));
      uniforms.outfitLightTint.value.setRGB(...(s.lightTint ?? [1, 1, 1]));
    }
  };
}

function attachRoomColorHarmony(mat, cacheTag, extraFragment = '', outfitPalette = null) {
  const prevCompile = mat.onBeforeCompile;
  const prevKey = mat.customProgramCacheKey?.() ?? '';
  mat.onBeforeCompile = function (shader, renderer) {
    prevCompile?.call(this, shader, renderer);
    if (outfitPalette) {
      shader.uniforms.outfitBlend = outfitPalette.uniforms.outfitBlend;
      shader.uniforms.outfitTarget = outfitPalette.uniforms.outfitTarget;
      shader.uniforms.outfitLightTint = outfitPalette.uniforms.outfitLightTint;
      shader.fragmentShader =
        'uniform float outfitBlend;\nuniform vec3 outfitTarget;\nuniform vec3 outfitLightTint;\n' +
        shader.fragmentShader.replace(
          '#include <map_fragment>',
          `#include <map_fragment>
          if (outfitBlend > 0.001) {
            float cMax = max(diffuseColor.r, max(diffuseColor.g, diffuseColor.b));
            float cMin = min(diffuseColor.r, min(diffuseColor.g, diffuseColor.b));
            float sat = (cMax - cMin) / max(cMax, 0.001);
            float luma = dot(diffuseColor.rgb, vec3(0.2126, 0.7152, 0.0722));
            float fabricMask = clamp(smoothstep(0.08, 0.28, sat) + (1.0 - smoothstep(0.24, 0.56, luma)) * 0.62, 0.0, 1.0);
            vec3 dyed = outfitTarget * (0.44 + 1.12 * luma);
            vec3 lightCloth = diffuseColor.rgb * outfitLightTint;
            vec3 recolored = mix(lightCloth, dyed, fabricMask);
            diffuseColor.rgb = mix(diffuseColor.rgb, recolored, outfitBlend);
          }`
        );
    }
    if (extraFragment) {
      shader.fragmentShader = extraFragment(shader.fragmentShader, shader);
    }
    shader.fragmentShader = shader.fragmentShader.replace(
      'vec3 totalDiffuse = reflectedLight.directDiffuse + reflectedLight.indirectDiffuse;',
      `vec3 totalDiffuse = reflectedLight.directDiffuse + reflectedLight.indirectDiffuse;
      {
        float clothLuma = dot(totalDiffuse, vec3(.2126, .7152, .0722));
        float shadowMix = 1. - smoothstep(.08, .55, clothLuma);
        totalDiffuse = mix(totalDiffuse, totalDiffuse * vec3(.90, .96, .93), .32 * shadowMix);
      }`
    );
  };
  mat.customProgramCacheKey = () => `${prevKey}|${cacheTag}${outfitPalette ? '|outfit-palette' : ''}`;
}

export function outfitMaterial(mat, roomId, outfitPalette = null) {
  if (harmonizedMaterials.has(mat)) return mat;
  harmonizedMaterials.add(mat);

  mat.side = T.DoubleSide;
  mat.roughness = .94;
  mat.metalness = 0;

  if (/Solid_Gold/.test(mat.name)) {
    mat.roughness = .34;
    mat.metalness = .82;
    mat.envMapIntensity = 1.05;
    return mat;
  }

  if (/Solid_NavyButton/.test(mat.name)) {
    mat.roughness = .46;
    mat.envMapIntensity = .58;
    attachRoomColorHarmony(mat, 'outfit-button-harmonized', '', outfitPalette);
    return mat;
  }

  // Soften bright anime whites/blues so the figure settles into the rainy-day Cycles plate.
  if (mat.color) mat.color.multiply(ROOM_AMBIENT_TINT);

  if (/Tripo_legs/.test(mat.name)) {
    // Stockings and pumps share a texture atlas. Isolate the dark leather in bind space.
    mat.envMapIntensity = .26;
    const prevCompile = mat.onBeforeCompile;
    mat.onBeforeCompile = function (shader, renderer) {
      prevCompile?.call(this, shader, renderer);
      shader.vertexShader = 'varying float footHeight;\n' + shader.vertexShader.replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\nfootHeight=position.y;'
      );
      shader.fragmentShader = 'varying float footHeight;\n' + shader.fragmentShader
        .replace(
          '#include <roughnessmap_fragment>',
          `#include <roughnessmap_fragment>
          float leather=(1.-smoothstep(.068,.095,footHeight))*
            (1.-smoothstep(.16,.33,max(max(diffuseColor.r,diffuseColor.g),diffuseColor.b)));
          roughnessFactor=mix(roughnessFactor,.42,leather);`
        )
        .replace(
          'vec3 totalDiffuse = reflectedLight.directDiffuse + reflectedLight.indirectDiffuse;',
          `vec3 totalDiffuse = reflectedLight.directDiffuse + reflectedLight.indirectDiffuse;
          float legLuma = dot(totalDiffuse, vec3(.2126, .7152, .0722));
          float legShadow = 1. - smoothstep(.08, .58, legLuma);
          totalDiffuse = mix(totalDiffuse, totalDiffuse * vec3(.90, .95, .93), .30 * legShadow);`
        );
      if (roomId === 'whale-sunroom') {
        // The light probe is sampled at chest height. Below the low table the
        // oak top obscures progressively more of the sky as the knees approach it.
        shader.vertexShader = 'varying float tableOcclusion;\n' + shader.vertexShader.replace(
          '#include <project_vertex>', `#include <project_vertex>
          vec3 legPosition = (modelMatrix * vec4(transformed,1.)).xyz;
          float radius = length(legPosition.xz - vec2(-.52,-1.20));
          tableOcclusion = (1. - smoothstep(.19,.34,radius)) * smoothstep(.04,.53,legPosition.y);`
        );
        shader.fragmentShader = 'varying float tableOcclusion;\n' + shader.fragmentShader.replace(
          '#include <opaque_fragment>', `outgoingLight *= mix(vec3(1.),vec3(.40,.43,.50),tableOcclusion);
          #include <opaque_fragment>`
        );
      }
    };
    mat.customProgramCacheKey = () => 'tripo-legs-harmonized';
    return mat;
  }

  const isEye = /Iris|EyeWhite/.test(mat.name);
  if (/Tripo_torso|Tripo_sleeves|CuffHand|Tripo_skirt/.test(mat.name) && mat.isMeshPhysicalMaterial) {
    mat.sheen = .26;
    mat.sheenColor.set(0x9ca49f);
    mat.sheenRoughness = .88;
    mat.envMapIntensity = .14;
    attachRoomColorHarmony(mat, 'outfit-cloth-harmonized', '', outfitPalette);
    return mat;
  }

  mat.envMapIntensity = Math.min(mat.envMapIntensity ?? .22, .22);
  attachRoomColorHarmony(mat, 'outfit-default-harmonized', '', isEye ? null : outfitPalette);
  return mat;
}

// Coordinates in the artist's bind mesh: +X faces forward and Z crosses the cheeks.
// A broad continuous cheek field removes triangle-sized patches in the facial shadow.
// The lip and jaw keep part of their sculpted normal and their original morph deltas.
export function skinMaterial(source) {
  const face = /Head_Skin/.test(source.name);
  const color = new T.Color(0xfce6d6);
  if (!source.map) color.multiply(new T.Color(0xf9e3dc));
  const material = new T.MeshPhysicalMaterial({
    name: source.name,
    map: source.map,
    color: color.clone().multiplyScalar(face ? .91 : .87),
    roughness: .74,
    metalness: 0,
    specularIntensity: .30,
    ior: 1.4,
    envMapIntensity: .26,
    emissive: color,
    emissiveMap: source.map,
    emissiveIntensity: .028,
    side: T.DoubleSide
  });
  if (face) {
    material.onBeforeCompile = shader => {
      shader.vertexShader = 'varying float faceFillWeight;\n' + shader.vertexShader.replace(
        '#include <beginnormal_vertex>',
        `#include <beginnormal_vertex>
        vec3 cheek=normalize(vec3(max(.45,(position.x-.033)/.05),
          (position.y-.874)/.18,(position.z-.0015)/.055));
        float faceWeight=smoothstep(.017,.056,position.x)*smoothstep(.795,.835,position.y);
        faceFillWeight=faceWeight;
        objectNormal=normalize(mix(objectNormal,cheek,.65*faceWeight));`
      );
      // Lift skin in shadow using its base color, fading out as the room lights take over.
      shader.fragmentShader = 'varying float faceFillWeight;\n' + shader.fragmentShader.replace(
        'vec3 totalDiffuse = reflectedLight.directDiffuse + reflectedLight.indirectDiffuse;',
        `vec3 totalDiffuse = reflectedLight.directDiffuse + reflectedLight.indirectDiffuse;
        const vec3 luma = vec3(.2126,.7152,.0722);
        float skinLight = dot(totalDiffuse,luma)/max(dot(diffuseColor.rgb,luma),.01);
        float fill = .22 * faceFillWeight * (1.-smoothstep(.16,.62,skinLight));
        totalDiffuse += diffuseColor.rgb * vec3(1.01,1.01,1.03) * fill;`
      );
    };
    material.customProgramCacheKey = () => 'face-skin-harmonized';
  }
  return material;
}

// Bend from the bound roots toward the tips before skinning. The two hair meshes
// have different lengths and share the same source material, so use separate uniforms.
export function hairFollowThrough() {
  const bend = {value: new T.Vector2()};
  const orientation = new T.Vector2(), trailing = new T.Vector2();
  let initialized = false;

  function materialFor(mesh, source) {
    const material = source.clone();
    material.roughness = .74;
    material.metalness = 0;
    material.envMapIntensity = .24;
    material.side = T.DoubleSide;
    if (material.color) material.color.multiply(new T.Color(0xeeefeb));
    const front = mesh.name === 'Hair_Front';
    const shaderFunction = `
      uniform vec2 hairBend;
      mat3 strandRotation(vec3 bind) {
        float weight=1.0-smoothstep(${front ? '.755, .867' : '.585, .868'},bind.y);
        vec2 angle=hairBend*weight*${front ? '.45' : '1.0'};
        vec2 c=cos(angle),s=sin(angle);
        mat3 yaw=mat3(c.x,0.,-s.x, 0.,1.,0., s.x,0.,c.x);
        mat3 pitch=mat3(c.y,s.y,0., -s.y,c.y,0., 0.,0.,1.);
        return yaw*pitch;
      }`;
    material.onBeforeCompile = shader => {
      shader.uniforms.hairBend = bend;
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\n' + shaderFunction)
        .replace('#include <morphnormal_vertex>', `
          #include <morphnormal_vertex>
          mat3 strand=strandRotation(position);
          objectNormal=strand*objectNormal;`)
        .replace('#include <morphtarget_vertex>', `
          #include <morphtarget_vertex>
          vec3 root=vec3(.025,.868,.0015);
          transformed=root+strand*(transformed-root);`);
      shader.fragmentShader = shader.fragmentShader.replace(
        'vec3 totalDiffuse = reflectedLight.directDiffuse + reflectedLight.indirectDiffuse;',
        `vec3 totalDiffuse = reflectedLight.directDiffuse + reflectedLight.indirectDiffuse;
        float hairLuma = dot(totalDiffuse, vec3(.2126, .7152, .0722));
        float hairShadow = 1. - smoothstep(.06, .45, hairLuma);
        totalDiffuse = mix(totalDiffuse, totalDiffuse * vec3(.88, .95, .93), .26 * hairShadow);`
      );
    };
    material.customProgramCacheKey = () => front ? 'bangs-harmonized' : 'long-hair-harmonized';
    return material;
  }

  function update(forward, dt, enabled) {
    orientation.set(Math.atan2(forward.x, forward.z), Math.asin(T.MathUtils.clamp(forward.y, -1, 1)));
    if (!initialized || !enabled) {
      trailing.copy(orientation);
      initialized = true;
    }
    trailing.lerp(orientation, 1 - Math.exp(-7 * dt));
    bend.value.set(
      T.MathUtils.clamp(trailing.x - orientation.x, -.12, .12),
      T.MathUtils.clamp(trailing.y - orientation.y, -.085, .085)
    );
  }

  return {materialFor, update, reset() { initialized = false; bend.value.set(0, 0); }};
}
