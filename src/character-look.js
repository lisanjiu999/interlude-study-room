import * as T from 'three';

const ROOM_AMBIENT_TINT = new T.Color(0xe7e5dc);
const harmonizedMaterials = new WeakSet();

export function createCharacterAtmosphere() {
  const uniforms = {
    uNight: {value: 0},
    uDusk: {value: 0},
    uDawn: {value: 0},
    uLampPulse: {value: 0},
    uSeatComputer: {value: 0}
  };
  return {
    uniforms,
    update({night = 0, dusk = 0, dawn = 0, lampPulse = 0, seatComputer = 0} = {}) {
      uniforms.uNight.value = T.MathUtils.clamp(night, 0, 1);
      uniforms.uDusk.value = T.MathUtils.clamp(dusk, 0, 1);
      uniforms.uDawn.value = T.MathUtils.clamp(dawn, 0, 1);
      uniforms.uLampPulse.value = T.MathUtils.clamp(lampPulse, 0, 1);
      uniforms.uSeatComputer.value = T.MathUtils.clamp(seatComputer, 0, 1);
    }
  };
}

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

function attachRoomColorHarmony(mat, cacheTag, extraFragment = '', outfitPalette = null, charAtmo = null) {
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
    if (charAtmo) {
      shader.uniforms.uNight = charAtmo.uniforms.uNight;
      shader.uniforms.uDusk = charAtmo.uniforms.uDusk;
      shader.uniforms.uDawn = charAtmo.uniforms.uDawn;
      shader.uniforms.uLampPulse = charAtmo.uniforms.uLampPulse;
      shader.uniforms.uSeatComputer = charAtmo.uniforms.uSeatComputer;
      shader.vertexShader = 'varying float vSeatWorldY;\n' + shader.vertexShader.replace(
        '#include <project_vertex>',
        '#include <project_vertex>\nvSeatWorldY = (modelMatrix * vec4(transformed, 1.0)).y;'
      );
      shader.fragmentShader =
        'uniform float uNight;\nuniform float uDusk;\nuniform float uDawn;\nuniform float uLampPulse;\nuniform float uSeatComputer;\nvarying float vSeatWorldY;\n' +
        shader.fragmentShader;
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
        ${charAtmo ? `
        // Subtle seat-cushion contact AO so the skirt/torso settles physically into the sofa/chair.
        float seatBand = mix(0.62, 0.72, uSeatComputer);
        float seatContact = (1.0 - smoothstep(seatBand - 0.14, seatBand + 0.10, vSeatWorldY)) * smoothstep(seatBand - 0.34, seatBand - 0.12, vSeatWorldY);
        float downFacing = smoothstep(0.35, -0.55, normalize(vNormal).y);
        float contactAO = clamp(seatContact * (0.45 + 0.55 * downFacing), 0.0, 1.0);
        totalDiffuse *= mix(vec3(1.0), vec3(0.66, 0.64, 0.68), contactAO * 0.44);

        // Dusk & Night cinematic fusion: suppress bright white cutout glare, cool shadows, add warm lamp rim.
        float baseLuma = dot(diffuseColor.rgb, vec3(.2126, .7152, .0722));
        float whiteSuppress = mix(1.0, mix(0.84, 0.54, smoothstep(0.32, 0.85, baseLuma)), uNight);
        vec3 nrm = normalize(vNormal);
        float rim = pow(1.0 - abs(dot(nrm, vec3(0.0, 0.0, 1.0))), 2.6);
        float lampSide = smoothstep(-0.35, 0.75, nrm.y * 0.65 + nrm.x * 0.45);
        vec3 nightCool = mix(vec3(0.54, 0.66, 0.88), vec3(1.05, 0.84, 0.62), lampSide * 0.62);
        vec3 duskTone = mix(vec3(0.86, 0.78, 0.88), vec3(1.08, 0.90, 0.72), lampSide * 0.72);
        totalDiffuse *= whiteSuppress;
        totalDiffuse = mix(totalDiffuse, totalDiffuse * duskTone, uDusk * 0.58);
        totalDiffuse = mix(totalDiffuse, totalDiffuse * nightCool, uNight * 0.76);
        totalDiffuse = mix(totalDiffuse, totalDiffuse * vec3(1.02, 0.96, 0.98), uDawn * 0.30);
        // Warm golden rim from reading/desk lamp at dusk & night (plus gentle pulse on focus rituals)
        float warmRimStrength = (uNight * 0.24 + uDusk * 0.16 + uLampPulse * 0.22) * rim * (0.35 + 0.65 * lampSide);
        totalDiffuse += vec3(1.0, 0.74, 0.38) * warmRimStrength * (0.35 + 0.65 * diffuseColor.rgb);
        // Soft laptop-screen bounce on upper outfit at the computer desk during dusk/night
        float upperChest = smoothstep(0.86, 1.16, vSeatWorldY);
        float screenBounce = uSeatComputer * upperChest * max(uNight * 0.95, uDusk * 0.48) * smoothstep(-0.2, 0.75, nrm.z * 0.6 + nrm.y * 0.25 + 0.35);
        totalDiffuse += vec3(0.68, 0.82, 0.96) * screenBounce * 0.085;
        ` : ''}
      }`
    );
  };
  mat.customProgramCacheKey = () => `${prevKey}|${cacheTag}${outfitPalette ? '|outfit-palette' : ''}${charAtmo ? '|char-atmo' : ''}`;
}

export function outfitMaterial(mat, roomId, outfitPalette = null, charAtmo = null) {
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
    attachRoomColorHarmony(mat, 'outfit-button-harmonized', '', outfitPalette, charAtmo);
    return mat;
  }

  // Soften bright anime whites/blues so the figure settles into the rainy-day Cycles plate.
  if (mat.color) mat.color.multiply(ROOM_AMBIENT_TINT);

  if (/Tripo_legs/.test(mat.name)) {
    // Stockings and pumps share a texture atlas. Isolate the dark leather in bind space.
    mat.envMapIntensity = .22;
    const prevCompile = mat.onBeforeCompile;
    mat.onBeforeCompile = function (shader, renderer) {
      prevCompile?.call(this, shader, renderer);
      if (charAtmo) {
        shader.uniforms.uNight = charAtmo.uniforms.uNight;
        shader.uniforms.uDusk = charAtmo.uniforms.uDusk;
      }
      shader.vertexShader = 'varying float footHeight;\n' + shader.vertexShader.replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\nfootHeight=position.y;'
      );
      shader.fragmentShader =
        (charAtmo ? 'uniform float uNight;\nuniform float uDusk;\n' : '') +
        'varying float footHeight;\n' + shader.fragmentShader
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
          totalDiffuse = mix(totalDiffuse, totalDiffuse * vec3(.90, .95, .93), .30 * legShadow);
          ${charAtmo ? `
          // Suppress stark white stockings under the table at night & warm-tint at dusk
          totalDiffuse *= mix(vec3(1.0), vec3(0.46, 0.48, 0.56), uNight * 0.88);
          totalDiffuse *= mix(vec3(1.0), vec3(0.96, 0.84, 0.72), uDusk * 0.45);
          ` : ''}`
        );
      if (roomId === 'whale-sunroom') {
        // The light probe is sampled at chest height. Below the low table the
        // oak top obscures progressively more of the sky as the knees approach it.
        shader.vertexShader = 'varying float tableOcclusion;\n' + shader.vertexShader.replace(
          '#include <project_vertex>', `#include <project_vertex>
          vec3 legPosition = (modelMatrix * vec4(transformed,1.)).xyz;
          float radius = length(legPosition.xz - vec2(-.52,-1.20));
          tableOcclusion = (1. - smoothstep(.18,.38,radius)) * smoothstep(.03,.58,legPosition.y);`
        );
        shader.fragmentShader = 'varying float tableOcclusion;\n' + shader.fragmentShader.replace(
          '#include <opaque_fragment>', `outgoingLight *= mix(vec3(1.),vec3(.32,.35,.43),tableOcclusion);
          #include <opaque_fragment>`
        );
      }
    };
    mat.customProgramCacheKey = () => `tripo-legs-harmonized${charAtmo ? '|char-atmo' : ''}`;
    return mat;
  }

  const isEye = /Iris|EyeWhite/.test(mat.name);
  if (/Tripo_torso|Tripo_sleeves|CuffHand|Tripo_skirt/.test(mat.name) && mat.isMeshPhysicalMaterial) {
    mat.sheen = .26;
    mat.sheenColor.set(0x9ca49f);
    mat.sheenRoughness = .88;
    mat.envMapIntensity = .14;
    attachRoomColorHarmony(mat, 'outfit-cloth-harmonized', '', outfitPalette, charAtmo);
    return mat;
  }

  mat.envMapIntensity = Math.min(mat.envMapIntensity ?? .22, .22);
  attachRoomColorHarmony(mat, 'outfit-default-harmonized', '', isEye ? null : outfitPalette, isEye ? null : charAtmo);
  return mat;
}

