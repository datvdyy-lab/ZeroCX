/** Verano Bay geography. Distances are meters. Positive landField is inland. */

export const BLOCK = 80;
export const CHUNK = 256;
export const ROAD_W = 14;
export const HW_W = 26;

export const BOUNDS = {
  minX: -11000,
  maxX: 10000,
  minZ: -13000,
  maxZ: 11000,
};

/** Vertical highway grid indices (x = i * BLOCK). -50 is the keys causeway. */
export const V_HIGHWAYS = new Set([-50, -10, 18]);
/** Horizontal highway grid indices (z = j * BLOCK). */
export const H_HIGHWAYS = new Set([-40, 8, 45]);

const MAIN = { cx: -200, cz: 400, hx: 3600, hz: 6800, rad: 1500 };
const BAY = { cx: 5200, cz: -500, r: 2300 };
const KEYS = { cx: -4000, cz: -10200, hx: 700, hz: 1500, rad: 450 };
const NECK = { cx: -4000, cz: -7600, hx: 280, hz: 1700, rad: 180 };

function sdRoundRect(x, z, box) {
  const dx = Math.abs(x - box.cx) - box.hx;
  const dz = Math.abs(z - box.cz) - box.hz;
  const ox = Math.max(dx, 0);
  const oz = Math.max(dz, 0);
  return Math.min(Math.max(dx, dz), 0) + Math.hypot(ox, oz) - box.rad;
}

function sdCircle(x, z, c) {
  return Math.hypot(x - c.cx, z - c.cz) - c.r;
}

export function landField(x, z) {
  let d = -sdRoundRect(x, z, MAIN);
  const bay = -sdCircle(x, z, BAY);
  if (x > 1600) d = Math.min(d, -bay);
  d = Math.max(d, -sdRoundRect(x, z, KEYS), -sdRoundRect(x, z, NECK));
  for (const pier of PIERS) {
    d = Math.max(d, pierField(x, z, pier));
  }
  return d;
}

export function isLand(x, z) {
  return landField(x, z) > 0;
}

export const PIERS = [
  { x0: 3100, z: 2100, len: 220, half: 7 },
];

function pierField(x, z, pier) {
  const dx = x - pier.x0;
  const dz = Math.abs(z - pier.z);
  if (dx < -8 || dx > pier.len || dz > pier.half) return -100;
  const inset = Math.min(dx + 8, pier.len - dx, pier.half - dz);
  return inset;
}

export function isPierDeck(x, z) {
  for (const pier of PIERS) {
    if (x > pier.x0 + 10 && x < pier.x0 + pier.len + 1 && Math.abs(z - pier.z) <= pier.half + 1) {
      return true;
    }
  }
  return false;
}

export function runwayAt(x, z) {
  const rw = RUNWAY;
  return Math.abs(x - rw.cx) <= rw.hx && Math.abs(z - rw.cz) <= rw.hz;
}

export const RUNWAY = { cx: 2500, cz: -3400, hx: 900, hz: 46 };

const CLEAR = [
  { x: -200, z: 980, hx: 50, hz: 50 },
  { x: 980, z: -820, hx: 70, hz: 58 },
  { x: -1500, z: 360, hx: 40, hz: 32 },
  { x: 2500, z: -3000, hx: 56, hz: 28 },
  { x: 2500, z: -3400, hx: 920, hz: 70 },
];

function inClear(x, z) {
  for (const c of CLEAR) {
    if (Math.abs(x - c.x) <= c.hx && Math.abs(z - c.z) <= c.hz) return true;
  }
  return false;
}

export function districtAt(x, z, field = landField(x, z)) {
  if (field <= 0) return 'ocean';
  if (Math.hypot(x + 200, z - 980) < 70) return 'plaza';
  if (Math.hypot(x - 980, z + 820) < 80) return 'plaza';
  const town = Math.hypot(x + 180, z - 650);
  if (town < 1050) return 'downtown';
  if (x < -2200 && z < -1800 && z > -5600 && field > 30) return 'port';
  if (z < -8200) return 'keys';
  if (z > 6200) return 'marsh';
  if (field < 155 && z < 5200 && z > -7800) return 'beach';
  if (town < 2700) return 'city';
  return 'suburb';
}

