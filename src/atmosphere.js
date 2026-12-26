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
    rain: {value: 0},
    wind: {value: 0.15},
    lightning: {value: 0},
    time: {value: 0},
    lampA: {value: lampPools.sofa.lampA.clone()},
    lampB: {value: lampPools.sofa.lampB.clone()}
  };

  // Layer B: Indoor night grading + warm amber lamp pools (only hits room geometry pixels).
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
      uniform float night, lightning;

      float ellipseGlow(vec2 uv, vec2 center, vec2 radii) {
        vec2 d = (uv - center) / radii;
        return exp(-dot(d, d) * 1.45);
      }

      void main() {
        if (night < 0.002) discard;
        vec2 uv = planeUV * crop.xy + crop.zw;

        // Warm pools centered on the pendant and desk lamp.
        float headA = ellipseGlow(uv, lampA.xy, vec2(0.11, 0.14));
        float poolA = ellipseGlow(uv, lampA.zw, vec2(0.28, 0.34));
        float headB = ellipseGlow(uv, lampB.xy, vec2(0.09, 0.12));
        float poolB = ellipseGlow(uv, lampB.zw, vec2(0.20, 0.24));
        float warmth = clamp(headA * 0.95 + poolA * 0.68 + headB * 0.55 + poolB * 0.38, 0.0, 1.0);

        // Evening blue in shadow and warm amber near the fixtures.
        vec3 shadowTint = vec3(0.025, 0.042, 0.076);
        vec3 warmTint = vec3(0.65, 0.36, 0.13);
        vec3 color = mix(shadowTint, warmTint, warmth * 0.93);
        color += vec3(0.16, 0.21, 0.30) * lightning * 0.25;

        // Reduce darkness where lamps illuminate the table and sofa.
        float alpha = night * mix(0.72, 0.22, warmth);
        gl_FragColor = vec4(color, alpha);
      }
    `
  });

  // Layer C: Window exterior night sky + glass rain streaks + subtle distant lightning
  // (only hits unoccluded exterior pixels where room depth == 1.0).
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
      uniform float night, nightGrade, rain, wind, lightning, time;

      float hash21(vec2 p) {
        p = fract(p * vec2(123.34, 456.21));
        p += dot(p, p + 45.32);
        return fract(p.x * p.y);
      }

      float rainLayer(vec2 uv, float cols, float speed, float slant, float seed) {
        vec2 p = vec2(uv.x + uv.y * slant, uv.y);
        vec2 grid = vec2(p.x * cols, p.y * cols * 0.18 + time * speed);
        vec2 id = floor(grid);
        vec2 f = fract(grid);
        float rnd = hash21(id + seed);
        if (rnd > 0.34) return 0.0;
        float xOffset = 0.22 + 0.56 * fract(rnd * 17.3);
        float dx = abs(f.x - xOffset);
        float streak = (1.0 - smoothstep(0.0, 0.085, dx)) * smoothstep(0.0, 0.25, f.y) * (1.0 - smoothstep(0.28, 1.0, f.y));
        return streak * (0.45 + 0.55 * fract(rnd * 9.1));
      }

      void main() {
        if (night < 0.002 && rain < 0.002 && lightning < 0.002) discard;
        vec2 uv = planeUV * crop.xy + crop.zw;

        // Cool rainy midnight sky & riverbank tint.
        float skyGrad = smoothstep(0.25, 0.95, uv.y);
        vec3 nightColor = mix(vec3(0.035, 0.065, 0.115), vec3(0.025, 0.055, 0.12), skyGrad);
        float nightAlpha = nightGrade * mix(0.74, 0.84, skyGrad);

        // Subtle slanted rain streaks across the window pane.
        float slant = 0.08 + wind * 0.14;
        float drops = 0.0;
        if (rain > 0.01) {
          drops += rainLayer(uv, 46.0, 1.85 + rain * 1.1, slant, 1.3) * 0.55;
          drops += rainLayer(uv, 78.0, 2.55 + rain * 1.5, slant * 1.15, 7.9) * 0.42;
          drops *= rain * (0.65 + 0.35 * skyGrad);
        }

        vec3 rainColor = mix(vec3(0.84, 0.90, 0.94), vec3(0.62, 0.76, 0.92), night);
        float rainAlpha = clamp(drops * (0.34 + night * 0.28), 0.0, 0.42);

        // Distant sheet lightning glow outside the window.
        vec3 flashColor = vec3(0.76, 0.86, 1.0);
        float flashAlpha = lightning * (0.34 + 0.22 * skyGrad);

        vec3 outColor = nightColor * nightAlpha + rainColor * rainAlpha + flashColor * flashAlpha;
        float outAlpha = clamp(nightAlpha + rainAlpha + flashAlpha, 0.0, 0.92);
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

  let target = {night: 0, rain: 0, wind: 0.15, storm: 0};
  let current = {night: 0, rain: 0, wind: 0.15, lightning: 0};
  let nextBoltAt = 0;
  let boltStart = -10;
  let elapsed = 0;

  function setSeat(seat) {
    const pools = lampPools[seat] ?? lampPools.sofa;
    shared.lampA.value.copy(pools.lampA);
    shared.lampB.value.copy(pools.lampB);
  }

  function updateCrop(w, h, left, top, width, height) {
    shared.crop.value.set(width / w, height / h, -left / w, 1 + (top - height) / h);
  }

  function setTarget(next) {
    target = {
      night: T.MathUtils.clamp(next.night ?? target.night, 0, 1),
      rain: T.MathUtils.clamp(next.rain ?? target.rain, 0, 1),
      wind: T.MathUtils.clamp(next.wind ?? target.wind, 0, 1),
      storm: T.MathUtils.clamp(next.storm ?? target.storm, 0, 1)
    };
  }

  function tick(dt, motion, bakedNight = false) {
    elapsed += dt;
    const rate = dt > 0 ? 1 - Math.exp(-3.2 * dt) : 1;
    current.night = T.MathUtils.lerp(current.night, target.night, rate);
    current.rain = T.MathUtils.lerp(current.rain, motion ? target.rain : 0, rate);
    current.wind = T.MathUtils.lerp(current.wind, target.wind, rate);

    // Subtle double-pulse distant lightning when storm audio is playing.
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
    shared.rain.value = current.rain;
    shared.wind.value = current.wind;
    shared.lightning.value = current.lightning;
    shared.time.value = elapsed;

    indoorMesh.visible = shared.nightGrade.value > 0.002;
    windowMesh.visible = indoorMesh.visible || current.rain > 0.002 || current.lightning > 0.002;

    return {
      night: current.night,
      rain: current.rain,
      wind: current.wind,
      lightning: current.lightning
    };
  }

  return {
    group,
    setSeat,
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