// Coordinates in the artist's bind mesh: +X faces forward and Z crosses the cheeks.
// A broad continuous cheek field removes triangle-sized patches in the facial shadow.
// The lip and jaw keep part of their sculpted normal and their original morph deltas.
export function skinMaterial(source, charAtmo = null) {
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
    envMapIntensity: .24,
    emissive: color,
    emissiveMap: source.map,
    emissiveIntensity: .018,
    side: T.DoubleSide
  });
  if (face) {
    material.onBeforeCompile = shader => {
      if (charAtmo) {
        shader.uniforms.uNight = charAtmo.uniforms.uNight;
        shader.uniforms.uDusk = charAtmo.uniforms.uDusk;
        shader.uniforms.uLampPulse = charAtmo.uniforms.uLampPulse;
        shader.uniforms.uSeatComputer = charAtmo.uniforms.uSeatComputer;
      }
      shader.vertexShader = 'varying float faceFillWeight;\n' + shader.vertexShader.replace(
        '#include <beginnormal_vertex>',
        `#include <beginnormal_vertex>
        vec3 cheek=normalize(vec3(max(.45,(position.x-.033)/.05),
          (position.y-.874)/.18,(position.z-.0015)/.055));
        float faceWeight=smoothstep(.017,.056,position.x)*smoothstep(.795,.835,position.y);
        faceFillWeight=faceWeight;
        objectNormal=normalize(mix(objectNormal,cheek,.65*faceWeight));`
      );
      // Warm-adaptive skin bounce: stays porcelain in daylight, shifts to cozy amber lamplight at dusk/night.
      shader.fragmentShader =
        (charAtmo ? 'uniform float uNight;\nuniform float uDusk;\nuniform float uLampPulse;\nuniform float uSeatComputer;\n' : '') +
        'varying float faceFillWeight;\n' + shader.fragmentShader.replace(
        'vec3 totalDiffuse = reflectedLight.directDiffuse + reflectedLight.indirectDiffuse;',
        `vec3 totalDiffuse = reflectedLight.directDiffuse + reflectedLight.indirectDiffuse;
        const vec3 luma = vec3(.2126,.7152,.0722);
        float skinLight = dot(totalDiffuse,luma)/max(dot(diffuseColor.rgb,luma),.01);
        float fillScale = ${charAtmo ? 'mix(.21, .11, uNight)' : '.21'};
        float fill = fillScale * faceFillWeight * (1.-smoothstep(.16,.62,skinLight));
        vec3 fillTint = ${charAtmo ? 'mix(vec3(1.01,1.00,1.02), vec3(1.08,0.84,0.62), max(uNight * 0.92, uDusk * 0.72))' : 'vec3(1.01,1.01,1.03)'};
        totalDiffuse += diffuseColor.rgb * fillTint * fill;
        ${charAtmo ? `
        float cheekRim = pow(1.0 - abs(dot(normalize(vNormal), vec3(0.0, 0.0, 1.0))), 2.8);
        totalDiffuse *= mix(vec3(1.0), vec3(0.84, 0.74, 0.66), uNight * 0.55);
        totalDiffuse *= mix(vec3(1.0), vec3(1.04, 0.90, 0.76), uDusk * 0.42);
        totalDiffuse += vec3(1.0, 0.76, 0.44) * cheekRim * (uNight * 0.16 + uDusk * 0.12 + uLampPulse * 0.14);
        // Gentle cool-warm laptop screen glow on cheeks when studying at the desk in the evening
        float deskScreenGlow = uSeatComputer * faceFillWeight * max(uNight * 0.9, uDusk * 0.45);
        totalDiffuse += vec3(0.76, 0.86, 0.98) * deskScreenGlow * 0.075;
        ` : ''}`
      );
    };
    material.customProgramCacheKey = () => `face-skin-harmonized${charAtmo ? '|char-atmo-v2' : ''}`;
  } else if (charAtmo) {
    material.onBeforeCompile = shader => {
      shader.uniforms.uNight = charAtmo.uniforms.uNight;
      shader.uniforms.uDusk = charAtmo.uniforms.uDusk;
      shader.fragmentShader = 'uniform float uNight;\nuniform float uDusk;\n' + shader.fragmentShader.replace(
        'vec3 totalDiffuse = reflectedLight.directDiffuse + reflectedLight.indirectDiffuse;',
        `vec3 totalDiffuse = reflectedLight.directDiffuse + reflectedLight.indirectDiffuse;
        totalDiffuse *= mix(vec3(1.0), vec3(0.80, 0.70, 0.62), uNight * 0.58);
        totalDiffuse *= mix(vec3(1.0), vec3(1.04, 0.90, 0.78), uDusk * 0.36);`
      );
    };
    material.customProgramCacheKey = () => 'limb-skin-harmonized|char-atmo';
  }
  return material;
}

