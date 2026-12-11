import { hash2, mulberry32, pick, range } from './rng.js';
import {
  BLOCK,
  RUNWAY,
  districtAt,
  horizontalRoad,
  isPierDeck,
  landField,
  roadWidthAt,
  verticalRoad,
} from './map.js';

const ADJ = ['Coral', 'Palm', 'Sol', 'Lumen', 'Brisa', 'Marea', 'Verde', 'Azul', 'Costa', 'Faro', 'Nube', 'Bahia', 'Duna', 'Vela', 'Cielo', 'Mar'];
const NOUN = {
  house: ['House', 'Cottage', 'Bungalow'],
  apartment: ['Apartments', 'Residences', 'Flats'],
  shop: ['Market', 'Goods', 'Bodega', 'Florist', 'Books'],
  kiosk: ['Kiosk', 'Stand'],
  diner: ['Diner', 'Grill', 'Cafe'],
  office: ['Offices', 'Studio', 'Agency'],
  bar: ['Bar', 'Lounge', 'Room'],
  warehouse: ['Warehouse', 'Depot', 'Storage'],
  hotel: ['Hotel', 'Inn', 'Suites'],
  clinic: ['Clinic', 'Care'],
  gallery: ['Gallery', 'Hall'],
  lobby: ['Tower', 'Building', 'Plaza'],
};

const PALETTE = {
  downtown: [0xe7d7c8, 0xb9c7d6, 0xd8c3b0, 0xf2efe9, 0xc9b8a6],
  city: [0xf0e2d0, 0xc5d0c8, 0xe7cfc0, 0xd5dbe2],
  beach: [0xf4d7c8, 0xf7e1a8, 0xf0b7c1, 0xfff6ea, 0xc7e0d2],
  keys: [0xf7e1a8, 0xf4d7c8, 0xfff6ea, 0xc7e0d2],
  suburb: [0xf5f1e8, 0xd7e2ea, 0xe7d3c5, 0xc9d4c2],
  port: [0x8d9398, 0xb5653b, 0x3e4c59, 0xd8d2c8],
  marsh: [0xd7ddd2, 0xc5cfc0],
  plaza: [0xf2efe9, 0xd5dbe2],
  glass: [0x9eb4c4, 0xb7c6d4, 0x8aa0b2, 0xc5d0da, 0x7f97a8],
};

export const LANDMARKS = [
  {
    id: 'spire',
    name: 'Sol Spire',
    x: -200,
    z: 980,
    w: 28,
    d: 28,
    floors: 48,
    mesh: 'spire',
    interior: 'spireLobby',
    clearW: 100,
    clearD: 100,
    floorsList: [
      { id: 'ground', label: 'Lobby', type: 'spireLobby' },
      { id: 'apt', label: 'Floor 18 · Residence', type: 'apartment' },
      { id: 'off', label: 'Floor 31 · Office', type: 'office' },
      { id: 'deck', label: 'Observation deck', type: 'spireDeck' },
    ],
  },
  {
    id: 'stadium',
    name: 'Bay Arena',
    x: 980,
    z: -820,
    w: 58,
    d: 44,
    floors: 3,
    mesh: 'stadium',
    interior: 'stadium',
    clearW: 130,
    clearD: 110,
  },
  {
    id: 'mall',
    name: 'Verano Galleria',
    x: -1500,
    z: 360,
    w: 44,
    d: 24,
    floors: 2,
    mesh: 'mall',
    interior: 'mall',
    clearW: 70,
    clearD: 48,
  },
  {
    id: 'airport',
    name: 'Brisa Terminal',
    x: 2500,
    z: -3000,
    w: 70,
    d: 20,
    floors: 2,
    mesh: 'terminal',
    interior: 'airport',
    clearW: 100,
    clearD: 46,
  },
  {
    id: 'kiosk',
    name: 'Mile Kiosk',
    x: 3220,
    z: 2100,
    w: 6.2,
    d: 5,
    floors: 1,
    mesh: 'box',
    interior: 'kiosk',
    clearW: 8,
    clearD: 8,
  },
];

function overlaps(ax, az, aw, ad, bx, bz, bw, bd) {
  return Math.abs(ax - bx) * 2 < aw + bw && Math.abs(az - bz) * 2 < ad + bd;
}

function keptOut(x, z, w, d) {
  for (const lm of LANDMARKS) {
    if (lm.clearW && overlaps(x, z, w, d, lm.x, lm.z, lm.clearW, lm.clearD)) return true;
  }
  if (overlaps(x, z, w, d, RUNWAY.cx, RUNWAY.cz, RUNWAY.hx * 2, RUNWAY.hz * 2)) return true;
  return false;
}

