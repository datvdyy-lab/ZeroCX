import * as THREE from 'three';
import { Sky } from 'three/addons/objects/Sky.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { pose, pointOnPath, shapesAt } from './course.js';
import { createRoadster } from './roadster.js';

const SKY = {
  'day-tropic': { turb: 2.4, ray: 1.15, mie: 0.003, elev: 58, az: 160, fog: 0xb7d9f2, near: 140, far: 980, exp: 0.82, sky: 0x7ec8f0, ground: 0x3d7a55 },
  'day-haze': { turb: 5.2, ray: 1.05, mie: 0.006, elev: 42, az: 210, fog: 0xe7d2a4, near: 90, far: 860, exp: 0.8, sky: 0xf0c48a, ground: 0x8a6840 },
  golden: { turb: 3.4, ray: 0.9, mie: 0.006, elev: 9, az: 250, fog: 0xe0a878, near: 36, far: 480, exp: 0.7, sky: 0xf0a868, ground: 0x6a5344 },
  overcast: { turb: 12, ray: 0.35, mie: 0.02, elev: 48, az: 180, fog: 0xb7bcc6, near: 28, far: 260, exp: 0.9, sky: 0xc5ccd4, ground: 0x6d747c },
  night: { off: true, fog: 0x070b14, near: 28, far: 340, exp: 0.58, sky: 0x1a2744, ground: 0x090b10, bg: 0x05070e },
  bluehour: { off: true, fog: 0x1c2a48, near: 36, far: 420, exp: 0.74, sky: 0x3a5a86, ground: 0x1a140e, bg: 0x142038 },
};

function canvasTex(w, h, draw) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  draw(c.getContext('2d'), w, h);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function windowTex(lit, warm) {
  return canvasTex(128, 256, (g, w, h) => {
    g.fillStyle = '#12161c';
    g.fillRect(0, 0, w, h);
    for (let y = 6; y < h; y += 12) {
      for (let x = 5; x < w; x += 9) {
        const on = Math.random() < lit;
        g.fillStyle = on ? (warm ? '#f0c48a' : '#d5e4f2') : '#232a33';
        g.fillRect(x, y, 5, 7);
      }
    }
  });
}

function asphaltTex() {
  return canvasTex(512, 512, (g, w, h) => {
    g.fillStyle = '#2a2e33';
    g.fillRect(0, 0, w, h);
    for (let i = 0; i < 1400; i++) {
      g.fillStyle = `rgba(255,255,255,${Math.random() * 0.05})`;
      g.fillRect(Math.random() * w, Math.random() * h, 2, 2);
    }
    g.strokeStyle = '#f4f1ea';
    g.lineWidth = 10;
    g.setLineDash([36, 28]);
    g.beginPath();
    g.moveTo(w / 2, 0);
    g.lineTo(w / 2, h);
    g.stroke();
  });
}

function makeMat(color, opts = {}) {
  const mat = new THREE.MeshStandardMaterial({ color, roughness: 0.7, metalness: 0.05, ...opts });
  return mat;
}

function boxMesh(box, material, origin) {
  const sx = box.max.x - box.min.x;
  const sy = box.max.y - box.min.y;
  const sz = box.max.z - box.min.z;
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(sx, sy, sz), material);
  mesh.position.set(
    (box.min.x + box.max.x) / 2 - origin.x,
    (box.min.y + box.max.y) / 2 - origin.y,
    (box.min.z + box.max.z) / 2 - origin.z,
  );
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

