import * as T from 'three';

// miHoYo / Genshin Impact Stylized Coastal Ocean Shader
// Both masks are ray-traced from the same cameras as the Cycles plates.
// Red = unobstructed sky, blue = exposed sea. Flowers have their own depth.
export async function riverSurface(seats) {
  const loader = new T.TextureLoader();
  async function load(file, srgb = true) {
    const tex = await loader.loadAsync('/scene/' + file);
    if (srgb) tex.colorSpace = T.SRGBColorSpace;
    tex.generateMipmaps = false;
    tex.minFilter = T.LinearFilter;
    return tex;
  }
  const loadSeat = async id => {
    const [water, plate, evening] = await Promise.all([
      load(id + '-current.png', false),
      load(id + '-empty.webp'),
      load(id + '-night.webp')
    ]);
    return {water, plate, evening};
  };
  const [sky, sofa, computer] = await Promise.all([
    load('bay-sky.webp'),
    loadSeat('sofa'),
    loadSeat('computer')
  ]);
  const sets = {sofa, computer};
  sky.wrapS = T.RepeatWrapping;

  const u = {
    night: {value: 0},
    dusk: {value: 0},
    dawn: {value: 0},
    evening: {value: null},
    water: {value: null},
    plate: {value: null},
    sky: {value: sky},
    time: {value: 0},
    whalePhase: {value: 0},
    whaleCenter: {value: 0.905},
    rainbowPhase: {value: 0},
    gullFlockPhase: {value: 0},
    crop: {value: new T.Vector4()},
    orientation: {value: new T.Matrix3()},
    camPos: {value: new T.Vector3(1.3, 1.31, 0.64)},
    lens: {value: new T.Vector2()}
  };

  const material = new T.ShaderMaterial({
    uniforms: u,
    depthWrite: false,
    depthTest: false,
    vertexShader: `varying vec2 planeUV; void main(){planeUV=uv;gl_Position=vec4(position.xy,0.,1.);}`,
    fragmentShader: `
      varying vec2 planeUV;
      uniform sampler2D water, plate, sky, evening;
      uniform vec4 crop;
      uniform mat3 orientation;
      uniform vec3 camPos;
      uniform vec2 lens;
      uniform float time, night, dusk, dawn, whalePhase, whaleCenter, rainbowPhase, gullFlockPhase;

      // Bay Almanac Wonder: Watercolor rainbow arc spanning gently across the lighthouse bay sky.
      vec4 bayRainbow(float heading, float lat, float phase, float isNight) {
        if (phase <= 0.001 || phase >= 0.999 || lat < -0.01) return vec4(0.0);
        float fade = sin(phase * 3.14159265);
        vec2 c = vec2(0.76, -0.09);
        vec2 p = vec2((heading - c.x) * 0.72, (lat - c.y) * 1.15);
        float r = length(p);
        float bandT = (r - 0.255) / 0.068;
        if (bandT < -0.15 || bandT > 1.15) return vec4(0.0);
        float envelope = smoothstep(-0.08, 0.14, bandT) * (1.0 - smoothstep(0.86, 1.08, bandT));
        float horizonFade = smoothstep(-0.005, 0.055, lat);
        float t = clamp(bandT, 0.0, 1.0);
        vec3 col = vec3(0.95, 0.56, 0.52);
        col = mix(col, vec3(0.97, 0.80, 0.45), smoothstep(0.05, 0.28, t));
        col = mix(col, vec3(0.56, 0.84, 0.68), smoothstep(0.28, 0.52, t));
        col = mix(col, vec3(0.45, 0.74, 0.92), smoothstep(0.52, 0.76, t));
        col = mix(col, vec3(0.64, 0.58, 0.90), smoothstep(0.76, 1.0, t));
        float alpha = fade * envelope * horizonFade * mix(0.42, 0.14, isNight);
        return vec4(col, alpha);
      }

      // Room Growth (Day 9): Distant breaching whale silhouette + shimmering splash spray across open bay.
      vec4 whaleBreach(float heading, float lat, float phase, float centerH, float isNight, float isDusk) {
        if (phase <= 0.001 || phase >= 0.999) return vec4(0.0);
        float baseLat = -0.034;
        if (abs(heading - centerH) > 0.22 || lat < baseLat - 0.045 || lat > baseLat + 0.14) return vec4(0.0);

        float arc = sin(phase * 3.14159265);
        float wx = centerH + (phase - 0.5) * 0.125;
        float wy = baseLat - 0.016 + arc * 0.068;
        float angle = (0.5 - phase) * 1.38;
        float ca = cos(angle), sa = sin(angle);

        vec2 d = vec2(heading - wx, lat - wy);
        vec2 lp = vec2(d.x * ca + d.y * sa, -d.x * sa + d.y * ca);

        // Streamlined whale body + gentle dorsal arch + tapered tail + crescent fluke
        float arch = -0.0045 * (lp.x / 0.042) * (lp.x / 0.042);
        vec2 bp = vec2(lp.x / 0.044, (lp.y - arch) / mix(0.0125, 0.0045, smoothstep(0.35, -0.95, lp.x / 0.044)));
        float bodyMask = 1.0 - smoothstep(0.84, 1.04, length(bp));

        // Tail fluke on the trailing (-x) end
        vec2 tp = lp - vec2(-0.041, -0.003);
        float flukeUp = 1.0 - smoothstep(0.004, 0.009, length(vec2((tp.x + 0.004) * 1.2, tp.y - 0.009)));
        float flukeDn = 1.0 - smoothstep(0.004, 0.009, length(vec2((tp.x + 0.003) * 1.2, tp.y + 0.008)));
        float fin = 1.0 - smoothstep(0.0035, 0.0075, length(vec2((lp.x - 0.006) * 0.85, lp.y + 0.011)));
        float aboveWater = smoothstep(baseLat - 0.004, baseLat + 0.003, lat);
        float fadeEdge = smoothstep(0.0, 0.12, phase) * (1.0 - smoothstep(0.86, 1.0, phase));
        float silhouette = clamp(max(bodyMask, max(max(flukeUp, flukeDn) * 0.92, fin * 0.85)), 0.0, 1.0) * aboveWater * fadeEdge;

        vec3 backCol = mix(vec3(0.11, 0.25, 0.44), vec3(0.07, 0.16, 0.32), isNight);
        backCol = mix(backCol, vec3(0.24, 0.22, 0.34), isDusk * 0.55);
        vec3 bellyCol = mix(vec3(0.68, 0.82, 0.90), vec3(0.32, 0.48, 0.68), isNight);
        vec3 rimCol = mix(vec3(0.92, 0.97, 1.0), vec3(0.70, 0.86, 1.0), isNight);
        rimCol = mix(rimCol, vec3(1.0, 0.82, 0.54), isDusk * 0.7);
        float bellyMask = smoothstep(0.002, -0.009, lp.y) * smoothstep(-0.025, 0.025, lp.x);
        float topRim = smoothstep(0.004, 0.011, lp.y);
        vec3 whaleCol = mix(backCol, bellyCol, bellyMask * 0.72) + rimCol * topRim * 0.24;

        // Eruption & splashdown foam spray arcs + expanding sea ripple ring
        float emergePulse = smoothstep(0.04, 0.20, phase) * (1.0 - smoothstep(0.26, 0.56, phase));
        float divePulse = smoothstep(0.56, 0.74, phase) * (1.0 - smoothstep(0.78, 0.99, phase));
        vec2 s1 = vec2(heading - (centerH - 0.052), lat - baseLat);
        vec2 s2 = vec2(heading - (centerH + 0.052), lat - baseLat);
        float spray1 = emergePulse * smoothstep(-0.003, 0.002, s1.y) * exp(-pow(s1.x / 0.026, 2.0)) * exp(-pow(max(0.0, s1.y - 0.005) / 0.018, 2.0));
        float spray2 = divePulse * smoothstep(-0.003, 0.002, s2.y) * exp(-pow(s2.x / 0.032, 2.0)) * exp(-pow(max(0.0, s2.y - 0.007) / 0.024, 2.0));
        // Expanding water ripple ring right on the sea surface
        float ringAge = clamp((phase - 0.62) / 0.36, 0.0, 1.0);
        float ringR = length(vec2((heading - (centerH + 0.050)) * 0.55, (lat - (baseLat - 0.006)) * 2.8));
        float ring = divePulse * smoothstep(baseLat + 0.004, baseLat - 0.002, lat) * exp(-pow((ringR - (0.010 + ringAge * 0.045)) / 0.006, 2.0));
        float spray = clamp((spray1 * 0.72 + spray2 * 0.95 + ring * 0.85), 0.0, 1.0);

        vec3 sprayCol = mix(vec3(0.92, 0.97, 1.0), vec3(0.64, 0.82, 0.98), isNight);
        sprayCol = mix(sprayCol, vec3(1.0, 0.86, 0.66), isDusk * 0.6);

        vec3 finalCol = mix(sprayCol, whaleCol, smoothstep(0.08, 0.45, silhouette));
        float finalAlpha = clamp(max(silhouette * 0.92, spray * 0.78), 0.0, 0.95);
        return vec4(finalCol, finalAlpha);
      }

      // Wing flexion around a common root, alternating between glides and short beats.
      float gull(vec2 bearing, float size, float seed) {
        vec2 p = bearing / size;
        float r = abs(p.x);
        if (r > 1.16 || abs(p.y) > 1.) return 0.;
        float beats = smoothstep(.24, .86, sin(time * 1.37 + seed));
        float lift = .10 + .46 * beats * sin(time * 12.1 + seed);
        float wing = r * lift + .19 * sin(3.72 * r) + .18 * p.x * sin(time * .78 + seed);
        float line = abs(p.y - wing);
        return (1. - smoothstep(.025, .145, line + .052 * r)) * (1. - smoothstep(.82, 1.05, r));
      }

      // Smooth 2D value noise & cellular Voronoi for miHoYo stylized ripples, caustics & foam.
      float hash21(vec2 p) {
        p = fract(p * vec2(127.1, 311.7));
        p += dot(p, p + 34.345);
        return fract(p.x * p.y);
      }

      vec2 hash22(vec2 p) {
        float n = sin(dot(p, vec2(41.0, 289.0)));
        return fract(vec2(262144.0, 32768.0) * n);
      }

      float vnoise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        float a = hash21(i);
        float b = hash21(i + vec2(1.0, 0.0));
        float c = hash21(i + vec2(0.0, 1.0));
        float d = hash21(i + vec2(1.0, 1.0));
        return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
      }

      // Stylized Voronoi cell distance for Genshin shallow caustics & crisp shoreline foam.
      float voronoi(vec2 x, float phase) {
        vec2 n = floor(x);
        vec2 f = fract(x);
        float md = 8.0;
        for (int j = -1; j <= 1; j++) {
          for (int i = -1; i <= 1; i++) {
            vec2 g = vec2(float(i), float(j));
            vec2 o = hash22(n + g);
            o = 0.5 + 0.42 * sin(phase + 6.2831 * o);
            vec2 r = g + o - f;
            float d = dot(r, r);
            if (d < md) md = d;
          }
        }
        return sqrt(md);
      }

      // Dual-scrolling multi-directional Gerstner/swell height field in real 3D world meters.
      float waveHeight(vec2 xz, float t, float detailWeight) {
        // Layer 1 & 2: Broad gentle coastal swells
        float h = 0.0;
        h += 0.34 * sin(dot(xz, vec2(0.55, 0.38)) + t * 0.92 + 0.6 * sin(xz.x * 0.16 - t * 0.31));
        h += 0.24 * sin(dot(xz, vec2(-0.42, 0.68)) - t * 1.14 + 0.45 * cos(xz.y * 0.21 + t * 0.42));

        // Layer 3 & 4: Dual cross-scrolling stylized normal ripples (Genshin water signature)
        vec2 uvA = xz * vec2(0.62, 0.85) + vec2(t * 0.28, -t * 0.22);
        vec2 uvB = xz * vec2(0.95, 0.72) + vec2(-t * 0.24, t * 0.31);
        float rA = vnoise(uvA * 1.45) - 0.5;
        float rB = vnoise(uvB * 2.15 + 7.3) - 0.5;
        h += (rA * 0.38 + rB * 0.26) * detailWeight;

        // Fine sparkling capillary chop in foreground/midground
        if (detailWeight > 0.12) {
          float cap = vnoise(xz * vec2(2.6, 3.4) + vec2(t * 0.52, t * 0.41)) - 0.5;
          h += cap * 0.16 * detailWeight;
        }
        return h;
      }

      void main() {
        vec2 uv = planeUV * crop.xy + crop.zw;
        vec3 currentMap = texture2D(water, uv).rgb;
        vec3 color;
        vec3 moon = vec3(0.);

        // Reconstruct true 3D world-space view ray for every pixel
        vec3 ray = normalize(orientation * vec3((2.0 * uv - 1.0) / lens, -1.0));

        if (currentMap.r > 0.004) {
          if (night > 0.999 && whalePhase <= 0.001 && rainbowPhase <= 0.001 && gullFlockPhase <= 0.001) discard;
          if (night > 0.001) moon = texture2D(evening, uv).rgb;
          float heading = atan(-ray.z, -ray.x);
          float lat = asin(ray.y);
          float drift = 0.00051 * time + 0.0012 * sin(lat * 14.0 + time * 0.085);
          vec2 coords = vec2(heading / 6.28318531 - drift, (lat + 0.08) * 2.0);
          vec3 clouds = texture2D(sky, coords).rgb;
          float crossing = mod(time + 21.0, 87.0) * 0.063 - 1.22;
          if (abs(heading - crossing) < 0.17 && night < 0.99) {
            vec2 track = vec2(heading - crossing, lat - 0.074 - 0.008 * sin(time * 0.57));
            float flock = gull(track, 0.0085, 1.0);
            flock += gull(track + vec2(0.036, -0.011 + 0.004 * sin(time * 0.67)), 0.0069, 3.0);
            flock += gull(track + vec2(0.062, 0.005 + 0.004 * sin(time * 0.54)), 0.0061, 5.0);
            clouds = mix(clouds, vec3(0.08, 0.16, 0.23), 0.68 * min(1.0, flock));
          }
          if (gullFlockPhase > 0.001 && gullFlockPhase < 0.999) {
            float gCross = mix(0.44, 1.18, gullFlockPhase);
            if (abs(heading - gCross) < 0.24) {
              vec2 gTrack = vec2(heading - gCross, lat - 0.105 - 0.014 * sin(time * 0.72));
              float gf = gull(gTrack, 0.0115, 0.7);
              gf += gull(gTrack + vec2(0.038, -0.016), 0.0098, 2.1);
              gf += gull(gTrack + vec2(-0.042, -0.009), 0.0092, 3.6);
              gf += gull(gTrack + vec2(0.074, 0.008), 0.0082, 5.0);
              gf += gull(gTrack + vec2(-0.076, 0.015), 0.0078, 6.4);
              float gFade = sin(gullFlockPhase * 3.14159265);
              vec3 gullCol = mix(vec3(0.11, 0.22, 0.30), vec3(0.76, 0.86, 0.94), night);
              clouds = mix(clouds, gullCol, 0.78 * gFade * min(1.0, gf));
              moon = mix(moon, gullCol, 0.62 * gFade * min(1.0, gf));
            }
          }
          vec4 rb = bayRainbow(heading, lat, rainbowPhase, night);
          if (rb.a > 0.004) {
            clouds = mix(clouds, rb.rgb, rb.a);
            moon = mix(moon, rb.rgb, rb.a * 0.55);
          }
          vec4 whaleSky = whaleBreach(heading, lat, whalePhase, whaleCenter, night, dusk);
          if (whaleSky.a > 0.005) {
            clouds = mix(clouds, whaleSky.rgb, whaleSky.a);
            moon = mix(moon, whaleSky.rgb, whaleSky.a * 0.92);
          }
          color = mix(texture2D(plate, uv).rgb, clouds, smoothstep(0.12, 1.0, currentMap.r));
        } else {
          // Smooth anti-aliased water mask (avoids dark 1px border seams along white mullions & fence posts)
          if (currentMap.b < 0.35) discard;
          vec2 px = vec2(1.0 / 1920.0, 1.0 / 1200.0);
          float edgeSoft = smoothstep(0.35, 0.94, currentMap.b);

          // 1. Exact 3D ray-plane intersection onto the bay water plane (y = -1.20m)
          float waterY = -1.20;
          float dist = clamp((waterY - camPos.y) / min(ray.y, -0.005), 5.0, 240.0);
          vec2 worldXZ = camPos.xz + ray.xz * dist;
          float t = time * 0.88;

          // Distance-based anti-aliasing attenuation so the far horizon stays silky-smooth
          float detailFade = exp(-dist * 0.0115);
          float eps = mix(0.09, 0.45, smoothstep(10.0, 110.0, dist));

          // 2. Analytical 3D water normal from dual-scrolling wave height field
          float hC = waveHeight(worldXZ, t, detailFade);
          float hX = waveHeight(worldXZ + vec2(eps, 0.0), t, detailFade);
          float hZ = waveHeight(worldXZ + vec2(0.0, eps), t, detailFade);
          float slopeScale = mix(0.32, 0.14, smoothstep(12.0, 110.0, dist));
          vec3 N = normalize(vec3(-(hX - hC) / eps * slopeScale, 1.0, -(hZ - hC) / eps * slopeScale));
          vec3 V = -ray;

          // 3. Upward contact probe for island cliffs & white sailboat waterline (strictly skips sky horizon & mullions!)
          vec3 upSampleNear = texture2D(water, uv + vec2(0.0, px.y * 5.0)).rgb;
          vec3 upSampleMid  = texture2D(water, uv + vec2(0.0, px.y * 12.0)).rgb;
          vec3 upSampleFar  = texture2D(water, uv + vec2(0.0, px.y * 22.0)).rgb;
          float isSolidNear = (1.0 - upSampleNear.b) * (1.0 - smoothstep(0.02, 0.25, upSampleNear.r));
          float isSolidMid  = (1.0 - upSampleMid.b)  * (1.0 - smoothstep(0.02, 0.25, upSampleMid.r));
          float leftMid = texture2D(water, uv + vec2(-px.x * 10.0, 0.0)).b;
          float rightMid = texture2D(water, uv + vec2(px.x * 10.0, 0.0)).b;
          float notMullion = smoothstep(0.75, 0.99, leftMid * rightMid);
          // Confine shoreline foam strictly to mid-bay rocks/boat (never at the far horizon or foreground fence)
          float midBayRange = smoothstep(17.0, 26.0, dist) * (1.0 - smoothstep(82.0, 118.0, dist));
          float shoreContact = clamp(isSolidNear * 0.65 + isSolidMid * 0.35, 0.0, 1.0) * notMullion * midBayRange;
          float shallowBand = clamp((1.0 - upSampleFar.b) * (1.0 - upSampleFar.r) * 0.50 + (1.0 - smoothstep(8.0, 34.0, dist)) * 0.85, 0.0, 1.0);

          // 4. miHoYo Stylized 3-Stop Depth Absorption Color Ramp (Linear RGB)
          vec3 shallowCol = vec3(0.115, 0.535, 0.545); // Luminous shallow turquoise-jade
          vec3 midCol     = vec3(0.048, 0.285, 0.505); // Clear Genshin coastal cerulean
          vec3 deepCol    = vec3(0.032, 0.165, 0.375); // Deep sapphire horizon

          // Adapt water body tint softly for dusk & dawn
          shallowCol = mix(shallowCol, vec3(0.16, 0.38, 0.42), dusk * 0.55);
          midCol     = mix(midCol,     vec3(0.075, 0.19, 0.36), dusk * 0.55);
          deepCol    = mix(deepCol,    vec3(0.06, 0.12, 0.28), dusk * 0.50);

          float depthT = smoothstep(12.0, 105.0, dist) * (1.0 - shallowBand * 0.58);
          vec3 waterBody = mix(shallowCol, midCol, smoothstep(0.0, 0.48, depthT));
          waterBody = mix(waterBody, deepCol, smoothstep(0.45, 1.0, depthT));

          // Ground softly with Cycles baked plate (keeps boat shadow & island reflection natural!)
          vec2 refractUV = uv + N.xz * px * (9.0 + 10.0 * detailFade);
          vec3 stillPlate = texture2D(plate, uv).rgb;
          vec3 refractPlate = texture2D(water, refractUV).b > 0.96 ? texture2D(plate, refractUV).rgb : stillPlate;
          // Blend stylized miHoYo depth palette with subtle Cycles lighting bounce
          vec3 baseWater = mix(waterBody, refractPlate * vec3(0.88, 1.02, 1.08), 0.30);

          // 5. Stylized Shallow Caustics (Voronoi jewel web visible in foreground shallow turquoise)
          float causticMask = (1.0 - smoothstep(10.0, 38.0, dist)) * (1.0 - night * 0.85);
          if (causticMask > 0.01) {
            float c1 = voronoi(worldXZ * 0.48 + vec2(t * 0.14, -t * 0.11), t * 1.1);
            float c2 = voronoi(worldXZ * 0.48 - vec2(t * 0.10, t * 0.13) + 3.1, t * 0.9);
            float web = smoothstep(0.46, 0.82, min(c1, c2) * 1.18);
            vec3 causticCol = mix(vec3(0.24, 0.66, 0.62), vec3(0.55, 0.44, 0.24), dusk * 0.7);
            baseWater += causticCol * web * causticMask * 0.24;
          }

          // 6. Sun Direction & Subsurface Scattering (SSS) through sunlit wave crests
          vec3 sunDir = normalize(vec3(-0.76, mix(0.36, 0.16, dusk), -0.52));
          float sssView = pow(clamp(dot(V, normalize(-sunDir + N * 0.55)), 0.0, 1.0), 3.0);
          float crestHeight = smoothstep(-0.12, 0.52, hC);
          vec3 sssColor = mix(vec3(0.06, 0.46, 0.48), vec3(0.42, 0.32, 0.18), dusk * 0.75);
          baseWater += sssColor * (0.35 + 0.65 * sssView) * crestHeight * (0.36 + 0.42 * shallowBand) * (1.0 - night * 0.85);

          // 7. Physical Schlick Fresnel + Planar Sky Reflection (bay-sky.webp)
          float NdotV = max(dot(N, V), 0.0);
          float fresnel = 0.04 + 0.96 * pow(1.0 - NdotV, 4.0);
          vec3 R = reflect(ray, N);
          float rHead = atan(-R.z, -R.x);
          float rLat = clamp(asin(clamp(abs(R.y), 0.0, 1.0)), 0.0, 1.2);
          vec2 skyUV = vec2(rHead / 6.28318531 - 0.00051 * time, clamp((rLat + 0.08) * 1.85, 0.05, 0.95));
          vec3 skyRefl = texture2D(sky, skyUV).rgb;
          // Tint reflection for dusk sunset & dawn rose
          skyRefl = mix(skyRefl, vec3(0.88, 0.48, 0.24), dusk * 0.58);
          skyRefl = mix(skyRefl, vec3(0.76, 0.56, 0.58), dawn * 0.42);
          vec3 sea = mix(baseWater, skyRefl, clamp(fresnel * 0.68, 0.04, 0.62));

          // 8. miHoYo Stylized Crisp Cel Specular + Jewel Sun-Path Sparkles (Blinn-Phong)
          vec3 H = normalize(sunDir + V);
          float NdotH = max(dot(N, H), 0.0);
          float broadSpec = pow(NdotH, 42.0) * 0.34;
          // Stylized quantized cel highlight bands (clean anime ocean glints, zero horizontal stripe artifacts!)
          float crispGlint = smoothstep(0.915, 0.965, pow(NdotH, 16.0)) * (0.45 + 0.55 * detailFade);
          float starSparkle = smoothstep(0.975, 0.992, pow(NdotH, 46.0)) * (0.5 + 0.5 * sin(worldXZ.x * 3.1 + worldXZ.y * 2.7 + t * 2.4));
          vec3 sunTint = mix(vec3(1.0, 0.96, 0.86), vec3(1.0, 0.68, 0.34), dusk * 0.85);
          sunTint = mix(sunTint, vec3(1.0, 0.84, 0.78), dawn * 0.55);
          sea += sunTint * (broadSpec + crispGlint * 0.42 + starSparkle * 0.65);

          // 9. Stylized Cel-Stepped Shoreline & Boat Contact Foam (animated cellular lapping)
          if (shoreContact > 0.03) {
            float cell = voronoi(worldXZ * 0.65 + vec2(t * 0.22, -t * 0.16), t * 1.4);
            float lap = 0.5 + 0.5 * sin(dist * 0.55 - t * 2.1 + cell * 3.0);
            float foamMask = smoothstep(0.42, 0.58, shoreContact * (0.62 + 0.52 * lap) - cell * 0.26);
            vec3 foamCol = mix(vec3(0.84, 0.92, 0.94), vec3(0.92, 0.78, 0.64), dusk * 0.65);
            sea = mix(sea, foamCol, foamMask * 0.72);
          }

          // 10. Atmospheric Aerial Perspective toward the far horizon
          float horizonFog = smoothstep(85.0, 225.0, dist);
          vec3 fogCol = mix(vec3(0.46, 0.64, 0.74), vec3(0.76, 0.52, 0.36), dusk * 0.65);
          fogCol = mix(fogCol, vec3(0.68, 0.60, 0.64), dawn * 0.45);
          sea = mix(sea, fogCol, horizonFog * 0.42);

          // Day 9+ breaching whale water-surface contact & spray reflection
          vec4 whaleSea = vec4(0.0);
          if (whalePhase > 0.001) {
            float wHead = atan(-ray.z, -ray.x);
            float wLat = asin(ray.y);
            whaleSea = whaleBreach(wHead, wLat, whalePhase, whaleCenter, night, dusk);
            if (whaleSea.a > 0.005) {
              sea = mix(sea, whaleSea.rgb, whaleSea.a);
            }
          }

          color = mix(stillPlate, sea, edgeSoft);

          // Night Stylized Moonlight Water
          if (night > 0.001) {
            vec3 nightPlate = texture2D(evening, uv).rgb;
            vec3 nightRefract = texture2D(water, refractUV).b > 0.96 ? texture2D(evening, refractUV).rgb : nightPlate;
            vec3 nightBody = mix(vec3(0.012, 0.042, 0.095), vec3(0.008, 0.024, 0.062), depthT);
            vec3 moonDir = normalize(vec3(-0.62, 0.34, -0.71));
            vec3 moonH = normalize(moonDir + V);
            float mSpec = max(dot(N, moonH), 0.0);
            float moonPath = pow(mSpec, 36.0) * 0.22 + smoothstep(0.93, 0.975, pow(mSpec, 18.0)) * 0.32;
            vec3 nightSea = mix(nightBody, nightRefract, 0.48) + vec3(0.18, 0.32, 0.52) * moonPath;
            if (shoreContact > 0.02) {
              float nFoam = smoothstep(0.45, 0.62, shoreContact);
              nightSea = mix(nightSea, vec3(0.14, 0.24, 0.36), nFoam * 0.55);
            }
            if (whaleSea.a > 0.005) {
              nightSea = mix(nightSea, whaleSea.rgb, whaleSea.a * 0.94);
            }
            moon = mix(nightPlate, nightSea, edgeSoft);
          }
        }

        gl_FragColor = vec4(color, 1.0);
        #include <colorspace_fragment>
        // Match the DOM night plate's opacity in display space.
        if (night > 0.001) {
          gl_FragColor.rgb = mix(gl_FragColor.rgb, linearToOutputTexel(vec4(moon, 1.0)).rgb, night);
        }
      }
    `
  });

  const surface = new T.Mesh(new T.PlaneGeometry(2, 2), material);
  surface.frustumCulled = false;
  surface.renderOrder = -6;

  let whaleUnlocked = false;
  let whaleActive = false;
  let whaleElapsed = 0;
  let nextWhaleIn = 9;
  const WHALE_DURATION = 7.2;

  let rainbowActive = false;
  let rainbowElapsed = 0;
  const RAINBOW_DURATION = 14.0;

  let gullFlockActive = false;
  let gullFlockElapsed = 0;
  const GULL_FLOCK_DURATION = 9.5;

  function startBreach() {
    whaleActive = true;
    whaleElapsed = 0;
    u.whaleCenter.value = 0.88 + Math.random() * 0.055;
    u.whalePhase.value = 0.002;
  }

  function startRainbow() {
    rainbowActive = true;
    rainbowElapsed = 0;
    u.rainbowPhase.value = 0.002;
  }

  function startGullFlock() {
    gullFlockActive = true;
    gullFlockElapsed = 0;
    u.gullFlockPhase.value = 0.002;
  }

  function triggerBayWonder(id) {
    if (id === 'rainbow') startRainbow();
    else if (id === 'gulls') startGullFlock();
    else if (id === 'whale') startBreach();
  }

  return {
    mesh: surface,
    masks: {sofa: sofa.water, computer: computer.water},
    update(seat, w, h, left, top, width, height) {
      u.evening.value = sets[seat].evening;
      u.plate.value = sets[seat].plate;
      u.water.value = sets[seat].water;
      const mat4 = new T.Matrix4().fromArray(seats[seat].cameraWorld);
      u.orientation.value.setFromMatrix4(mat4);
      u.camPos.value.setFromMatrixPosition(mat4);
      const proj = seats[seat].projection;
      u.lens.value.set(proj[0], proj[5]);
      u.crop.value.set(width / w, height / h, -left / w, 1 + (top - height) / h);
    },
    setWhaleUnlocked(unlocked) {
      const next = Boolean(unlocked);
      if (next && !whaleUnlocked) {
        nextWhaleIn = 7;
      }
      whaleUnlocked = next;
      if (!whaleUnlocked) {
        whaleActive = false;
        whaleElapsed = 0;
        u.whalePhase.value = 0;
      }
    },
    triggerWhaleBreach() {
      startBreach();
    },
    triggerBayWonder,
    get whaleActive() { return whaleActive; },
    tick(time, night, dusk = 0, dawn = 0, dt = 0) {
      u.time.value = time;
      u.night.value = night;
      u.dusk.value = dusk;
      u.dawn.value = dawn;
      if (dt > 0) {
        if (whaleActive) {
          whaleElapsed += dt;
          if (whaleElapsed >= WHALE_DURATION) {
            whaleActive = false;
            whaleElapsed = 0;
            u.whalePhase.value = 0;
            nextWhaleIn = 46 + Math.random() * 38;
          } else {
            u.whalePhase.value = whaleElapsed / WHALE_DURATION;
          }
        } else if (whaleUnlocked) {
          nextWhaleIn -= dt;
          if (nextWhaleIn <= 0) startBreach();
        }
        if (rainbowActive) {
          rainbowElapsed += dt;
          if (rainbowElapsed >= RAINBOW_DURATION) {
            rainbowActive = false;
            rainbowElapsed = 0;
            u.rainbowPhase.value = 0;
          } else {
            u.rainbowPhase.value = rainbowElapsed / RAINBOW_DURATION;
          }
        }
        if (gullFlockActive) {
          gullFlockElapsed += dt;
          if (gullFlockElapsed >= GULL_FLOCK_DURATION) {
            gullFlockActive = false;
            gullFlockElapsed = 0;
            u.gullFlockPhase.value = 0;
          } else {
            u.gullFlockPhase.value = gullFlockElapsed / GULL_FLOCK_DURATION;
          }
        }
      }
    },
    dispose() {
      surface.geometry.dispose();
      material.dispose();
      sky.dispose();
      for (const set of Object.values(sets)) {
        set.water.dispose();
        set.plate.dispose();
        set.evening.dispose();
      }
    }
  };
}