function segmentDistrict(x, z) {
  return districtAt(x, z);
}

export function verticalRoad(i, z) {
  const x = i * BLOCK;
  const j = Math.floor(z / BLOCK);
  const zmid = (j + 0.5) * BLOCK;
  const highway = V_HIGHWAYS.has(i);
  if (!highway && inClear(x, zmid)) return 0;
  const land = landField(x, zmid);
  if (land <= 2 && !(highway && land > -30 && bridgeSpan(x, zmid, true))) return 0;
  if (highway && land > -30) return HW_W;
  const d = segmentDistrict(x, zmid);
  if (d === 'ocean') return 0;
  if (d === 'downtown' || d === 'city' || d === 'port' || d === 'plaza') return ROAD_W;
  if ((d === 'suburb' || d === 'beach' || d === 'keys') && i % 2 === 0) return ROAD_W;
  if (d === 'marsh') return 0;
  return 0;
}

export function horizontalRoad(j, x) {
  const z = j * BLOCK;
  const i = Math.floor(x / BLOCK);
  const xmid = (i + 0.5) * BLOCK;
  const highway = H_HIGHWAYS.has(j);
  if (!highway && inClear(xmid, z)) return 0;
  const land = landField(xmid, z);
  if (land <= 2 && !(highway && land > -30 && bridgeSpan(xmid, z, false))) return 0;
  if (highway && land > -30) return HW_W;
  const d = segmentDistrict(xmid, z);
  if (d === 'ocean') return 0;
  if (d === 'downtown' || d === 'city' || d === 'port' || d === 'plaza') return ROAD_W;
  if ((d === 'suburb' || d === 'beach' || d === 'keys') && j % 2 === 0) return ROAD_W;
  if (d === 'marsh') return 0;
  return 0;
}

function bridgeSpan(x, z, vertical) {
  const step = 80;
  let neg = false;
  let pos = false;
  for (let k = 1; k <= 6; k++) {
    const a = vertical ? landField(x, z - k * step) : landField(x - k * step, z);
    const b = vertical ? landField(x, z + k * step) : landField(x + k * step, z);
    if (a > 8) neg = true;
    if (b > 8) pos = true;
  }
  return neg && pos;
}

export function roadWidthAt(x, z) {
  const i = Math.round(x / BLOCK);
  const j = Math.round(z / BLOCK);
  const dx = Math.abs(x - i * BLOCK);
  const dz = Math.abs(z - j * BLOCK);
  let w = 0;
  const vw = verticalRoad(i, z);
  if (vw && dx <= vw * 0.5) w = Math.max(w, vw);
  const hw = horizontalRoad(j, x);
  if (hw && dz <= hw * 0.5) w = Math.max(w, hw);
  return w;
}

export function surfaceAt(x, z) {
  const field = landField(x, z);
  if (field <= 0) return 'water';
  if (runwayAt(x, z)) return 'runway';
  for (const pier of PIERS) {
    if (pierField(x, z, pier) > 0 && field < 30 && x > pier.x0 + 6) return 'boardwalk';
  }
  const rw = roadWidthAt(x, z);
  if (rw > 0) return rw >= 20 ? 'highway' : 'road';
  if (nearRoad(x, z, 3.2)) return 'sidewalk';
  if (field < 58) return 'sand';
  const d = districtAt(x, z);
  if (d === 'marsh') return 'marsh';
  if (d === 'port') return 'concrete';
  if (d === 'downtown' || d === 'plaza' || d === 'city') return 'concrete';
  if (d === 'beach' || d === 'keys') return 'sand';
  return 'grass';
}

function nearRoad(x, z, extra) {
  const i = Math.round(x / BLOCK);
  const j = Math.round(z / BLOCK);
  const vw = verticalRoad(i, z);
  if (vw && Math.abs(x - i * BLOCK) <= vw * 0.5 + extra) return true;
  const hw = horizontalRoad(j, x);
  if (hw && Math.abs(z - j * BLOCK) <= hw * 0.5 + extra) return true;
  return false;
}

