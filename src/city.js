import * as THREE from 'three';
import {
  BLOCK,
  BOUNDS,
  CHUNK,
  H_HIGHWAYS,
  RUNWAY,
  V_HIGHWAYS,
  horizontalRoad,
  landField,
  roadWidthAt,
  terrainColor,
  verticalRoad,
} from './map.js';
import { generateLot } from './lots.js';
import { PROP } from './interiors.js';

const RES = 160;

function canvasTexture(canvas) {
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.anisotropy = 8;
  return texture;
}

function makeFacadeTextures() {
  const albedo = document.createElement('canvas');
  albedo.width = 128;
  albedo.height = 128;
  const glow = document.createElement('canvas');
  glow.width = 128;
  glow.height = 128;
  const ag = albedo.getContext('2d');
  const gg = glow.getContext('2d');
  ag.fillStyle = '#f4f5f6';
  ag.fillRect(0, 0, 128, 128);
  gg.fillStyle = '#000';
  gg.fillRect(0, 0, 128, 128);
  const cell = 32;
  for (let y = 0; y < 4; y++) {
    for (let x = 0; x < 4; x++) {
      const px = x * cell + 4;
      const py = y * cell + 4;
      const warm = (x * 5 + y * 3) % 4 === 0;
      ag.fillStyle = warm ? '#d5e2ea' : '#fbfcfd';
      ag.fillRect(px, py, cell - 8, cell - 8);
      if (warm || (x + y) % 3 === 0) {
        gg.fillStyle = warm ? '#ffd7a1' : '#9ec4d6';
        gg.fillRect(px, py, cell - 8, cell - 8);
      }
    }
  }
  ag.strokeStyle = '#2a3138';
  ag.lineWidth = 4;
  gg.strokeStyle = '#000';
  gg.lineWidth = 5;
  for (let i = 0; i <= 4; i++) {
    ag.beginPath();
    ag.moveTo(i * cell, 0);
    ag.lineTo(i * cell, 128);
    ag.stroke();
    ag.beginPath();
    ag.moveTo(0, i * cell);
    ag.lineTo(128, i * cell);
    ag.stroke();
  }
  const map = canvasTexture(albedo);
  const emissiveMap = canvasTexture(glow);
  return { map, emissiveMap };
}

function tuneFacade(material) {
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader.replace(
      '#include <uv_pars_vertex>',
      '#include <uv_pars_vertex>\nattribute vec3 aSize;',
    );
    shader.vertexShader = shader.vertexShader.replace(
      'vMapUv = ( mapTransform * vec3( MAP_UV, 1 ) ).xy;',
      `if (abs(normal.y) > 0.85) {
        vMapUv = vec2(0.02);
      } else {
        float span = abs(normal.x) > 0.5 ? aSize.z : aSize.x;
        vec2 rep = vec2(max(span / 4.0, 0.75), max(aSize.y / 3.2, 0.75));
        vMapUv = ( mapTransform * vec3( MAP_UV * rep, 1.0 ) ).xy;
      }`,
    );
    shader.vertexShader = shader.vertexShader.replace(
      'vEmissiveMapUv = ( emissiveMapTransform * vec3( EMISSIVEMAP_UV, 1 ) ).xy;',
      'vEmissiveMapUv = vMapUv;',
    );
  };
  return material;
}

