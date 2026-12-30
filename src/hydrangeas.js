import * as T from 'three';

// Geometry exported in the same metre coordinates as the depth-only room.
export async function hydrangeas() {
  const reply = await fetch('/scene/hydrangeas.bin');
  if (!reply.ok) throw Error('Hydrangea mesh unavailable');
  const data = await reply.arrayBuffer();
  const count = new DataView(data).getUint32(0,true);
  const v = new T.InterleavedBuffer(new Float32Array(data,4,count*9),9);
  const geometry = new T.BufferGeometry();
  for (const [key,offset] of [['position',0],['hue',3],['stem',6]]) {
    geometry.setAttribute(key,new T.InterleavedBufferAttribute(v,3,offset));
  }
  geometry.setIndex(new T.BufferAttribute(new Uint32Array(data,4+count*36),1));
  geometry.computeVertexNormals();
  const uniforms = {clock:{value:0}, breeze:{value:0}, dusk:{value:0}};
  const material=new T.ShaderMaterial({
    uniforms,side:T.DoubleSide,
    vertexShader:`
      attribute vec3 hue,stem;
      uniform float clock,breeze;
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
        tint=hue;kind=stem.z;vNormalWorld=normal;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
      }`,
    fragmentShader:`
      uniform float dusk;
      varying vec3 tint,vNormalWorld;
      varying float kind;
      void main(){
        vec3 N=normalize(vNormalWorld);
        float light=dot(N,normalize(vec3(-.86,.56,-.26)));
        float soft=smoothstep(-.35,.66,light);
        vec3 sun=mix(vec3(.70,.80,1.),vec3(1.21,1.19,1.14),soft);
        vec3 shade=vec3(.094,.122,.21)+vec3(.24,.155,.067)*smoothstep(-.12,.81,N.x);
        vec3 reflected=mix(sun,shade,dusk);
        gl_FragColor=vec4(tint*reflected*(kind>.8?.89:1.),1.);
        #include <colorspace_fragment>
      }`
  });
  const mesh=new T.Mesh(geometry,material);
  mesh.name='Hydrangeas';
  mesh.renderOrder=-1;
  return {mesh,update(t,wind,night){
    uniforms.clock.value=t;
    uniforms.breeze.value=wind;
    uniforms.dusk.value=night;
  },dispose(){geometry.dispose();material.dispose();}};
}
