/** Walkable interior layouts. Coordinates are meters, walls use min-corner boxes. */

export const PROP = {
  sofa: { w: 2.0, d: 0.82, h: 0.72, collide: false },
  chair: { w: 0.48, d: 0.48, h: 0.82, collide: false },
  table: { w: 1.2, d: 0.72, h: 0.7, collide: false },
  bed: { w: 2.0, d: 1.45, h: 0.52, collide: false },
  counter: { w: 2.0, d: 0.62, h: 1.02, collide: true },
  shelf: { w: 1.6, d: 0.4, h: 1.65, collide: true },
  plant: { w: 0.36, d: 0.36, h: 1.15, collide: false },
  fridge: { w: 0.72, d: 0.68, h: 1.75, collide: true },
  tv: { w: 1.15, d: 0.1, h: 0.68, collide: false, y: 0.85 },
  rug: { w: 2.8, d: 1.8, h: 0.02, collide: false, y: 0.02 },
  lamp: { w: 0.22, d: 0.22, h: 1.45, collide: false },
  booth: { w: 1.45, d: 0.62, h: 1.02, collide: false },
  desk: { w: 1.35, d: 0.65, h: 0.74, collide: false },
  toilet: { w: 0.42, d: 0.62, h: 0.72, collide: false },
  sink: { w: 0.52, d: 0.4, h: 0.78, collide: false },
  crate: { w: 0.72, d: 0.72, h: 0.72, collide: false },
  planter: { w: 0.85, d: 0.85, h: 0.42, collide: false },
  lounger: { w: 0.68, d: 1.55, h: 0.38, collide: false },
  reception: { w: 3.2, d: 0.75, h: 1.08, collide: true },
  plinth: { w: 0.65, d: 0.65, h: 0.95, collide: true },
  column: { w: 0.42, d: 0.42, h: 4.2, collide: true },
  seat: { w: 0.46, d: 0.46, h: 0.4, collide: false },
  art: { w: 1.05, d: 0.05, h: 0.75, collide: false, y: 1.55 },
  person: { w: 0.42, d: 0.42, h: 1.68, collide: false },
  bar: { w: 3.6, d: 0.7, h: 1.08, collide: true },
  cabinet: { w: 1.1, d: 0.42, h: 0.82, collide: false },
  nightstand: { w: 0.42, d: 0.38, h: 0.48, collide: false },
  screen: { w: 2.4, d: 0.08, h: 1.3, collide: false, y: 2.3 },
  elevator: { w: 1.7, d: 0.28, h: 2.45, collide: false },
  pad: { w: 2, d: 2, h: 0.04, collide: false, y: 0.03 },
  bench: { w: 2.4, d: 0.55, h: 0.48, collide: true },
};

const T = 0.18;

function segments(start, end, gaps) {
  const cuts = (gaps || [])
    .map(([a, b]) => [Math.max(a, start), Math.min(b, end)])
    .filter(([a, b]) => b - a > 0.04)
    .sort((p, q) => p[0] - q[0]);
  const out = [];
  let cursor = start;
  for (const [a, b] of cuts) {
    if (a > cursor + 0.05) out.push([cursor, a]);
    cursor = Math.max(cursor, b);
  }
  if (end > cursor + 0.05) out.push([cursor, end]);
  return out;
}

function wallX(z, x0, x1, gaps, h) {
  return segments(x0, x1, gaps).map(([a, b]) => ({ x: a, z, w: b - a, d: T, h }));
}

function wallZ(x, z0, z1, gaps, h) {
  return segments(z0, z1, gaps).map(([a, b]) => ({ x, z: a, w: T, d: b - a, h }));
}

function shell(w, d, gaps, h) {
  return [
    ...wallX(0, 0, w, gaps.s, h),
    ...wallX(d - T, 0, w, gaps.n, h),
    ...wallZ(0, 0, d, gaps.w, h),
    ...wallZ(w - T, 0, d, gaps.e, h),
  ];
}

function sizeOf(prop) {
  const base = PROP[prop.kind];
  if (!base) throw new Error(`Unknown prop ${prop.kind}`);
  let w = prop.w || base.w;
  let d = prop.d || base.d;
  const rot = ((prop.rot || 0) % 180 + 180) % 180;
  if (rot === 90) [w, d] = [d, w];
  return {
    w,
    d,
    h: prop.h || base.h,
    y: prop.y ?? base.y ?? (prop.h || base.h) / 2,
    collide: base.collide,
  };
}

export function canWalk(layout, x, z, radius = 0.3) {
  if (x < radius || z < radius || x > layout.w - radius || z > layout.d - radius) return false;
  for (const c of layout.colliders) {
    if (x + radius > c.x && x - radius < c.x + c.w && z + radius > c.z && z - radius < c.z + c.d) {
      return false;
    }
  }
  return true;
}

