import * as T from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {furnishingCatalog} from './room-furnishing.js';
import {softenShadow} from './lighting-shadow.js';

function buildProceduralKeepsake(kind) {
  const root = new T.Group();
  root.name = `Keepsake_${kind}`;

  if (kind === 'keepsake-cup') {
    const ceramic = new T.MeshStandardMaterial({color: 0xf7f2e6, roughness: 0.36, metalness: 0.04});
    const innerBlue = new T.MeshStandardMaterial({color: 0x224c72, roughness: 0.32, metalness: 0.06});
    const ribbonBlue = new T.MeshStandardMaterial({color: 0x5c8fc4, roughness: 0.45, metalness: 0.05});
    const body = new T.Mesh(new T.CylinderGeometry(0.042, 0.036, 0.088, 20), ceramic);
    body.position.y = 0.044;
    const rim = new T.Mesh(new T.TorusGeometry(0.041, 0.0035, 10, 24), innerBlue);
    rim.rotation.x = Math.PI / 2;
    rim.position.y = 0.086;
    const band = new T.Mesh(new T.CylinderGeometry(0.0405, 0.039, 0.014, 20, 1, true), ribbonBlue);
    band.position.y = 0.045;
    const handle = new T.Mesh(new T.TorusGeometry(0.022, 0.0045, 8, 16, Math.PI * 1.25), ceramic);
    handle.position.set(0.040, 0.048, 0);
    handle.rotation.z = -Math.PI * 0.62;
    root.add(body, rim, band, handle);
  } else if (kind === 'keepsake-chime') {
    const oak = new T.MeshStandardMaterial({color: 0xc59b6d, roughness: 0.72, metalness: 0.02});
    const brass = new T.MeshStandardMaterial({color: 0xd4a95d, roughness: 0.30, metalness: 0.78});
    const paper = new T.MeshStandardMaterial({color: 0xf7efe0, roughness: 0.85, metalness: 0});
    const base = new T.Mesh(new T.CylinderGeometry(0.042, 0.046, 0.012, 18), oak);
    base.position.y = 0.006;
    const post = new T.Mesh(new T.CylinderGeometry(0.004, 0.005, 0.165, 10), oak);
    post.position.set(-0.026, 0.088, 0);
    const arm = new T.Mesh(new T.CylinderGeometry(0.0032, 0.0032, 0.068, 10), brass);
    arm.rotation.z = Math.PI / 2;
    arm.position.set(0.004, 0.166, 0);
    const ring = new T.Mesh(new T.TorusGeometry(0.020, 0.0024, 8, 18), brass);
    ring.rotation.x = Math.PI / 2;
    ring.position.set(0.014, 0.156, 0);
    root.add(base, post, arm, ring);
    const offsets = [[0.014, 0], [-0.014, 0], [0, 0.014], [0, -0.014]];
    const lengths = [0.064, 0.054, 0.060, 0.048];
    offsets.forEach(([ox, oz], idx) => {
      const tube = new T.Mesh(new T.CylinderGeometry(0.0028, 0.0028, lengths[idx], 8), brass);
      tube.position.set(0.014 + ox, 0.154 - lengths[idx] / 2 - 0.008, oz);
      root.add(tube);
    });
    const tag = new T.Mesh(new T.BoxGeometry(0.018, 0.032, 0.0018), paper);
    tag.position.set(0.014, 0.064, 0);
    tag.rotation.y = 0.35;
    root.add(tag);
  } else if (kind === 'keepsake-lighthouse') {
    const stone = new T.MeshStandardMaterial({color: 0x7b8c92, roughness: 0.88, metalness: 0.02});
    const towerMat = new T.MeshStandardMaterial({color: 0xf7f2e4, roughness: 0.65, metalness: 0.02});
    const roofMat = new T.MeshStandardMaterial({color: 0xb6523e, roughness: 0.56, metalness: 0.06});
    const glassMat = new T.MeshStandardMaterial({
      color: 0xffe49c,
      emissive: 0xf4a83b,
      emissiveIntensity: 0.85,
      roughness: 0.25
    });
    const base = new T.Mesh(new T.CylinderGeometry(0.046, 0.054, 0.020, 12), stone);
    base.position.y = 0.010;
    const tower = new T.Mesh(new T.CylinderGeometry(0.018, 0.030, 0.105, 16), towerMat);
    tower.position.y = 0.072;
    const gallery = new T.Mesh(new T.CylinderGeometry(0.025, 0.024, 0.007, 16), roofMat);
    gallery.position.y = 0.126;
    const lantern = new T.Mesh(new T.CylinderGeometry(0.015, 0.015, 0.022, 14), glassMat);
    lantern.position.y = 0.140;
    const roof = new T.Mesh(new T.ConeGeometry(0.023, 0.026, 16), roofMat);
    roof.position.y = 0.163;
    root.add(base, tower, gallery, lantern, roof);
  } else {
    // keepsake-hydrangea: miniature oak desktop frame with pressed blue-lavender blooms
    const oak = new T.MeshStandardMaterial({color: 0xc29768, roughness: 0.72, metalness: 0.02});
    const matPaper = new T.MeshStandardMaterial({color: 0xf8f3e6, roughness: 0.9, metalness: 0});
    const leafMat = new T.MeshStandardMaterial({color: 0x568464, roughness: 0.82});
    const bloomA = new T.MeshStandardMaterial({color: 0x6f9ce0, roughness: 0.72});
    const bloomB = new T.MeshStandardMaterial({color: 0x999ce3, roughness: 0.72});
    const frameGroup = new T.Group();
    frameGroup.rotation.x = -0.22;
    frameGroup.position.set(0, 0.068, 0);
    const backing = new T.Mesh(new T.BoxGeometry(0.106, 0.132, 0.012), oak);
    const canvasPaper = new T.Mesh(new T.BoxGeometry(0.086, 0.112, 0.004), matPaper);
    canvasPaper.position.z = 0.006;
    const stand = new T.Mesh(new T.BoxGeometry(0.026, 0.088, 0.008), oak);
    stand.position.set(0, -0.018, -0.032);
    stand.rotation.x = 0.45;
    frameGroup.add(backing, canvasPaper, stand);
    const leaf1 = new T.Mesh(new T.SphereGeometry(0.016, 8, 6), leafMat);
    leaf1.scale.set(1.3, 0.75, 0.25);
    leaf1.position.set(-0.014, -0.018, 0.010);
    const leaf2 = new T.Mesh(new T.SphereGeometry(0.016, 8, 6), leafMat);
    leaf2.scale.set(1.3, 0.75, 0.25);
    leaf2.position.set(0.015, -0.016, 0.010);
    frameGroup.add(leaf1, leaf2);
    const petals = [
      [0, 0.014, 0.012, bloomA],
      [-0.014, 0.008, 0.011, bloomB],
      [0.014, 0.009, 0.011, bloomA],
      [-0.007, 0.024, 0.011, bloomB],
      [0.008, 0.022, 0.011, bloomA]
    ];
    for (const [px, py, pz, mat] of petals) {
      const f = new T.Mesh(new T.SphereGeometry(0.011, 8, 6), mat);
      f.scale.set(1, 1, 0.35);
      f.position.set(px, py, pz);
      frameGroup.add(f);
    }
    root.add(frameGroup);
  }

  return root;
}

