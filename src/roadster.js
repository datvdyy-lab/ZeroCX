import * as THREE from 'three';
import { CAR } from './course.js';

/**
 * October 2026 flying Roadster (Rocket trim), as shown at the Waco demo.
 * Ano-white wedge, gold visor glass, four tail nozzles, four belly nozzles,
 * and a yaw nozzle on each side of the nose.
 */

function flag(mesh) {
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

function widthScale(z, y) {
  let s = 1;
  if (z > 1.35) {
    const t = Math.min(1, (z - 1.35) / 0.65);
    s *= 1 - t * t * 0.18;
  }
  if (z < -1.45) {
    const t = Math.min(1, (-1.45 - z) / 0.48);
    s *= 1 - t * 0.1;
  }
  if (y > 0.0) {
    const t = Math.min(1, y / 0.46);
    s *= 1 - t * t * 0.58;
  }
  return s;
}

function bodyProfile() {
  const s = new THREE.Shape();
  // Side silhouette, +x toward the nose. Counterclockwise.
  s.moveTo(1.98, -0.42);
  s.lineTo(1.62, -0.52);
  s.quadraticCurveTo(1.15, 0.24, 0.62, -0.54);
  s.lineTo(-0.38, -0.54);
  s.quadraticCurveTo(-1.08, 0.28, -1.58, -0.48);
  s.lineTo(-1.88, -0.32);
  s.lineTo(-1.88, 0.2);
  s.lineTo(-0.98, 0.32);
  s.quadraticCurveTo(-0.1, 0.5, 0.3, 0.4);
  s.lineTo(0.72, 0.1);
  s.lineTo(1.42, -0.02);
  s.lineTo(1.98, -0.1);
  s.closePath();
  return s;
}

function carve(shape, depth) {
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: false,
    curveSegments: 18,
  });
  geo.translate(0, 0, -depth / 2);
  geo.rotateY(-Math.PI / 2);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i);
    const z = pos.getZ(i);
    pos.setX(i, pos.getX(i) * widthScale(z, y));
  }
  geo.computeVertexNormals();
  return geo;
}

function plateTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 72;
  const g = canvas.getContext('2d');
  g.fillStyle = '#f4f1ea';
  g.fillRect(0, 0, 256, 72);
  g.strokeStyle = '#2a2c30';
  g.lineWidth = 6;
  g.strokeRect(4, 4, 248, 64);
  g.fillStyle = '#1c1e22';
  g.font = '600 40px sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText('RDSTR', 128, 38);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

function nozzlePivot(parent, x, y, z, dir) {
  const pivot = new THREE.Object3D();
  pivot.position.set(x, y, z);
  if (dir === 'back') pivot.rotation.y = Math.PI;
  if (dir === 'down') pivot.rotation.x = -Math.PI / 2;
  if (dir === 'left') pivot.rotation.y = Math.PI / 2;
  if (dir === 'right') pivot.rotation.y = -Math.PI / 2;
  parent.add(pivot);
  return pivot;
}

function bell(parent, bronze, throat, x, y, z, rot) {
  const group = new THREE.Group();
  group.position.set(x, y, z);
  if (rot) group.rotation.set(rot[0] || 0, rot[1] || 0, rot[2] || 0);
  const outer = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.078, 0.1, 16), bronze);
  const inner = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.046, 0.12, 12), throat);
  group.add(outer, inner);
  parent.add(group);
}

