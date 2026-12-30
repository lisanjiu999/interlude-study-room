import * as T from 'three';

function createWindowsillHydrangea() {
  const group = new T.Group();
  group.name = 'WindowsillHydrangea';
  // Rooted inside the terracotta pot on the wooden windowsill (sofa sunroom view).
  group.position.set(-1.255, 0.576, -1.515);

  const stemGeo = new T.CylinderGeometry(0.0035, 0.0048, 0.095, 6);
  const leafGeo = new T.SphereGeometry(0.028, 10, 7);
  leafGeo.scale(1.35, 0.24, 0.78);
  const floretGeo = new T.SphereGeometry(0.017, 9, 7);
  const wingGeo = new T.CircleGeometry(0.011, 8);

  const stemMat = new T.MeshStandardMaterial({color: 0x3b6b4c, roughness: 0.85, metalness: 0});
  const leafMat = new T.MeshStandardMaterial({color: 0x4c845f, roughness: 0.78, metalness: 0});
  const petalPalette = [0x6e9ee3, 0x84b4ee, 0x9aa4e8, 0xb2cbf7, 0x7a96dc];
  const petalMats = petalPalette.map(hex => new T.MeshStandardMaterial({
    color: hex,
    roughness: 0.68,
    metalness: 0
  }));
  const butterflyMat = new T.MeshBasicMaterial({
    color: 0xfff8e8,
    side: T.DoubleSide,
    transparent: true,
    opacity: 0.92
  });

  const foliage = new T.Group();
  const stems = [
    {x: 0, z: 0, h: 1.0, rx: 0.04, rz: -0.05},
    {x: -0.014, z: 0.01, h: 0.82, rx: 0.16, rz: 0.18},
    {x: 0.014, z: -0.009, h: 0.86, rx: -0.14, rz: -0.16}
  ];
  for (const s of stems) {
    const m = new T.Mesh(stemGeo, stemMat);
    m.scale.set(1, s.h, 1);
    m.position.set(s.x, 0.046 * s.h, s.z);
    m.rotation.set(s.rx, 0, s.rz);
    foliage.add(m);
  }
  const leaves = [
    {pos: [-0.032, 0.036, 0.016], rot: [0.35, 0.4, 0.55]},
    {pos: [0.034, 0.038, -0.012], rot: [-0.28, -0.3, -0.52]},
    {pos: [-0.012, 0.044, -0.032], rot: [-0.42, 1.2, 0.25]},
    {pos: [0.016, 0.046, 0.032], rot: [0.44, -1.1, -0.22]},
    {pos: [-0.024, 0.062, -0.016], rot: [-0.22, 0.8, 0.42]},
    {pos: [0.024, 0.064, 0.018], rot: [0.24, -0.7, -0.38]}
  ];
  for (const l of leaves) {
    const m = new T.Mesh(leafGeo, leafMat);
    m.position.set(...l.pos);
    m.rotation.set(...l.rot);
    foliage.add(m);
  }

  const blossoms = new T.Group();
  blossoms.position.set(0, 0.095, 0);
  const florets = [
    [0, 0.022, 0, 1.22, 1],
    [-0.022, 0.014, 0.014, 1.05, 0],
    [0.022, 0.015, -0.012, 1.06, 2],
    [0.016, 0.018, 0.02, 0.96, 3],
    [-0.018, 0.017, -0.018, 0.98, 4],
    [-0.031, 0.002, -0.004, 0.90, 0],
    [0.030, 0.003, 0.008, 0.92, 2],
    [0.002, 0.004, 0.030, 0.88, 1],
    [-0.004, 0.005, -0.029, 0.86, 3],
    [0.008, 0.034, -0.006, 0.84, 3],
    [-0.010, 0.032, 0.008, 0.82, 1],
    [0.020, -0.004, -0.022, 0.78, 4]
  ];
  for (const [x, y, z, s, matIdx] of florets) {
    const m = new T.Mesh(floretGeo, petalMats[matIdx % petalMats.length]);
    m.position.set(x, y, z);
    m.scale.setScalar(s);
    blossoms.add(m);
  }

  const butterfly = new T.Group();
  const leftWing = new T.Mesh(wingGeo, butterflyMat);
  leftWing.position.set(-0.008, 0, 0);
  leftWing.scale.set(1.0, 1.25, 1.0);
  const rightWing = new T.Mesh(wingGeo, butterflyMat);
  rightWing.position.set(0.008, 0, 0);
  rightWing.scale.set(1.0, 1.25, 1.0);
  butterfly.add(leftWing, rightWing);
  butterfly.position.set(0.055, 0.145, 0.028);
  butterfly.visible = false;

  group.add(foliage, blossoms, butterfly);

  const dayStem = new T.Color(0x3b6b4c);
  const nightStem = new T.Color(0x162924);
  const dayLeaf = new T.Color(0x4c845f);
  const nightLeaf = new T.Color(0x1c352f);
  const dayPetals = petalPalette.map(hex => new T.Color(hex));
  const nightPetals = petalPalette.map(hex => new T.Color(hex).multiplyScalar(0.32));
  const budColor = new T.Color(0x5f8f69);

  function update(t, wind, night, bloom) {
    const b = T.MathUtils.clamp(bloom, 0, 1);
    const leafScale = T.MathUtils.lerp(0.36, 1.0, T.MathUtils.smoothstep(b, 0.0, 0.45));
    foliage.scale.setScalar(leafScale);

    const blossomScale = T.MathUtils.smoothstep(b, 0.12, 0.96);
    blossoms.visible = blossomScale > 0.01;
    blossoms.scale.setScalar(Math.max(0.001, blossomScale));

    const sway = Math.sin(t * 1.45) * 0.035 * (0.35 + wind);
    group.rotation.z = sway;
    group.rotation.x = Math.cos(t * 1.1) * 0.02 * (0.35 + wind);

    stemMat.color.copy(dayStem).lerp(nightStem, night);
    leafMat.color.copy(dayLeaf).lerp(nightLeaf, night);
    const colorFlush = T.MathUtils.smoothstep(b, 0.22, 0.85);
    for (let i = 0; i < petalMats.length; i++) {
      petalMats[i].color.copy(budColor).lerp(dayPetals[i], colorFlush).lerp(nightPetals[i], night * 0.88);
    }

    const showButterfly = b >= 0.92;
    butterfly.visible = showButterfly;
    if (showButterfly) {
      const flap = 0.22 + 0.65 * Math.abs(Math.sin(t * 5.8));
      leftWing.rotation.y = flap;
      rightWing.rotation.y = -flap;
      butterfly.position.set(
        0.048 + Math.sin(t * 0.9) * 0.018,
        0.138 + Math.sin(t * 1.7) * 0.014,
        0.024 + Math.cos(t * 1.1) * 0.014
      );
      butterfly.rotation.y = 0.55 + Math.sin(t * 0.8) * 0.35;
      butterflyMat.opacity = T.MathUtils.lerp(0.92, 0.48, night);
    }
  }

  function dispose() {
    stemGeo.dispose();
    leafGeo.dispose();
    floretGeo.dispose();
    wingGeo.dispose();
    stemMat.dispose();
    leafMat.dispose();
    petalMats.forEach(m => m.dispose());
    butterflyMat.dispose();
  }

  return {group, update, dispose};
}