function paintGround(cx, cz) {
  const canvas = document.createElement('canvas');
  canvas.width = RES;
  canvas.height = RES;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  const image = ctx.createImageData(RES, RES);
  const x0 = cx * CHUNK;
  const z0 = cz * CHUNK;
  const scale = CHUNK / RES;
  for (let py = 0; py < RES; py++) {
    for (let px = 0; px < RES; px++) {
      const x = x0 + (px + 0.5) * scale;
      const z = z0 + (py + 0.5) * scale;
      const color = terrainColor(x, z);
      const i = (py * RES + px) * 4;
      image.data[i] = color[0];
      image.data[i + 1] = color[1];
      image.data[i + 2] = color[2];
      image.data[i + 3] = 255;
    }
  }
  ctx.putImageData(image, 0, 0);
  const toX = (x) => ((x - x0) / CHUNK) * RES;
  const toY = (z) => ((z - z0) / CHUNK) * RES;
  const i0 = Math.floor(x0 / BLOCK) - 1;
  const i1 = Math.ceil((x0 + CHUNK) / BLOCK) + 1;
  const j0 = Math.floor(z0 / BLOCK) - 1;
  const j1 = Math.ceil((z0 + CHUNK) / BLOCK) + 1;
  ctx.lineCap = 'butt';
  const strokeRoads = (widthFn, vertical) => {
    ctx.strokeStyle = '#9c978d';
    for (let i = vertical ? i0 : j0; i <= (vertical ? i1 : j1); i++) {
      const segments = [];
      const a0 = vertical ? z0 - 20 : x0 - 20;
      const a1 = vertical ? z0 + CHUNK + 20 : x0 + CHUNK + 20;
      const start = Math.floor(a0 / BLOCK);
      const end = Math.ceil(a1 / BLOCK);
      for (let s = start; s < end; s++) {
        const mid = (s + 0.5) * BLOCK;
        const width = vertical ? widthFn(i, mid) : widthFn(i, mid);
        segments.push({ mid, width, s });
      }
      for (const seg of segments) {
        if (!seg.width) continue;
        const span0 = seg.s * BLOCK;
        const span1 = (seg.s + 1) * BLOCK;
        ctx.lineWidth = ((seg.width + 6.5) / CHUNK) * RES;
        ctx.strokeStyle = '#b7b1a6';
        ctx.beginPath();
        if (vertical) {
          ctx.moveTo(toX(i * BLOCK), toY(span0));
          ctx.lineTo(toX(i * BLOCK), toY(span1));
        } else {
          ctx.moveTo(toX(span0), toY(i * BLOCK));
          ctx.lineTo(toX(span1), toY(i * BLOCK));
        }
        ctx.stroke();
        ctx.lineWidth = (seg.width / CHUNK) * RES;
        ctx.strokeStyle = seg.width >= 20 ? '#3c3f44' : '#4a4e54';
        ctx.stroke();
      }
    }
  };
  strokeRoads(verticalRoad, true);
  strokeRoads(horizontalRoad, false);

  ctx.setLineDash([7, 8]);
  ctx.strokeStyle = 'rgba(230,230,220,0.55)';
  ctx.lineWidth = 1.2;
  for (let i = i0; i <= i1; i++) {
    for (let s = j0; s <= j1; s++) {
      const mid = (s + 0.5) * BLOCK;
      if (verticalRoad(i, mid) >= 20) {
        ctx.beginPath();
        ctx.moveTo(toX(i * BLOCK), toY(s * BLOCK + 8));
        ctx.lineTo(toX(i * BLOCK), toY((s + 1) * BLOCK - 8));
        ctx.stroke();
      }
    }
  }
  for (let j = j0; j <= j1; j++) {
    for (let s = i0; s <= i1; s++) {
      const mid = (s + 0.5) * BLOCK;
      if (horizontalRoad(j, mid) >= 20) {
        ctx.beginPath();
        ctx.moveTo(toX(s * BLOCK + 8), toY(j * BLOCK));
        ctx.lineTo(toX((s + 1) * BLOCK - 8), toY(j * BLOCK));
        ctx.stroke();
      }
    }
  }
  ctx.setLineDash([]);

  if (
    Math.abs(cx * CHUNK + CHUNK / 2 - RUNWAY.cx) < RUNWAY.hx + CHUNK &&
    Math.abs(cz * CHUNK + CHUNK / 2 - RUNWAY.cz) < RUNWAY.hz + CHUNK
  ) {
    ctx.strokeStyle = '#e8e6df';
    ctx.lineWidth = 2;
    ctx.setLineDash([10, 12]);
    ctx.beginPath();
    ctx.moveTo(toX(RUNWAY.cx - RUNWAY.hx), toY(RUNWAY.cz));
    ctx.lineTo(toX(RUNWAY.cx + RUNWAY.hx), toY(RUNWAY.cz));
    ctx.stroke();
    ctx.setLineDash([]);
  }
  return canvas;
}

function fillInstances(mesh, items, colorOf, sizeOf, place) {
  const dummy = new THREE.Object3D();
  const color = new THREE.Color();
  items.forEach((item, index) => {
    const size = sizeOf(item);
    place(dummy, item, size);
    dummy.updateMatrix();
    mesh.setMatrixAt(index, dummy.matrix);
    color.setHex(colorOf(item, index));
    mesh.setColorAt(index, color);
    if (mesh.geometry.getAttribute('aSize')) {
      mesh.geometry.getAttribute('aSize').setXYZ(index, size.x, size.y, size.z);
    }
  });
  mesh.count = items.length;
  mesh.instanceMatrix.needsUpdate = true;
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  const attr = mesh.geometry.getAttribute('aSize');
  if (attr) attr.needsUpdate = true;
}