export function createRoadster() {
  const root = new THREE.Group();
  const bank = new THREE.Group();
  root.add(bank);

  const paint = new THREE.MeshPhysicalMaterial({
    color: 0xf3f4f6,
    metalness: 0.22,
    roughness: 0.28,
    clearcoat: 1,
    clearcoatRoughness: 0.06,
    envMapIntensity: 1.15,
  });
  const black = new THREE.MeshStandardMaterial({ color: 0x14161a, metalness: 0.45, roughness: 0.52 });
  const rubber = new THREE.MeshStandardMaterial({ color: 0x121212, roughness: 0.72, metalness: 0.05 });
  const silver = new THREE.MeshStandardMaterial({ color: 0xd7dbe2, metalness: 0.92, roughness: 0.22 });
  const bronze = new THREE.MeshStandardMaterial({ color: 0xb08a56, metalness: 0.86, roughness: 0.28 });
  const throat = new THREE.MeshStandardMaterial({ color: 0x1a140e, roughness: 0.85 });
  const glass = new THREE.MeshPhysicalMaterial({
    color: 0xc4a15a,
    metalness: 0.72,
    roughness: 0.08,
    clearcoat: 1,
    clearcoatRoughness: 0.05,
    envMapIntensity: 1.4,
  });
  const lamp = new THREE.MeshStandardMaterial({
    color: 0xfff6e8,
    emissive: 0xfff4e0,
    emissiveIntensity: 4,
    roughness: 0.25,
  });
  const tail = new THREE.MeshStandardMaterial({
    color: 0xff2a2a,
    emissive: 0xff1a1a,
    emissiveIntensity: 3.2,
  });
  const amber = new THREE.MeshStandardMaterial({
    color: 0xff8a2a,
    emissive: 0xff6a12,
    emissiveIntensity: 1.4,
  });
  const plumeMat = new THREE.MeshBasicMaterial({
    color: 0xf7f8fb,
    transparent: true,
    opacity: 0.42,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });

  const shell = flag(new THREE.Mesh(carve(bodyProfile(), 1.96), paint));
  bank.add(shell);

  const skirtGeo = new THREE.BoxGeometry(0.05, 0.22, 0.95);
  for (const side of [-1, 1]) {
    const skirt = flag(new THREE.Mesh(skirtGeo, black));
    skirt.position.set(side * 0.9, -0.5, 0.08);
    bank.add(skirt);
  }

  const splitter = flag(new THREE.Mesh(new THREE.BoxGeometry(1.42, 0.05, 0.34), black));
  splitter.position.set(0, -0.5, 1.88);
  bank.add(splitter);

  const diffuser = flag(new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.38, 0.48), black));
  diffuser.position.set(0, -0.42, -1.72);
  bank.add(diffuser);

  const glassBits = [
    { size: [1.22, 0.58, 0.025], pos: [0, 0.2, 0.52], rot: [-0.58, 0, 0] },
    { size: [0.46, 0.02, 1.05], pos: [-0.34, 0.4, -0.12], rot: [0.06, 0, 0.14] },
    { size: [0.46, 0.02, 1.05], pos: [0.34, 0.4, -0.12], rot: [0.06, 0, -0.14] },
    { size: [0.02, 0.26, 0.92], pos: [-0.86, 0.14, 0.02], rot: [0.08, 0.04, 0.16] },
    { size: [0.02, 0.26, 0.92], pos: [0.86, 0.14, 0.02], rot: [0.08, -0.04, -0.16] },
    { size: [0.42, 0.16, 0.02], pos: [0, 0.3, -0.72], rot: [-0.35, 0, 0] },
  ];
  for (const bit of glassBits) {
    const pane = new THREE.Mesh(new THREE.BoxGeometry(...bit.size), glass);
    pane.position.set(...bit.pos);
    pane.rotation.set(...bit.rot);
    pane.castShadow = true;
    bank.add(pane);
  }

  const spine = flag(new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.03, 1.15), paint));
  spine.position.set(0, 0.43, -0.08);
  spine.rotation.x = 0.05;
  bank.add(spine);

  const bar = new THREE.Mesh(new THREE.BoxGeometry(1.38, 0.02, 0.03), lamp);
  bar.position.set(0, -0.2, 2.0);
  bank.add(bar);

  const tailBar = new THREE.Mesh(new THREE.BoxGeometry(1.48, 0.028, 0.025), tail);
  tailBar.position.set(0, 0.1, -1.9);
  bank.add(tailBar);
  const chmsl = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.018, 0.02), tail);
  chmsl.position.set(0, 0.24, -1.885);
  bank.add(chmsl);

  const plate = new THREE.Mesh(
    new THREE.BoxGeometry(0.36, 0.1, 0.015),
    new THREE.MeshStandardMaterial({ map: plateTexture(), roughness: 0.55, metalness: 0.05 }),
  );
  plate.position.set(0, -0.08, -1.9);
  bank.add(plate);

  const wing = flag(new THREE.Mesh(new THREE.BoxGeometry(1.72, 0.028, 0.42), paint));
  wing.position.set(0, 0.5, -1.58);
  wing.rotation.x = -0.12;
  bank.add(wing);
  for (const side of [-1, 1]) {
    const endplate = flag(new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.12, 0.42), black));
    endplate.position.set(side * 0.86, 0.5, -1.58);
    endplate.rotation.x = -0.12;
    bank.add(endplate);
    const strut = flag(new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.18, 0.03), silver));
    strut.position.set(side * 0.48, 0.38, -1.52);
    bank.add(strut);
    const marker = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.02, 0.012), amber);
    marker.position.set(side * 0.97, 0.02, 0.95);
    bank.add(marker);
  }

  const wheelR = 0.36;
  const wheelY = -CAR.ground + wheelR;
  const wheels = [];
  const tireGeo = new THREE.CylinderGeometry(wheelR, wheelR, 0.26, 28);
  const barrelGeo = new THREE.CylinderGeometry(wheelR * 0.74, wheelR * 0.74, 0.28, 24);
  const lipGeo = new THREE.CylinderGeometry(wheelR * 0.84, wheelR * 0.84, 0.2, 24);
  const spokeGeo = new THREE.BoxGeometry(wheelR * 0.7, 0.055, 0.045);
  const capGeo = new THREE.CylinderGeometry(0.09, 0.09, 0.3, 16);
  for (const [x, z] of [[0.94, 1.14], [-0.94, 1.14], [0.94, -1.04], [-0.94, -1.04]]) {
    const wheel = new THREE.Group();
    wheel.position.set(x, wheelY, z);
    wheel.rotation.z = Math.PI / 2;
    wheel.add(flag(new THREE.Mesh(tireGeo, rubber)));
    wheel.add(flag(new THREE.Mesh(barrelGeo, black)));
    wheel.add(flag(new THREE.Mesh(lipGeo, silver)));
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2;
      const spoke = flag(new THREE.Mesh(spokeGeo, silver));
      spoke.rotation.y = -a;
      spoke.position.set(Math.cos(a) * wheelR * 0.34, 0, Math.sin(a) * wheelR * 0.34);
      wheel.add(spoke);
    }
    wheel.add(flag(new THREE.Mesh(capGeo, black)));
    bank.add(wheel);
    wheels.push(wheel);
  }

  const rearX = [-0.56, -0.22, 0.22, 0.56];
  const rearY = -0.36;
  const rearZ = -1.9;
  for (const x of rearX) bell(bank, bronze, throat, x, rearY, rearZ, [Math.PI / 2, 0, 0]);
  const downSpots = [[-0.48, -0.7, 0.62], [0.48, -0.7, 0.62], [-0.34, -0.68, -1.48], [0.34, -0.68, -1.48]];
  for (const [x, y, z] of downSpots) bell(bank, bronze, throat, x, y, z, null);
  bell(bank, bronze, throat, -1.02, -0.28, 1.52, [0, 0, Math.PI / 2]);
  bell(bank, bronze, throat, 1.02, -0.28, 1.52, [0, 0, -Math.PI / 2]);

  const cone = new THREE.ConeGeometry(0.09, 0.9, 10, 1, true);
  const nozzles = { rear: [], lift: [], left: [], right: [] };
  const cones = [];
  function port(list, x, y, z, dir) {
    const pivot = nozzlePivot(bank, x, y, z, dir);
    const mesh = new THREE.Mesh(cone, plumeMat);
    mesh.rotation.x = Math.PI / 2;
    mesh.position.z = 0.4;
    mesh.visible = false;
    pivot.add(mesh);
    cones.push(mesh);
    list.push(pivot);
  }
  for (const x of rearX) port(nozzles.rear, x, rearY, rearZ, 'back');
  for (const [x, y, z] of downSpots) port(nozzles.lift, x, y, z, 'down');
  port(nozzles.left, -1.02, -0.28, 1.52, 'left');
  port(nozzles.right, 1.02, -0.28, 1.52, 'right');

  const rearLight = new THREE.PointLight(0xfff4ea, 0, 9, 2);
  nozzles.rear[1].add(rearLight);
  const liftLight = new THREE.PointLight(0xf4f7ff, 0, 7, 2);
  nozzles.lift[2].add(liftLight);

  return { root, bank, wheels, nozzles, cones, rearLight, liftLight, paint };
}
