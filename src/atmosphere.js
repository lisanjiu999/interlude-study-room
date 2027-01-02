import * as T from 'three';

// Calibrated plate-space lamp coordinates derived from seats.json camera projections.
const LAMP_POOLS = {
  sofa: {
    lampA: new T.Vector4(0.501, 0.76, 0.466, 0.48), // Reading floor lamp head -> sofa pool
    lampB: new T.Vector4(0.807, 0.644, 0.84, 0.56)  // Distant desk lamp glow
  },
  computer: {
    lampA: new T.Vector4(0.72, 0.542, 0.58, 0.31),  // Desk lamp head -> tabletop pool
    lampB: new T.Vector4(0.02, 0.74, 0.05, 0.50)    // Far-left reading lamp hint
  }
};

// Distant lighthouse lantern coordinates in plate UV (strictly outside window, depth == 1.0).
const LIGHTHOUSE_UV = {
  sofa: new T.Vector2(0.282, 0.805),
  computer: new T.Vector2(0.16, 0.74)
};

// Uses the hardware Z-buffer populated by room.geometry (renderOrder -5) to split
// indoor walls/furniture (depth < 0.999) from open window exteriors (depth == 1.0).
export function createAtmosphere(seatLampPools = null) {
  const lampPools = {
    sofa: {
      lampA: new T.Vector4(...(seatLampPools?.sofa?.lampA ?? LAMP_POOLS.sofa.lampA.toArray())),
      lampB: new T.Vector4(...(seatLampPools?.sofa?.lampB ?? LAMP_POOLS.sofa.lampB.toArray()))
    },
    computer: {
      lampA: new T.Vector4(...(seatLampPools?.computer?.lampA ?? LAMP_POOLS.computer.lampA.toArray())),
      lampB: new T.Vector4(...(seatLampPools?.computer?.lampB ?? LAMP_POOLS.computer.lampB.toArray()))
    }
  };
  const shared = {
    crop: {value: new T.Vector4(1, 1, 0, 0)},
    night: {value: 0},
    nightGrade: {value: 0},
    dusk: {value: 0},
    dawn: {value: 0},
    cloud: {value: 0},
    mist: {value: 0},
    motes: {value: 0},
    beacon: {value: 0},
    rain: {value: 0},
    wind: {value: 0.15},
    lightning: {value: 0},
    time: {value: 0},
    lampA: {value: lampPools.sofa.lampA.clone()},
    lampB: {value: lampPools.sofa.lampB.clone()},
    lighthouse: {value: LIGHTHOUSE_UV.sofa.clone()},
    hasLighthouse: {value: 1},
    windowMask: {value: null},
    hasWindowMask: {value: 0}
  };

  // Layer B: Indoor time-of-day grading (dusk golden light, dawn rose mist, night pools) + sunlit dust motes.
  const indoorMaterial = new T.ShaderMaterial({
    uniforms: shared,
    transparent: true,
    depthWrite: false,
    depthTest: true,
    depthFunc: T.GreaterDepth,
    vertexShader: `
      varying vec2 planeUV;
      void main() {
        planeUV = uv;
        gl_Position = vec4(position.xy, 0.999, 1.0);
      }
    `,
    fragmentShader: `
      varying vec2 planeUV;
      uniform vec4 crop, lampA, lampB;
      uniform float night, nightGrade, dusk, dawn, cloud, motes, lightning, time;

      float ellipseGlow(vec2 uv, vec2 center, vec2 radii) {
        vec2 d = (uv - center) / radii;
        return exp(-dot(d, d) * 1.45);
      }

      float hash21(vec2 p) {
        p = fract(p * vec2(127.1, 311.7));
        p += dot(p, p + 34.5);
        return fract(p.x * p.y);
      }

      float dustMotes(vec2 uv) {
        // Confine gentle floating sunlit motes to the sunlit window shafts on the left/upper room.
        float shaft = smoothstep(0.05, 0.42, uv.y) * (1.0 - smoothstep(0.68, 0.98, uv.x));
        if (shaft < 0.02) return 0.0;
        vec2 grid = uv * vec2(22.0, 14.0);
        grid.x -= time * 0.055;
        grid.y -= time * 0.028;
        vec2 id = floor(grid);
        vec2 f = fract(grid);
        float rnd = hash21(id);
        if (rnd < 0.78) return 0.0;
        vec2 pos = vec2(
          0.25 + 0.5 * fract(rnd * 13.7) + 0.09 * sin(time * 0.6 + rnd * 19.0),
          0.25 + 0.5 * fract(rnd * 29.3) + 0.09 * cos(time * 0.5 + rnd * 11.0)
        );
        float d = length(f - pos);
        float pulse = 0.55 + 0.45 * sin(time * 1.1 + rnd * 40.0);
        return smoothstep(0.085, 0.015, d) * pulse * shaft;
      }

      void main() {
        if (nightGrade < 0.002 && dusk < 0.002 && dawn < 0.002 && cloud < 0.002 && motes < 0.002 && lightning < 0.002) discard;
        vec2 uv = planeUV * crop.xy + crop.zw;

        float headA = ellipseGlow(uv, lampA.xy, vec2(0.11, 0.14));
        float poolA = ellipseGlow(uv, lampA.zw, vec2(0.28, 0.34));
        float headB = ellipseGlow(uv, lampB.xy, vec2(0.09, 0.12));
        float poolB = ellipseGlow(uv, lampB.zw, vec2(0.20, 0.24));
        float warmth = clamp(headA * 0.95 + poolA * 0.68 + headB * 0.55 + poolB * 0.38, 0.0, 1.0);

        vec3 color = vec3(0.0);
        float alpha = 0.0;

        // Subtle wind-swayed sea-light & foliage dappled caustics on sunlit floor/walls in clear daylight
        if (motes > 0.02 && night < 0.35 && cloud < 0.55) {
          float floorPatch = smoothstep(0.04, 0.34, 1.0 - uv.y) * smoothstep(0.12, 0.62, uv.x) * (1.0 - smoothstep(0.76, 0.98, uv.x));
          float waveA = sin(uv.x * 16.0 - time * 0.42 + sin(uv.y * 9.0 + time * 0.25));
          float waveB = cos(uv.y * 14.0 + uv.x * 7.0 + time * 0.31);
          float caustic = smoothstep(0.28, 0.92, 0.5 + 0.5 * waveA * waveB) * floorPatch;
          float caAlpha = caustic * motes * (1.0 - night * 2.2) * (1.0 - cloud) * 0.068;
          if (caAlpha > 0.001) {
            vec3 caCol = mix(vec3(1.0, 0.96, 0.86), vec3(1.0, 0.82, 0.56), dusk);
            color += caCol * caAlpha;
            alpha += caAlpha;
          }
        }

        // Night fallback grading (when no baked night plate is active)
        if (nightGrade > 0.002) {
          vec3 shadowTint = vec3(0.025, 0.042, 0.076);
          vec3 warmTint = vec3(0.65, 0.36, 0.13);
          vec3 nc = mix(shadowTint, warmTint, warmth * 0.93);
          float na = nightGrade * mix(0.72, 0.22, warmth);
          color += nc * na;
          alpha += na;
        }

        // M19 Golden Dusk indoor warmth (warm honey shafts from left glasshouse + cozy lamp bloom)
        if (dusk > 0.002) {
          float sunSide = clamp(1.15 - uv.x * 0.9, 0.25, 1.0);
          vec3 duskTint = mix(vec3(0.28, 0.19, 0.24), vec3(0.95, 0.56, 0.24), clamp(sunSide * 0.65 + warmth * 0.55, 0.0, 1.0));
          float da = dusk * mix(0.14, 0.24, sunSide);
          color += duskTint * da;
          alpha += da;
        }

        // M19 Rose-Mist Dawn indoor wash
        if (dawn > 0.002) {
          vec3 dawnTint = mix(vec3(0.45, 0.54, 0.72), vec3(0.96, 0.76, 0.68), clamp(1.0 - uv.x * 0.75, 0.2, 1.0));
          float ra = dawn * 0.14;
          color += dawnTint * ra;
          alpha += ra;
        }

        // M20 Soft cloud-shadow interior cool tone
        if (cloud > 0.002) {
          float drift = 0.85 + 0.15 * sin(uv.x * 3.0 - time * 0.12);
          float ca = cloud * (1.0 - night * 0.65) * 0.13 * drift;
          color += vec3(0.18, 0.28, 0.38) * ca;
          alpha += ca;
        }

        // M21 Sunlit floating dust motes (gentle, low-contrast)
        if (motes > 0.02) {
          float m = dustMotes(uv) * motes;
          vec3 moteColor = mix(vec3(1.0, 0.95, 0.82), vec3(1.0, 0.84, 0.58), dusk);
          float ma = m * 0.26;
          color += moteColor * ma;
          alpha += ma;
        }

        // Distant lightning faint indoor bounce
        if (lightning > 0.002) {
          float la = lightning * 0.09;
          color += vec3(0.70, 0.82, 0.98) * la;
          alpha += la;
        }

        alpha = clamp(alpha, 0.0, 0.86);
        if (alpha < 0.002) discard;
        gl_FragColor = vec4(color / max(alpha, 0.001), alpha);
      }
    `
  });

  // Layer C: Window exterior 6-slot sky/bay grading + sea mist + cloud veil + rain streaks + lighthouse beacon sweep
  // (only hits unoccluded exterior pixels where room depth == 1.0 — never enters indoors or crosses character).
  const windowMaterial = new T.ShaderMaterial({
    uniforms: shared,
    transparent: true,
    depthWrite: false,
    depthTest: true,
    depthFunc: T.LessEqualDepth,
    vertexShader: `
      varying vec2 planeUV;
      void main() {
        planeUV = uv;
        gl_Position = vec4(position.xy, 0.999, 1.0);
      }
    `,
    fragmentShader: `
      varying vec2 planeUV;
      uniform vec4 crop;
      uniform vec2 lighthouse;
      uniform sampler2D windowMask;
      uniform float night, nightGrade, dusk, dawn, cloud, mist, beacon, rain, wind, lightning, time, hasLighthouse, hasWindowMask;

      float hash21(vec2 p) {
        p = fract(p * vec2(123.34, 456.21));
        p += dot(p, p + 45.32);
        return fract(p.x * p.y);
      }

      float rainLayer(vec2 uv, float cols, float speed, float slant, float seed) {
        vec2 p = vec2(uv.x + uv.y * slant, uv.y);
        vec2 grid = vec2(p.x * cols, p.y * cols * 0.16 + time * speed);
        vec2 id = floor(grid);
        vec2 f = fract(grid);
        float rnd = hash21(id + seed);
        if (rnd > 0.30) return 0.0;
        float xOffset = 0.22 + 0.56 * fract(rnd * 17.3);
        float dx = abs(f.x - xOffset);
        // Finer, softer rain filaments to avoid thick pasted streaks against night arches
        float streak = (1.0 - smoothstep(0.0, 0.046, dx)) * smoothstep(0.0, 0.22, f.y) * (1.0 - smoothstep(0.24, 1.0, f.y));
        return streak * (0.40 + 0.60 * fract(rnd * 9.1));
      }

      // Subtle slow-sliding droplets & wet trails clinging strictly to the exterior window glass panes.
      vec2 glassDropletLayer(vec2 uv, vec2 gridSize, float speed, float seed) {
        vec2 gv = uv * gridSize;
        float colId = floor(gv.x);
        float colRnd = hash21(vec2(colId, seed));
        // Staggered vertical flow with organic stick-slip hesitation
        float flow = time * speed * (0.55 + 0.65 * colRnd) + colRnd * 37.0;
        float stickSlip = flow + 0.35 * sin(flow * 2.1 + colRnd * 6.28);
        gv.y += stickSlip;
        vec2 id = floor(gv);
        vec2 f = fract(gv) - 0.5;
        float rnd = hash21(id + seed * 13.1);
        if (rnd > 0.42) return vec2(0.0);

        float wiggle = sin(uv.y * 28.0 + colRnd * 19.0) * 0.14;
        float xPos = (fract(rnd * 19.7) - 0.5) * 0.52 + wiggle;
        float yPos = (fract(rnd * 7.3) - 0.5) * 0.46;
        vec2 d = f - vec2(xPos, yPos);
        // Slightly elongated vertical water bead
        float beadR = length(vec2(d.x * 1.45, d.y * 0.92));
        float bead = smoothstep(0.11, 0.045, beadR);
        // Tiny warm/moonlit specular glint at bottom rim of droplet
        float glint = smoothstep(0.065, 0.018, length(vec2((d.x - 0.01) * 1.6, d.y + 0.032))) * bead;
        // Faint moisture trail left behind above the sliding droplet
        float trailMask = smoothstep(-0.02, 0.12, d.y) * (1.0 - smoothstep(0.12, 0.48, d.y));
        float trail = smoothstep(0.045, 0.012, abs(d.x)) * trailMask * 0.36;
        return vec2(max(bead, trail), glint);
      }

      void main() {
        if (nightGrade < 0.002 && dusk < 0.002 && dawn < 0.002 && cloud < 0.002 && mist < 0.002 && beacon < 0.002 && rain < 0.002 && lightning < 0.002) discard;
        vec2 uv = planeUV * crop.xy + crop.zw;
        float skyGrad = smoothstep(0.25, 0.95, uv.y);

        // Ray-traced Cycles mask: Red = sky, Blue = sea. Strictly excludes arches, mullions, whale mobile & indoor plants.
        float glassPane = 1.0;
        if (hasWindowMask > 0.5) {
          vec3 wmask = texture2D(windowMask, uv).rgb;
          glassPane = smoothstep(0.06, 0.34, max(wmask.r, wmask.b));
        }

        vec3 outColor = vec3(0.0);
        float outAlpha = 0.0;

        // Night fallback exterior tint
        if (nightGrade > 0.002 && glassPane > 0.01) {
          vec3 nightColor = mix(vec3(0.035, 0.065, 0.115), vec3(0.025, 0.055, 0.12), skyGrad);
          float na = nightGrade * mix(0.74, 0.84, skyGrad) * glassPane;
          outColor += nightColor * na;
          outAlpha += na;
        }

        // M19 Golden Dusk sunset gradient outside the glasshouse
        if (dusk > 0.002 && glassPane > 0.01) {
          float horizonBand = exp(-pow((uv.y - 0.56) / 0.22, 2.0));
          vec3 duskColor = mix(vec3(0.96, 0.56, 0.26), vec3(0.32, 0.24, 0.44), smoothstep(0.55, 0.96, uv.y));
          duskColor = mix(duskColor, vec3(0.99, 0.72, 0.36), horizonBand * 0.55);
          float da = dusk * mix(0.30, 0.46, horizonBand) * glassPane;
          outColor += duskColor * da;
          outAlpha += da;
        }

        // M19 Rose-Mist Dawn outside the glasshouse
        if (dawn > 0.002 && glassPane > 0.01) {
          float horizonBand = exp(-pow((uv.y - 0.60) / 0.24, 2.0));
          vec3 dawnColor = mix(vec3(0.96, 0.72, 0.68), vec3(0.42, 0.58, 0.78), smoothstep(0.60, 0.98, uv.y));
          float ra = dawn * mix(0.22, 0.36, horizonBand) * glassPane;
          outColor += dawnColor * ra;
          outAlpha += ra;
        }

        // M20 Overcast cloud veil outside
        if (cloud > 0.002 && glassPane > 0.01) {
          float wave = 0.5 + 0.5 * sin(uv.x * 5.2 - time * 0.08 + uv.y * 2.1);
          vec3 cloudCol = mix(vec3(0.62, 0.70, 0.76), vec3(0.16, 0.22, 0.30), night);
          float ca = cloud * mix(0.18, 0.34, skyGrad * (0.7 + 0.3 * wave)) * glassPane;
          outColor += cloudCol * ca;
          outAlpha += ca;
        }

        // M20 Layered coastal sea mist over the lower bay horizon (strictly outside window)
        if (mist > 0.002 && glassPane > 0.01) {
          float mistBand = smoothstep(0.14, 0.44, uv.y) * (1.0 - smoothstep(0.56, 0.88, uv.y));
          float drift = 0.78 + 0.22 * sin(uv.x * 7.0 - time * 0.11) * cos(uv.y * 5.0 + time * 0.05);
          vec3 mistColor = mix(vec3(0.88, 0.93, 0.93), vec3(0.32, 0.44, 0.56), night);
          mistColor = mix(mistColor, vec3(0.96, 0.82, 0.72), dusk * 0.45 + dawn * 0.35);
          float ma = mist * mistBand * drift * 0.52 * glassPane;
          outColor += mistColor * ma;
          outAlpha += ma;
        }

        // M21 + Room Growth (Day 3): Rotating lighthouse beacon beam in outer bay at dusk/night
        if (beacon > 0.05 && hasLighthouse > 0.5) {
          vec2 delta = uv - lighthouse;
          float dist = length(delta);
          float sweepAngle = -0.14 + 0.30 * sin(time * 0.30);
          vec2 beamDir = vec2(cos(sweepAngle), sin(sweepAngle));
          float along = dot(delta, beamDir);
          float perp = abs(delta.x * (-beamDir.y) + delta.y * beamDir.x);
          float coneWidth = 0.014 + max(0.0, along) * 0.24;
          float inBeam = smoothstep(0.0, 0.02, along) * (1.0 - smoothstep(0.30, 0.56, along)) * exp(-pow(perp / max(0.004, coneWidth), 2.0));
          float pulse = 0.90 + 0.10 * sin(time * 1.4);
          float lanternCore = exp(-pow(dist / 0.012, 2.0));
          float lanternGlow = exp(-pow(dist / 0.032, 2.0));
          // Keep lantern glow centered on tower top while clipping beam cleanly against mullions
          float beaconMask = max(glassPane, lanternGlow);
          float bAlpha = beacon * pulse * (inBeam * 0.32 * glassPane + lanternGlow * 0.42 * beaconMask + lanternCore * 0.55) * (1.0 - mist * 0.30);
          vec3 beamCol = mix(vec3(1.0, 0.85, 0.48), vec3(1.0, 0.96, 0.80), lanternCore);
          outColor += beamCol * bAlpha;
          outAlpha += bAlpha;
        }

        // M20 Slanted rain streaks + slow-sliding glass droplets strictly clipped to outer window glass panes
        float slant = 0.08 + wind * 0.14;
        float drops = 0.0;
        if (rain > 0.01 && glassPane > 0.01) {
          drops += rainLayer(uv, 62.0, 1.95 + rain * 1.1, slant, 1.3) * 0.52;
          drops += rainLayer(uv, 102.0, 2.75 + rain * 1.5, slant * 1.12, 7.9) * 0.38;
          drops *= rain * (0.60 + 0.40 * skyGrad) * glassPane;
          vec3 rainColor = mix(vec3(0.84, 0.90, 0.96), vec3(0.56, 0.72, 0.90), night);
          rainColor = mix(rainColor, vec3(0.96, 0.82, 0.68), dusk * 0.45);
          float rainAlpha = clamp(drops * (0.24 + night * 0.18), 0.0, 0.30);
          outColor += rainColor * rainAlpha;
          outAlpha += rainAlpha;

          // Tactile sliding droplets on the conservatory window glass (crisper specular beads)
          float dropIntensity = smoothstep(0.10, 0.82, rain);
          if (dropIntensity > 0.01) {
            vec2 d1 = glassDropletLayer(uv, vec2(26.0, 13.0), 0.16 + rain * 0.14, 2.7);
            vec2 d2 = glassDropletLayer(uv, vec2(44.0, 21.0), 0.11 + rain * 0.10, 9.4);
            float beadMask = clamp((d1.x * 0.76 + d2.x * 0.54) * dropIntensity * glassPane, 0.0, 1.0);
            float glintMask = clamp((d1.y * 1.05 + d2.y * 0.78) * dropIntensity * glassPane, 0.0, 1.0);
            vec3 beadCol = mix(vec3(0.86, 0.93, 0.99), vec3(0.58, 0.72, 0.88), night);
            vec3 glintCol = mix(vec3(0.99, 1.0, 1.0), vec3(1.0, 0.90, 0.68), max(night * 0.82, dusk * 0.75));
            float beadAlpha = beadMask * (0.24 + night * 0.22);
            float glintAlpha = glintMask * (0.40 + night * 0.42);
            outColor += beadCol * beadAlpha + glintCol * glintAlpha;
            outAlpha += beadAlpha + glintAlpha;
          }
        }

        // Distant sheet lightning glow outside the window
        if (lightning > 0.002 && glassPane > 0.01) {
          vec3 flashColor = vec3(0.76, 0.86, 1.0);
          float flashAlpha = lightning * (0.34 + 0.22 * skyGrad) * glassPane;
          outColor += flashColor * flashAlpha;
          outAlpha += flashAlpha;
        }

        outAlpha = clamp(outAlpha, 0.0, 0.92);
        if (outAlpha < 0.002) discard;
        gl_FragColor = vec4(outColor / max(outAlpha, 0.001), outAlpha);
      }
    `
  });

  const geometry = new T.PlaneGeometry(2, 2);
  const indoorMesh = new T.Mesh(geometry, indoorMaterial);
  indoorMesh.frustumCulled = false;
  indoorMesh.renderOrder = -4.5;

  const windowMesh = new T.Mesh(geometry, windowMaterial);
  windowMesh.frustumCulled = false;
  windowMesh.renderOrder = -4;

  const group = new T.Group();
  group.add(indoorMesh, windowMesh);

  let target = {night: 0, dusk: 0, dawn: 0, cloud: 0, mist: 0, motes: 0, beacon: 0, rain: 0, wind: 0.15, storm: 0};
  let current = {night: 0, dusk: 0, dawn: 0, cloud: 0, mist: 0, motes: 0, beacon: 0, rain: 0, wind: 0.15, lightning: 0};
  let nextBoltAt = 0;
  let boltStart = -10;
  let elapsed = 0;

  let currentSeat = 'sofa';
  let windowMasks = null;

  function syncWindowMask() {
    const tex = windowMasks?.[currentSeat] ?? null;
    shared.windowMask.value = tex;
    shared.hasWindowMask.value = tex ? 1 : 0;
  }

  function setWindowMasks(masks) {
    windowMasks = masks;
    syncWindowMask();
  }

  function setSeat(seat) {
    currentSeat = seat;
    const pools = lampPools[seat] ?? lampPools.sofa;
    shared.lampA.value.copy(pools.lampA);
    shared.lampB.value.copy(pools.lampB);
    shared.lighthouse.value.copy(LIGHTHOUSE_UV[seat] ?? LIGHTHOUSE_UV.sofa);
    shared.hasLighthouse.value = seat === 'sofa' ? 1 : 0;
    syncWindowMask();
  }

  function updateCrop(w, h, left, top, width, height) {
    shared.crop.value.set(width / w, height / h, -left / w, 1 + (top - height) / h);
  }

  function setTarget(next) {
    target = {
      night: T.MathUtils.clamp(next.night ?? target.night, 0, 1),
      dusk: T.MathUtils.clamp(next.dusk ?? 0, 0, 1),
      dawn: T.MathUtils.clamp(next.dawn ?? 0, 0, 1),
      cloud: T.MathUtils.clamp(next.cloud ?? 0, 0, 1),
      mist: T.MathUtils.clamp(next.mist ?? 0, 0, 1),
      motes: T.MathUtils.clamp(next.motes ?? 0, 0, 1),
      beacon: T.MathUtils.clamp(next.beacon ?? 0, 0, 1),
      rain: T.MathUtils.clamp(next.rain ?? target.rain, 0, 1),
      wind: T.MathUtils.clamp(next.wind ?? target.wind, 0, 1),
      storm: T.MathUtils.clamp(next.storm ?? target.storm, 0, 1)
    };
  }

  function tick(dt, motion, bakedNight = false) {
    if (motion) elapsed += dt;
    const rate = dt > 0 ? 1 - Math.exp(-3.2 * dt) : 1;
    current.night = T.MathUtils.lerp(current.night, target.night, rate);
    current.dusk = T.MathUtils.lerp(current.dusk, target.dusk, rate);
    current.dawn = T.MathUtils.lerp(current.dawn, target.dawn, rate);
    current.cloud = T.MathUtils.lerp(current.cloud, target.cloud, rate);
    current.mist = T.MathUtils.lerp(current.mist, target.mist, rate);
    current.motes = T.MathUtils.lerp(current.motes, motion ? target.motes : 0, rate);
    current.beacon = T.MathUtils.lerp(current.beacon, motion ? target.beacon : 0, rate);
    current.rain = T.MathUtils.lerp(current.rain, motion ? target.rain : 0, rate);
    current.wind = T.MathUtils.lerp(current.wind, target.wind, rate);

    // Subtle double-pulse distant lightning when storm is active and motion is enabled.
    let flash = 0;
    if (motion && target.storm > 0.08) {
      if (nextBoltAt === 0) nextBoltAt = elapsed + 7 + Math.random() * 9;
      if (elapsed >= nextBoltAt) {
        boltStart = elapsed;
        const interval = T.MathUtils.lerp(24, 11, target.storm);
        nextBoltAt = elapsed + interval + Math.random() * 8;
      }
      const age = elapsed - boltStart;
      if (age >= 0 && age < 0.42) {
        const pulse1 = Math.exp(-Math.pow((age - 0.05) / 0.045, 2));
        const pulse2 = 0.65 * Math.exp(-Math.pow((age - 0.18) / 0.075, 2));
        flash = Math.min(1, (pulse1 + pulse2) * (0.45 + 0.55 * target.storm));
      }
    } else {
      nextBoltAt = 0;
    }
    current.lightning = flash;

    shared.night.value = current.night;
    shared.nightGrade.value = bakedNight ? 0 : current.night;
    shared.dusk.value = current.dusk;
    shared.dawn.value = current.dawn;
    shared.cloud.value = current.cloud;
    shared.mist.value = current.mist;
    shared.motes.value = current.motes;
    shared.beacon.value = current.beacon;
    shared.rain.value = current.rain;
    shared.wind.value = current.wind;
    shared.lightning.value = current.lightning;
    shared.time.value = elapsed;

    indoorMesh.visible = shared.nightGrade.value > 0.002 || current.dusk > 0.002 || current.dawn > 0.002 || current.cloud > 0.002 || current.motes > 0.002 || current.lightning > 0.002;
    windowMesh.visible = shared.nightGrade.value > 0.002 || current.dusk > 0.002 || current.dawn > 0.002 || current.cloud > 0.002 || current.mist > 0.002 || current.beacon > 0.002 || current.rain > 0.002 || current.lightning > 0.002;

    return {
      night: current.night,
      dusk: current.dusk,
      dawn: current.dawn,
      cloud: current.cloud,
      mist: current.mist,
      rain: current.rain,
      wind: current.wind,
      lightning: current.lightning
    };
  }

  return {
    group,
    setSeat,
    setWindowMasks,
    updateCrop,
    setTarget,
    tick,
    dispose() {
      geometry.dispose();
      indoorMaterial.dispose();
      windowMaterial.dispose();
    }
  };
}