export function createWorld(renderer) {
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(66, 1, 0.12, 2400);
  camera.position.set(8, 4, 16);

  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.05).texture;

  const sky = new Sky();
  sky.scale.setScalar(450000);
  scene.add(sky);
  const sunDir = new THREE.Vector3();
  const hemi = new THREE.HemisphereLight(0xb7d4ea, 0x6a6248, 0.72);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xfff4e5, 3.1);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.camera.near = 2;
  sun.shadow.camera.far = 220;
  sun.shadow.camera.left = -36;
  sun.shadow.camera.right = 36;
  sun.shadow.camera.top = 36;
  sun.shadow.camera.bottom = -36;
  sun.shadow.bias = -0.0004;
  scene.add(sun, sun.target);

  const composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));
  const bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), 0.22, 0.35, 0.94);
  composer.addPass(bloom);
  composer.addPass(new OutputPass());

  const car = createRoadster();
  scene.add(car.root);

  const course = new THREE.Group();
  scene.add(course);
  const vista = new THREE.Group();
  scene.add(vista);

  const plume = createPlumes();
  scene.add(plume.points);

  const disposables = [];
  let hoops = [];
  let levelRef = null;
  let mode = 'menu';
  let bank = 0;
  const forward = new THREE.Vector3();
  const camWant = new THREE.Vector3();
  const look = new THREE.Vector3();
  const tmp = new THREE.Vector3();
  const windowsDay = windowTex(0.18, false);
  const windowsNight = windowTex(0.72, true);
  const asphalt = asphaltTex();
  asphalt.wrapS = THREE.RepeatWrapping;
  asphalt.wrapT = THREE.RepeatWrapping;

  function track(obj) {
    disposables.push(obj);
    return obj;
  }

  function clearGroup(group) {
    group.traverse((obj) => {
      if (obj.geometry) obj.geometry.dispose();
      if (obj.material && obj.userData.disposeMat) {
        const list = [].concat(obj.material);
        list.forEach((m) => m.dispose());
      }
    });
    group.clear();
    hoops = [];
  }

  function applySky(name) {
    const preset = SKY[name] || SKY['day-tropic'];
    const phi = THREE.MathUtils.degToRad(90 - preset.elev);
    const theta = THREE.MathUtils.degToRad(preset.az);
    sunDir.setFromSphericalCoords(1, phi, theta);
    if (preset.off) {
      sky.visible = false;
      scene.background = new THREE.Color(preset.bg);
      scene.fog = new THREE.Fog(preset.fog, preset.near, preset.far);
      hemi.color.set(preset.sky);
      hemi.groundColor.set(preset.ground);
      hemi.intensity = 0.35;
      sun.intensity = 0.55;
      sun.color.set(preset.sky);
      bloom.strength = 0.45;
    } else {
      sky.visible = true;
      const u = sky.material.uniforms;
      u.turbidity.value = preset.turb;
      u.rayleigh.value = preset.ray;
      u.mieCoefficient.value = preset.mie;
      u.mieDirectionalG.value = 0.72;
      u.sunPosition.value.copy(sunDir);
      scene.background = null;
      scene.fog = new THREE.Fog(preset.fog, preset.near, preset.far);
      hemi.color.set(preset.sky);
      hemi.groundColor.set(preset.ground);
      hemi.intensity = 0.7;
      sun.intensity = 3.2;
      sun.color.set(0xfff5e8);
      bloom.strength = 0.1;
    }
    renderer.toneMappingExposure = preset.exp;
  }

  function styleMaterial(style, night) {
    const win = night ? windowsNight : windowsDay;
    if (style === 'gold' || style === 'goldfill') {
      return makeMat(0xb08d57, { metalness: 0.92, roughness: 0.28 });
    }
    if (style === 'glass' || style === 'glasswall') {
      return new THREE.MeshPhysicalMaterial({
        color: 0xb7c9d4,
        metalness: 0.1,
        roughness: 0.06,
        transmission: 0.55,
        transparent: true,
        opacity: 0.45,
        thickness: 0.6,
      });
    }
    if (style === 'concrete' || style === 'gantry') return makeMat(0xc8c2b6, { roughness: 0.82 });
    if (style === 'train') return makeMat(0xd8d4cc, { metalness: 0.4, roughness: 0.35 });
    if (style === 'fence') return makeMat(0x9aa3a8, { metalness: 0.6, roughness: 0.4 });
    if (style === 'tower') return new THREE.MeshStandardMaterial({ color: 0xd9d3c8, roughness: 0.45, metalness: 0.25, map: win, emissive: night ? 0x3a2a18 : 0x000000, emissiveMap: night ? win : null, emissiveIntensity: night ? 0.6 : 0 });
    if (style === 'frond') return makeMat(0x2f6b45, { roughness: 0.85 });
    if (style === 'hedge') return makeMat(0x1f6a3c, { roughness: 0.9 });
    if (style === 'museumbar' || style === 'rodbar') return makeMat(0xd5d8dc, { metalness: 0.8, roughness: 0.25 });
    return makeMat(0xd5dbe2, { metalness: 0.55, roughness: 0.35, map: style === 'steel' ? win : null });
  }

  function addSolid(def, night) {
    const group = new THREE.Group();
    group.userData.def = def;
    const mat = styleMaterial(def.style, night);
    mat.userData = { disposeMat: false };
    if (def.kind === 'frame') {
      const still = { ...def, amp: 0 };
      const origin = { x: def.x || 0, y: def.y || 0, z: def.z || 0 };
      for (const b of shapesAt(still, 0).boxes) group.add(boxMesh(b, mat, origin));
      if (def.style === 'gold') {
        const edge = makeMat(0xe6c98a, { metalness: 1, roughness: 0.22, emissive: 0x5a3e16, emissiveIntensity: 0.25 });
        const hx = (def.gapW || 26) / 2;
        const hy = (def.gapH || 30) / 2;
        const leg = def.leg || 3;
        const rim = new THREE.Mesh(new THREE.TorusGeometry((hx + hy) / 2, 0.01, 4, 4), edge);
        rim.visible = false;
        group.add(rim);
      }
      group.userData.anchor = 'center';
    } else if (def.kind === 'torus') {
      const geo = new THREE.TorusGeometry(def.R, def.tube, 20, 64);
      const color = def.style === 'museum' ? 0xd5d8dc : 0xd5e7ee;
      const torusMat = new THREE.MeshPhysicalMaterial({
        color,
        metalness: def.style === 'museum' ? 0.92 : 0.15,
        roughness: def.style === 'museum' ? 0.16 : 0.05,
        transmission: def.style === 'museum' ? 0.15 : 0.72,
        thickness: 1.2,
        transparent: true,
        opacity: def.style === 'museum' ? 1 : 0.55,
      });
      const mesh = new THREE.Mesh(geo, torusMat);
      mesh.castShadow = true;
      group.add(mesh);
      if (def.style === 'museum') {
        const band = new THREE.Mesh(new THREE.TorusGeometry(def.R, def.tube * 0.28, 8, 48), new THREE.MeshStandardMaterial({ color: 0x8fd0c2, emissive: 0x1f8f78, emissiveIntensity: 0.8, roughness: 0.3 }));
        group.add(band);
      }
      group.userData.anchor = 'center';
    } else if (def.kind === 'wheel') {
      const R = def.R;
      const tube = def.tube;
      const rim = new THREE.Mesh(new THREE.TorusGeometry(R, tube, 12, 48), makeMat(0xf4f1ea, { metalness: 0.4, roughness: 0.35 }));
      rim.castShadow = true;
      group.add(rim);
      const hub = new THREE.Mesh(new THREE.SphereGeometry(def.hub || 2.4, 16, 12), makeMat(0xc5ccd4, { metalness: 0.7, roughness: 0.3 }));
      group.add(hub);
      const spin = new THREE.Group();
      const spokeMat = makeMat(0xe7e1d6, { metalness: 0.5, roughness: 0.4 });
      const spokes = def.spokes || 6;
      for (let i = 0; i < spokes; i++) {
        const len = R - (def.hub || 2.4);
        const spoke = new THREE.Mesh(new THREE.BoxGeometry(len, (def.thick || 0.6) * 2, (def.thick || 0.6) * 2), spokeMat);
        spoke.position.x = (def.hub || 2.4) + len / 2;
        spoke.rotation.z = (i * Math.PI * 2) / spokes;
        spoke.position.applyAxisAngle(new THREE.Vector3(0, 0, 1), spoke.rotation.z);
        spoke.castShadow = true;
        spin.add(spoke);
        const cab = new THREE.Mesh(new THREE.BoxGeometry(1.4, 1.1, 1.1), makeMat(0x17324a, { metalness: 0.3, roughness: 0.4 }));
        cab.position.set(Math.cos(spoke.rotation.z) * (R - 1.2), Math.sin(spoke.rotation.z) * (R - 1.2), 0);
        spin.add(cab);
      }
      group.add(spin);
      group.userData.spin = spin;
      group.userData.anchor = 'center';
    } else if (def.kind === 'arch') {
      const mesh = new THREE.Mesh(
        new THREE.TorusGeometry(def.r || 10, def.tube || 0.65, 10, 28, Math.PI),
        def.style === 'canopy' ? makeMat(0x2c6b45, { roughness: 0.85 }) : makeMat(0xf2efe8, { roughness: 0.4 }),
      );
      mesh.castShadow = true;
      group.add(mesh);
      group.userData.anchor = 'arch';
    } else if (def.kind === 'sweep') {
      const len = (def.len || 12) * 2;
      const t = (def.thick || 0.62) * 2;
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(len, t, t), makeMat(0xd7dde4, { metalness: 0.6, roughness: 0.3 }));
      mesh.castShadow = true;
      group.add(mesh);
      group.userData.anchor = 'spin';
    } else if (def.kind === 'curtain') {
      const mesh = new THREE.Mesh(
        new THREE.BoxGeometry(def.w, def.h, def.d),
        new THREE.MeshPhysicalMaterial({
          color: 0xe7f6ff,
          transparent: true,
          opacity: 0.28,
          roughness: 0.15,
          transmission: 0.2,
          depthWrite: false,
        }),
      );
      group.add(mesh);
      group.userData.anchor = 'center';
    } else if (def.kind === 'rod') {
      const mesh = new THREE.Mesh(new THREE.CylinderGeometry(def.r || 0.26, def.r || 0.26, def.len, 6), makeMat(0x8d949c, { metalness: 0.85, roughness: 0.25 }));
      mesh.position.y = (def.yTop - def.len / 2);
      mesh.castShadow = true;
      group.add(mesh);
      group.userData.anchor = 'ground';
    } else if (def.kind === 'pillar') {
      const r = def.r || 0.8;
      const h = def.h || 12;
      let mesh;
      if (def.style === 'mast') {
        mesh = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.45, r, h, 8), makeMat(0xe7e1d6, { roughness: 0.5 }));
        const lamp = new THREE.Mesh(new THREE.SphereGeometry(r * 0.7, 10, 8), new THREE.MeshStandardMaterial({ color: 0xfff1d0, emissive: 0xffe0a8, emissiveIntensity: night ? 2 : 0.4 }));
        lamp.position.y = h / 2;
        mesh.add(lamp);
      } else if (def.style === 'frond') {
        mesh = new THREE.Mesh(new THREE.ConeGeometry(r * 3.2, h, 6), makeMat(0x2f6b45, { roughness: 0.86 }));
      } else if (def.style === 'tower') {
        mesh = new THREE.Mesh(new THREE.BoxGeometry(r * 2, h, r * 2), styleMaterial('tower', night));
      } else if (def.style === 'hedge') {
        mesh = new THREE.Mesh(new THREE.BoxGeometry(r * 2.4, h, r * 2.4), makeMat(0x1e6738, { roughness: 0.9 }));
      } else {
        mesh = new THREE.Mesh(new THREE.BoxGeometry(r * 2, h, r * 2), makeMat(0xd9d3c8, { roughness: 0.55 }));
      }
      mesh.position.y = h / 2;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      group.add(mesh);
      group.userData.anchor = 'ground';
    } else if (def.kind === 'plane' || def.kind === 'boat' || def.kind === 'truck') {
      group.add(buildVehicle(def));
      group.userData.anchor = 'center';
    } else {
      const still = { ...def, amp: 0 };
      const anchor = def.kind === 'wall' ? 'ground' : 'center';
      const origin = anchor === 'ground'
        ? { x: def.x || 0, y: 0, z: def.z || 0 }
        : { x: def.x || 0, y: def.y || 0, z: def.z || 0 };
      for (const b of shapesAt(still, 0).boxes) group.add(boxMesh(b, mat, origin));
      group.userData.anchor = anchor;
    }
    course.add(group);
  }

  function buildVehicle(def) {
    const g = new THREE.Group();
    if (def.kind === 'plane') {
      const body = makeMat(0xf7f4ee, { roughness: 0.35, metalness: 0.2 });
      const fuse = new THREE.Mesh(new THREE.CapsuleGeometry(def.h * 0.28, def.d * 0.55, 4, 8), body);
      fuse.rotation.x = Math.PI / 2;
      g.add(fuse);
      const wing = new THREE.Mesh(new THREE.BoxGeometry(def.w, 0.18, def.d * 0.28), body);
      g.add(wing);
      const fin = new THREE.Mesh(new THREE.BoxGeometry(0.16, def.h * 0.7, def.d * 0.18), makeMat(0x147c86));
      fin.position.set(0, def.h * 0.2, -def.d * 0.28);
      g.add(fin);
    } else if (def.kind === 'boat') {
      const hull = new THREE.Mesh(new THREE.BoxGeometry(def.w, def.h * 0.7, def.d), makeMat(0xf4f1ea, { roughness: 0.4 }));
      hull.position.y = -def.h * 0.1;
      g.add(hull);
      const cab = new THREE.Mesh(new THREE.BoxGeometry(def.w * 0.4, def.h * 0.5, def.d * 0.4), makeMat(0x163246, { metalness: 0.3, roughness: 0.3 }));
      cab.position.y = def.h * 0.35;
      g.add(cab);
    } else {
      const truck = new THREE.Mesh(new THREE.BoxGeometry(def.w, def.h, def.d), makeMat(0xe7e1d6, { roughness: 0.6 }));
      g.add(truck);
      const cab = new THREE.Mesh(new THREE.BoxGeometry(def.w * 0.9, def.h * 0.45, def.d * 0.3), makeMat(0x1d4c57));
      cab.position.set(0, def.h * 0.2, def.d * 0.2);
      g.add(cab);
    }
    g.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
    return g;
  }

  function addHoop(h, accent, finish) {
    const geo = new THREE.TorusGeometry(h.r, finish ? 0.22 : 0.12, 10, 36);
    const mat = new THREE.MeshStandardMaterial({
      color: accent,
      emissive: accent,
      emissiveIntensity: finish ? 1.4 : 0.45,
      roughness: 0.35,
      metalness: 0.4,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(h.x, h.y, h.z);
    course.add(mesh);
    hoops.push({ mesh, finish, base: finish ? 1.4 : 0.45 });
  }

  function dress(level) {
    const night = level.sky === 'night' || level.sky === 'bluehour';
    const edge = (level.boundsX || 34) + 20;
    const end = (level.finish?.z || 400) + 40;
    const ground = level.ground;
    const y = 0;

    if (ground === 'water' || level.dress?.includes('water') || level.dress?.includes('water-edge')) {
      const water = new THREE.Mesh(
        new THREE.PlaneGeometry(1800, 1800),
        new THREE.MeshStandardMaterial({ color: 0x148ea4, metalness: 0.35, roughness: 0.42 }),
      );
      water.rotation.x = -Math.PI / 2;
      water.position.y = 0.02;
      water.receiveShadow = true;
      course.add(water);
    }
    if (ground !== 'water') {
      const color = { sand: 0xc2a37a, garden: 0x1f6a45, hall: 0x1a1e24, highway: 0x3a3e44, concrete: 0x8d908a, plaza: 0xd9d3c8, runway: 0x1c3d2e, taxiway: 0x24533a }[ground] || 0x1c3d2e;
      const pad = new THREE.Mesh(new THREE.PlaneGeometry(1600, 1600), makeMat(color, { roughness: 0.92 }));
      pad.rotation.x = -Math.PI / 2;
      pad.receiveShadow = true;
      course.add(pad);
    }
    if (ground === 'sand' || level.dress?.includes('desert')) {
      const dunes = new THREE.Mesh(new THREE.PlaneGeometry(900, 900, 50, 50), makeMat(0xc6a56e, { roughness: 0.95 }));
      dunes.rotation.x = -Math.PI / 2;
      const pos = dunes.geometry.attributes.position;
      for (let i = 0; i < pos.count; i++) {
        const x = pos.getX(i);
        const z = pos.getY(i);
        const fade = THREE.MathUtils.smoothstep(Math.abs(x), 40, 90);
        pos.setZ(i, fade * (Math.sin(x * 0.02) * 2.4 + Math.cos(z * 0.015) * 3.1));
      }
      dunes.geometry.computeVertexNormals();
      dunes.receiveShadow = true;
      course.add(dunes);
    }
    if (ground === 'runway' || ground === 'taxiway' || level.dress?.includes('runway') || level.dress?.includes('taxiway')) {
      const strip = new THREE.Mesh(new THREE.PlaneGeometry(36, end + 120), new THREE.MeshStandardMaterial({ map: asphalt, roughness: 0.86, metalness: 0.05 }));
      strip.rotation.x = -Math.PI / 2;
      strip.position.set(0, 0.04, end / 2);
      asphalt.repeat.set(1, (end + 120) / 40);
      strip.receiveShadow = true;
      course.add(strip);
      const lights = new THREE.Group();
      const lampGeo = new THREE.SphereGeometry(0.18, 6, 6);
      const warm = new THREE.MeshStandardMaterial({ color: 0xffb15a, emissive: 0xffb15a, emissiveIntensity: night ? 3 : 0.8 });
      const cool = new THREE.MeshStandardMaterial({ color: 0xd7fff5, emissive: 0x9dfff0, emissiveIntensity: night ? 2.4 : 0.5 });
      for (let z = 0; z < end; z += 16) {
        for (const x of [-16, 16]) {
          const lamp = new THREE.Mesh(lampGeo, z % 32 === 0 ? cool : warm);
          lamp.position.set(x, 0.5, z);
          lights.add(lamp);
        }
      }
      course.add(lights);
    }
    if (level.dress?.includes('kinetic-ceiling')) {
      const slab = new THREE.Mesh(new THREE.BoxGeometry(70, 1.2, end), new THREE.MeshPhysicalMaterial({ color: 0x9bb0be, transparent: true, opacity: 0.28, roughness: 0.1, transmission: 0.4 }));
      slab.position.set(0, (level.ceiling || 20) + 0.4, end / 2);
      course.add(slab);
    }

    if (level.region === 'dubai') dubaiVista(end, night);
    else changiVista(end, night);
  }

  function changiVista(end) {
    const sea = new THREE.Mesh(
      new THREE.PlaneGeometry(2200, 2200),
      new THREE.MeshPhysicalMaterial({ color: 0x1a7eb8, metalness: 0.55, roughness: 0.18 }),
    );
    sea.rotation.x = -Math.PI / 2;
    sea.position.set(0, -0.35, end * 0.4);
    course.add(sea);
    const verge = new THREE.Mesh(new THREE.PlaneGeometry(70, end + 80), makeMat(0x2f8a4e, { roughness: 0.9 }));
    verge.rotation.x = -Math.PI / 2;
    verge.position.set(-58, 0.03, end * 0.45);
    course.add(verge);
    course.add(jewelChangi(-46, Math.min(90, end * 0.28)));
    course.add(controlTower(52, Math.min(160, end * 0.48)));
    const terminal = new THREE.Mesh(
      new THREE.BoxGeometry(28, 14, Math.min(end, 420)),
      new THREE.MeshStandardMaterial({ color: 0xf3efe6, roughness: 0.5, metalness: 0.08, map: windowsDay }),
    );
    terminal.position.set(62, 7, Math.min(end, 420) * 0.45);
    terminal.castShadow = true;
    course.add(terminal);
    const roof = new THREE.Mesh(new THREE.BoxGeometry(34, 1.4, Math.min(end, 420)), makeMat(0xe7dfd2, { roughness: 0.55 }));
    roof.position.set(62, 15, terminal.position.z);
    course.add(roof);
    for (let i = 0; i < 6; i++) {
      const bridge = new THREE.Mesh(new THREE.BoxGeometry(16, 2.2, 4), makeMat(0xd5d0c6));
      bridge.position.set(46, 6, 40 + i * 36);
      course.add(bridge);
    }
  }

  function jewelChangi(x, z) {
    const g = new THREE.Group();
    const glass = new THREE.MeshPhysicalMaterial({
      color: 0xd8f3fb, metalness: 0.05, roughness: 0.04, transmission: 0.72, thickness: 1.2, transparent: true, opacity: 0.78,
    });
    const ring = new THREE.Mesh(new THREE.TorusGeometry(26, 4.2, 16, 48), glass);
    ring.rotation.y = Math.PI / 2;
    ring.position.y = 30;
    g.add(ring);
    const dome = new THREE.Mesh(new THREE.SphereGeometry(16, 24, 16, 0, Math.PI * 2, 0, Math.PI / 2), glass);
    dome.position.y = 18;
    g.add(dome);
    const fall = new THREE.Mesh(
      new THREE.CylinderGeometry(1.6, 3.4, 28, 16, 1, true),
      new THREE.MeshBasicMaterial({ color: 0xeaf8ff, transparent: true, opacity: 0.45, side: THREE.DoubleSide, depthWrite: false }),
    );
    fall.position.y = 16;
    g.add(fall);
    const bowl = new THREE.Mesh(new THREE.CylinderGeometry(8, 8, 0.6, 20), new THREE.MeshPhysicalMaterial({ color: 0x7fd4ea, metalness: 0.4, roughness: 0.1, transparent: true, opacity: 0.85 }));
    bowl.position.y = 1.2;
    g.add(bowl);
    g.position.set(x, 0, z);
    return g;
  }

  function dubaiVista(end, night) {
    const gulf = new THREE.Mesh(
      new THREE.PlaneGeometry(2400, 2400),
      new THREE.MeshStandardMaterial({ color: night ? 0x0c3a4a : 0x1598ae, metalness: 0.25, roughness: 0.45 }),
    );
    gulf.rotation.x = -Math.PI / 2;
    gulf.position.set(40, -0.2, end * 0.35);
    course.add(gulf);
    const sand = new THREE.Mesh(new THREE.PlaneGeometry(900, end + 200), makeMat(0xd7b27a, { roughness: 0.95 }));
    sand.rotation.x = -Math.PI / 2;
    sand.position.set(-80, 0.02, end * 0.4);
    course.add(sand);
    course.add(khalifa(-70, Math.max(140, end * 0.55)));
    course.add(sail(90, Math.max(160, end * 0.4)));
    course.add(palmIsland(110, Math.max(200, end * 0.25)));
    course.add(dubaiFrame(-62, Math.max(120, end * 0.22)));
    course.add(ainDubai(84, Math.max(240, end * 0.7)));
    course.add(museumFuture(-78, Math.max(280, end * 0.8)));
    const win = night ? windowsNight : windowsDay;
    const mat = new THREE.MeshStandardMaterial({
      color: 0xd5dbe4, roughness: 0.35, metalness: 0.45, map: win,
      emissive: night ? 0x6a4a22 : 0x000000, emissiveMap: night ? win : null, emissiveIntensity: night ? 0.8 : 0,
    });
    for (let i = 0; i < 10; i++) {
      const h = 36 + ((i * 47) % 70);
      const tower = new THREE.Mesh(new THREE.BoxGeometry(8 + (i % 3) * 2, h, 8), mat);
      tower.position.set((i % 2 ? 1 : -1) * (88 + (i % 4) * 6), h / 2, 30 + i * Math.min(40, end / 12));
      tower.castShadow = true;
      course.add(tower);
    }
  }

  function palmIsland(x, z) {
    const g = new THREE.Group();
    const sandMat = makeMat(0xe6d2a4, { roughness: 0.92 });
    const green = makeMat(0x2f8f4a, { roughness: 0.85 });
    const trunk = new THREE.Mesh(new THREE.BoxGeometry(10, 0.8, 46), sandMat);
    trunk.position.set(0, 0.5, -8);
    g.add(trunk);
    const crown = new THREE.Mesh(new THREE.TorusGeometry(22, 5, 8, 28, Math.PI * 1.15), sandMat);
    crown.rotation.x = Math.PI / 2;
    crown.position.set(0, 0.6, 16);
    g.add(crown);
    for (let i = 0; i < 8; i++) {
      const a = -0.9 + (i / 7) * 1.8;
      const frond = new THREE.Mesh(new THREE.BoxGeometry(26, 0.5, 4), sandMat);
      frond.position.set(Math.sin(a) * 16, 0.55, 16 + Math.cos(a) * 10);
      frond.rotation.y = a;
      g.add(frond);
      const trees = new THREE.Mesh(new THREE.BoxGeometry(22, 1.2, 2.2), green);
      trees.position.copy(frond.position);
      trees.position.y = 1.3;
      trees.rotation.y = a;
      g.add(trees);
    }
    g.position.set(x, 0, z);
    return g;
  }

  function dubaiFrame(x, z) {
    const g = new THREE.Group();
    const gold = makeMat(0xd4b46a, { metalness: 0.88, roughness: 0.22, emissive: 0x4a3410, emissiveIntensity: 0.25 });
    for (const side of [-1, 1]) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(3.2, 52, 3.2), gold);
      leg.position.set(side * 14, 26, 0);
      leg.castShadow = true;
      g.add(leg);
    }
    const beam = new THREE.Mesh(new THREE.BoxGeometry(31, 3.2, 3.2), gold);
    beam.position.y = 52;
    g.add(beam);
    g.position.set(x, 0, z);
    return g;
  }

  function ainDubai(x, z) {
    const g = new THREE.Group();
    const white = makeMat(0xf7f4ee, { metalness: 0.35, roughness: 0.3 });
    const rim = new THREE.Mesh(new THREE.TorusGeometry(22, 0.7, 10, 48), white);
    rim.position.y = 28;
    g.add(rim);
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      const spoke = new THREE.Mesh(new THREE.BoxGeometry(0.25, 22, 0.25), white);
      spoke.position.set(Math.cos(a) * 11, 28 + Math.sin(a) * 11, 0);
      spoke.rotation.z = a;
      g.add(spoke);
    }
    const hub = new THREE.Mesh(new THREE.SphereGeometry(2.2, 12, 12), white);
    hub.position.y = 28;
    const leg = new THREE.Mesh(new THREE.BoxGeometry(1.2, 28, 1.2), white);
    leg.position.y = 14;
    g.add(hub, leg);
    g.rotation.y = Math.PI / 2;
    g.position.set(x, 0, z);
    return g;
  }

  function museumFuture(x, z) {
    const g = new THREE.Group();
    const shell = new THREE.Mesh(
      new THREE.TorusGeometry(16, 5.5, 16, 40),
      new THREE.MeshStandardMaterial({ color: 0xd5d8de, metalness: 0.72, roughness: 0.22 }),
    );
    shell.position.y = 18;
    const band = new THREE.Mesh(
      new THREE.TorusGeometry(16, 2.2, 8, 40),
      new THREE.MeshStandardMaterial({ color: 0x101820, metalness: 0.4, roughness: 0.15, emissive: 0x123044, emissiveIntensity: 0.35 }),
    );
    band.position.y = 18;
    shell.rotation.y = Math.PI / 2;
    band.rotation.y = Math.PI / 2;
    g.add(shell, band);
    g.position.set(x, 0, z);
    return g;
  }

  function terminalRow(x, end, night) {
    const mat = new THREE.MeshStandardMaterial({
      color: 0xe7e1d6,
      roughness: 0.55,
      metalness: 0.08,
      map: night ? windowsNight : windowsDay,
    });
    const shell = new THREE.Mesh(new THREE.BoxGeometry(22, 16, end * 0.8), mat);
    shell.position.set(x, 8, end * 0.45);
    shell.castShadow = true;
    shell.receiveShadow = true;
    course.add(shell);
    const roof = new THREE.Mesh(new THREE.BoxGeometry(24, 2, end * 0.8), makeMat(0xc5bfb4, { roughness: 0.7 }));
    roof.position.set(x, 17, end * 0.45);
    course.add(roof);
  }

  function controlTower(x, z) {
    const g = new THREE.Group();
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(2.2, 3.2, 48, 10), makeMat(0xf4f1ea, { roughness: 0.45 }));
    shaft.position.y = 24;
    shaft.castShadow = true;
    g.add(shaft);
    const cab = new THREE.Mesh(new THREE.CylinderGeometry(6, 5, 5, 12), new THREE.MeshStandardMaterial({ color: 0xd5e7ee, roughness: 0.15, metalness: 0.4, emissive: 0x123044, emissiveIntensity: 0.4 }));
    cab.position.y = 50;
    g.add(cab);
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.3, 10, 6), makeMat(0x9aa3aa, { metalness: 0.8 }));
    mast.position.y = 57;
    g.add(mast);
    g.position.set(x, 0, z);
    return g;
  }

  function jewelFar(x, z) {
    const g = new THREE.Group();
    const ring = new THREE.Mesh(new THREE.TorusGeometry(18, 3.2, 12, 32), new THREE.MeshPhysicalMaterial({ color: 0xd7eef5, transmission: 0.75, roughness: 0.05, thickness: 1, transparent: true, opacity: 0.7 }));
    ring.position.y = 22;
    g.add(ring);
    const fall = new THREE.Mesh(new THREE.CylinderGeometry(2.2, 2.6, 20, 12, 1, true), new THREE.MeshBasicMaterial({ color: 0xe7f7ff, transparent: true, opacity: 0.35, depthWrite: false }));
    fall.position.y = 14;
    g.add(fall);
    g.position.set(x, 0, z);
    return g;
  }

  function skyline(edge, end, night, marina) {
    const mat = new THREE.MeshStandardMaterial({
      color: marina ? 0xd5dbe2 : 0xcfc6b4,
      roughness: 0.45,
      metalness: 0.25,
      map: night ? windowsNight : windowsDay,
      emissive: night ? 0x3a2a16 : 0x000000,
      emissiveMap: night ? windowsNight : null,
      emissiveIntensity: night ? 0.55 : 0,
    });
    for (let i = 0; i < 8; i++) {
      const h = 28 + ((i * 37) % 50);
      const w = 8 + (i % 3) * 3;
      for (const side of [-1, 1]) {
        const tower = new THREE.Mesh(new THREE.BoxGeometry(w, h, w), mat);
        tower.position.set(side * (edge + 6 + (i % 3) * 4), h / 2, 40 + i * (end / 9));
        tower.castShadow = true;
        course.add(tower);
      }
    }
  }

  function khalifa(x, z) {
    const g = new THREE.Group();
    const mat = makeMat(0xe7e1d6, { metalness: 0.35, roughness: 0.4 });
    const glass = new THREE.MeshStandardMaterial({ color: 0x9ec4d4, metalness: 0.45, roughness: 0.2, map: windowsDay });
    const height = 200;
    const sections = 16;
    for (let i = 0; i < sections; i++) {
      const t = i / sections;
      const w = 26 * (1 - t) ** 1.25 + 1.4;
      const h = height / sections;
      const y = i * h + h / 2;
      const core = new THREE.Mesh(new THREE.BoxGeometry(w * 0.34, h * 0.96, w * 0.34), i % 2 ? glass : mat);
      core.position.y = y;
      core.castShadow = true;
      g.add(core);
      for (let k = 0; k < 3; k++) {
        const arm = new THREE.Mesh(new THREE.BoxGeometry(w * 0.55, h * 0.96, w * 0.16), mat);
        const a = k * (Math.PI * 2 / 3);
        arm.position.set(Math.sin(a) * w * 0.22, y, Math.cos(a) * w * 0.22);
        arm.rotation.y = a;
        arm.castShadow = true;
        g.add(arm);
      }
    }
    const spire = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 1.1, 36, 8), mat);
    spire.position.y = height + 16;
    g.add(spire);
    g.position.set(x, 0, z);
    return g;
  }

  function sail(x, z) {
    const shape = new THREE.Shape();
    shape.moveTo(0, 0);
    shape.bezierCurveTo(16, 12, 20, 40, 5, 72);
    shape.lineTo(1.5, 72);
    shape.bezierCurveTo(14, 40, 10, 14, 0, 0);
    const geo = new THREE.ExtrudeGeometry(shape, { depth: 10, bevelEnabled: true, bevelThickness: 0.6, bevelSize: 0.5, bevelSegments: 1, curveSegments: 16 });
    geo.translate(0, 0, -5);
    const g = new THREE.Group();
    const mesh = new THREE.Mesh(geo, makeMat(0xf7f4ee, { roughness: 0.35, metalness: 0.08 }));
    mesh.castShadow = true;
    g.add(mesh);
    const glass = new THREE.Mesh(new THREE.BoxGeometry(1.2, 48, 6), new THREE.MeshStandardMaterial({ color: 0x1d4e86, roughness: 0.15, metalness: 0.4, emissive: 0x0a2a55, emissiveIntensity: 0.3 }));
    glass.position.set(6, 32, 0);
    g.add(glass);
    const pad = new THREE.Mesh(new THREE.CylinderGeometry(6, 6, 0.4, 16), makeMat(0xd0cbc2));
    pad.position.set(4, 2, 18);
    g.add(pad);
    g.rotation.y = Math.PI / 2;
    g.position.set(x, 0, z);
    return g;
  }

  function palm(x, z) {
    const g = new THREE.Group();
    const sand = new THREE.Mesh(new THREE.CylinderGeometry(16, 22, 1.2, 8), makeMat(0xd2c09a, { roughness: 0.9 }));
    sand.position.y = 0.6;
    g.add(sand);
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(1.2, 1.6, 14, 8), makeMat(0x8a6a42));
    trunk.position.y = 8;
    g.add(trunk);
    for (let i = 0; i < 8; i++) {
      const frond = new THREE.Mesh(new THREE.BoxGeometry(18, 0.4, 3.2), makeMat(0x2c7a48, { roughness: 0.8 }));
      frond.position.y = 15;
      frond.rotation.y = (i / 8) * Math.PI * 2;
      frond.rotation.z = 0.5;
      frond.translateX(8);
      g.add(frond);
    }
    g.position.set(x, 0, z);
    return g;
  }

  function decorWheel(x, y, z) {
    const g = new THREE.Group();
    const rim = new THREE.Mesh(new THREE.TorusGeometry(14, 0.5, 8, 32), makeMat(0xf7f4ee, { metalness: 0.4, roughness: 0.35 }));
    g.add(rim);
    g.position.set(x, y, z);
    return g;
  }

  function hangar(x, z) {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(28, 12, 36), makeMat(0xd9d4cc, { roughness: 0.7 }));
    mesh.position.set(x, 6, z);
    mesh.castShadow = true;
    return mesh;
  }

  function canopyRow(end) {
    for (let z = 40; z < end; z += 28) {
      for (const x of [-18, 18]) {
        const tree = new THREE.Mesh(new THREE.SphereGeometry(3.2, 10, 8), makeMat(0x1f6a3c, { roughness: 0.9 }));
        tree.position.set(x, 3, z);
        course.add(tree);
      }
    }
  }

  function archMonument(x, z) {
    const mesh = new THREE.Mesh(new THREE.TorusGeometry(12, 1.4, 8, 20, Math.PI), makeMat(0xf4efe6, { roughness: 0.4 }));
    mesh.position.set(x, 0, z);
    mesh.castShadow = true;
    return mesh;
  }

  function miniFrame(x, z) {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(8, 18, 2), makeMat(0xb08d57, { metalness: 0.9, roughness: 0.3 }));
    mesh.position.set(x, 9, z);
    return mesh;
  }

  function routeLights(level) {
    if (!level.hoops?.length) return;
    const path = [level.start, ...level.hoops, level.finish];
    const geo = new THREE.SphereGeometry(0.16, 6, 6);
    const mat = new THREE.MeshStandardMaterial({ color: 0xffcc88, emissive: 0xffb15a, emissiveIntensity: 1.1 });
    for (let z = 10; z < level.finish.z; z += 18) {
      const p = pointOnPath(path, z);
      const lamp = new THREE.Mesh(geo, mat);
      lamp.position.set(p.x, 0.35, z);
      course.add(lamp);
    }
  }

  function loadLevel(level) {
    clearGroup(vista);
    clearGroup(course);
    levelRef = level;
    const night = level.sky === 'night' || level.sky === 'bluehour';
    applySky(level.sky);
    const accent = level.region === 'dubai' ? 0xe0b15a : 0x2fbfb6;
    dress(level);
    for (const solid of level.solids) addSolid(solid, night);
    for (const hoop of level.hoops) addHoop(hoop, accent, false);
    addHoop(level.finish, 0xf4f1ea, true);
    routeLights(level);
    vista.visible = false;
    course.visible = true;
  }

  function loadMenu(regionId) {
    clearGroup(vista);
    clearGroup(course);
    const dubai = regionId === 'dubai';
    const fake = {
      region: regionId,
      sky: dubai ? 'day-haze' : 'day-tropic',
      ground: dubai ? 'sand' : 'runway',
      boundsX: 26,
      finish: { z: 240, x: 0, y: 8 },
      start: { x: 0, y: 4, z: 0 },
      hoops: [{ x: 0, y: 6, z: 80, r: 6 }],
      dress: dubai ? ['water', 'sail', 'khalifa', 'skyline', 'palm-far'] : ['runway', 'tower', 'jewel-far', 'terminal'],
      solids: [],
    };
    // Dress into vista by temporarily swapping course pointer... build into vista via course then reparent.
    const previous = course;
    // Build directly into vista by using course as the target, then move children.
    loadLevel(fake);
    while (course.children.length) vista.add(course.children[0]);
    course.visible = false;
    vista.visible = true;
    applySky(fake.sky);
    levelRef = null;
    void previous;
  }

  function sync(frame) {
    const { state, input, dt, crash } = frame;
    mode = frame.mode;
    if (!state) return;
    car.root.position.set(state.x, state.y, state.z);
    car.root.rotation.order = 'YXZ';
    car.root.rotation.y = state.yaw;
    car.root.rotation.x = state.pitch;
    const lat = (input?.right || 0) - (input?.left || 0);
    const yawRate = input?.yaw || 0;
    bank += ((-lat * 0.28 - yawRate * 0.18) - bank) * (1 - Math.exp(-6 * dt));
    car.bank.rotation.z = bank;
    const spin = state.vz * dt * 0.8;
    for (const wheel of car.wheels) wheel.rotateY(spin);

    const cp = Math.cos(state.pitch);
    forward.set(Math.sin(state.yaw) * cp, Math.sin(state.pitch), Math.cos(state.yaw) * cp);
    if (mode === 'menu') {
      const t = frame.time || 0;
      car.root.position.set(4.4, 1.55 + Math.sin(t * 1.2) * 0.05, 24);
      car.root.rotation.set(0.06, 0.85, 0);
      car.bank.rotation.z = Math.sin(t * 0.5) * 0.03;
      camWant.set(-1.5, 3.1, 14);
      look.set(12, 10, 60);
    } else {
      camWant.copy(car.root.position).addScaledVector(forward, -11.5);
      camWant.y += 3.3;
      camWant.y = Math.max(camWant.y, (levelRef?.floor || 0) + 1.4);
      look.copy(car.root.position).addScaledVector(forward, 7);
      if (crash) {
        camWant.x += Math.sin(frame.time * 48) * 0.16;
        camWant.y += Math.cos(frame.time * 37) * 0.1;
      }
    }
    const blend = 1 - Math.exp(-4.2 * Math.max(dt, 0.001));
    camera.position.lerp(camWant, mode === 'menu' ? 0.08 : blend);
    camera.lookAt(look);
    const speed = state ? Math.hypot(state.vx, state.vy, state.vz) : 0;
    camera.fov += ((mode === 'menu' ? 52 : 64 + Math.min(12, speed * 0.18)) - camera.fov) * 0.08;
    camera.updateProjectionMatrix();

    sun.position.copy(car.root.position).addScaledVector(sunDir, 90);
    sun.target.position.copy(car.root.position);

    if (state && levelRef && mode !== 'menu') {
      const t = state.time;
      course.children.forEach((child) => {
        const def = child.userData?.def;
        if (!def) return;
        const p = pose(def, t);
        const anchor = child.userData.anchor;
        if (anchor === 'ground') child.position.set(p.x, 0, p.z);
        else if (anchor === 'arch') child.position.set(p.x, def.baseY || 0, p.z);
        else child.position.set(p.x, p.y, p.z);
        if (anchor === 'spin' || def.kind === 'sweep') child.rotation.z = p.spin;
        if (child.userData.spin) child.userData.spin.rotation.z = p.spin;
      });
      hoops.forEach((entry, i) => {
        if (entry.finish) {
          entry.mesh.material.emissiveIntensity = entry.base + Math.sin(t * 3) * 0.35;
        } else if (state.taken[i]) {
          entry.mesh.material.emissiveIntensity = 2.2;
        }
      });
    }

    car.root.updateWorldMatrix(true, true);
    const rearOn = input?.rear || (mode === 'menu' ? 0.55 : 0);
    const liftOn = input?.lift || (mode === 'menu' ? 0.7 : 0);
    const leftOn = input?.left || 0;
    const rightOn = input?.right || 0;
    fireNozzles(car.nozzles.rear, rearOn);
    fireNozzles(car.nozzles.lift, liftOn);
    fireNozzles(car.nozzles.left, leftOn);
    fireNozzles(car.nozzles.right, rightOn);
    car.rearLight.intensity = rearOn ? 14 : 0;
    car.liftLight.intensity = liftOn ? 10 : 0;
    plume.update(dt);
  }

  function fireNozzles(list, amount) {
    for (const pivot of list) {
      setCone(pivot, amount);
      emitNozzle(pivot, amount);
    }
  }

  function setCone(pivot, amount) {
    const cone = pivot.children.find((c) => c.isMesh);
    if (!cone) return;
    cone.visible = amount > 0.05;
    const len = 0.4 + amount * 1.6;
    cone.scale.set(0.7 + amount, len, 0.7 + amount);
    cone.position.z = 0.25 + len * 0.45;
  }

  function emitNozzle(pivot, amount) {
    if (amount < 0.05) return;
    pivot.getWorldPosition(tmp);
    const dir = new THREE.Vector3(0, 0, 1).applyQuaternion(pivot.getWorldQuaternion(new THREE.Quaternion()));
    plume.emit(tmp.x, tmp.y, tmp.z, dir.x, dir.y, dir.z, amount > 0.8 ? 3 : 1);
  }

  function resize(w, h) {
    camera.aspect = w / Math.max(1, h);
    camera.updateProjectionMatrix();
    renderer.setSize(w, h, false);
    composer.setSize(w, h);
  }

  function render() {
    composer.render();
  }

  return { scene, camera, loadLevel, loadMenu, sync, resize, render };
}