function finalize(layout, opts) {
  const colliders = layout.walls.map((wall) => ({
    x: wall.x,
    z: wall.z,
    w: wall.w,
    d: wall.d,
    h: wall.h || layout.h,
  }));
  for (const prop of layout.props) {
    const size = sizeOf(prop);
    prop._w = size.w;
    prop._d = size.d;
    prop._h = size.h;
    prop._y = size.y;
    if (size.collide) {
      colliders.push({
        x: prop.x - size.w / 2,
        z: prop.z - size.d / 2,
        w: size.w,
        d: size.d,
        h: size.h,
      });
    }
  }
  layout.colliders = colliders;
  if (opts.withElevator && layout.elevatorPoint) {
    layout.elevator = {
      x: layout.elevatorPoint.x,
      z: layout.elevatorPoint.z,
      floors: opts.floors || [],
    };
    layout.props.push({
      kind: 'elevator',
      x: layout.elevatorPoint.propX ?? layout.elevatorPoint.x,
      z: layout.elevatorPoint.propZ ?? layout.elevatorPoint.z,
      rot: layout.elevatorPoint.rot || 0,
      color: '#c5ccd1',
    });
  }
  return layout;
}

function base(w, d, h, extra = {}) {
  return {
    w,
    d,
    h,
    ceiling: h,
    open: false,
    floor: '#d7cbb8',
    wall: '#f4efe8',
    skyline: false,
    walls: [],
    props: [],
    markers: [],
    views: [],
    spawn: { x: 2, z: 2 },
    exit: { x: 2, z: 1 },
    elevatorPoint: null,
    ...extra,
  };
}

function house() {
  const L = base(11, 8.2, 2.85, { floor: '#cbb89a', wall: '#f7f1e6' });
  const H = L.h;
  L.walls = [
    ...shell(11, 8.2, { s: [[2.1, 3.7]], n: [[4.2, 6.4]], w: [], e: [] }, H),
    ...wallZ(6.55, T, 8.2 - T, [[1.15, 3.15], [5.35, 7.25]], H),
    ...wallX(4.85, T, 6.55, [[0.9, 3.1]], H),
    ...wallX(4.85, 6.55, 11 - T, [[8.2, 10.3]], H),
  ];
  L.spawn = { x: 3.4, z: 2.3 };
  L.exit = { x: 2.9, z: 0.85 };
  L.markers = [
    { name: 'Living room', x: 3.3, z: 2.6 },
    { name: 'Kitchen', x: 8.8, z: 2.4 },
    { name: 'Bedroom', x: 3.4, z: 6.6 },
    { name: 'Bathroom', x: 9.2, z: 6.7 },
  ];
  L.props = [
    { kind: 'rug', x: 3.5, z: 3.1, w: 2.6, d: 1.6, color: '#b85c48' },
    { kind: 'sofa', x: 3.6, z: 3.85, color: '#355c6e' },
    { kind: 'tv', x: 5.7, z: 1.15, rot: 0, color: '#1b1e22' },
    { kind: 'plant', x: 1.0, z: 4.2, color: '#2f7d4a' },
    { kind: 'counter', x: 9.6, z: 0.85, color: '#e7e0d4' },
    { kind: 'fridge', x: 10.15, z: 2.35, color: '#eceff1' },
    { kind: 'table', x: 8.6, z: 2.55, w: 1.0, d: 0.7, color: '#8d5a3a' },
    { kind: 'bed', x: 3.6, z: 7.15, color: '#f2f4f6' },
    { kind: 'nightstand', x: 1.15, z: 6.9, color: '#c4a574' },
    { kind: 'toilet', x: 9.0, z: 7.55, color: '#f4f7f8' },
    { kind: 'sink', x: 10.35, z: 7.55, color: '#f4f7f8' },
    { kind: 'lamp', x: 5.3, z: 6.5, color: '#e6d2a2' },
  ];
  L.views = [{ dir: 'n', x: 5.2, z: 8.2 - T, len: 1.8 }];
  return L;
}

