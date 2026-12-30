import {readingLightStudy} from './reading-study.js';
import * as T from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {buildCompanion} from './companion.js';
import {hydrangeas} from './hydrangeas.js';
import {riverSurface} from './river.js';
import {createAtmosphere} from './atmosphere.js';
import {roomCup, seatReflections} from './room-cup.js';
import {roomLight} from './room-light.js';
import {actionDurations} from './director.js';
import {resolveDecorItems} from './room-furnishing.js';
import {furnishingModels} from './furnishing-models.js';
import {DEFAULT_ROOM_PACK, plateUrl} from './core/room-pack.js';

async function get(url) {
  const response = await fetch(url);
  if (!response.ok) throw new Error(url);
  return response;
}

async function depthMesh(url) {
  const buf = await (await get(url)).arrayBuffer();
  const counts = new Uint32Array(buf, 0, 2);
  const coords = Float32Array.from(new Int16Array(buf, 8, counts[0] * 3), n => n * .001);
  const index = new Uint32Array(buf.slice(8 + counts[0] * 6));
  const geo = new T.BufferGeometry();
  geo.setAttribute('position', new T.BufferAttribute(coords, 3));
  geo.setIndex(new T.BufferAttribute(index, 1));
  const mat = new T.MeshBasicMaterial({colorWrite: false, side: T.DoubleSide});
  const o = new T.Mesh(geo, mat);
  o.renderOrder = -5;
  return o;
}