function makeInstanced(geometry, material, count, withSize) {
  const geo = geometry.clone();
  if (withSize) {
    geo.setAttribute('aSize', new THREE.InstancedBufferAttribute(new Float32Array(count * 3), 3));
  }
  const mesh = new THREE.InstancedMesh(geo, material, count);
  mesh.count = count;
  mesh.frustumCulled = false;
  mesh.castShadow = false;
  mesh.receiveShadow = false;
  return mesh;
}

export function createWorld(scene) {
  const { map, emissiveMap } = makeFacadeTextures();
  const stucco = tuneFacade(
    new THREE.MeshStandardMaterial({
      map,
      emissiveMap,
      color: 0xffffff,
      roughness: 0.62,
      metalness: 0.04,
      emissive: 0xffe1c4,
      emissiveIntensity: 0.12,
    }),
  );
  const glass = tuneFacade(
    new THREE.MeshStandardMaterial({
      map,
      emissiveMap,
      color: 0xffffff,
      roughness: 0.16,
      metalness: 0.52,
      emissive: 0xd6ecff,
      emissiveIntensity: 0.18,
    }),
  );
  const plain = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.7, metalness: 0.02 });
  const lampMat = new THREE.MeshStandardMaterial({
    color: 0xfff2d2,
    emissive: 0xffd9a0,
    emissiveIntensity: 0.4,
    roughness: 0.4,
  });
  const box = new THREE.BoxGeometry(1, 1, 1);
  const cone = new THREE.ConeGeometry(1, 1, 7);
  const cylinder = new THREE.CylinderGeometry(1, 1, 1, 6);
  const sphere = new THREE.SphereGeometry(1, 8, 6);
  const chunks = new Map();
  const group = new THREE.Group();
  scene.add(group);
  const queue = [];
  let centerKey = '';

  function chunkLots(cx, cz) {
    const lots = [];
    const x0 = cx * CHUNK;
    const z0 = cz * CHUNK;
    const i0 = Math.floor(x0 / BLOCK) - 1;
    const i1 = Math.floor((x0 + CHUNK - 1) / BLOCK) + 1;
    const j0 = Math.floor(z0 / BLOCK) - 1;
    const j1 = Math.floor((z0 + CHUNK - 1) / BLOCK) + 1;
    for (let j = j0; j <= j1; j++) {
      for (let i = i0; i <= i1; i++) {
        const centerX = (i + 0.5) * BLOCK;
        const centerZ = (j + 0.5) * BLOCK;
        if (centerX < x0 || centerX >= x0 + CHUNK || centerZ < z0 || centerZ >= z0 + CHUNK) continue;
        lots.push(generateLot(i, j));
      }
    }
    return lots;
  }

  function buildChunk(cx, cz) {
    const lots = chunkLots(cx, cz);
    const root = new THREE.Group();
    const groundCanvas = paintGround(cx, cz);
    const groundTex = canvasTexture(groundCanvas);
    groundTex.wrapS = THREE.ClampToEdgeWrapping;
    groundTex.wrapT = THREE.ClampToEdgeWrapping;
    const ground = new THREE.Mesh(
      new THREE.PlaneGeometry(CHUNK, CHUNK),
      new THREE.MeshStandardMaterial({ map: groundTex, roughness: 1, metalness: 0 }),
    );
    ground.rotation.x = -Math.PI / 2;
    ground.position.set((cx + 0.5) * CHUNK, 0, (cz + 0.5) * CHUNK);
    root.add(ground);

    const boxes = [];
    const specials = [];
    const scatter = { palm: [], oak: [], container: [], umbrella: [] };
    const cars = [];
    const colliders = [];
    const doors = [];
    for (const lot of lots) {
      for (const building of lot.buildings) {
        if (building.mesh === 'box') boxes.push(building);
        else specials.push(building);
        colliders.push(building);
        doors.push({ x: building.door.x, z: building.door.z, building });
      }
      for (const item of lot.scatter) {
        if (scatter[item.kind]) scatter[item.kind].push(item);
      }
      for (const car of lot.cars) {
        cars.push({ ...car, uid: `${car.x.toFixed(1)},${car.z.toFixed(1)}` });
      }
    }

    const addBoxes = (list, material, withSize) => {
      if (!list.length) return;
      const mesh = makeInstanced(box, material, list.length, withSize);
      fillInstances(
        mesh,
        list,
        (item) => item.color,
        (item) => item.size,
        (dummy, item) => {
          dummy.position.set(item.x, item.y, item.z);
          dummy.rotation.set(0, item.rot || 0, 0);
          dummy.scale.set(item.sx, item.sy, item.sz);
        },
      );
      root.add(mesh);
    };

    const stuccoItems = [];
    const glassItems = [];
    const caps = [];
    const awnings = [];
    const doorItems = [];
    for (const building of boxes) {
      const item = {
        color: building.color,
        size: { x: building.w, y: building.h, z: building.d },
        x: building.x,
        y: building.h / 2,
        z: building.z,
        sx: building.w,
        sy: building.h,
        sz: building.d,
      };
      (building.style === 'glass' ? glassItems : stuccoItems).push(item);
      caps.push({
        color: building.style === 'glass' ? 0x8ea0ae : 0xcfc6b8,
        size: { x: 1, y: 1, z: 1 },
        x: building.x,
        y: building.h + 0.18,
        z: building.z,
        sx: building.w * 1.02,
        sy: 0.36,
        sz: building.d * 1.02,
      });
      const outward = { s: [0, -1], n: [0, 1], e: [1, 0], w: [-1, 0] }[building.door.side];
      const face = building.door.side === 'n' || building.door.side === 's' ? building.d / 2 : building.w / 2;
      const rot = Math.atan2(outward[0], outward[1]);
      awnings.push({
        color: building.awning,
        size: { x: 1, y: 1, z: 1 },
        x: building.x + outward[0] * (face + 0.45),
        y: 2.55,
        z: building.z + outward[1] * (face + 0.45),
        rot,
        sx: 2.3,
        sy: 0.12,
        sz: 0.9,
      });
      doorItems.push({
        color: 0x1a1d21,
        size: { x: 1, y: 1, z: 1 },
        x: building.x + outward[0] * (face + 0.06),
        y: 1.15,
        z: building.z + outward[1] * (face + 0.06),
        rot,
        sx: 1.25,
        sy: 2.25,
        sz: 0.08,
      });
    }
    addBoxes(stuccoItems, stucco, true);
    addBoxes(glassItems, glass, true);
    addBoxes(caps, plain, false);
    addBoxes(awnings, plain, false);
    addBoxes(doorItems, plain, false);

    for (const building of specials) root.add(specialMesh(building, box));

    const addScatter = (kind, items) => {
      if (!items.length) return;
      if (kind === 'palm' || kind === 'oak') {
        const trunk = makeInstanced(cylinder, plain, items.length, false);
        const crownGeo = kind === 'palm' ? cone : sphere;
        const crown = makeInstanced(crownGeo, plain, items.length, false);
        fillInstances(
          trunk,
          items,
          () => (kind === 'palm' ? 0x8d6a45 : 0x6d5340),
          () => ({ x: 1, y: 1, z: 1 }),
          (dummy, item) => {
            const h = (kind === 'palm' ? 4.2 : 2.4) * item.scale;
            dummy.position.set(item.x, h / 2, item.z);
            dummy.scale.set(0.18 * item.scale, h, 0.18 * item.scale);
          },
        );
        fillInstances(
          crown,
          items,
          () => (kind === 'palm' ? 0x2f7d4a : 0x3f7a3a),
          () => ({ x: 1, y: 1, z: 1 }),
          (dummy, item) => {
            const h = (kind === 'palm' ? 4.2 : 2.4) * item.scale;
            dummy.position.set(item.x, h + (kind === 'palm' ? 0.8 : 1.3) * item.scale, item.z);
            dummy.scale.set(1.5 * item.scale, kind === 'palm' ? 1.4 * item.scale : 1.6 * item.scale, 1.5 * item.scale);
          },
        );
        root.add(trunk, crown);
      } else if (kind === 'container') {
        const mesh = makeInstanced(box, plain, items.length, false);
        fillInstances(
          mesh,
          items,
          (item, index) => [0xc4493a, 0x355c6e, 0xe07a32, 0xd8d2c8][index % 4],
          () => ({ x: 1, y: 1, z: 1 }),
          (dummy, item) => {
            dummy.position.set(item.x, 1.3, item.z);
            dummy.rotation.y = item.rot;
            dummy.scale.set(2.4, 2.6, 6);
          },
        );
        root.add(mesh);
      } else if (kind === 'umbrella') {
        const mesh = makeInstanced(cone, plain, items.length, false);
        fillInstances(
          mesh,
          items,
          (item, index) => [0xe07a5f, 0xf0c36a, 0xf4f1ea, 0x355c6e][index % 4],
          () => ({ x: 1, y: 1, z: 1 }),
          (dummy, item) => {
            dummy.position.set(item.x, 1.7, item.z);
            dummy.scale.set(1.1, 0.45, 1.1);
          },
        );
        root.add(mesh);
      }
    };
    for (const kind of Object.keys(scatter)) addScatter(kind, scatter[kind]);

    const lamps = lampPoints(cx, cz);
    if (lamps.length) {
      const poles = makeInstanced(cylinder, plain, lamps.length, false);
      const bulbs = makeInstanced(sphere, lampMat, lamps.length, false);
      fillInstances(
        poles,
        lamps,
        () => 0x2c3136,
        () => ({ x: 1, y: 1, z: 1 }),
        (dummy, item) => {
          dummy.position.set(item.x, 2.4, item.z);
          dummy.scale.set(0.08, 4.8, 0.08);
        },
      );
      fillInstances(
        bulbs,
        lamps,
        () => 0xfff1d2,
        () => ({ x: 1, y: 1, z: 1 }),
        (dummy, item) => {
          dummy.position.set(item.x, 5, item.z);
          dummy.scale.set(0.22, 0.22, 0.22);
        },
      );
      root.add(poles, bulbs);
    }

    group.add(root);
    return { root, colliders, doors, cars, cx, cz };
  }

  function specialMesh(building, geometry) {
    const root = new THREE.Group();
    const color = new THREE.Color(building.color);
    const mat = new THREE.MeshStandardMaterial({
      color,
      map,
      emissiveMap,
      emissive: 0xffe1c4,
      emissiveIntensity: 0.14,
      roughness: building.mesh === 'terminal' ? 0.45 : 0.28,
      metalness: 0.35,
    });
    mat.map = map.clone();
    mat.map.repeat.set(Math.max(building.w, building.d) / 6, building.h / 4);
    mat.map.needsUpdate = true;
    const add = (w, h, d, y, meshMat = mat) => {
      const mesh = new THREE.Mesh(geometry, meshMat);
      mesh.scale.set(w, h, d);
      mesh.position.set(building.x, y, building.z);
      root.add(mesh);
      return mesh;
    };
    if (building.mesh === 'spire') {
      let y = 0;
      const parts = [
        [building.w, 72, building.d],
        [building.w * 0.66, 58, building.d * 0.66],
        [building.w * 0.38, 46, building.d * 0.38],
      ];
      for (const [w, h, d] of parts) {
        add(w, h, d, y + h / 2);
        y += h;
      }
      building.h = y;
    } else if (building.mesh === 'stadium') {
      const wall = new THREE.MeshStandardMaterial({ color: 0xd5d8dc, roughness: 0.6 });
      const field = new THREE.MeshStandardMaterial({ color: 0x3c8f46, roughness: 0.9 });
      add(building.w, 8, 6, 4, wall).position.z = building.z - building.d / 2 + 3;
      add(building.w, 8, 6, 4, wall).position.z = building.z + building.d / 2 - 3;
      add(6, 8, building.d - 12, 4, wall).position.x = building.x - building.w / 2 + 3;
      add(6, 8, building.d - 12, 4, wall).position.x = building.x + building.w / 2 - 3;
      add(building.w - 16, 0.4, building.d - 16, 0.2, field);
    } else if (building.mesh === 'mall') {
      add(building.w, building.h, building.d, building.h / 2);
      const band = new THREE.MeshStandardMaterial({ color: building.awning, emissive: building.awning, emissiveIntensity: 0.25 });
      add(building.w + 0.4, 1.2, building.d + 0.4, building.h - 1.5, band);
    } else if (building.mesh === 'terminal') {
      add(building.w, building.h, building.d, building.h / 2);
      add(6, 16, 6, 8).position.x = building.x + building.w / 2 - 8;
    } else {
      add(building.w, building.h, building.d, building.h / 2);
    }
    return root;
  }

  function lampPoints(cx, cz) {
    const points = [];
    const x0 = cx * CHUNK;
    const z0 = cz * CHUNK;
    for (let x = x0 + 20; x < x0 + CHUNK; x += 46) {
      for (let z = z0 + 20; z < z0 + CHUNK; z += 46) {
        const width = roadWidthAt(x, z);
        if (!width) continue;
        const i = Math.round(x / BLOCK);
        const j = Math.round(z / BLOCK);
        let px = x;
        let pz = z;
        if (Math.abs(x - i * BLOCK) < Math.abs(z - j * BLOCK)) px = i * BLOCK + width / 2 + 1.1;
        else pz = j * BLOCK + width / 2 + 1.1;
        if (landField(px, pz) > 0 && roadWidthAt(px, pz) === 0) points.push({ x: px, z: pz });
        if (points.length > 36) return points;
      }
    }
    return points;
  }

  function desired(cx, cz) {
    const list = [];
    for (let dz = -2; dz <= 2; dz++) {
      for (let dx = -2; dx <= 2; dx++) list.push([cx + dx, cz + dz]);
    }
    return list;
  }

  function sync(x, z, immediate) {
    const cx = Math.floor(x / CHUNK);
    const cz = Math.floor(z / CHUNK);
    const key = `${cx},${cz}`;
    if (key === centerKey && !immediate) return;
    centerKey = key;
    const need = new Set(desired(cx, cz).map(([ix, iz]) => `${ix},${iz}`));
    for (const [have, chunk] of chunks) {
      const dist = Math.max(Math.abs(chunk.cx - cx), Math.abs(chunk.cz - cz));
      if (dist > 3) {
        group.remove(chunk.root);
        chunk.root.traverse((obj) => {
          if (obj.geometry && obj.geometry !== box && obj.geometry !== cone && obj.geometry !== cylinder && obj.geometry !== sphere) {
            obj.geometry.dispose();
          }
          if (obj.material && obj.material.map && obj.material !== stucco && obj.material !== glass && obj.material !== plain && obj.material !== lampMat) {
            obj.material.map?.dispose?.();
            obj.material.dispose?.();
          }
        });
        chunks.delete(have);
      }
    }
    for (const id of need) {
      if (chunks.has(id)) continue;
      if (!queue.some((item) => item.id === id)) {
        const [ix, iz] = id.split(',').map(Number);
        queue.push({ id, ix, iz, dist: Math.max(Math.abs(ix - cx), Math.abs(iz - cz)) });
      }
    }
    for (let q = queue.length - 1; q >= 0; q--) {
      if (!need.has(queue[q].id)) queue.splice(q, 1);
    }
    queue.sort((a, b) => a.dist - b.dist);
    if (immediate) {
      while (queue.length) pump();
    }
  }

  function pump() {
    if (!queue.length) return false;
    const job = queue.shift();
    if (chunks.has(job.id)) return true;
    chunks.set(job.id, buildChunk(job.ix, job.iz));
    return true;
  }

  function colliders() {
    const list = [];
    for (const chunk of chunks.values()) list.push(...chunk.colliders);
    return list;
  }

  function doors() {
    const list = [];
    for (const chunk of chunks.values()) list.push(...chunk.doors);
    return list;
  }

  function parked() {
    const list = [];
    for (const chunk of chunks.values()) list.push(...chunk.cars);
    return list;
  }

  return {
    group,
    stucco,
    glass,
    lampMat,
    sync,
    pump,
    colliders,
    doors,
    parked,
    get loaded() {
      return chunks.size;
    },
  };
}