function apartment() {
  const L = base(13.5, 10, 3, { floor: '#cfc3b0', wall: '#f6f2eb' });
  const H = L.h;
  L.walls = [
    ...shell(13.5, 10, { s: [[4.3, 6.1]], n: [[2.4, 4.6]], w: [], e: [] }, H),
    ...wallZ(8.4, T, 10 - T, [[1.15, 3.25], [6.3, 8.35]], H),
    ...wallX(5.9, T, 8.4, [[1.05, 3.15]], H),
    ...wallX(5.15, 8.4, 13.5 - T, [[10.0, 12.15]], H),
  ];
  L.spawn = { x: 5.2, z: 2.4 };
  L.exit = { x: 5.2, z: 0.9 };
  L.elevatorPoint = { x: 1.35, z: 3.4, propX: 0.55, propZ: 3.4, rot: 90 };
  L.markers = [
    { name: 'Living room', x: 4.6, z: 3.2 },
    { name: 'Kitchen', x: 11, z: 2.6 },
    { name: 'Bedroom', x: 4.2, z: 8 },
    { name: 'Bathroom', x: 11.2, z: 7.6 },
  ];
  L.props = [
    { kind: 'rug', x: 4.4, z: 3.4, w: 3, d: 1.8, color: '#9c4d3a' },
    { kind: 'sofa', x: 4.2, z: 4.35, color: '#8e3d4a' },
    { kind: 'table', x: 4.3, z: 2.7, w: 1.05, d: 0.6, color: '#d8d2c8' },
    { kind: 'tv', x: 7.4, z: 1.15, color: '#15171a' },
    { kind: 'plant', x: 7.6, z: 4.6, color: '#2f7d4a' },
    { kind: 'counter', x: 11.4, z: 0.9, color: '#ece7dc' },
    { kind: 'fridge', x: 12.55, z: 2.2, color: '#f2f4f5' },
    { kind: 'cabinet', x: 10.2, z: 0.85, color: '#d9d3c6' },
    { kind: 'bed', x: 4.3, z: 8.35, color: '#f7f5f2' },
    { kind: 'nightstand', x: 1.3, z: 8.2, color: '#c2a46e' },
    { kind: 'lamp', x: 6.8, z: 8.6, color: '#f0d7a2' },
    { kind: 'toilet', x: 10.0, z: 8.9, color: '#f7fbfc' },
    { kind: 'sink', x: 12.4, z: 9.15, color: '#f7fbfc' },
    { kind: 'person', x: 6.2, z: 4.5, color: '#d4764e' },
  ];
  L.views = [{ dir: 'n', x: 3.5, z: 10 - T, len: 2.2 }, { dir: 'e', x: 13.5 - T, z: 3, len: 1.6 }];
  return L;
}

function shop() {
  const L = base(15, 11, 3.3, { floor: '#b9b4ae', wall: '#f3f1ec' });
  const H = L.h;
  L.walls = [
    ...shell(15, 11, { s: [[5.6, 7.6]], n: [], w: [], e: [] }, H),
    ...wallZ(11.6, T, 11 - T, [[3.6, 6.6]], H),
  ];
  L.spawn = { x: 6.6, z: 1.6 };
  L.exit = { x: 6.6, z: 0.85 };
  L.markers = [
    { name: 'Shop floor', x: 6, z: 5 },
    { name: 'Counter', x: 13.3, z: 3.3 },
    { name: 'Stock', x: 13.4, z: 8.2 },
  ];
  const shelves = [];
  for (const z of [3.3, 5.6, 7.9]) {
    shelves.push({ kind: 'shelf', x: 3.2, z, w: 3.4, color: '#c9843d' });
    shelves.push({ kind: 'shelf', x: 8.2, z, w: 3.4, color: '#d8a15a' });
  }
  L.props = [
    ...shelves,
    { kind: 'counter', x: 13.3, z: 5.2, rot: 90, w: 2.4, color: '#eceae4' },
    { kind: 'crate', x: 13.2, z: 9.2, color: '#b5814a' },
    { kind: 'crate', x: 14.15, z: 8.5, color: '#8d6240' },
    { kind: 'person', x: 13.3, z: 6.6, color: '#3d6ea8' },
    { kind: 'plant', x: 1.0, z: 1.2, color: '#2f7d4a' },
  ];
  return L;
}

function kiosk() {
  const L = base(6.4, 5.2, 2.7, { floor: '#d8c7a4', wall: '#fff6ea' });
  L.walls = shell(6.4, 5.2, { s: [[2.2, 4.1]], n: [], w: [], e: [] }, L.h);
  L.spawn = { x: 3.2, z: 1.7 };
  L.exit = { x: 3.15, z: 0.8 };
  L.markers = [{ name: 'Kiosk', x: 3.2, z: 2.4 }];
  L.props = [
    { kind: 'counter', x: 3.2, z: 3.9, color: '#f0e2c8' },
    { kind: 'shelf', x: 1.15, z: 2.6, rot: 90, w: 1.8, color: '#e09a3e' },
    { kind: 'fridge', x: 5.5, z: 4.3, color: '#dfe8ea' },
    { kind: 'person', x: 4.5, z: 3.2, color: '#e07a5f' },
  ];
  return L;
}

function diner() {
  const L = base(14, 9.5, 3, { floor: '#c9845a', wall: '#f8efdf' });
  const H = L.h;
  L.walls = [
    ...shell(14, 9.5, { s: [[5.4, 7.2]], n: [], w: [], e: [] }, H),
    ...wallZ(10.4, T, 9.5 - T, [[1.2, 3.5]], H),
  ];
  L.spawn = { x: 6.3, z: 2.2 };
  L.exit = { x: 6.3, z: 0.85 };
  L.markers = [
    { name: 'Dining room', x: 5, z: 4.5 },
    { name: 'Kitchen', x: 12.4, z: 4.4 },
  ];
  L.props = [
    { kind: 'booth', x: 1.4, z: 2.6, rot: 90, color: '#8c2f39' },
    { kind: 'booth', x: 1.4, z: 5.2, rot: 90, color: '#8c2f39' },
    { kind: 'booth', x: 1.4, z: 7.6, rot: 90, color: '#6e3144' },
    { kind: 'table', x: 2.7, z: 2.6, w: 0.7, d: 0.7, color: '#f2e2c4' },
    { kind: 'table', x: 2.7, z: 5.2, w: 0.7, d: 0.7, color: '#f2e2c4' },
    { kind: 'table', x: 2.7, z: 7.6, w: 0.7, d: 0.7, color: '#f2e2c4' },
    { kind: 'booth', x: 8.6, z: 3.4, color: '#8c2f39' },
    { kind: 'booth', x: 8.6, z: 6.8, color: '#8c2f39' },
    { kind: 'counter', x: 12.3, z: 6.4, rot: 90, w: 2.6, color: '#eee6da' },
    { kind: 'fridge', x: 13.2, z: 8.6, color: '#f5f7f8' },
    { kind: 'person', x: 5.2, z: 5.4, color: '#2f4d6e' },
    { kind: 'person', x: 12.2, z: 3.6, color: '#d4764e' },
  ];
  return L;
}