function businessName(rng, type) {
  const noun = NOUN[type] || NOUN.shop;
  return `${pick(rng, ADJ)} ${pick(rng, noun)}`;
}

function doorFor(x, z, w, d) {
  const faces = [
    { side: 's', x, z: z - d / 2 - 1.35 },
    { side: 'n', x, z: z + d / 2 + 1.35 },
    { side: 'w', x: x - w / 2 - 1.35, z },
    { side: 'e', x: x + w / 2 + 1.35, z },
  ];
  let best = faces[0];
  let score = -1;
  for (const face of faces) {
    if (landField(face.x, face.z) <= 0) continue;
    const width = roadWidthAt(face.x, face.z);
    const sidewalk = width > 0 ? width : 0.2;
    if (sidewalk > score) {
      score = sidewalk;
      best = face;
    }
  }
  return best;
}

function interiorFor(district, floors, rng) {
  if (district === 'port') return 'warehouse';
  if (floors >= 8) return 'lobby';
  if ((district === 'beach' || district === 'keys') && floors >= 3) {
    return rng() < 0.65 ? 'hotel' : 'apartment';
  }
  if (floors <= 2 && (district === 'suburb' || district === 'beach' || district === 'keys' || district === 'marsh')) {
    return rng() < 0.72 ? 'house' : 'shop';
  }
  return pick(rng, ['shop', 'diner', 'bar', 'office', 'clinic', 'gallery', 'apartment']);
}

function elevatorFor(interior, floors) {
  if (interior === 'spireLobby') return null;
  if (floors < 8) return null;
  const list = [
    { id: 'ground', label: 'Ground', type: interior },
    { id: 'apt', label: `Floor ${Math.max(3, Math.floor(floors * 0.45))}`, type: 'apartment' },
    { id: 'off', label: `Floor ${Math.max(6, Math.floor(floors * 0.75))}`, type: 'office' },
  ];
  if (floors >= 12) list.push({ id: 'roof', label: 'Roof', type: 'rooftop' });
  return list;
}

function makeBuilding(spec, rng) {
  const door = doorFor(spec.x, spec.z, spec.w, spec.d);
  const district = spec.district || districtAt(spec.x, spec.z);
  const interior = spec.interior || interiorFor(district, spec.floors, rng);
  const glass = spec.mesh === 'box' && (spec.floors >= 8 || (district === 'downtown' && spec.floors >= 5 && rng() < 0.55));
  const palette = glass ? PALETTE.glass : PALETTE[district] || PALETTE.city;
  return {
    id: spec.id,
    name: spec.name || businessName(rng, interior),
    x: spec.x,
    z: spec.z,
    w: spec.w,
    d: spec.d,
    floors: spec.floors,
    h: spec.h || spec.floors * 3.2,
    mesh: spec.mesh || 'box',
    interior,
    roof: !glass && spec.floors <= 3 && spec.mesh === 'box',
    style: glass ? 'glass' : 'stucco',
    color: spec.color || pick(rng, palette),
    awning: pick(rng, [0xe07a5f, 0x2f6f73, 0xf0c36a, 0xf4f1ea]),
    door,
    elevatorFloors: spec.floorsList || elevatorFor(interior, spec.floors),
    district,
  };
}

function emptyLot(i, j) {
  return { i, j, buildings: [], cars: [], scatter: [] };
}

function pushTree(scatter, rng, x0, z0, x1, z1, kind, n, buildings) {
  for (let k = 0; k < n; k++) {
    let placed = false;
    for (let attempt = 0; attempt < 6 && !placed; attempt++) {
      const x = range(rng, x0, x1);
      const z = range(rng, z0, z1);
      if (roadWidthAt(x, z) > 0 || landField(x, z) <= 0) continue;
      if (buildings.some((b) => Math.abs(b.x - x) < b.w / 2 + 1.2 && Math.abs(b.z - z) < b.d / 2 + 1.2)) continue;
      scatter.push({ kind, x, z, scale: range(rng, 0.75, 1.35), rot: rng() * Math.PI * 2 });
      placed = true;
    }
  }
}