export async function startScene(stage, callbacks = {}) {
  const {
    pack = DEFAULT_ROOM_PACK,
    onTouch = () => {},
    mouth = () => 0,
    onCup = () => {},
    onAnchors = () => {},
    shouldThrottle = () => false,
    initialDecor = {},
    onDecorError = () => {}
  } = callbacks;

  const canvas = stage.querySelector('canvas');
  const plate = stage.querySelector('#plate');
  const renderer = new T.WebGLRenderer({canvas, antialias: true, alpha: true, powerPreference: 'low-power'});
  renderer.setClearColor(0x000000, 0);
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.75));
  renderer.toneMapping = T.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.94;

  const scene = new T.Scene();
  const sunroom = pack.id === 'whale-sunroom';
  const [seats, room, asset, coefficients, nightCoefficients] = await Promise.all([
    get(pack.assets.seatsConfig).then(r => r.json()),
    depthMesh(pack.assets.depthMesh),
    new GLTFLoader().loadAsync(pack.assets.companion),
    get(pack.assets.seatLight).then(r => r.json()).catch(() => null),
    sunroom ? get(pack.assets.platePrefix + 'seat-light-night.json').then(r => r.json()).catch(() => null) : null
  ]);
  scene.add(room);

  const camera = new T.PerspectiveCamera();
  const reference = new T.Matrix4();
  const placements = seats.cupPlacements ?? {
    sofa: {position: [-.62, .568, -1.25], rotation: Math.PI},
    computer: {position: [.085, .7834, -5.005], rotation: 0}
  };
  const companion = buildCompanion(asset.scene, seats.keyboard, placements, room.geometry, pack.id);
  scene.add(companion.group);
  const study = sunroom ? readingLightStudy(companion.model) : null;

  const lamps = sunroom ? {
    sofa: seats.readingLamp.origin,
    computer: pack.lighting.deskLamp.position
  } : null;
  const daylight = roomLight(renderer, scene, room.geometry, companion, coefficients, {
    sofa: pack.seats.sofa.lightCenter,
    computer: pack.seats.computer.lightCenter
  }, lamps, nightCoefficients);

  let cup = null;
  try {
    cup = await roomCup(renderer, sunroom);
    await Promise.all(['sofa', 'computer'].map(seat => {
      const image = new Image();
      image.src = plateUrl(pack, seat, true);
      return image.decode();
    }));
    scene.add(cup.cup, cup.shadow);
    companion.drink.attach(cup.cup);
    stage.dataset.cup = 'ready';
  } catch (error) {
    cup?.dispose();
    cup = null;
    console.warn('Room cup', error);
    stage.dataset.cup = 'fallback';
  }

  const reflections = seatReflections(companion, cup, pack.assets.platePrefix, sunroom);
  let disposed = false;
  let nightOpacity = '0.000';
  // The evening renders omit the cup, which is animated on the WebGL canvas.
  const nightPlates = new Map();
  if (cup && lamps) {
    for (const seat of ['sofa', 'computer']) {
      const image = new Image();
      image.className = 'night-plate';
      image.alt = '';
      image.src = pack.assets.platePrefix + seat + '-night.webp';
      image.decode().then(() => {
        if (disposed) return;
        image.hidden = true;
        plate.after(image);
        nightPlates.set(seat, image);
        resize();
      }).catch(() => console.warn('Using ambient night lighting for', seat));
    }
  }
  const atmosphere = createAtmosphere({
    sofa: pack.seats.sofa.lampPools,
    computer: pack.seats.computer.lampPools
  });
  scene.add(atmosphere.group);

  const dayLampColor = new T.Color(0xffe4ad);
  const nightLampColor = new T.Color(0xffc97a);
  const readingCfg = pack.lighting.readingLamp;
  const deskCfg = pack.lighting.deskLamp;
  const readingLight = new T.SpotLight(0xffe4ad, readingCfg.dayIntensity, 3.2, .56, .82, 1.8);
  readingLight.position.fromArray(seats.readingLamp.origin);
  readingLight.target.position.fromArray(seats.readingLamp.target);
  scene.add(readingLight, readingLight.target);

  const deskLamp = new T.SpotLight(0xffca7a, deskCfg.dayIntensity, 2.8, .68, .85, 1.7);
  deskLamp.position.fromArray(deskCfg.position);
  deskLamp.target.position.fromArray(deskCfg.target);
  scene.add(deskLamp, deskLamp.target);

  let river = null, flowers = null, seaTime = 0, breeze = 0;
  let roomGrowth = {lighthouseLit: false, hydrangeaBloom: 0, whaleUnlocked: false};
  let view = 'sofa', width = 1, height = 1, lastFrame = 0, previous = 0, manual = false;
  // Subtle unified pixel-locked camera parallax (±1.3° visual glide), gentle breathing & focus ritual zoom
  let camTargetX = 0, camTargetY = 0, camX = 0, camY = 0;
  let focusZoomTarget = 0, focusZoom = 0, lampPulse = 0;
  let lastCropSig = '';

  // Curated tabletop props (replaces freeform 3D placement editor).
  const decorGroups = new Map();
  const models = furnishingModels();
  const contactGeometry = new T.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
  const contactMaterial = new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    vertexShader: 'varying vec2 vUv; void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader: 'varying vec2 vUv; void main(){float r=length(vUv*2.-1.);float core=exp(-r*r*3.4);float halo=clamp(1.-r,0.,1.);gl_FragColor=vec4(.10,.07,.045,clamp(core*.48+halo*halo*.22,0.,.62));}'
  });
  const contactBounds = new T.Box3();
  const contactSize = new T.Vector3();

  const anchors = {
    sofa: {
      seat: pack.seats.sofa.anchors.seat,
      journal: pack.seats.sofa.anchors.journal,
      cup: seats.cup?.sofa ?? [-.790, .617, -.909]
    },
    computer: {
      seat: pack.seats.computer.anchors.seat,
      journal: pack.seats.computer.anchors.journal,
      cup: seats.cup?.computer ?? [-.920, .8324, -5.430]
    }
  };

  function applyProjection(forceAnchors = false) {
    if (!width || !height) return;
    // Zoom the complete projected scene, including the depth pass and all hit targets.
    const close = study && view === 'sofa' && width >= height;
    const motionOn = companion.state.motion && !manual;
    // Small overscan (3.2%) provides headroom for unified 2D+3D parallax & gentle camera breathing
    const breathZoom = motionOn ? Math.sin(seaTime * 0.44) * 0.0024 : 0;
    const overscan = motionOn ? (1.032 + focusZoom * 0.018 + breathZoom) : 1;
    const w = Math.max(width, height * 1.6) * (close ? 1.24 : 1) * overscan;
    const h = w / 1.6;
    const center = study && view === 'sofa' && width < height ? .47 : seats[view].center;
    const baseLeft = T.MathUtils.clamp(width / 2 - center * w, width - w, 0);
    const baseTop = (height - h) * (close ? .44 : .5);
    const maxPanX = Math.max(0, (w - width) * 0.44);
    const maxPanY = Math.max(0, (h - height) * 0.42);
    const breathY = motionOn ? Math.sin(seaTime * 0.36 + 0.8) * Math.min(3.5, maxPanY * 0.22) : 0;
    const panX = motionOn ? T.MathUtils.clamp(-camX * Math.min(18, maxPanX), -maxPanX, maxPanX) : 0;
    const panY = motionOn ? T.MathUtils.clamp(-camY * Math.min(11, maxPanY) + breathY, -maxPanY, maxPanY) : 0;
    const left = T.MathUtils.clamp(baseLeft + panX, width - w, 0);
    const top = T.MathUtils.clamp(baseTop + panY, height - h, 0);

    const sig = `${view}|${w.toFixed(1)}|${h.toFixed(1)}|${left.toFixed(1)}|${top.toFixed(1)}`;
    if (!forceAnchors && sig === lastCropSig) return;
    lastCropSig = sig;

    river?.update(view, w, h, left, top, width, height);
    atmosphere.updateCrop(w, h, left, top, width, height);
    const crop = {width: w + 'px', height: h + 'px', left: left + 'px', top: top + 'px'};
    Object.assign(plate.style, crop);
    for (const [seat, image] of nightPlates) {
      image.hidden = seat !== view;
      Object.assign(image.style, crop);
      image.style.opacity = nightOpacity;
    }
    const clip = new T.Matrix4().set(
      w / width, 0, 0, 2 * (left + w / 2) / width - 1,
      0, h / height, 0, 1 - 2 * (top + h / 2) / height,
      0, 0, 1, 0,
      0, 0, 0, 1
    );
    camera.projectionMatrix.multiplyMatrices(clip, reference);
    camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();

    if (forceAnchors) {
      const projected = {};
      for (const [id, xyz] of Object.entries(anchors[view])) {
        const pos = new T.Vector3(...xyz).project(camera);
        const x = (pos.x + 1) * 50;
        const y = (1 - pos.y) * 50;
        projected[id] = {x, y, hidden: x < 7 || x > 93 || y < 14 || y > 83 || pos.z > 1};
      }
      onAnchors(projected);
    }
  }

  function resize() {
    width = stage.clientWidth;
    height = stage.clientHeight;
    if (!width || !height) return;
    renderer.setSize(width, height, false);
    applyProjection(true);
  }

  function setView(v) {
    // Invalidate shadow geometry cache before switching seated contact geometry.
    renderer.info.render.frame++;
    view = v;
    daylight.setSeat(v);
    new T.Matrix4().fromArray(seats[v].cameraWorld).decompose(camera.position, camera.quaternion, camera.scale);
    camera.updateMatrixWorld(true);
    reference.fromArray(seats[v].projection);
    atmosphere.setSeat(v);
    companion.setSeat(v);
    resize();
    reflections.setSeat(v);
    if (cup) {
      cup.setHome(placements[v].position, v);
      plate.src = plateUrl(pack, v, true);
    }
    companion.update(0);
    cup?.update();
  }

  function setDecor(slots) {
    const items = resolveDecorItems(slots, pack.decorSlots);
    const keep = new Map(items.map(item => [item.id, item]));
    for (const [id, entry] of decorGroups) {
      const next = keep.get(id);
      if (!next || next.type !== entry.type) {
        scene.remove(entry.group);
        decorGroups.delete(id);
      }
    }
    for (const item of items) {
      let entry = decorGroups.get(item.id);
      if (!entry) {
        const group = new T.Group();
        group.userData.decorSlot = item.id;
        entry = {type: item.type, group};
        decorGroups.set(item.id, entry);
        scene.add(group);
        const target = entry;
        models.load(item.type).then(model => {
          if (decorGroups.get(item.id) !== target) return;
          const prop = model.clone(true);
          contactBounds.setFromObject(prop).getSize(contactSize);
          const contact = new T.Mesh(contactGeometry, contactMaterial);
          contact.scale.set(contactSize.x * 1.13, 1, contactSize.z * 1.13);
          contact.position.y = .0006;
          contact.raycast = () => {};
          target.group.add(prop, contact);
          daylight.refresh();
        }, () => {
          if (decorGroups.get(item.id) !== target) return;
          decorGroups.delete(item.id);
          scene.remove(target.group);
          onDecorError(item.type);
        });
      }
      entry.group.position.set(item.x, item.y, item.z);
      entry.group.rotation.y = item.rotation;
      entry.group.scale.setScalar(item.scale);
    }
    daylight.refresh();
  }

  setDecor(initialDecor);
  setView('sofa');

  // The moving plants remain available even if a panorama fails to load.
  if (sunroom) hydrangeas().then(effect => {
    if (disposed) return effect.dispose();
    flowers = effect;
    scene.add(flowers.mesh);
    stage.dataset.hydrangeas = 'ready';
  }).catch(error => {
    stage.dataset.hydrangeas = 'unavailable';
    console.warn('Window flowers', error);
  });
  if (sunroom) riverSurface(seats).then(effect => {
    if (disposed) {
      effect.dispose();
      return;
    }
    river = effect;
    river.setWhaleUnlocked(roomGrowth.whaleUnlocked);
    atmosphere.setWindowMasks(river.masks);
    scene.add(river.mesh);
    resize();
    stage.dataset.river = 'ready';
  }).catch(error => {
    stage.dataset.river = 'still';
    console.warn('Window motion', error);
  });

  const observer = new ResizeObserver(resize);
  observer.observe(stage);

  const ray = new T.Raycaster();
  function rayFor(e) {
    const r = canvas.getBoundingClientRect();
    ray.setFromCamera(
      new T.Vector2((e.clientX - r.left) / r.width * 2 - 1, 1 - (e.clientY - r.top) / r.height * 2),
      camera
    );
  }

  function pick(e) {
    if (e.button !== 0) return;
    rayFor(e);
    const body = ray.intersectObject(companion.model, true).find(hit => hit.object.material?.visible !== false);
    const vessel = cup && !companion.drink.active ? ray.intersectObject(cup.cup, true)[0] : null;
    if (!vessel && !body) return;
    const wall = ray.intersectObject(room)[0]?.distance ?? Infinity;
    if (vessel && vessel.distance <= Math.min(wall + .002, body?.distance ?? Infinity)) {
      onCup();
      return;
    }
    if (body && wall >= body.distance - .02) onTouch();
  }

  function onPointerMove(e) {
    if (e.pointerType === 'touch') return;
    const r = canvas.getBoundingClientRect();
    if (!r.width || !r.height) return;
    const nx = ((e.clientX - r.left) / r.width) * 2 - 1;
    const ny = ((e.clientY - r.top) / r.height) * 2 - 1;
    camTargetX = T.MathUtils.clamp(nx, -1, 1);
    camTargetY = T.MathUtils.clamp(ny, -1, 1);
    companion.setPointer(nx, ny);
  }

  canvas.addEventListener('pointerup', pick);
  window.addEventListener('pointermove', onPointerMove, {passive: true});

  renderer.setAnimationLoop(now => {
    if (document.hidden || !width || !height) {
      previous = 0;
      return;
    }
    const state = companion.state;
    const interacting = companion.drink.active || companion.lively || (state.type !== 'drink' && state.time - state.start < (actionDurations[state.type] ?? 0));
    if (previous && !interacting && !companion.turningPage && !manual && shouldThrottle()) return;
    const interval = interacting || companion.turningPage ? 1000 / 60 : state.motion ? 1000 / 30 : 1000 / 15;
    if (now - lastFrame < interval - .6) return;
    const dt = previous ? Math.min((now - previous) / 1000, .1) : 1 / 30;
    lastFrame = previous = now;
    const evening = nightPlates.get(view);
    const atmo = atmosphere.tick(manual ? 0 : dt, state.motion, !!evening);
    const opacity = atmo.night.toFixed(3);
    if (opacity !== nightOpacity) {
      nightOpacity = opacity;
      if (evening) evening.style.opacity = opacity;
    }
    if (study) {
      study.day.value = view === 'sofa' ? 1 - atmo.night : 0;
      study.night.value = atmo.night;
    }
    daylight.setAtmosphere(atmo.night, atmo.lightning);
    reflections.setNight(atmo.night >= .5);
    if (lampPulse > 0.001 && !manual) {
      lampPulse = Math.max(0, lampPulse - dt * 0.55);
    }
    companion.setAtmosphere({
      night: atmo.night,
      dusk: atmo.dusk ?? 0,
      dawn: atmo.dawn ?? 0,
      lampPulse
    });
    const lampWarmFactor = Math.min(1, atmo.night + (atmo.dusk ?? 0) * 0.65);
    const pulseBoost = 1 + lampPulse * 0.34;
    readingLight.color.copy(dayLampColor).lerp(nightLampColor, lampWarmFactor);
    readingLight.intensity = T.MathUtils.lerp(readingCfg.dayIntensity, readingCfg.nightIntensity, lampWarmFactor) * pulseBoost;
    deskLamp.intensity = T.MathUtils.lerp(deskCfg.dayIntensity, deskCfg.nightIntensity, lampWarmFactor) * pulseBoost;
    companion.update(manual ? 0 : dt, mouth());
    cup?.update();
    stage.classList.toggle('drinking', companion.drink.active);
    daylight.update(now, interacting, state.motion);
    // Freeze the current pose on pause, including the cloud position.
    if (state.motion && !manual) {
      seaTime += dt * (.88 + .45 * atmo.wind);
      breeze += (.78 + .65 * atmo.wind - breeze) * (1 - Math.exp(-dt * 2.3));
      const panRate = 1 - Math.exp(-dt * 2.4);
      camX += (camTargetX - camX) * panRate;
      camY += (camTargetY - camY) * panRate;
      focusZoom += (focusZoomTarget - focusZoom) * (1 - Math.exp(-dt * 1.9));
      applyProjection(false);
    }
    river?.tick(seaTime, atmo.night, atmo.dusk, atmo.dawn, state.motion && !manual ? dt : 0);
    flowers?.update(seaTime, breeze, atmo.night, roomGrowth.hydrangeaBloom);
    renderer.render(scene, camera);
  });

  return {
    act: (name, priority) => companion.act(name, priority),
    perform: name => companion.perform(name),
    whenSettled: () => companion.whenSettled(),
    holdForSeat: value => companion.holdForSeat(value),
    cancelInteraction: () => companion.cancelInteraction(),
    setMotion(value) { companion.state.motion = value; },
    setAtmosphere(params) { atmosphere.setTarget(params); },
    setRoomGrowth(next = {}) {
      roomGrowth = {
        lighthouseLit: Boolean(next.lighthouseLit),
        hydrangeaBloom: Number.isFinite(next.hydrangeaBloom) ? next.hydrangeaBloom : 0,
        whaleUnlocked: Boolean(next.whaleUnlocked)
      };
      river?.setWhaleUnlocked(roomGrowth.whaleUnlocked);
    },
    triggerWhaleBreach() {
      river?.triggerWhaleBreach();
    },
    triggerBayWonder(wonderId) {
      river?.triggerBayWonder?.(wonderId);
    },
    setOutfit(spec) {
      companion.setOutfit(spec);
    },
    setFocusState(params) {
      companion.setFocusState(params);
      focusZoomTarget = params?.mode === 'focus' ? 1 : 0;
    },
    pulseRitual(strength = 1) {
      lampPulse = Math.max(lampPulse, T.MathUtils.clamp(strength, 0, 1));
    },
    setView,
    canDrink: !!cup,
    setDecor,
    get bookDown() { return companion.bookDown; },
    debug: {
      ...(import.meta.env.DEV ? {companion, renderer, camera, cup} : {}),
      inspect: () => companion.inspect(),
      seekDrink(time) {
        manual = true;
        companion.seekDrink(time);
        cup?.update();
        daylight.refresh();
        renderer.render(scene, camera);
      },
      resume() { manual = false; },
      cancel: () => companion.cancelInteraction(),
      showCharacter(value) {
        companion.group.visible = value;
        daylight.refresh();
        renderer.render(scene, camera);
      },
      project(xyz) { return new T.Vector3(...xyz).project(camera).toArray(); },
      decor: () => [...decorGroups.entries()].map(([id, entry]) => ({
        id,
        type: entry.type,
        position: entry.group.position.toArray(),
        meshes: Number(entry.group.children.length > 0)
      }))
    },
    dispose() {
      disposed = true;
      canvas.removeEventListener('pointerup', pick);
      window.removeEventListener('pointermove', onPointerMove);
      observer.disconnect();
      for (const image of nightPlates.values()) image.remove();
      setDecor({});
      models.dispose();
      contactGeometry.dispose();
      contactMaterial.dispose();
      river?.dispose();
      flowers?.dispose();
      atmosphere.dispose();
      reflections.dispose();
      cup?.dispose();
      daylight.dispose();
      renderer.setAnimationLoop(null);
      renderer.dispose();
    }
  };
}
