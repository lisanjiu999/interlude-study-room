import * as T from 'three';

// Wind endpoints are Cycles renders of the same meshes at rest and under bending.
export async function riverSurface() {
  const textures = new T.TextureLoader();
  const data = await Promise.all(['sofa', 'computer'].map(async name => {
    const url = '/scene/' + name;
    const [mask, image, wind, flow] = await Promise.all([
      textures.loadAsync(url + '-current.png'),
      textures.loadAsync(url + '.webp'),
      textures.loadAsync(url + '-wind.webp'),
      textures.loadAsync(url + '-flow.png')
    ]);
    mask.generateMipmaps = false;
    mask.magFilter = mask.minFilter = T.LinearFilter;
    image.colorSpace = wind.colorSpace = T.SRGBColorSpace;
    flow.minFilter = flow.magFilter = T.LinearFilter;
    flow.generateMipmaps = false;
    return [name, {mask, image, wind, flow}];
  }));
  const sets = Object.fromEntries(data);
  const u = {
    plate: {value: null},
    water: {value: null},
    gustPlate: {value: null},
    field: {value: null},
    crop: {value: new T.Vector4()},
    time: {value: 0},
    windBoost: {value: 1}
  };
  const material = new T.ShaderMaterial({
    uniforms: u,
    depthWrite: false,
    depthTest: false,
    vertexShader: `varying vec2 planeUV; void main(){planeUV=uv;gl_Position=vec4(position.xy,0.,1.);}`,
    fragmentShader: `varying vec2 planeUV;
      uniform vec4 crop;
      uniform float time, windBoost;
      uniform sampler2D plate, water, gustPlate, field;
      vec2 windUV(vec2 uv){return vec2(uv.x,(uv.y-.4)/.6);}
      vec2 decodeFlow(vec2 rg){return (rg*255.-128.)/6.*vec2(1./1920.,-1./1200.);}
      void main(){
        vec2 uv = planeUV * crop.xy + crop.zw;
        vec3 currentMap = texture2D(water, uv).rgb;
        float a = smoothstep(.12, .88, currentMap.b);
        vec2 w = windUV(uv);
        vec3 from = texture2D(field, vec2(w.x, .5 + .5 * clamp(w.y, 0., 1.))).rgb;
        float foliage = from.b * step(.4, uv.y);
        if(max(a, foliage) < .005) discard;
        vec3 color = texture2D(plate, uv).rgb;
        if(foliage > .005){
          float speed = mix(.92, 1.55, clamp(windBoost - .6, 0., 1.));
          float front = time * .89 * speed + uv.x * 7.4 + uv.y * 2.6;
          float sway = .48 + (.31 * sin(front) + .14 * sin(time * 1.61 * speed + uv.x * 15. - uv.y * 6.)
            + .055 * sin(time * 2.93 * speed + uv.x * 33. + uv.y * 24.)) * clamp(windBoost, .65, 1.35);
          float t = clamp(sway, 0., 1.);
          vec2 to = texture2D(field, vec2(w.x, .5 * clamp(w.y, 0., 1.))).rg;
          vec3 calm = texture2D(plate, uv - t * decodeFlow(from.rg)).rgb;
          vec3 bent = texture2D(gustPlate, windUV(uv - (1. - t) * decodeFlow(to))).rgb;
          color = mix(color, mix(calm, bent, t), foliage);
        }
        if(a > .001){
          float wave = sin(uv.y * 315. + uv.x * 48. - time * 2.5 + .8 * sin(uv.x * 28. - time * .4));
          vec2 flowUv = (currentMap.rg * 255. - 128.) / 2048.;
          float strength = smoothstep(.0002, .012, length(flowUv));
          vec2 ripple = vec2(.0014 * wave, .0007 * sin(uv.x * 124. + uv.y * 137. - time * 1.9)) * strength;
          float phase = fract(time * .16 + uv.y * 1.2);
          vec2 drift = .64 * flowUv * a;
          vec3 first = texture2D(plate, uv + ripple * a - drift * (phase - .5)).rgb;
          vec3 second = texture2D(plate, uv + ripple * a - drift * (fract(phase + .5) - .5)).rgb;
          vec3 current = mix(first, second, abs(phase * 2. - 1.));
          color = mix(color, current * (1. + wave * .028 * strength), a * .96);
        }
        gl_FragColor = vec4(color, 1.);
        #include <colorspace_fragment>
      }`
  });
  const mesh = new T.Mesh(new T.PlaneGeometry(2, 2), material);
  mesh.frustumCulled = false;
  mesh.renderOrder = -6;
  let phaseTime = 0, lastNow = 0;

  return {
    mesh,
    update(seat, w, h, left, top, width, height) {
      u.plate.value = sets[seat].image;
      u.water.value = sets[seat].mask;
      u.gustPlate.value = sets[seat].wind;
      u.field.value = sets[seat].flow;
      u.crop.value.set(width / w, height / h, -left / w, 1 + (top - height) / h);
    },
    tick(now, motion, windLevel = 0.25) {
      mesh.visible = motion;
      const dt = lastNow ? Math.min((now - lastNow) * 0.001, 0.1) : 0;
      lastNow = now;
      const boost = 0.72 + T.MathUtils.clamp(windLevel, 0, 1) * 0.85;
      u.windBoost.value = boost;
      phaseTime += dt * (0.9 + T.MathUtils.clamp(windLevel, 0, 1) * 0.45);
      u.time.value = phaseTime;
    },
    dispose() {
      mesh.geometry.dispose();
      material.dispose();
      for (const set of Object.values(sets)) Object.values(set).forEach(texture => texture.dispose());
    }
  };
}
