import * as T from 'three';

// Geometry exported in the same metre coordinates as the depth-only room.
// Uses only the calibrated Cycles hydrangea mesh (no primitive sphere clusters)
// with rich foliage shading so Day 0-3 buds look natural rather than flat chalky blobs.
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
      varying vec3 tint,vNormalWorld,vPosWorld;
      varying float kind,vHeight;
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
        if (stem.z<.25) {
          p.y-=(1.-bloom)*.022*h;
        }
        tint=hue;kind=stem.z;vNormalWorld=normal;vPosWorld=p;vHeight=h;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
      }`,
    fragmentShader: `
      uniform float dusk,bloom;
      varying vec3 tint,vNormalWorld,vPosWorld;
      varying float kind,vHeight;
      void main(){
        vec3 N=normalize(vNormalWorld);
        // Sunlit directional contrast + micro petal depth so foliage never reads flat
        float light=dot(N,normalize(vec3(-.82,.62,-.24)));
        float soft=smoothstep(-.42,.72,light);
        float rim=pow(1.-abs(dot(N,vec3(.62,.22,.75))),2.2);
        float ao=mix(.64,1.06,clamp(vHeight*.85+N.y*.35+.25,0.,1.));
        vec3 sun=mix(vec3(.56,.68,.84),vec3(1.18,1.15,1.08),soft)+vec3(.12,.14,.10)*rim*soft;
        vec3 shade=vec3(.072,.102,.185)+vec3(.28,.165,.065)*smoothstep(-.18,.82,N.x);
        vec3 reflected=mix(sun,shade,dusk)*ao;
        vec3 baseTint=tint;
        if (kind<.25) {
          // Preserve subtle botanical hue variation even before full bloom so clusters stay organic
          float tintLuma=dot(tint,vec3(.299,.587,.114));
          vec3 budBotanical=mix(vec3(.12,.27,.17),vec3(.24,.44,.30),clamp(tintLuma*1.4,0.,1.))*mix(.84,1.12,soft);
          budBotanical=mix(budBotanical,tint*.78,.28);
          vec3 fullBloom=tint*mix(.88,1.14,soft);
          baseTint=mix(budBotanical,fullBloom,smoothstep(.04,.96,bloom));
        } else {
          baseTint=tint*mix(.84,1.08,soft);
        }
        gl_FragColor=vec4(baseTint*reflected*(kind>.8?.89:1.),1.);
        #include <colorspace_fragment>
      }`
  });
  const bushMesh = new T.Mesh(geometry, material);
  bushMesh.name = 'Hydrangeas';
  bushMesh.renderOrder = -1;

  let currentBloom = 0;
  let rustleBoost = 0;

  return {
    mesh: bushMesh,
    triggerRustle(strength = 1.45) {
      rustleBoost = Math.max(rustleBoost, T.MathUtils.clamp(strength, 0.3, 2.2));
    },
    update(t, wind, night, targetBloom = 1, dt = 1 / 30) {
      const target = T.MathUtils.clamp(targetBloom, 0, 1);
      currentBloom += (target - currentBloom) * 0.12;
      if (Math.abs(target - currentBloom) < 0.002) currentBloom = target;
      if (rustleBoost > 0.002) {
        rustleBoost = Math.max(0, rustleBoost * Math.exp(-Math.max(0.001, dt) * 2.4) - 0.004);
      } else {
        rustleBoost = 0;
      }
      uniforms.clock.value = t + rustleBoost * 0.45;
      uniforms.breeze.value = wind + rustleBoost;
      uniforms.dusk.value = night;
      uniforms.bloom.value = currentBloom;
    },
    dispose() {
      geometry.dispose();
      material.dispose();
    }
  };
}