function office() {
  const L = base(16, 12, 3.1, { floor: '#c5c8cc', wall: '#f7f8f8' });
  const H = L.h;
  L.walls = [
    ...shell(16, 12, { s: [[6.4, 8.2]], n: [[3, 5.2]], w: [], e: [] }, H),
    ...wallX(8.3, T, 8.2, [[1.05, 3.4]], H),
  ];
  L.spawn = { x: 7.3, z: 2 };
  L.exit = { x: 7.3, z: 0.9 };
  L.elevatorPoint = { x: 14.2, z: 2.2, propX: 14.2, propZ: 0.55, rot: 0 };
  L.markers = [
    { name: 'Open office', x: 8, z: 5 },
    { name: 'Conference room', x: 4, z: 10.2 },
  ];
  const desks = [];
  for (const x of [3.2, 6.4, 10.6, 13.6]) {
    for (const z of [4.2, 6.5]) {
      if (x > 9 && z > 5.8) continue;
      desks.push({ kind: 'desk', x, z, color: '#e6e2da' });
      desks.push({ kind: 'chair', x, z: z + 0.7, color: '#3d4a55' });
    }
  }
  L.props = [
    ...desks,
    { kind: 'table', x: 4.2, z: 10.3, w: 2.2, d: 1.0, color: '#d9d4ca' },
    { kind: 'chair', x: 3.2, z: 10.3, color: '#3d4a55' },
    { kind: 'chair', x: 5.2, z: 10.3, color: '#3d4a55' },
    { kind: 'screen', x: 8, z: 11.5, color: '#9fd4c8' },
    { kind: 'plant', x: 14.6, z: 6.4, color: '#2f7d4a' },
    { kind: 'person', x: 6.4, z: 5.2, color: '#355c6e' },
    { kind: 'person', x: 10.6, z: 3.4, color: '#b85c48' },
  ];
  return L;
}

function bar() {
  const L = base(16, 12, 3.4, { floor: '#2c241f', wall: '#3a2e2a' });
  const H = L.h;
  L.walls = [
    ...shell(16, 12, { s: [[6.2, 8.2]], n: [], w: [], e: [] }, H),
    ...wallX(8.6, 11.2, 16 - T, [[12.3, 13.9]], H),
    ...wallZ(11.2, 8.6, 12 - T, [], H),
  ];
  L.spawn = { x: 7.2, z: 2 };
  L.exit = { x: 7.2, z: 0.9 };
  L.markers = [
    { name: 'Floor', x: 6, z: 5 },
    { name: 'Bar', x: 12.5, z: 4.5 },
    { name: 'Restroom', x: 13.6, z: 10.2 },
  ];
  L.props = [
    { kind: 'bar', x: 11.6, z: 4.6, rot: 90, w: 4.2, color: '#1b1a1a' },
    { kind: 'chair', x: 10.5, z: 2.8, color: '#111' },
    { kind: 'chair', x: 10.5, z: 4.2, color: '#111' },
    { kind: 'chair', x: 10.5, z: 5.6, color: '#111' },
    { kind: 'chair', x: 10.5, z: 7.0, color: '#111' },
    { kind: 'booth', x: 2.2, z: 3.2, color: '#6a2434' },
    { kind: 'booth', x: 2.2, z: 6.4, color: '#6a2434' },
    { kind: 'table', x: 3.6, z: 3.2, w: 0.7, d: 0.7, color: '#3a302c' },
    { kind: 'table', x: 3.6, z: 6.4, w: 0.7, d: 0.7, color: '#3a302c' },
    { kind: 'person', x: 6.5, z: 6.5, color: '#e7d7c1' },
    { kind: 'person', x: 8.2, z: 7.8, color: '#d4764e' },
    { kind: 'person', x: 12.6, z: 4.6, color: '#111' },
    { kind: 'toilet', x: 14.6, z: 10.6, color: '#eee' },
    { kind: 'sink', x: 12.6, z: 11.2, color: '#eee' },
    { kind: 'lamp', x: 6, z: 5, color: '#ffb15a' },
  ];
  return L;
}

