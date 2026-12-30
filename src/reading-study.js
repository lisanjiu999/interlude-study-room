/** Keep the original skin, morph targets, hair dynamics and shadow passes.
 * Shape the lit result in linear space, before the renderer applies ACES. */
export function readingLightStudy(model) {
  const amount = {value: 0};
  const night = {value: 0};
  const seen = new Set();
  model.traverse(mesh => {
    if (!mesh.isMesh) return;
    for (const mat of [].concat(mesh.material)) {
      if (!mat.isMeshStandardMaterial || seen.has(mat)) continue;
      seen.add(mat);
      const face = /Head_Skin/.test(mat.name);
      const eye = /Iris_/.test(mat.name);
      const skin = /Head_Skin|Arm_Skin|Hand_Skin/.test(mat.name);
      const hair = /^Hair/.test(mesh.name) || /Hair/.test(mat.name);
      if (!eye && !skin && !hair && !/Tripo_torso|Tripo_sleeves|CuffHand|Tripo_skirt/.test(mat.name)) continue;
      const kind = face ? 'face' : eye ? 'eye' : skin ? 'skin' : hair ? 'hair' : 'cloth';
      const compile = mat.onBeforeCompile;
      const key = mat.customProgramCacheKey();
      mat.customProgramCacheKey = () => key + '|reading-' + kind;
      mat.onBeforeCompile = function(shader, renderer) {
        compile.call(this,shader,renderer);
        shader.uniforms.readingDay = amount;
        shader.uniforms.readingNight = night;
        shader.vertexShader = 'varying vec3 atBind;\n' + shader.vertexShader.replace(
          '#include <begin_vertex>', '#include <begin_vertex>\natBind = position;'
        );
        shader.fragmentShader = 'varying vec3 atBind; uniform float readingNight; uniform float readingDay;\n' + shader.fragmentShader.replace(
          '#include <opaque_fragment>', `
          {
            vec3 albedo = diffuseColor.rgb;
            vec3 weights = vec3(.213,.715,.072);
            float lit = dot(outgoingLight,weights)/max(.035,dot(albedo,weights));
            float mid = smoothstep(.32,.49,lit);
            float sun = smoothstep(.87,1.15,lit);
            float rim = 1.0 - abs(dot(normal,normalize(vViewPosition)));
            vec3 tint = mix(vec3(.82,.86,1.),vec3(1.04,1.01,.98),mid);
            vec3 painted = albedo * tint * (.40 + .32*mid + .29*sun);
            ${skin ? `
              painted = albedo * mix(vec3(.78,.62,.62),vec3(1.16,1.07,1.),smoothstep(.19,.71,lit));
              painted += vec3(.062,.028,.019);
            ` : hair ? `
              painted += vec3(.028,.065,.12)*(.37 + .63*mid);
              painted += vec3(.05,.092,.12)*smoothstep(.57,.94,normal.y);
              painted *= 1. - .34*smoothstep(.65,.96,rim);
            ` : `
              painted += vec3(.017,.02,.04)*(1.-smoothstep(.04,.28,dot(albedo,weights)));
              painted *= 1. - .20*smoothstep(.72,.98,rim);
            `}
            outgoingLight = mix(outgoingLight,painted,readingDay * ${eye ? '0.' : skin ? '.63' : '.58'});
            ${face ? `
              vec2 cheek = (vec2(abs(atBind.z-.0015),atBind.y)-vec2(.027,.856))/vec2(.017,.008);
              float blush = exp(-dot(cheek,cheek))*smoothstep(.042,.068,atBind.x);
              outgoingLight *= mix(vec3(1.), vec3(1.1,.83,.8),blush);
              outgoingLight += vec3(.07,.027,.018)*blush;
              outgoingLight += readingNight * (.18*albedo+vec3(.025,.014,.010));
            ` : eye ? `
              outgoingLight = mix(outgoingLight,albedo * vec3(1.18,1.21,1.28),.36-.15*readingNight);
            ` : ''}
          }
          #include <opaque_fragment>`);
      };
    }
  });
  return {day: amount, night};
}