// Geometry exported in the same metre coordinates as the depth-only room.
export async function hydrangeas() {
  const reply = await fetch('/scene/hydrangeas.bin');
  if (!reply.ok) throw Error('Hydrangea mesh unavailable');
  const data = await reply.arrayBuffer();
  const count = new DataView(data).getUint32(0, true);
  const v = new T.InterleavedBuffer(new Float32Array(data, 4, count * 9), 9);
  const geometry = new T.BufferGeometry();
  for (const [key, offset] of [['position', 0], ['hue', 3], ['stem', 6]]) {
    geometry.setAttribute(key, new T.InterleavedBufferAttribute(v, 3, offset));
  }
  geometry.setIndex(new T.BufferAttribute(new Uint32Array(data, 4 + count * 36), 1));
  geometry.computeVertexNormals();
  const uniforms = {
    clock: {value: 0},
    breeze: {value: 0},
    dusk: {value: 0},
    bloom: {value: 0}
  };
  const material = new T.ShaderMaterial({
    uniforms,
    side: T.DoubleSide,
    vertexShader: `
      attribute vec3 hue,stem;
      uniform float clock,breeze,bloom;
      varying vec3 tint,vNormalWorld;
      varying float kind;
      void main() {
        vec3 p=position;
        float h=stem.x;
        float phase=clock*1.34+stem.y*23.;
        float gust=.55*sin(phase)+.24*sin(1.61*phase+1.)+.21*sin(phase*.41);
        float bend=h*h*stem.y*breeze;
        p.z+=bend*.107*gust;
        p.x+=bend*.029*sin(phase*.84);
        p.y-=bend*.006*gust*gust;
        if (stem.z>.9) p.y+=bend*.048*sin(phase*2.1+position.z*21.);
        // Flower petals (stem.z == 0.0) softly lift and unfurl as bloom rises from 0 to 1.
        if (stem.z<.25) {
          p.y-=(1.-bloom)*.028*h;
        }
        tint=hue;kind=stem.z;vNormalWorld=normal;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
      }`,
    fragmentShader: `
      uniform float dusk,bloom;
      varying vec3 tint,vNormalWorld;
      varying float kind;
      void main(){
        vec3 N=normalize(vNormalWorld);
        float light=dot(N,normalize(vec3(-.86,.56,-.26)));
        float soft=smoothstep(-.35,.66,light);
        vec3 sun=mix(vec3(.70,.80,1.),vec3(1.21,1.19,1.14),soft);
        vec3 shade=vec3(.094,.122,.21)+vec3(.24,.155,.067)*smoothstep(-.12,.81,N.x);
        vec3 reflected=mix(sun,shade,dusk);
        vec3 baseTint=tint;
        if (kind<.25) {
          // Day 0-3: lush green flower buds; Day 4-6: flush into vibrant blue-lavender hydrangea blossoms.
          vec3 budGreen=vec3(.14,.25,.12)+tint*.10;
          vec3 fullBloom=tint*mix(.95,1.14,soft);
          baseTint=mix(budGreen,fullBloom,smoothstep(.04,.96,bloom));
        }
        gl_FragColor=vec4(baseTint*reflected*(kind>.8?.89:1.),1.);
        #include <colorspace_fragment>
      }`
  });
  const bushMesh = new T.Mesh(geometry, material);
  bushMesh.name = 'Hydrangeas';
  bushMesh.renderOrder = -1;

  const sillPot = createWindowsillHydrangea();
  const root = new T.Group();
  root.name = 'HydrangeaGrowthGroup';
  root.add(bushMesh, sillPot.group);

  let currentBloom = 0;

  return {
    mesh: root,
    update(t, wind, night, targetBloom = 1) {
      const target = T.MathUtils.clamp(targetBloom, 0, 1);
      currentBloom += (target - currentBloom) * 0.12;
      if (Math.abs(target - currentBloom) < 0.002) currentBloom = target;
      uniforms.clock.value = t;
      uniforms.breeze.value = wind;
      uniforms.dusk.value = night;
      uniforms.bloom.value = currentBloom;
      sillPot.update(t, wind, night, currentBloom);
    },
    dispose() {
      geometry.dispose();
      material.dispose();
      sillPot.dispose();
    }
  };
}