export function makeCar(spec) {
  const kind = spec.kind || 'sedan';
  const size = kind === 'van' ? [2.05, 1.15, 5.4] : kind === 'sport' ? [1.9, 0.62, 4.35] : [1.8, 0.72, 4.55];
  const group = new THREE.Group();
  const paint = new THREE.MeshStandardMaterial({ color: spec.color || 0xf4f1ea, roughness: 0.35, metalness: 0.25 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x1b1e22, roughness: 0.4, metalness: 0.2 });
  const glassMat = new THREE.MeshStandardMaterial({
    color: 0xb9d4dd,
    roughness: 0.05,
    metalness: 0.1,
    transparent: true,
    opacity: 0.55,
  });
  const body = new THREE.Mesh(new THREE.BoxGeometry(size[0], size[1], size[2]), paint);
  body.position.y = 0.55 + size[1] / 2;
  const cabin = new THREE.Mesh(new THREE.BoxGeometry(size[0] * 0.82, size[1] * 0.75, size[2] * 0.46), glassMat);
  cabin.position.set(0, body.position.y + size[1] * 0.55, -size[2] * 0.05);
  group.add(body, cabin);
  const wheelGeo = new THREE.CylinderGeometry(0.34, 0.34, 0.28, 10);
  wheelGeo.rotateZ(Math.PI / 2);
  const wheels = [];
  for (const [sx, sz] of [
    [-1, -1],
    [1, -1],
    [-1, 1],
    [1, 1],
  ]) {
    const wheel = new THREE.Mesh(wheelGeo, dark);
    wheel.position.set(sx * (size[0] * 0.5 - 0.05), 0.34, sz * (size[2] * 0.36));
    group.add(wheel);
    wheels.push(wheel);
  }
  group.position.set(spec.x, 0, spec.z);
  group.rotation.y = spec.yaw || 0;
  group.userData.wheels = wheels;
  group.userData.length = size[2];
  group.userData.width = size[0];
  group.userData.uid = spec.uid || 'player';
  return group;
}