function warehouse() {
  const L = base(26, 16, 4.2, { floor: '#8d9296', wall: '#c5c8cb' });
  const H = L.h;
  L.walls = [
    ...shell(26, 16, { s: [[3.2, 5.4]], n: [], w: [], e: [] }, H),
    ...wallZ(18.5, T, 16 - T, [[1.6, 3.3]], H),
  ];
  L.spawn = { x: 4.3, z: 2.2 };
  L.exit = { x: 4.3, z: 0.9 };
  L.markers = [
    { name: 'Floor', x: 8, z: 8 },
    { name: 'Office', x: 22, z: 8 },
  ];
  const shelves = [];
  for (const z of [5.2, 8.6, 12.2]) {
    shelves.push({ kind: 'shelf', x: 6, z, w: 6.5, h: 2.4, color: '#e07a32' });
    shelves.push({ kind: 'shelf', x: 13.2, z, w: 6.2, h: 2.4, color: '#3e6ea5' });
  }
  L.props = [
    ...shelves,
    { kind: 'crate', x: 4.5, z: 13.5, color: '#b5814a' },
    { kind: 'crate', x: 5.4, z: 13.5, color: '#8d6240' },
    { kind: 'desk', x: 22.2, z: 6, color: '#d9d4ca' },
    { kind: 'chair', x: 22.2, z: 7, color: '#333' },
    { kind: 'shelf', x: 23.5, z: 13.2, w: 3, color: '#666' },
    { kind: 'person', x: 10, z: 3.2, color: '#355c6e' },
  ];
  return L;
}

function hotel() {
  const L = base(18, 12, 3.2, { floor: '#d9c7a4', wall: '#f8f1e4' });
  const H = L.h;
  L.walls = [
    ...shell(18, 12, { s: [[3.2, 5.2]], n: [], w: [], e: [] }, H),
    ...wallZ(7.6, T, 12 - T, [[1.5, 3.1]], H),
    ...wallX(4.3, 7.6, 18 - T, [[9.2, 10.8], [13.6, 15.2]], H),
    ...wallZ(12.6, 4.3, 12 - T, [], H),
  ];
  L.spawn = { x: 4, z: 2.2 };
  L.exit = { x: 4.2, z: 0.9 };
  L.elevatorPoint = { x: 6.2, z: 6.5, propX: 6.2, propZ: 7.4, rot: 0 };
  L.markers = [
    { name: 'Lobby', x: 4, z: 4 },
    { name: 'Hall', x: 10, z: 2.4 },
    { name: 'Room 1', x: 10, z: 8 },
    { name: 'Room 2', x: 15.2, z: 8 },
  ];
  L.props = [
    { kind: 'reception', x: 3.6, z: 7.2, rot: 90, w: 2.6, color: '#e7d7b8' },
    { kind: 'sofa', x: 3.4, z: 4.6, color: '#355c6e' },
    { kind: 'plant', x: 6.4, z: 4.4, color: '#2f7d4a' },
    { kind: 'person', x: 2.2, z: 6.4, color: '#d4764e' },
    { kind: 'bed', x: 10, z: 9.2, color: '#f7f4ef' },
    { kind: 'bed', x: 15.2, z: 9.2, color: '#f7f4ef' },
    { kind: 'lamp', x: 8.6, z: 8.6, color: '#f0d7a2' },
    { kind: 'lamp', x: 13.8, z: 8.6, color: '#f0d7a2' },
    { kind: 'tv', x: 10, z: 5.0, color: '#222' },
    { kind: 'tv', x: 15.2, z: 5.0, color: '#222' },
  ];
  return L;
}

function clinic() {
  const L = base(12, 9, 2.9, { floor: '#d5ddd8', wall: '#f4f7f6' });
  const H = L.h;
  L.walls = [
    ...shell(12, 9, { s: [[2.2, 4.0]], n: [], w: [], e: [] }, H),
    ...wallX(4.6, T, 12 - T, [[6.6, 8.2]], H),
  ];
  L.spawn = { x: 3.1, z: 1.8 };
  L.exit = { x: 3.1, z: 0.85 };
  L.markers = [
    { name: 'Waiting room', x: 4, z: 2.6 },
    { name: 'Exam room', x: 6, z: 6.8 },
  ];
  L.props = [
    { kind: 'reception', x: 9.2, z: 2.4, color: '#e7eeea' },
    { kind: 'chair', x: 2.2, z: 3.2, color: '#7aa0a6' },
    { kind: 'chair', x: 3.2, z: 3.2, color: '#7aa0a6' },
    { kind: 'chair', x: 4.3, z: 3.2, color: '#7aa0a6' },
    { kind: 'bed', x: 4.2, z: 7, w: 1.9, d: 0.8, color: '#f4fbfb' },
    { kind: 'cabinet', x: 10.4, z: 7.6, color: '#e7eeea' },
    { kind: 'person', x: 8.2, z: 2.2, color: '#3d6ea8' },
  ];
  return L;
}

