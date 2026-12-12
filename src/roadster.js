import * as THREE from 'three';
import { CAR } from './course.js';

function loft(stations, profileFn) {
  const rings = stations.map((st) => profileFn(st));
  const segs = rings[0].length;
  const positions = [];
  const indices = [];
  for (let i = 0; i < rings.length; i++) {
    for (let j = 0; j < segs; j++) positions.push(...rings[i][j]);
  }
  for (let i = 0; i < rings.length - 1; i++) {
    for (let j = 0; j < segs; j++) {
      const nextJ = (j + 1) % segs;
      const a = i * segs + j;
      const b = i * segs + nextJ;
      const c = (i + 1) * segs + nextJ;
      const d = (i + 1) * segs + j;
      indices.push(a, d, b, b, d, c);
    }
  }
  const cap = (ringIdx, reverse) => {
    const pts = rings[ringIdx];
    let cx = 0, cy = 0, cz = 0;
    for (const p of pts) { cx += p[0]; cy += p[1]; cz += p[2]; }
    const center = positions.length / 3;
    positions.push(cx / segs, cy / segs, cz / segs);
    for (let j = 0; j < segs; j++) {
      const a = ringIdx * segs + j;
      const b = ringIdx * segs + ((j + 1) % segs);
      if (reverse) indices.push(center, b, a);
      else indices.push(center, a, b);
    }
  };
  cap(0, true);
  cap(rings.length - 1, false);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

function section(s) {
  return [
    [0, s.topY, s.z],
    [s.hoodW * 0.55, s.topY, s.z],
    [s.hoodW, s.peakY, s.z],
    [s.halfW * 0.96, s.beltY, s.z],
    [s.halfW, s.midY, s.z],
    [s.halfW * 0.86, s.bottomY + 0.06, s.z],
    [s.halfW * 0.7, s.bottomY, s.z],
    [-s.halfW * 0.7, s.bottomY, s.z],
    [-s.halfW * 0.86, s.bottomY + 0.06, s.z],
    [-s.halfW, s.midY, s.z],
    [-s.halfW * 0.96, s.beltY, s.z],
    [-s.hoodW, s.peakY, s.z],
    [-s.hoodW * 0.55, s.topY, s.z],
  ];
}

function pivot(parent, x, y, z, dir) {
  const node = new THREE.Object3D();
  node.position.set(x, y, z);
  if (dir === 'back') node.rotation.y = Math.PI;
  if (dir === 'down') node.rotation.x = -Math.PI / 2;
  if (dir === 'left') node.rotation.y = Math.PI / 2;
  if (dir === 'right') node.rotation.y = -Math.PI / 2;
  parent.add(node);
  return node;
}

function plateTexture() {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 72;
  const g = c.getContext('2d');
  g.fillStyle = '#f4f1ea';
  g.fillRect(0, 0, 256, 72);
  g.strokeStyle = '#22262c';
  g.lineWidth = 6;
  g.strokeRect(4, 4, 248, 64);
  g.fillStyle = '#1c1e22';
  g.font = '600 40px sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText('RDSTR', 128, 38);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createRoadster() {
  const root = new THREE.Group();
  const bank = new THREE.Group();
  root.add(bank);
  const body = new THREE.Group();
  body.position.y = -CAR.ground;
  body.scale.setScalar(0.78);
  bank.add(body);

  const paint = new THREE.MeshPhysicalMaterial({
    color: 0xf7f8fa, metalness: 0.28, roughness: 0.16, clearcoat: 1, clearcoatRoughness: 0.05,
  });
  const carbon = new THREE.MeshStandardMaterial({ color: 0x12151b, metalness: 0.55, roughness: 0.42 });
  const glass = new THREE.MeshPhysicalMaterial({
    color: 0xc6a15a, metalness: 0.7, roughness: 0.08, clearcoat: 1, clearcoatRoughness: 0.04,
  });
  const silver = new THREE.MeshStandardMaterial({ color: 0xd5dae2, metalness: 0.92, roughness: 0.2 });
  const rubber = new THREE.MeshStandardMaterial({ color: 0x141414, roughness: 0.78 });
  const bronze = new THREE.MeshStandardMaterial({ color: 0xb08a56, metalness: 0.86, roughness: 0.28 });
  const lamp = new THREE.MeshStandardMaterial({ color: 0xfff6e4, emissive: 0xfff3d4, emissiveIntensity: 4 });
  const tail = new THREE.MeshStandardMaterial({ color: 0xff2a2a, emissive: 0xff1a1a, emissiveIntensity: 3.4 });
  const plumeMat = new THREE.MeshBasicMaterial({
    color: 0xf4fbff, transparent: true, opacity: 0.45, blending: THREE.AdditiveBlending, depthWrite: false,
  });

  const stations = [
    { z: 2.2, halfW: 0.42, bottomY: 0.3, midY: 0.36, beltY: 0.42, topY: 0.4, hoodW: 0.28, peakY: 0.42 },
    { z: 1.85, halfW: 0.9, bottomY: 0.22, midY: 0.4, beltY: 0.52, topY: 0.48, hoodW: 0.66, peakY: 0.54 },
    { z: 1.3, halfW: 1.02, bottomY: 0.2, midY: 0.46, beltY: 0.64, topY: 0.58, hoodW: 0.78, peakY: 0.68 },
    { z: 0.7, halfW: 0.98, bottomY: 0.2, midY: 0.48, beltY: 0.7, topY: 0.66, hoodW: 0.7, peakY: 0.74 },
    { z: 0.15, halfW: 0.96, bottomY: 0.2, midY: 0.5, beltY: 0.82, topY: 0.98, hoodW: 0.5, peakY: 0.88 },
    { z: -0.45, halfW: 1.02, bottomY: 0.22, midY: 0.54, beltY: 0.9, topY: 1.02, hoodW: 0.46, peakY: 0.94 },
    { z: -1.1, halfW: 1.05, bottomY: 0.24, midY: 0.56, beltY: 0.86, topY: 0.8, hoodW: 0.62, peakY: 0.88 },
    { z: -1.7, halfW: 0.98, bottomY: 0.28, midY: 0.56, beltY: 0.74, topY: 0.68, hoodW: 0.7, peakY: 0.74 },
    { z: -2.08, halfW: 0.8, bottomY: 0.32, midY: 0.52, beltY: 0.62, topY: 0.58, hoodW: 0.55, peakY: 0.6 },
  ];
  const shell = new THREE.Mesh(loft(stations, section), paint);
  shell.castShadow = true;
  shell.receiveShadow = true;
  body.add(shell);

  const canopyStations = [
    { z: 0.72, baseW: 0.62, topW: 0.28, baseY: 0.66, topY: 0.7 },
    { z: 0.28, baseW: 0.7, topW: 0.42, baseY: 0.72, topY: 0.96 },
    { z: -0.2, baseW: 0.66, topW: 0.4, baseY: 0.78, topY: 1.08 },
    { z: -0.7, baseW: 0.52, topW: 0.28, baseY: 0.8, topY: 0.96 },
    { z: -1.15, baseW: 0.36, topW: 0.16, baseY: 0.78, topY: 0.82 },
  ];
  const canopy = new THREE.Mesh(loft(canopyStations, (s) => [
    [0, s.topY, s.z],
    [s.topW, s.topY - 0.02, s.z],
    [s.baseW, s.baseY, s.z],
    [0, s.baseY - 0.02, s.z],
    [-s.baseW, s.baseY, s.z],
    [-s.topW, s.topY - 0.02, s.z],
  ]), glass);
  body.add(canopy);

  const splitter = new THREE.Mesh(new THREE.BoxGeometry(1.55, 0.05, 0.36), carbon);
  splitter.position.set(0, 0.2, 1.95);
  const mouth = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.1, 0.08), carbon);
  mouth.position.set(0, 0.32, 2.16);
  const fascia = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.36, 0.12), carbon);
  fascia.position.set(0, 0.46, -2.08);
  const diffuser = new THREE.Mesh(new THREE.BoxGeometry(1.45, 0.16, 0.32), carbon);
  diffuser.position.set(0, 0.3, -1.95);
  body.add(splitter, mouth, fascia, diffuser);

  const bar = new THREE.Mesh(new THREE.BoxGeometry(1.35, 0.02, 0.03), lamp);
  bar.position.set(0, 0.4, 2.2);
  const tailBar = new THREE.Mesh(new THREE.BoxGeometry(1.42, 0.028, 0.02), tail);
  tailBar.position.set(0, 0.62, -2.1);
  const plate = new THREE.Mesh(
    new THREE.BoxGeometry(0.36, 0.1, 0.02),
    new THREE.MeshStandardMaterial({ map: plateTexture(), roughness: 0.5 }),
  );
  plate.position.set(0, 0.46, -2.12);
  body.add(bar, tailBar, plate);

  const wing = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.03, 0.38), paint);
  wing.position.set(0, 0.92, -1.7);
  wing.rotation.x = -0.12;
  wing.castShadow = true;
  body.add(wing);

  const wheels = [];
  const spots = [[-0.96, 0.36, 1.28], [0.96, 0.36, 1.28], [-0.98, 0.36, -1.22], [0.98, 0.36, -1.22]];
  for (const [x, y, z] of spots) {
    const wheel = new THREE.Group();
    wheel.position.set(x, y, z);
    wheel.rotation.z = Math.PI / 2;
    const tire = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.36, 0.26, 24), rubber);
    const lip = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.28, 0.28, 20), silver);
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.3, 16), carbon);
    wheel.add(tire, lip, barrel);
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2;
      const spoke = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.04, 0.035), silver);
      spoke.position.set(Math.cos(a) * 0.14, 0, Math.sin(a) * 0.14);
      spoke.rotation.y = -a;
      wheel.add(spoke);
    }
    body.add(wheel);
    wheels.push(wheel);
  }

  const rearX = [-0.52, -0.2, 0.2, 0.52];
  const down = [[-0.46, 0.16, 0.7], [0.46, 0.16, 0.7], [-0.32, 0.16, -1.45], [0.32, 0.16, -1.45]];
  const bellGeo = new THREE.CylinderGeometry(0.05, 0.075, 0.1, 12);
  for (const x of rearX) {
    const bell = new THREE.Mesh(bellGeo, bronze);
    bell.rotation.x = Math.PI / 2;
    bell.position.set(x, 0.34, -2.08);
    body.add(bell);
  }
  for (const [x, y, z] of down) body.add(new THREE.Mesh(bellGeo, bronze)).position.set(x, y, z);
  for (const side of [-1, 1]) {
    const bell = new THREE.Mesh(bellGeo, bronze);
    bell.rotation.z = side * Math.PI / 2;
    bell.position.set(side * 1.02, 0.4, 1.7);
    body.add(bell);
  }

  const cone = new THREE.ConeGeometry(0.08, 0.85, 10, 1, true);
  const nozzles = { rear: [], lift: [], left: [], right: [] };
  const cones = [];
  const port = (list, x, y, z, dir) => {
    const node = pivot(body, x, y, z, dir);
    const mesh = new THREE.Mesh(cone, plumeMat);
    mesh.rotation.x = Math.PI / 2;
    mesh.visible = false;
    node.add(mesh);
    cones.push(mesh);
    list.push(node);
  };
  for (const x of rearX) port(nozzles.rear, x, 0.34, -2.08, 'back');
  for (const [x, y, z] of down) port(nozzles.lift, x, y, z, 'down');
  port(nozzles.left, -1.02, 0.4, 1.7, 'left');
  port(nozzles.right, 1.02, 0.4, 1.7, 'right');

  const rearLight = new THREE.PointLight(0xfff4ea, 0, 9, 2);
  nozzles.rear[1].add(rearLight);
  const liftLight = new THREE.PointLight(0xf4f7ff, 0, 7, 2);
  nozzles.lift[2].add(liftLight);

  return { root, bank, wheels, nozzles, cones, rearLight, liftLight, paint };
}