function addCars(cars, i, j, rng, buildings) {
  const edges = [
    { horizontal: true, line: j, sign: 1 },
    { horizontal: true, line: j + 1, sign: -1 },
    { horizontal: false, line: i, sign: 1 },
    { horizontal: false, line: i + 1, sign: -1 },
  ];
  for (const edge of edges) {
    if (rng() > 0.55) continue;
    const width = edge.horizontal
      ? horizontalRoad(edge.line, (i + 0.5) * BLOCK)
      : verticalRoad(edge.line, (j + 0.5) * BLOCK);
    if (width < 8 || width >= 20) continue;
    const along = edge.horizontal ? (i + 0.28 + rng() * 0.44) * BLOCK : (j + 0.28 + rng() * 0.44) * BLOCK;
    const across = edge.line * BLOCK + edge.sign * (width / 2 - 1.7);
    const x = edge.horizontal ? along : across;
    const z = edge.horizontal ? across : along;
    if (landField(x, z) <= 0) continue;
    if (buildings.some((b) => Math.abs(b.x - x) < b.w / 2 + 2 && Math.abs(b.z - z) < b.d / 2 + 2)) continue;
    const yaw = edge.horizontal ? (rng() < 0.5 ? Math.PI / 2 : -Math.PI / 2) : rng() < 0.5 ? 0 : Math.PI;
    cars.push({
      x,
      z,
      yaw,
      kind: pick(rng, ['sedan', 'sedan', 'sport', 'van']),
      color: pick(rng, [0xf4f1ea, 0xe07a5f, 0x355c6e, 0xf0c36a, 0x22262b, 0xc4493a, 0xd8d2c8]),
    });
  }
}

export function generateLot(i, j) {
  const rng = mulberry32(hash2(i + 4000, j + 4000));
  const cx = (i + 0.5) * BLOCK;
  const cz = (j + 0.5) * BLOCK;
  const field = landField(cx, cz);
  const lot = emptyLot(i, j);
  const landmark = LANDMARKS.find((lm) => Math.floor(lm.x / BLOCK) === i && Math.floor(lm.z / BLOCK) === j);

  if (field <= 6 && !landmark) return lot;
  if (isPierDeck(cx, cz) && !landmark) return lot;

  const district = field > 0 ? districtAt(cx, cz, field) : 'beach';
  if (landmark) {
    lot.buildings.push(
      makeBuilding(
        {
          ...landmark,
          id: landmark.id,
          mesh: landmark.mesh,
          floors: landmark.floors,
          district,
        },
        rng,
      ),
    );
  }

  const suburbish = district === 'suburb' || district === 'beach' || district === 'keys';
  if (!landmark && suburbish && (i % 2 !== 0 || j % 2 !== 0)) {
    pushTree(lot.scatter, rng, i * BLOCK + 6, j * BLOCK + 6, (i + 1) * BLOCK - 6, (j + 1) * BLOCK - 6, 'palm', district === 'suburb' ? 1 : 2, []);
    if (district === 'suburb') pushTree(lot.scatter, rng, i * BLOCK + 6, j * BLOCK + 6, (i + 1) * BLOCK - 6, (j + 1) * BLOCK - 6, 'oak', 2, []);
    return lot;
  }

  if (!landmark && district === 'marsh' && rng() > 0.18) {
    pushTree(lot.scatter, rng, i * BLOCK + 8, j * BLOCK + 8, (i + 1) * BLOCK - 8, (j + 1) * BLOCK - 8, 'oak', 3, []);
    return lot;
  }

  if (!landmark && rng() < (district === 'downtown' ? 0.08 : 0.14)) {
    pushTree(lot.scatter, rng, i * BLOCK + 8, j * BLOCK + 8, (i + 1) * BLOCK - 8, (j + 1) * BLOCK - 8, district === 'suburb' ? 'oak' : 'palm', 3, []);
    addCars(lot.cars, i, j, rng, []);
    return lot;
  }

  if (!landmark) {
    if (suburbish) {
      const x = (i + 1) * BLOCK + range(rng, -18, 18);
      const z = (j + 1) * BLOCK + range(rng, -18, 18);
      const w = range(rng, 8, 13);
      const d = range(rng, 7, 11);
      if (!keptOut(x, z, w, d) && landField(x, z) > 10) {
        lot.buildings.push(
          makeBuilding(
            {
              id: `${i},${j},0`,
              x,
              z,
              w,
              d,
              floors: district === 'beach' || district === 'keys' ? 1 + Math.floor(rng() * 3) : 1 + (rng() < 0.3 ? 1 : 0),
              district,
              mesh: 'box',
            },
            rng,
          ),
        );
      }
    } else {
      const south = horizontalRoad(j, cx);
      const north = horizontalRoad(j + 1, cx);
      const west = verticalRoad(i, cz);
      const east = verticalRoad(i + 1, cz);
      const x0 = i * BLOCK + Math.max(west, 4) / 2 + 2.5;
      const x1 = (i + 1) * BLOCK - Math.max(east, 4) / 2 - 2.5;
      const z0 = j * BLOCK + Math.max(south, 4) / 2 + 2.5;
      const z1 = (j + 1) * BLOCK - Math.max(north, 4) / 2 - 2.5;
      const innerW = x1 - x0;
      const innerD = z1 - z0;
      if (innerW > 12 && innerD > 12 && !keptOut(cx, cz, innerW, innerD)) {
        const columns = district === 'port' ? 1 : innerW > 38 ? 2 + (rng() < 0.45 ? 1 : 0) : 1;
        const gap = 2.2;
        const cell = (innerW - gap * (columns - 1)) / columns;
        const town = Math.hypot(cx + 180, cz - 650);
        const sky = Math.max(0, 1 - town / 1500);
        for (let c = 0; c < columns; c++) {
          const bw = cell * range(rng, 0.78, 0.96);
          const bd = innerD * range(rng, district === 'port' ? 0.55 : 0.45, district === 'port' ? 0.8 : 0.82);
          const x = x0 + c * (cell + gap) + cell / 2;
          const z = (z0 + z1) / 2 + range(rng, -1, 1) * Math.max(0, (innerD - bd) * 0.2);
          if (keptOut(x, z, bw, bd)) continue;
          let floors = 2 + Math.floor(rng() * 4);
          if (district === 'downtown') floors = 7 + Math.floor(rng() * (10 + sky * 26));
          else if (district === 'city') floors = 3 + Math.floor(rng() * 7);
          else if (district === 'port') floors = 1;
          lot.buildings.push(
            makeBuilding(
              {
                id: `${i},${j},${c}`,
                x,
                z,
                w: bw,
                d: bd,
                floors,
                h: district === 'port' ? range(rng, 6, 11) : undefined,
                district,
                mesh: 'box',
              },
              rng,
            ),
          );
        }
      }
    }
  }

  const treeKind = district === 'suburb' || district === 'marsh' ? 'oak' : 'palm';
  pushTree(lot.scatter, rng, i * BLOCK + 4, j * BLOCK + 4, (i + 1) * BLOCK - 4, (j + 1) * BLOCK - 4, treeKind, district === 'downtown' ? 1 : 3, lot.buildings);
  if (district === 'port') {
    pushTree(lot.scatter, rng, i * BLOCK + 6, j * BLOCK + 6, (i + 1) * BLOCK - 6, (j + 1) * BLOCK - 6, 'container', 2, lot.buildings);
  }
  if ((district === 'beach' || district === 'keys') && rng() < 0.8) {
    pushTree(lot.scatter, rng, i * BLOCK + 6, j * BLOCK + 6, (i + 1) * BLOCK - 6, (j + 1) * BLOCK - 6, 'umbrella', 2, lot.buildings);
  }
  addCars(lot.cars, i, j, rng, lot.buildings);
  lot.buildings = lot.buildings.filter((b) => b.mesh !== 'box' || landField(b.door.x, b.door.z) > 0);
  return lot;
}