function gallery() {
  const L = base(16, 11, 3.6, { floor: '#eceae6', wall: '#fbfbfb' });
  const H = L.h;
  L.walls = [
    ...shell(16, 11, { s: [[6.6, 8.4]], n: [], w: [], e: [] }, H),
    ...wallZ(5.3, 1.6, 9.2, [], H),
    ...wallZ(10.6, T, 8.4, [], H),
  ];
  L.spawn = { x: 7.5, z: 1.7 };
  L.exit = { x: 7.5, z: 0.85 };
  L.markers = [
    { name: 'West gallery', x: 2.6, z: 5 },
    { name: 'Center gallery', x: 8, z: 6 },
    { name: 'East gallery', x: 13.2, z: 5 },
  ];
  L.props = [
    { kind: 'plinth', x: 2.6, z: 3.2, color: '#f4f1ea' },
    { kind: 'plinth', x: 2.6, z: 8, color: '#f4f1ea' },
    { kind: 'plinth', x: 8, z: 8.6, color: '#f4f1ea' },
    { kind: 'plinth', x: 13.4, z: 3.4, color: '#f4f1ea' },
    { kind: 'art', x: 5.3, z: 4, rot: 90, color: '#e07a5f' },
    { kind: 'art', x: 5.3, z: 7, rot: 90, color: '#355c6e' },
    { kind: 'art', x: 10.6, z: 3.2, rot: 90, color: '#d4a017' },
    { kind: 'art', x: 15.4, z: 6, rot: 90, color: '#2f7d4a' },
    { kind: 'bench', x: 8, z: 4.2, color: '#c2b6a4' },
    { kind: 'person', x: 8, z: 2.6, color: '#222' },
  ];
  return L;
}

function lobby() {
  const L = base(16, 13, 4.8, { floor: '#d5d0c8', wall: '#f6f3ee' });
  const H = L.h;
  L.walls = shell(16, 13, { s: [[6.6, 8.8]], n: [[6.4, 9.2]], w: [], e: [] }, H);
  L.spawn = { x: 7.7, z: 2.2 };
  L.exit = { x: 7.7, z: 0.95 };
  L.elevatorPoint = { x: 2.2, z: 6.5, propX: 0.55, propZ: 6.5, rot: 90 };
  L.markers = [{ name: 'Lobby', x: 8, z: 6 }];
  L.props = [
    { kind: 'reception', x: 8, z: 8.6, color: '#e6dcc8' },
    { kind: 'sofa', x: 12.2, z: 4.2, color: '#355c6e' },
    { kind: 'sofa', x: 12.2, z: 6.4, color: '#8e3d4a' },
    { kind: 'table', x: 13.5, z: 5.3, w: 0.8, d: 0.8, color: '#d8d2c8' },
    { kind: 'column', x: 4.6, z: 4.2 },
    { kind: 'column', x: 11.4, z: 4.2 },
    { kind: 'column', x: 4.6, z: 10 },
    { kind: 'column', x: 11.4, z: 10 },
    { kind: 'plant', x: 5.4, z: 1.6, color: '#2f7d4a' },
    { kind: 'plant', x: 10.2, z: 1.6, color: '#2f7d4a' },
    { kind: 'person', x: 8, z: 7.4, color: '#d4764e' },
    { kind: 'person', x: 13.2, z: 8.6, color: '#3d4a55' },
  ];
  L.views = [{ dir: 'n', x: 7.8, z: 13 - T, len: 2.6 }];
  return L;
}

function rooftop() {
  const L = base(16, 12, 1.15, {
    floor: '#c8c2b8',
    wall: '#ebe6de',
    ceiling: null,
    open: true,
    skyline: true,
  });
  L.walls = shell(16, 12, { s: [], n: [], w: [], e: [] }, 1.15);
  L.spawn = { x: 8, z: 4 };
  L.exit = null;
  L.elevatorPoint = { x: 2.4, z: 3.2, propX: 2.4, propZ: 1.2, rot: 0 };
  L.markers = [{ name: 'Roof', x: 9, z: 7 }];
  L.props = [
    { kind: 'lounger', x: 6, z: 7, color: '#f2efe9' },
    { kind: 'lounger', x: 8, z: 7.4, color: '#e7d7c1' },
    { kind: 'planter', x: 12.5, z: 8.5, color: '#6d8a62' },
    { kind: 'planter', x: 4, z: 8.2, color: '#6d8a62' },
    { kind: 'table', x: 10.5, z: 5.5, color: '#d8d2c8' },
  ];
  return L;
}