export function makePerson(color) {
  const group = new THREE.Group();
  const cloth = new THREE.MeshStandardMaterial({ color, roughness: 0.7 });
  const skin = new THREE.MeshStandardMaterial({ color: 0xf0c7a8, roughness: 0.6 });
  const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.26, 0.62, 3, 6), cloth);
  body.position.y = 1.02;
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.17, 8, 6), skin);
  head.position.y = 1.58;
  group.add(body, head);
  return group;
}

const SKYLINE_SRC = (() => {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  const sky = ctx.createLinearGradient(0, 0, 0, 128);
  sky.addColorStop(0, '#8ec4ea');
  sky.addColorStop(0.55, '#f2d3ae');
  sky.addColorStop(1, '#e7b98a');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, 256, 128);
  ctx.fillStyle = '#243044';
  for (let i = 0; i < 18; i++) {
    const w = 8 + ((i * 17) % 12);
    const h = 24 + ((i * 29) % 70);
    ctx.fillRect(i * 14, 128 - h, w, h);
  }
  return canvas;
})();

export function createInteriorView(scene) {
  const group = new THREE.Group();
  group.visible = false;
  scene.add(group);
  const skylineTex = canvasTexture(SKYLINE_SRC);
  skylineTex.wrapS = THREE.ClampToEdgeWrapping;
  skylineTex.wrapT = THREE.ClampToEdgeWrapping;
  let layout = null;

  function clear() {
    while (group.children.length) {
      const child = group.children.pop();
      child.traverse?.((obj) => {
        if (obj.geometry) obj.geometry.dispose();
      });
    }
  }

  function show(next) {
    clear();
    layout = next;
    group.visible = true;
    const floorMat = new THREE.MeshStandardMaterial({ color: next.floor, roughness: 0.85 });
    const wallMat = new THREE.MeshStandardMaterial({ color: next.wall, roughness: 0.8 });
    const floor = new THREE.Mesh(new THREE.BoxGeometry(next.w, 0.12, next.d), floorMat);
    floor.position.set(next.w / 2, -0.06, next.d / 2);
    group.add(floor);
    if (next.ceiling) {
      const ceilMat = new THREE.MeshStandardMaterial({
        color: 0xf7f4ee,
        emissive: 0xfff4e4,
        emissiveIntensity: 0.35,
        roughness: 0.9,
      });
      const ceiling = new THREE.Mesh(new THREE.BoxGeometry(next.w, 0.1, next.d), ceilMat);
      ceiling.position.set(next.w / 2, next.ceiling, next.d / 2);
      group.add(ceiling);
    }
    for (const wall of next.walls) {
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(wall.w, wall.h || next.h, wall.d), wallMat);
      mesh.position.set(wall.x + wall.w / 2, (wall.h || next.h) / 2, wall.z + wall.d / 2);
      group.add(mesh);
    }
    const buckets = new Map();
    const people = [];
    for (const prop of next.props) {
      if (prop.kind === 'person') {
        const person = makePerson(new THREE.Color(prop.color || '#355c6e'));
        person.position.set(prop.x, 0, prop.z);
        person.rotation.y = prop.rot || 0;
        group.add(person);
        people.push(person);
        continue;
      }
      if (!buckets.has(prop.kind)) buckets.set(prop.kind, []);
      buckets.get(prop.kind).push(prop);
    }
    for (const [kind, props] of buckets) {
      const sample = PROP[kind];
      const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.65 });
      const geo = kind === 'plant' || kind === 'lamp' ? new THREE.CylinderGeometry(0.5, 0.5, 1, 6) : new THREE.BoxGeometry(1, 1, 1);
      const mesh = new THREE.InstancedMesh(geo, mat, props.length);
      mesh.frustumCulled = false;
      const dummy = new THREE.Object3D();
      const color = new THREE.Color();
      props.forEach((prop, index) => {
        const w = prop._w || sample.w;
        const d = prop._d || sample.d;
        const h = prop._h || sample.h;
        const y = prop._y || h / 2;
        dummy.position.set(prop.x, y, prop.z);
        dummy.rotation.y = ((prop.rot || 0) * Math.PI) / 180;
        const trunk = kind === 'plant' ? 0.14 : kind === 'lamp' ? 0.07 : 0;
        dummy.scale.set(trunk || w, h, trunk || d);
        dummy.updateMatrix();
        mesh.setMatrixAt(index, dummy.matrix);
        color.set(prop.color || '#d9d3c6');
        mesh.setColorAt(index, color);
      });
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      group.add(mesh);
      if (kind === 'plant') {
        const tops = new THREE.InstancedMesh(new THREE.SphereGeometry(0.55, 7, 6), new THREE.MeshStandardMaterial({ color: 0x2f7d4a }), props.length);
        tops.frustumCulled = false;
        props.forEach((prop, index) => {
          dummy.position.set(prop.x, (prop._h || 1) * 0.92, prop.z);
          dummy.rotation.set(0, 0, 0);
          dummy.scale.set(0.34, 0.4, 0.34);
          dummy.updateMatrix();
          tops.setMatrixAt(index, dummy.matrix);
        });
        group.add(tops);
      }
    }
    const viewMat = new THREE.MeshBasicMaterial({ map: skylineTex });
    for (const view of next.views || []) {
      const plane = new THREE.Mesh(new THREE.PlaneGeometry(view.len, Math.max(1.2, (next.ceiling || 3) * 0.42)), viewMat);
      const y = (next.ceiling || 2.4) * 0.55;
      if (view.dir === 'n') {
        plane.position.set(view.x, y, view.z - 0.12);
      } else if (view.dir === 's') {
        plane.position.set(view.x, y, view.z + 0.12);
        plane.rotation.y = Math.PI;
      } else if (view.dir === 'e') {
        plane.position.set(view.x - 0.12, y, view.z);
        plane.rotation.y = -Math.PI / 2;
      } else {
        plane.position.set(view.x + 0.12, y, view.z);
        plane.rotation.y = Math.PI / 2;
      }
      group.add(plane);
    }
    if (next.skyline) {
      const mat = new THREE.MeshStandardMaterial({ color: 0x314256, roughness: 0.5, metalness: 0.2 });
      for (let i = 0; i < 16; i++) {
        const angle = (i / 16) * Math.PI * 2;
        const dist = 34 + (i % 4) * 7;
        const h = 16 + (i % 5) * 18;
        const tower = new THREE.Mesh(new THREE.BoxGeometry(7, h, 7), mat);
        tower.position.set(next.w / 2 + Math.cos(angle) * dist, h / 2, next.d / 2 + Math.sin(angle) * dist);
        group.add(tower);
      }
    }
    group.userData.people = people;
    return people;
  }

  function hide() {
    group.visible = false;
    layout = null;
    clear();
  }

  return { group, show, hide, get layout() { return layout; } };
}