export function furnishingModels() {
  const loader = new GLTFLoader();
  const templates = new Map();
  let disposed = false;

  function disposeModel(model) {
    const resources = new Set();
    model.traverse(mesh => {
      if (!mesh.isMesh) return;
      resources.add(mesh.geometry);
      for (const material of [].concat(mesh.material)) {
        resources.add(material);
        for (const value of Object.values(material)) if (value?.isTexture) resources.add(value);
      }
    });
    resources.forEach(resource => resource.dispose());
  }

  function normalizeModel(scene, entry) {
    const bounds = new T.Box3().setFromObject(scene, true);
    const size = bounds.getSize(new T.Vector3());
    const center = bounds.getCenter(new T.Vector3());
    const scale = entry.size / (entry.type === 'book' ? Math.max(size.x, size.z) : Math.max(size.y, 0.001));
    scene.scale.multiplyScalar(scale);
    scene.position.addScaledVector(center.setY(bounds.min.y), -scale);
    scene.traverse(mesh => {
      if (!mesh.isMesh) return;
      mesh.castShadow = mesh.receiveShadow = true;
      for (const material of [].concat(mesh.material)) {
        softenShadow(material);
        if (material.name === 'alarm_clock_01_Glass') {
          material.transparent = true;
          material.opacity = .13;
          material.depthWrite = false;
          mesh.castShadow = false;
        }
      }
    });
    return scene;
  }

  function load(type) {
    if (templates.has(type)) return templates.get(type);
    const entry = furnishingCatalog.find(item => item.type === type);
    if (!entry) return Promise.reject(new Error('Unknown furnishing type: ' + type));

    if (entry.procedural) {
      const promise = Promise.resolve().then(() => {
        if (disposed) throw new Error('Room disposed');
        const built = buildProceduralKeepsake(entry.procedural);
        return normalizeModel(built, entry);
      });
      templates.set(type, promise);
      return promise;
    }

    const promise = loader.loadAsync('/scene/furnishings/' + entry.asset + '.gltf').then(({scene}) => {
      if (disposed) {
        disposeModel(scene);
        throw new Error('Room disposed');
      }
      const omitted = entry.omit && scene.getObjectByName(entry.omit);
      if (omitted) {
        // Keep the shared materials and textures alive for the meshes that still use them.
        omitted.removeFromParent();
        omitted.traverse(mesh => mesh.geometry?.dispose());
      }
      return normalizeModel(scene, entry);
    }).catch(error => {
      templates.delete(type);
      throw error;
    });
    templates.set(type, promise);
    return promise;
  }

  return {
    load,
    dispose() {
      disposed = true;
      for (const promise of templates.values()) promise.then(disposeModel, () => {});
      templates.clear();
    }
  };
}