function mall() {
  const L = base(40, 20, 5.4, { floor: '#d9d4cc', wall: '#f7f4ef' });
  const H = L.h;
  const bayXs = [0, 8, 16, 24, 32, 40];
  const walls = [...shell(40, 20, { s: [], n: [], w: [[8.6, 11.4]], e: [] }, H)];
  const southGaps = [];
  const northGaps = [];
  for (let i = 0; i < 5; i++) {
    const a = bayXs[i];
    const b = bayXs[i + 1];
    const mid = (a + b) / 2;
    southGaps.push([mid - 1.7, mid + 1.7]);
    northGaps.push([mid - 1.7, mid + 1.7]);
    if (i > 0) {
      walls.push(...wallZ(a, T, 8, [], H));
      walls.push(...wallZ(a, 12, 20 - T, [], H));
    }
    L.markers.push({ name: `South shop ${i + 1}`, x: mid, z: 4 });
    L.markers.push({ name: `North shop ${i + 1}`, x: mid, z: 16 });
    L.props.push({ kind: 'shelf', x: mid, z: 1.3, w: 3.2, color: '#c9843d' });
    L.props.push({ kind: 'counter', x: mid, z: 6.5, color: '#efeae2' });
    L.props.push({ kind: 'shelf', x: mid, z: 18.5, w: 3.2, color: '#3e6ea5' });
    L.props.push({ kind: 'counter', x: mid, z: 13.6, color: '#efeae2' });
  }
  walls.push(...wallX(8, T, 40 - T, southGaps, H));
  walls.push(...wallX(12 - T, T, 40 - T, northGaps, H));
  L.walls = walls;
  L.spawn = { x: 2.2, z: 10 };
  L.exit = { x: 0.9, z: 10 };
  L.markers.push({ name: 'Galleria', x: 20, z: 10 });
  L.props.push(
    { kind: 'bench', x: 12, z: 10, color: '#c2b6a4' },
    { kind: 'bench', x: 28, z: 10, color: '#c2b6a4' },
    { kind: 'plant', x: 8, z: 10, color: '#2f7d4a' },
    { kind: 'plant', x: 24, z: 10, color: '#2f7d4a' },
    { kind: 'person', x: 16, z: 10, color: '#355c6e' },
    { kind: 'person', x: 22, z: 9.2, color: '#d4764e' },
    { kind: 'person', x: 6, z: 4.5, color: '#3d4a55' },
  );
  return L;
}

function stadium() {
  const W = 58;
  const D = 44;
  const L = base(W, D, 6, {
    floor: '#9aa09a',
    wall: '#d5d8dc',
    ceiling: null,
    open: true,
  });
  const bowl = 7.5;
  L.walls = [
    ...shell(W, D, { s: [[26, 32]], n: [], w: [], e: [] }, 6),
    ...wallX(6, 6, 26, [], bowl),
    ...wallX(6, 32, 52, [], bowl),
    ...wallX(30, 6, 52, [], bowl),
    ...wallZ(6, 6, 30, [], bowl),
    ...wallZ(52 - T, 6, 30, [], bowl),
  ];
  L.spawn = { x: 29, z: 3 };
  L.exit = { x: 29, z: 1.1 };
  L.markers = [
    { name: 'Concourse', x: 3.2, z: 22 },
    { name: 'Field', x: 29, z: 18 },
  ];
  L.props.push({ kind: 'pad', x: 29, z: 18, w: 24, d: 14, color: '#3c8f46' });
  for (let x = 8; x <= 50; x += 1.15) {
    for (let row = 0; row < 4; row++) {
      L.props.push({ kind: 'seat', x, z: 7.2 + row * 0.85, color: row % 2 ? '#c4493a' : '#1f4d8f' });
      L.props.push({ kind: 'seat', x, z: 33.2 + row * 0.85, color: row % 2 ? '#c4493a' : '#1f4d8f' });
    }
  }
  L.props.push({ kind: 'person', x: 20, z: 3, color: '#eee' }, { kind: 'person', x: 34, z: 18, color: '#1f4d8f' });
  return L;
}

function airport() {
  const L = base(62, 16, 5.6, { floor: '#d5d3ce', wall: '#f5f6f7' });
  const H = L.h;
  L.walls = shell(62, 16, { s: [[3.4, 6.2]], n: [[8, 14]], w: [], e: [] }, H);
  L.spawn = { x: 4.8, z: 3.2 };
  L.exit = { x: 4.8, z: 0.95 };
  L.markers = [
    { name: 'Departures', x: 8, z: 6 },
    { name: 'Concourse', x: 32, z: 8 },
    { name: 'Cafe', x: 52, z: 8 },
  ];
  const benches = [];
  for (let x = 16; x <= 48; x += 4.2) {
    benches.push({ kind: 'bench', x, z: 3.6, color: '#6d7c86' });
    benches.push({ kind: 'bench', x, z: 12.2, color: '#6d7c86' });
  }
  L.props = [
    ...benches,
    { kind: 'screen', x: 10, z: 15.4, w: 3.5, color: '#9fd0e0' },
    { kind: 'screen', x: 28, z: 15.4, w: 3.5, color: '#f2d48a' },
    { kind: 'counter', x: 56, z: 8, rot: 90, w: 3.2, color: '#efeae2' },
    { kind: 'person', x: 12, z: 8, color: '#355c6e' },
    { kind: 'person', x: 24, z: 7.2, color: '#d4764e' },
    { kind: 'person', x: 40, z: 8.4, color: '#3d4a55' },
    { kind: 'plant', x: 8, z: 13.5, color: '#2f7d4a' },
  ];
  return L;
}