export function bakeOverview(canvas) {
  const w = canvas.width;
  const h = canvas.height;
  const ctx = canvas.getContext('2d');
  const image = ctx.createImageData(w, h);
  for (let py = 0; py < h; py++) {
    const z = BOUNDS.maxZ - ((py + 0.5) / h) * (BOUNDS.maxZ - BOUNDS.minZ);
    for (let px = 0; px < w; px++) {
      const x = BOUNDS.minX + ((px + 0.5) / w) * (BOUNDS.maxX - BOUNDS.minX);
      const color = terrainColor(x, z);
      const i = (py * w + px) * 4;
      image.data[i] = color[0];
      image.data[i + 1] = color[1];
      image.data[i + 2] = color[2];
      image.data[i + 3] = 255;
    }
  }
  ctx.putImageData(image, 0, 0);
  ctx.strokeStyle = 'rgba(28,30,34,0.9)';
  ctx.lineWidth = 1.6;
  const project = (x, z) => [
    ((x - BOUNDS.minX) / (BOUNDS.maxX - BOUNDS.minX)) * w,
    ((BOUNDS.maxZ - z) / (BOUNDS.maxZ - BOUNDS.minZ)) * h,
  ];
  for (const i of V_HIGHWAYS) {
    const x = i * BLOCK;
    let pen = false;
    ctx.beginPath();
    for (let z = BOUNDS.minZ; z <= BOUNDS.maxZ; z += 180) {
      const [px, py] = project(x, z);
      if (verticalRoad(i, z) >= 20) {
        if (!pen) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
        pen = true;
      } else pen = false;
    }
    ctx.stroke();
  }
  for (const j of H_HIGHWAYS) {
    const z = j * BLOCK;
    let pen = false;
    ctx.beginPath();
    for (let x = BOUNDS.minX; x <= BOUNDS.maxX; x += 180) {
      const [px, py] = project(x, z);
      if (horizontalRoad(j, x) >= 20) {
        if (!pen) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
        pen = true;
      } else pen = false;
    }
    ctx.stroke();
  }
}

export function overviewPoint(canvas, event) {
  const rect = canvas.getBoundingClientRect();
  const px = (event.clientX - rect.left) / rect.width;
  const py = (event.clientY - rect.top) / rect.height;
  return {
    x: BOUNDS.minX + px * (BOUNDS.maxX - BOUNDS.minX),
    z: BOUNDS.maxZ - py * (BOUNDS.maxZ - BOUNDS.minZ),
  };
}