// Bend from the bound roots toward the tips before skinning. The two hair meshes
// have different lengths and share the same source material, so use separate uniforms.
export function hairFollowThrough(charAtmo = null) {
  const bend = {value: new T.Vector2()};
  const orientation = new T.Vector2(), trailing = new T.Vector2();
  let initialized = false;

  function materialFor(mesh, source) {
    const material = source.clone();
    material.roughness = .74;
    material.metalness = 0;
    material.envMapIntensity = .22;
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
      if (charAtmo) {
        shader.uniforms.uNight = charAtmo.uniforms.uNight;
        shader.uniforms.uDusk = charAtmo.uniforms.uDusk;
        shader.uniforms.uLampPulse = charAtmo.uniforms.uLampPulse;
      }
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
      shader.fragmentShader =
        (charAtmo ? 'uniform float uNight;\nuniform float uDusk;\nuniform float uLampPulse;\n' : '') +
        shader.fragmentShader.replace(
        'vec3 totalDiffuse = reflectedLight.directDiffuse + reflectedLight.indirectDiffuse;',
        `vec3 totalDiffuse = reflectedLight.directDiffuse + reflectedLight.indirectDiffuse;
        float hairLuma = dot(totalDiffuse, vec3(.2126, .7152, .0722));
        float hairShadow = 1. - smoothstep(.06, .45, hairLuma);
        totalDiffuse = mix(totalDiffuse, totalDiffuse * vec3(.88, .95, .93), .26 * hairShadow);
        ${charAtmo ? `
        // Desaturate and calm bright cobalt hair in dim lamplight, adding a warm gold rim along outer strands
        vec3 nrm = normalize(vNormal);
        float rim = pow(1.0 - abs(dot(nrm, vec3(0.0, 0.0, 1.0))), 2.4);
        float topLamp = smoothstep(-0.2, 0.85, nrm.y * 0.7 + nrm.x * 0.3);
        vec3 hairGray = vec3(dot(totalDiffuse, vec3(.2126, .7152, .0722)));
        totalDiffuse = mix(totalDiffuse, hairGray * vec3(0.56, 0.66, 0.88), uNight * 0.48);
        totalDiffuse = mix(totalDiffuse, hairGray * vec3(0.92, 0.84, 0.80), uDusk * 0.24);
        totalDiffuse *= mix(vec3(1.0), vec3(0.46, 0.50, 0.64), uNight * 0.84);
        totalDiffuse *= mix(vec3(1.0), vec3(1.04, 0.86, 0.72), uDusk * 0.48);
        totalDiffuse += vec3(1.0, 0.76, 0.42) * rim * (0.28 + 0.72 * topLamp) * (uNight * 0.32 + uDusk * 0.20 + uLampPulse * 0.24);
        ` : ''}`
      );
    };
    material.customProgramCacheKey = () => `${front ? 'bangs-harmonized' : 'long-hair-harmonized'}${charAtmo ? '|char-atmo' : ''}`;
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
