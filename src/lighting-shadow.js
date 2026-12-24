import * as T from 'three';

// A wide window shadow needs enough PCF taps to avoid visible stippling.
const shadowChunk=T.ShaderChunk.shadowmap_pars_fragment.replace(
  /shadow = \(\s*texture\( shadowMap,[\s\S]*?\) \* 0\.2;/,
  `shadow = 0.0;
   for ( int tap = 0; tap < 24; tap ++ ) {
     shadow += texture( shadowMap, vec3( shadowCoord.xy +
       vogelDiskSample( tap, 24, phi ) * radius, shadowCoord.z ) );
   }
   shadow *= 1.0 / 24.0;`);

const prepared=new WeakSet();
export function softenShadow(material){
  if(prepared.has(material))return;
  prepared.add(material);
  const compile=material.onBeforeCompile,key=material.customProgramCacheKey();
  material.onBeforeCompile=function(shader,renderer){
    compile.call(this,shader,renderer);
    shader.fragmentShader=shader.fragmentShader.replace('#include <shadowmap_pars_fragment>',shadowChunk);
  };
  material.customProgramCacheKey=()=>key+'|window-pcf24';
}