function spireLobby() {
  const L = lobby();
  L.h = 5.6;
  L.ceiling = 5.6;
  L.floor = '#e4e0d8';
  L.wall = '#fbf9f5';
  L.skyline = false;
  for (const wall of L.walls) wall.h = 5.6;
  L.props.push({ kind: 'screen', x: 8, z: 12.4, w: 3, color: '#f0c36a' });
  return L;
}

function spireDeck() {
  const L = base(18, 18, 1.2, {
    floor: '#d9d4cc',
    wall: '#f3efe8',
    ceiling: null,
    open: true,
    skyline: true,
  });
  L.walls = shell(18, 18, { s: [], n: [], w: [], e: [] }, 1.2);
  L.spawn = { x: 9, z: 6 };
  L.exit = null;
  L.elevatorPoint = { x: 3, z: 3.2, propX: 3, propZ: 1.15, rot: 0 };
  L.markers = [{ name: 'Observation deck', x: 9, z: 10 }];
  L.props = [
    { kind: 'planter', x: 6, z: 12, color: '#6d8a62' },
    { kind: 'planter', x: 12, z: 12, color: '#6d8a62' },
    { kind: 'bench', x: 9, z: 8, color: '#c2b6a4' },
    { kind: 'person', x: 11, z: 9.5, color: '#355c6e' },
  ];
  L.views = [
    { dir: 'n', x: 9, z: 18 - T, len: 6 },
    { dir: 's', x: 9, z: T, len: 6 },
    { dir: 'e', x: 18 - T, z: 9, len: 6 },
    { dir: 'w', x: T, z: 9, len: 6 },
  ];
  return L;
}

const BUILDERS = {
  house,
  apartment,
  shop,
  kiosk,
  diner,
  office,
  bar,
  warehouse,
  hotel,
  clinic,
  gallery,
  lobby,
  rooftop,
  mall,
  stadium,
  airport,
  spireLobby,
  spireDeck,
};

export const INTERIOR_TYPES = Object.keys(BUILDERS);

export function layoutInterior(type, opts = {}) {
  const build = BUILDERS[type];
  if (!build) throw new Error(`No interior for ${type}`);
  return finalize(build(), opts);
}

export function reachable(layout, radius = 0.34) {
  const step = 0.32;
  const cols = Math.ceil(layout.w / step);
  const rows = Math.ceil(layout.d / step);
  const seen = new Uint8Array(cols * rows);
  const qx = [];
  const qz = [];
  const index = (ix, iz) => iz * cols + ix;
  const startX = Math.max(0, Math.min(cols - 1, Math.floor(layout.spawn.x / step)));
  const startZ = Math.max(0, Math.min(rows - 1, Math.floor(layout.spawn.z / step)));
  if (!canWalk(layout, layout.spawn.x, layout.spawn.z, radius)) {
    return { ok: false, reason: 'spawn blocked', missed: layout.markers.map((m) => m.name) };
  }
  qx.push(startX);
  qz.push(startZ);
  seen[index(startX, startZ)] = 1;
  for (let head = 0; head < qx.length; head++) {
    const ix = qx[head];
    const iz = qz[head];
    const neighbors = [
      [ix + 1, iz],
      [ix - 1, iz],
      [ix, iz + 1],
      [ix, iz - 1],
    ];
    for (const [nx, nz] of neighbors) {
      if (nx < 0 || nz < 0 || nx >= cols || nz >= rows) continue;
      const id = index(nx, nz);
      if (seen[id]) continue;
      const x = (nx + 0.5) * step;
      const z = (nz + 0.5) * step;
      if (!canWalk(layout, x, z, radius)) continue;
      seen[id] = 1;
      qx.push(nx);
      qz.push(nz);
    }
  }
  const hit = (x, z) => {
    const ix = Math.floor(x / step);
    const iz = Math.floor(z / step);
    for (let dz = -1; dz <= 1; dz++) {
      for (let dx = -1; dx <= 1; dx++) {
        const nx = ix + dx;
        const nz = iz + dz;
        if (nx < 0 || nz < 0 || nx >= cols || nz >= rows) continue;
        if (seen[index(nx, nz)] && canWalk(layout, x, z, radius)) return true;
      }
    }
    return false;
  };
  const missed = [];
  for (const marker of layout.markers) {
    if (!hit(marker.x, marker.z)) missed.push(marker.name);
  }
  if (layout.exit && !hit(layout.exit.x, layout.exit.z)) missed.push('exit');
  if (layout.elevator && !hit(layout.elevator.x, layout.elevator.z)) missed.push('elevator');
  return { ok: missed.length === 0, missed };
}

export function debugWalk(layout) {
  const step = 0.5;
  let text = '';
  for (let z = layout.d - step * 0.5; z > 0; z -= step) {
    let line = '';
    for (let x = step * 0.5; x < layout.w; x += step) {
      line += canWalk(layout, x, z) ? '.' : '#';
    }
    text += line + '\n';
  }
  return text;
}