export function lotIndex(x, z) {
  return { i: Math.floor(x / BLOCK), j: Math.floor(z / BLOCK) };
}

export function buildingAabb(b) {
  return { minX: b.x - b.w / 2, maxX: b.x + b.w / 2, minZ: b.z - b.d / 2, maxZ: b.z + b.d / 2 };
}

export function openNear(x, z) {
  if (landField(x, z) > 8 && roadWidthAt(x, z) === 0 && !pointInBuilding(x, z)) return { x, z };
  for (let r = 2; r <= 36; r += 2) {
    for (let a = 0; a < 10; a++) {
      const px = x + Math.cos((a / 10) * Math.PI * 2) * r;
      const pz = z + Math.sin((a / 10) * Math.PI * 2) * r;
      if (landField(px, pz) > 8 && roadWidthAt(px, pz) === 0 && !pointInBuilding(px, pz)) return { x: px, z: pz };
    }
  }
  return null;
}

export function findSpawn() {
  for (const [sx, sz] of [
    [-180, 720],
    [-360, 480],
    [120, 900],
  ]) {
    const spot = openNear(sx, sz);
    if (spot && roadWidthAt(spot.x + 6, spot.z) + roadWidthAt(spot.x, spot.z + 6) > 0) return spot;
  }
  return openNear(-180, 720) || { x: -180, z: 720 };
}

function pointInBuilding(x, z) {
  const i = Math.floor(x / BLOCK);
  const j = Math.floor(z / BLOCK);
  for (let dj = -1; dj <= 1; dj++) {
    for (let di = -1; di <= 1; di++) {
      const lot = generateLot(i + di, j + dj);
      for (const building of lot.buildings) {
        const box = buildingAabb(building);
        if (x > box.minX - 0.6 && x < box.maxX + 0.6 && z > box.minZ - 0.6 && z < box.maxZ + 0.6) return true;
      }
    }
  }
  return false;
}