function createPlumes() {
  const n = 220;
  const pos = new Float32Array(n * 3);
  const vel = new Float32Array(n * 3);
  const life = new Float32Array(n);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const puff = document.createElement('canvas');
  puff.width = 64;
  puff.height = 64;
  const pg = puff.getContext('2d');
  const grd = pg.createRadialGradient(32, 32, 0, 32, 32, 30);
  grd.addColorStop(0, 'rgba(255,255,255,0.95)');
  grd.addColorStop(1, 'rgba(255,255,255,0)');
  pg.fillStyle = grd;
  pg.fillRect(0, 0, 64, 64);
  const mat = new THREE.PointsMaterial({
    color: 0xf7f8fb,
    map: new THREE.CanvasTexture(puff),
    size: 1.15,
    transparent: true,
    opacity: 0.7,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    sizeAttenuation: true,
  });
  const points = new THREE.Points(geo, mat);
  points.frustumCulled = false;
  let cursor = 0;
  return {
    points,
    emit(x, y, z, dx, dy, dz, count) {
      for (let i = 0; i < count; i++) {
        const k = cursor % n;
        cursor += 1;
        pos[k * 3] = x + (Math.random() - 0.5) * 0.12;
        pos[k * 3 + 1] = y + (Math.random() - 0.5) * 0.12;
        pos[k * 3 + 2] = z + (Math.random() - 0.5) * 0.12;
        const sp = 9 + Math.random() * 8;
        vel[k * 3] = dx * sp;
        vel[k * 3 + 1] = dy * sp;
        vel[k * 3 + 2] = dz * sp;
        life[k] = 0.28 + Math.random() * 0.18;
      }
    },
    update(dt) {
      let alive = false;
      for (let i = 0; i < n; i++) {
        if (life[i] <= 0) continue;
        alive = true;
        life[i] -= dt;
        pos[i * 3] += vel[i * 3] * dt;
        pos[i * 3 + 1] += vel[i * 3 + 1] * dt;
        pos[i * 3 + 2] += vel[i * 3 + 2] * dt;
        vel[i * 3 + 1] -= 2 * dt;
      }
      if (alive) geo.attributes.position.needsUpdate = true;
    },
  };
}