const COLORS = {
  water: [38, 122, 148],
  sand: [214, 190, 140],
  road: [58, 60, 64],
  highway: [48, 50, 54],
  sidewalk: [168, 160, 148],
  concrete: [150, 148, 144],
  grass: [96, 140, 78],
  marsh: [74, 112, 78],
  boardwalk: [176, 132, 86],
  runway: [68, 70, 74],
};

export function terrainColor(x, z) {
  const field = landField(x, z);
  if (field <= 0) {
    const wave = Math.sin(x * 0.04) * Math.cos(z * 0.035);
    return [38 + wave * 8, 122 + wave * 10, 148 + wave * 6];
  }
  if (runwayAt(x, z)) return [68, 70, 74];
  if (isPierDeck(x, z) && field < 80) return [176, 132, 86];
  if (field < 58) return [214, 190, 140];
  const district = districtAt(x, z, field);
  if (district === 'marsh') return [74, 112, 78];
  if (district === 'port' || district === 'downtown' || district === 'plaza' || district === 'city') {
    return [150, 148, 144];
  }
  if (district === 'beach' || district === 'keys') return [214, 190, 140];
  return [96, 140, 78];
}

export function sampleColor(x, z) {
  const surface = surfaceAt(x, z);
  const base = COLORS[surface] || COLORS.grass;
  if (surface === 'water') {
    const wave = Math.sin(x * 0.04) * Math.cos(z * 0.035);
    return [base[0] + wave * 8, base[1] + wave * 10, base[2] + wave * 6];
  }
  if (surface === 'grass' || surface === 'marsh') {
    const n = Math.sin(x * 0.08) * Math.cos(z * 0.07);
    return [base[0] + n * 10, base[1] + n * 12, base[2] + n * 6];
  }
  if (surface === 'runway') {
    const along = Math.abs(((x - RUNWAY.cx) % 70) + 70) % 70;
    if (along < 10 && Math.abs(z - RUNWAY.cz) < 3) return [230, 230, 220];
  }
  return base.slice();
}

export function districtName(id) {
  switch (id) {
    case 'downtown':
      return 'Verano Downtown';
    case 'city':
      return 'Midtown';
    case 'beach':
      return 'Coral Mile';
    case 'suburb':
      return 'Westdale';
    case 'port':
      return 'Port Lumen';
    case 'marsh':
      return 'Northmarsh';
    case 'keys':
      return 'Key Alina';
    case 'plaza':
      return 'Civic Plaza';
    default:
      return 'Open water';
  }
}

export function measureLand(step = 100) {
  let cells = 0;
  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  for (let x = BOUNDS.minX; x <= BOUNDS.maxX; x += step) {
    for (let z = BOUNDS.minZ; z <= BOUNDS.maxZ; z += step) {
      if (landField(x, z) > 0) {
        cells++;
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (z < minZ) minZ = z;
        if (z > maxZ) maxZ = z;
      }
    }
  }
  return {
    km2: (cells * step * step) / 1e6,
    minX,
    maxX,
    minZ,
    maxZ,
    spanX: (maxX - minX) / 1000,
    spanZ: (maxZ - minZ) / 1000,
  };
}

export function ascii(cols = 72, rows = 36) {
  const lines = [];
  for (let r = 0; r < rows; r++) {
    const z = BOUNDS.maxZ - ((r + 0.5) / rows) * (BOUNDS.maxZ - BOUNDS.minZ);
    let line = '';
    for (let c = 0; c < cols; c++) {
      const x = BOUNDS.minX + ((c + 0.5) / cols) * (BOUNDS.maxX - BOUNDS.minX);
      const field = landField(x, z);
      if (field <= 0) {
        line += '~';
        continue;
      }
      const d = districtAt(x, z);
      const road = roadWidthAt(x, z) > 0;
      if (road) line += roadWidthAt(x, z) >= 20 ? '=' : '+';
      else if (d === 'downtown' || d === 'plaza') line += '#';
      else if (d === 'city') line += 'C';
      else if (d === 'beach') line += ':';
      else if (d === 'port') line += 'P';
      else if (d === 'keys') line += 'K';
      else if (d === 'marsh') line += 'm';
      else line += '.';
    }
    lines.push(line);
  }
  return lines.join('\n');
}
