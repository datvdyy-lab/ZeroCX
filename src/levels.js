import { pointOnPath } from './course.js';

export const REGIONS = [
  {
    id: 'changi',
    name: 'Changi',
    place: 'Singapore',
    accent: '#2fbfb6',
    line: 'Runway, rain vortex, and the jewel ring.',
  },
  {
    id: 'dubai',
    name: 'Dubai',
    place: 'Gulf',
    accent: '#e0b15a',
    line: 'Frame, sail, wheel, and the spire.',
  },
];

function maxY(points, finish) {
  let m = finish.y;
  for (const p of points) m = Math.max(m, p.y);
  return m;
}

function makeLevel(cfg) {
  const hoops = cfg.points.map((p) => ({ r: cfg.ring ?? 6, ...p }));
  const last = hoops[hoops.length - 1];
  const finish = {
    r: cfg.finishR ?? 8.2,
    x: last.x,
    y: last.y,
    z: last.z + (cfg.finishGap ?? 86),
    ...(cfg.finish || {}),
  };
  const start = {
    x: hoops[0].x * 0.15,
    y: cfg.startY ?? hoops[0].y,
    z: 0,
    ...(cfg.start || {}),
  };
  const path = [start, ...hoops, finish];
  const ceiling = cfg.ceiling ?? (cfg.cap ? maxY(hoops, finish) + (cfg.capPad ?? 11) : 0);
  const solids = [];
  const api = {
    path,
    ceiling,
    at(z, dy = 0, dx = 0) {
      const p = pointOnPath(path, z);
      return { x: p.x + dx, y: p.y + dy, z };
    },
    gate(z, opt = {}) {
      const p = pointOnPath(path, z);
      const gapH = opt.gapH ?? 12;
      const gapW = opt.gapW ?? 15;
      const topOfHole = p.y + gapH / 2;
      const padTop = ceiling ? Math.max(2.5, ceiling - topOfHole - 0.4) : (opt.padTop ?? 7);
      solids.push({
        kind: 'frame',
        x: p.x,
        y: p.y,
        z,
        gapW,
        gapH,
        leg: opt.leg ?? 2.3,
        fill: opt.fill ?? true,
        openBottom: opt.openBottom ?? false,
        plinth: opt.plinth ?? false,
        spanW: opt.spanW ?? 120,
        padTop,
        thick: opt.thick ?? 2.6,
        style: opt.style ?? 'steel',
        amp: opt.amp ?? 0,
        speed: opt.speed ?? 1,
        phase: opt.phase ?? 0,
        axis: opt.axis ?? 'x',
      });
    },
    hop(z, margin = 3.4) {
      const p = pointOnPath(path, z);
      solids.push({
        kind: 'wall',
        x: p.x,
        z,
        h: Math.max(1.4, p.y - margin),
        w: 150,
        thick: 2.2,
        style: 'fence',
      });
    },
    flank(z, dx, opt = {}) {
      const p = pointOnPath(path, z);
      const h = opt.h ?? Math.max(14, p.y + 8);
      const r = opt.r ?? 0.85;
      const style = opt.style ?? 'pylon';
      solids.push({ kind: 'pillar', x: p.x + dx, z, h, r, style });
      if (!opt.one) solids.push({ kind: 'pillar', x: p.x - dx, z, h, r, style });
    },
    lowBar(z, opt = {}) {
      const p = pointOnPath(path, z);
      const margin = opt.margin ?? 3.5;
      solids.push({
        kind: 'bar',
        x: p.x,
        y: Math.max(1.2, p.y - margin),
        z,
        w: opt.w ?? 16,
        h: opt.h ?? 1.3,
        d: opt.d ?? 2,
        amp: opt.amp ?? 0,
        speed: opt.speed ?? 1,
        phase: opt.phase ?? 0,
        axis: opt.axis ?? 'y',
        style: opt.style ?? 'steel',
      });
    },
    mover(z, opt = {}) {
      const p = pointOnPath(path, z);
      solids.push({
        kind: opt.kind ?? 'bar',
        x: p.x + (opt.dx ?? 0),
        y: p.y + (opt.dy ?? 0),
        z,
        w: opt.w ?? 14,
        h: opt.h ?? 1.5,
        d: opt.d ?? 2.2,
        amp: opt.amp ?? 6,
        speed: opt.speed ?? 1,
        phase: opt.phase ?? 0,
        axis: opt.axis ?? 'y',
        style: opt.style ?? 'steel',
      });
    },
    vehicle(kind, z, opt = {}) {
      const p = pointOnPath(path, z);
      const size = {
        plane: { w: 18, h: 2.3, d: 12 },
        truck: { w: 6.5, h: 2.4, d: 3.4 },
        boat: { w: 9, h: 2.1, d: 3.6 },
      }[kind];
      solids.push({
        kind,
        x: p.x,
        y: p.y + (opt.dy ?? -5.2),
        z,
        ...size,
        ...(opt.size || {}),
        amp: opt.amp ?? 16,
        speed: opt.speed ?? 0.55,
        phase: opt.phase ?? 0,
        axis: 'x',
      });
    },
    arch(z, opt = {}) {
      const p = pointOnPath(path, z);
      solids.push({
        kind: 'arch',
        x: p.x,
        z,
        r: opt.r ?? 10,
        tube: opt.tube ?? 0.62,
        baseY: 0,
        style: opt.style ?? 'canopy',
      });
    },
    rods(bounds = 24) {
      const yTop = (ceiling || 22) - 0.6;
      for (let z = hoops[0].z - 10; z <= last.z + 16; z += 12) {
        const p = pointOnPath(path, z);
        for (let x = -bounds; x <= bounds; x += 3.5) {
          if (Math.abs(x - p.x) < 5.6) continue;
          solids.push({
            kind: 'rod',
            x,
            z,
            yTop,
            len: yTop - 0.6,
            r: 0.26,
            amp: 0,
            speed: 0.7,
            phase: z * 0.05 + x * 0.2,
            axis: 'x',
          });
        }
      }
    },
    jewel(z, opt = {}) {
      const p = pointOnPath(path, z);
      const R = opt.R ?? 32;
      const tube = opt.tube ?? 4;
      const rise = opt.rise ?? 18;
      solids.push({
        kind: 'torus',
        x: p.x,
        y: p.y - rise,
        z,
        R,
        tube,
        style: opt.style ?? 'jewel',
      });
      const mist = opt.mist ?? 4.2;
      const top = p.y - mist;
      if (mist > 0 && top > 3) {
        solids.push({
          kind: 'curtain',
          x: p.x,
          y: top / 2,
          z,
          w: opt.mistW ?? 22,
          h: top,
          d: opt.mistD ?? 7,
        });
      }
    },
    wheel(z, opt = {}) {
      const p = pointOnPath(path, z);
      const rise = opt.rise ?? 12;
      solids.push({
        kind: 'wheel',
        x: p.x,
        y: p.y - rise,
        z,
        R: opt.R ?? 18,
        tube: opt.tube ?? 0.75,
        hub: opt.hub ?? 2.5,
        spokes: opt.spokes ?? 6,
        spin: opt.spin ?? 0.55,
        thick: opt.thick ?? 0.58,
        phase: opt.phase ?? 0,
      });
    },
    frameHero(z, opt = {}) {
      const p = pointOnPath(path, z);
      const gapW = opt.gapW ?? 26;
      const gapH = opt.gapH ?? 30;
      const leg = opt.leg ?? 3.4;
      const crownY = ceiling || p.y + gapH / 2 + leg + 4;
      solids.push({
        kind: 'frame',
        x: p.x,
        y: p.y,
        z,
        gapW,
        gapH,
        leg,
        fill: false,
        plinth: true,
        padBottom: p.y,
        crownY,
        padTop: 0,
        thick: leg,
        style: 'gold',
      });
      const outer = gapW / 2 + leg;
      const wallH = Math.max(crownY, p.y + gapH);
      solids.push({
        kind: 'bar',
        x: p.x - (outer + 26),
        y: wallH / 2,
        z,
        w: 52,
        h: wallH,
        d: Math.max(leg, 2.4),
        style: 'glasswall',
      });
      solids.push({
        kind: 'bar',
        x: p.x + (outer + 26),
        y: wallH / 2,
        z,
        w: 52,
        h: wallH,
        d: Math.max(leg, 2.4),
        style: 'glasswall',
      });
    },
    sweep(z, opt = {}) {
      const p = pointOnPath(path, z);
      const dx = opt.dx ?? 8;
      solids.push({
        kind: 'sweep',
        x: p.x + dx,
        y: p.y + (opt.dy ?? 0),
        z,
        len: opt.len ?? Math.abs(dx) + 3.5,
        thick: opt.thick ?? 0.62,
        spin: opt.spin ?? 0.9,
        phase: opt.phase ?? 0,
      });
    },
  };
  cfg.build(api);
  return {
    id: cfg.id,
    region: cfg.region,
    index: cfg.index,
    name: cfg.name,
    summary: cfg.summary,
    par: cfg.par,
    gravity: cfg.gravity,
    wind: cfg.wind || 0,
    sky: cfg.sky,
    ground: cfg.ground,
    dress: cfg.dress,
    floor: cfg.floor ?? 0,
    ceiling,
    boundsX: cfg.boundsX ?? 34,
    start,
    hoops,
    finish,
    solids,
  };
}

const C = 'changi';
const D = 'dubai';

export const LEVELS = [
  makeLevel({
    id: 'changi-1',
    region: C,
    index: 1,
    name: 'Departure Roll',
    summary: 'Four thrusters, a long runway, one hop.',
    par: 48,
    gravity: 8,
    sky: 'day-tropic',
    ground: 'runway',
    dress: ['runway', 'tower', 'terminal', 'jewel-far'],
    ring: 6.4,
    points: [
      { x: 0, y: 6, z: 90 },
      { x: 0, y: 7, z: 200 },
      { x: 0, y: 12.5, z: 320 },
      { x: 0, y: 7.5, z: 460 },
      { x: 2, y: 8, z: 600 },
    ],
    build(g) {
      g.hop(250, 3.6);
      g.flank(160, 8, { h: 10, r: 0.55, style: 'mast' });
      g.flank(400, 9, { h: 12, r: 0.55, style: 'mast' });
      g.flank(540, 8, { h: 11, r: 0.55, style: 'mast' });
    },
  }),
  makeLevel({
    id: 'changi-2',
    region: C,
    index: 2,
    name: 'Taxiway Cross',
    summary: 'Weave the lights. Trucks pass underneath.',
    par: 52,
    gravity: 11,
    sky: 'day-tropic',
    ground: 'taxiway',
    dress: ['taxiway', 'tower', 'terminal', 'hangar'],
    points: [
      { x: 0, y: 6.5, z: 80 },
      { x: 7, y: 7, z: 190 },
      { x: -6, y: 7.5, z: 310 },
      { x: 6, y: 7, z: 430 },
      { x: -4, y: 8, z: 560 },
      { x: 0, y: 7.5, z: 690 },
    ],
    build(g) {
      g.flank(140, 8, { h: 9, r: 0.55, style: 'mast' });
      g.flank(260, 8, { h: 10, r: 0.55, style: 'mast' });
      g.flank(380, 8, { h: 10, r: 0.55, style: 'mast' });
      g.flank(500, 8, { h: 11, r: 0.55, style: 'mast' });
      g.vehicle('truck', 230, { dy: -4.8, amp: 14, speed: 0.7, phase: 0.4 });
      g.vehicle('truck', 480, { dy: -4.6, amp: 18, speed: 0.55, phase: 1.6 });
    },
  }),
  makeLevel({
    id: 'changi-3',
    region: C,
    index: 3,
    name: 'Terminal Gates',
    summary: 'Facade walls. Take the opening, not the glass.',
    par: 58,
    gravity: 12,
    sky: 'day-tropic',
    ground: 'concrete',
    dress: ['terminal', 'tower', 'jetbridge'],
    cap: true,
    points: [
      { x: 0, y: 8, z: 90 },
      { x: -5, y: 8.5, z: 210 },
      { x: 5, y: 9, z: 340 },
      { x: -4, y: 8, z: 470 },
      { x: 4, y: 10, z: 600 },
      { x: 0, y: 8.5, z: 740 },
    ],
    build(g) {
      g.gate(150, { gapW: 16, gapH: 13, style: 'glass' });
      g.gate(280, { gapW: 14, gapH: 12, style: 'steel' });
      g.gate(410, { gapW: 14, gapH: 12, style: 'glass' });
      g.gate(540, { gapW: 13, gapH: 12, style: 'steel' });
      g.gate(670, { gapW: 15, gapH: 13, style: 'glass' });
    },
  }),
  makeLevel({
    id: 'changi-4',
    region: C,
    index: 4,
    name: 'Skytrain',
    summary: 'The cars cross on a timer. Wait, then go.',
    par: 60,
    gravity: 13,
    sky: 'day-tropic',
    ground: 'concrete',
    dress: ['terminal', 'skytrain', 'tower'],
    cap: true,
    points: [
      { x: 0, y: 7, z: 90 },
      { x: 0, y: 8, z: 220 },
      { x: 3, y: 8, z: 360 },
      { x: -3, y: 9, z: 510 },
      { x: 0, y: 8, z: 660 },
    ],
    build(g) {
      g.mover(160, { amp: 5.5, speed: 1.15, h: 1.6, w: 18, style: 'train' });
      g.mover(300, { amp: 6, speed: 0.95, phase: 1.2, h: 1.6, w: 20, style: 'train' });
      g.mover(450, { amp: 5.5, speed: 1.25, phase: 2.1, h: 1.5, w: 16, style: 'train' });
      g.gate(580, { gapW: 16, gapH: 13, style: 'steel', openBottom: true });
      g.flank(250, 10, { h: 16, style: 'mast' });
    },
  }),
  makeLevel({
    id: 'changi-5',
    region: C,
    index: 5,
    name: 'Tower Weave',
    summary: 'Slalom the pylons with the cab in your left eye.',
    par: 56,
    gravity: 13,
    sky: 'golden',
    ground: 'concrete',
    dress: ['tower', 'terminal', 'runway'],
    points: [
      { x: 6, y: 8, z: 80 },
      { x: -7, y: 9, z: 190 },
      { x: 7, y: 8.5, z: 310 },
      { x: -6, y: 10, z: 430 },
      { x: 5, y: 8, z: 560 },
      { x: 0, y: 9, z: 690 },
    ],
    build(g) {
      g.flank(130, 7.4, { h: 18, r: 0.8, style: 'pylon' });
      g.flank(250, 7.4, { h: 20, r: 0.8, style: 'pylon' });
      g.flank(370, 7.2, { h: 22, r: 0.8, style: 'pylon' });
      g.flank(490, 7.4, { h: 18, r: 0.8, style: 'pylon' });
      g.flank(610, 7.6, { h: 16, r: 0.75, style: 'pylon' });
      g.sweep(520, { dx: 8, len: 11.5, spin: 0.7, phase: 0.4 });
    },
  }),
  makeLevel({
    id: 'changi-6',
    region: C,
    index: 6,
    name: 'Kinetic Rain',
    summary: 'A hanging corridor. Stay in the open channel.',
    par: 64,
    gravity: 12,
    sky: 'overcast',
    ground: 'hall',
    dress: ['kinetic-ceiling', 'terminal'],
    cap: true,
    capPad: 8,
    boundsX: 22,
    ring: 3.5,
    points: [
      { x: 0, y: 8, z: 80 },
      { x: 6, y: 8.5, z: 190 },
      { x: -5, y: 9, z: 310 },
      { x: 6, y: 8, z: 430 },
      { x: -4, y: 8.5, z: 550 },
      { x: 0, y: 8, z: 680 },
    ],
    build(g) {
      g.rods(22);
      g.mover(250, { amp: 5.2, speed: 0.85, w: 10, h: 1.3, style: 'rodbar' });
      g.mover(480, { amp: 5.4, speed: 1.05, phase: 1.4, w: 10, h: 1.3, style: 'rodbar' });
    },
  }),
  makeLevel({
    id: 'changi-7',
    region: C,
    index: 7,
    name: 'Canopy',
    summary: 'Stay low. The arches are the ceiling.',
    par: 56,
    gravity: 12,
    sky: 'day-tropic',
    ground: 'garden',
    dress: ['canopy', 'terminal'],
    ring: 5,
    points: [
      { x: 0, y: 5.2, z: 80 },
      { x: 4, y: 5.4, z: 200 },
      { x: -4, y: 5.2, z: 330 },
      { x: 3, y: 5.6, z: 460 },
      { x: 0, y: 5.3, z: 600 },
    ],
    build(g) {
      g.arch(140, { r: 10.2 });
      g.arch(270, { r: 10 });
      g.arch(400, { r: 10.4 });
      g.arch(530, { r: 10 });
      g.flank(200, 7, { h: 6, r: 0.7, style: 'hedge' });
      g.flank(360, 7, { h: 6, r: 0.7, style: 'hedge' });
      g.vehicle('truck', 480, { dy: -3.4, amp: 10, speed: 0.45, phase: 0.8 });
    },
  }),
  makeLevel({
    id: 'changi-8',
    region: C,
    index: 8,
    name: 'Rain Vortex',
    summary: 'Upper eye of the ring. The mist is solid.',
    par: 62,
    gravity: 12,
    sky: 'day-tropic',
    ground: 'plaza',
    dress: ['terminal', 'tower'],
    ring: 5.5,
    points: [
      { x: 0, y: 8, z: 80 },
      { x: 0, y: 16, z: 200 },
      { x: 0, y: 28, z: 340 },
      { x: 0, y: 34, z: 470 },
      { x: 0, y: 22, z: 620 },
      { x: 0, y: 10, z: 760 },
    ],
    build(g) {
      g.jewel(470, { R: 30, tube: 3.6, rise: 16, mist: 4.4, mistW: 20 });
      g.flank(180, 8, { h: 14, style: 'mast' });
      g.flank(640, 8, { h: 16, style: 'mast' });
    },
  }),
  makeLevel({
    id: 'changi-9',
    region: C,
    index: 9,
    name: 'The Jewel',
    summary: 'Through the ring, then a tighter run-out.',
    par: 70,
    gravity: 14,
    sky: 'golden',
    ground: 'plaza',
    dress: ['terminal', 'tower', 'jewel-far'],
    cap: true,
    points: [
      { x: 0, y: 10, z: 90 },
      { x: 0, y: 22, z: 230 },
      { x: 0, y: 30, z: 380 },
      { x: -5, y: 14, z: 530 },
      { x: 5, y: 12, z: 660 },
      { x: 0, y: 11, z: 800 },
    ],
    build(g) {
      g.jewel(380, { R: 28, tube: 3.4, rise: 14, mist: 4.6, mistW: 16, style: 'jewel' });
      g.gate(560, { gapW: 13, gapH: 11, style: 'glass' });
      g.gate(730, { gapW: 12, gapH: 11, style: 'steel' });
      g.sweep(640, { len: 8, spin: 0.85, phase: 0.6 });
    },
  }),
  makeLevel({
    id: 'changi-10',
    region: C,
    index: 10,
    name: 'Night Departure',
    summary: 'Lights, a crossing departure, and a last ring.',
    par: 78,
    gravity: 15,
    wind: 3.5,
    sky: 'night',
    ground: 'runway',
    dress: ['runway', 'tower', 'terminal', 'jewel-far', 'night'],
    cap: true,
    points: [
      { x: 0, y: 7, z: 80 },
      { x: 4, y: 9, z: 200 },
      { x: -4, y: 8, z: 330 },
      { x: 0, y: 12, z: 470 },
      { x: 5, y: 9, z: 610 },
      { x: -3, y: 10, z: 750 },
      { x: 0, y: 18, z: 900 },
    ],
    build(g) {
      g.gate(150, { gapW: 15, gapH: 12, style: 'steel' });
      g.mover(270, { amp: 5.2, speed: 1.2, w: 16, style: 'train' });
      g.vehicle('plane', 410, { dy: -4.8, amp: 22, speed: 0.42, phase: 0.5 });
      g.gate(560, { gapW: 13, gapH: 11, style: 'glass' });
      g.sweep(690, { len: 8.5, spin: 0.8, phase: 1 });
      g.jewel(900, { R: 22, tube: 2.6, rise: 10, mist: 4.8, mistW: 12 });
    },
  }),
  makeLevel({
    id: 'dubai-1',
    region: D,
    index: 1,
    name: 'Marina Glide',
    summary: 'Low over the water. Boats own the surface.',
    par: 50,
    gravity: 10,
    sky: 'day-haze',
    ground: 'water',
    floor: 0,
    dress: ['water', 'marina', 'palm-far'],
    points: [
      { x: 0, y: 6.5, z: 90 },
      { x: 5, y: 6.8, z: 210 },
      { x: -4, y: 7, z: 340 },
      { x: 4, y: 6.6, z: 480 },
      { x: 0, y: 7, z: 620 },
    ],
    build(g) {
      g.vehicle('boat', 180, { dy: -4.6, amp: 14, speed: 0.4, phase: 0.2 });
      g.vehicle('boat', 360, { dy: -4.5, amp: 16, speed: 0.5, phase: 1.4 });
      g.vehicle('boat', 520, { dy: -4.4, amp: 12, speed: 0.35, phase: 2.2 });
      g.flank(260, 8, { h: 8, r: 0.6, style: 'mast' });
      g.flank(450, 8, { h: 8, r: 0.6, style: 'mast' });
    },
  }),
  makeLevel({
    id: 'dubai-2',
    region: D,
    index: 2,
    name: 'Gantries',
    summary: 'Up through a window, down under the next beam.',
    par: 58,
    gravity: 13,
    sky: 'day-haze',
    ground: 'highway',
    dress: ['highway', 'skyline', 'desert'],
    cap: true,
    points: [
      { x: 0, y: 6.5, z: 80 },
      { x: 0, y: 16, z: 210 },
      { x: 0, y: 6.5, z: 360 },
      { x: 0, y: 17, z: 510 },
      { x: 0, y: 7, z: 660 },
      { x: 0, y: 12, z: 800 },
    ],
    build(g) {
      g.gate(150, { gapW: 16, gapH: 12, style: 'concrete' });
      g.gate(290, { gapW: 18, gapH: 8, style: 'gantry', openBottom: true });
      g.gate(440, { gapW: 15, gapH: 12, style: 'concrete' });
      g.gate(590, { gapW: 18, gapH: 8, style: 'gantry', openBottom: true });
      g.gate(740, { gapW: 16, gapH: 12, style: 'concrete' });
    },
  }),
  makeLevel({
    id: 'dubai-3',
    region: D,
    index: 3,
    name: 'The Frame',
    summary: 'A gold rectangle. The hole is the course.',
    par: 54,
    gravity: 12,
    sky: 'day-haze',
    ground: 'sand',
    dress: ['desert', 'skyline', 'frame-side'],
    boundsX: 16,
    ring: 5.4,
    points: [
      { x: 0, y: 12, z: 90 },
      { x: 0, y: 18, z: 230 },
      { x: 0, y: 20, z: 400 },
      { x: 0, y: 16, z: 560 },
      { x: 0, y: 12, z: 700 },
    ],
    ceiling: 39,
    build(g) {
      g.frameHero(400, { gapW: 24, gapH: 28, leg: 3.2 });
      g.flank(180, 7, { h: 14, r: 0.6, style: 'mast' });
      g.flank(560, 7, { h: 14, r: 0.6, style: 'mast' });
    },
  }),
  makeLevel({
    id: 'dubai-4',
    region: D,
    index: 4,
    name: 'Future Ring',
    summary: 'Through the silver torus. Mind the bar inside.',
    par: 60,
    gravity: 13,
    sky: 'day-haze',
    ground: 'sand',
    dress: ['desert', 'skyline'],
    cap: true,
    points: [
      { x: 0, y: 10, z: 90 },
      { x: 0, y: 14, z: 220 },
      { x: 0, y: 16, z: 380 },
      { x: 3, y: 14, z: 530 },
      { x: -2, y: 12, z: 670 },
    ],
    build(g) {
      g.jewel(380, { R: 16, tube: 2.4, rise: 0, mist: 0, style: 'museum' });
      g.mover(380, { amp: 5.5, speed: 0.8, w: 12, h: 1.2, phase: 0.6, style: 'museumbar' });
      g.flank(200, 7, { h: 12, style: 'pylon' });
      g.gate(590, { gapW: 14, gapH: 12, style: 'glass', fill: true });
    },
  }),
  makeLevel({
    id: 'dubai-5',
    region: D,
    index: 5,
    name: 'The Wheel',
    summary: 'Spokes sweep the upper gap. Read them early.',
    par: 66,
    gravity: 13,
    sky: 'golden',
    ground: 'water',
    dress: ['water', 'wheel-side', 'marina'],
    points: [
      { x: 0, y: 8, z: 90 },
      { x: 0, y: 14, z: 220 },
      { x: 0, y: 24, z: 380 },
      { x: 0, y: 24, z: 520 },
      { x: 0, y: 12, z: 680 },
    ],
    build(g) {
      g.wheel(450, { rise: 11, R: 17, tube: 0.7, hub: 2.4, spokes: 6, spin: 0.48 });
      g.flank(180, 8, { h: 12, style: 'mast' });
      g.flank(620, 8, { h: 12, style: 'mast' });
    },
  }),
  makeLevel({
    id: 'dubai-6',
    region: D,
    index: 6,
    name: 'Palm Fronds',
    summary: 'Low slalom, water on both sides, an arch at the end.',
    par: 58,
    gravity: 12,
    sky: 'day-haze',
    ground: 'water',
    dress: ['water', 'palm', 'atlantis'],
    ring: 5.2,
    points: [
      { x: 0, y: 6, z: 80 },
      { x: 6, y: 6.2, z: 180 },
      { x: -6, y: 6.4, z: 290 },
      { x: 6, y: 6.2, z: 400 },
      { x: -5, y: 6.5, z: 520 },
      { x: 0, y: 7, z: 650 },
    ],
    build(g) {
      g.flank(140, 7.2, { h: 8, r: 0.75, style: 'frond' });
      g.flank(230, 7.2, { h: 9, r: 0.75, style: 'frond' });
      g.flank(330, 7.2, { h: 8, r: 0.75, style: 'frond' });
      g.flank(430, 7.4, { h: 9, r: 0.75, style: 'frond' });
      g.flank(530, 7.4, { h: 8, r: 0.7, style: 'frond' });
      g.arch(610, { r: 11, style: 'gate' });
    },
  }),
  makeLevel({
    id: 'dubai-7',
    region: D,
    index: 7,
    name: 'The Sail',
    summary: 'The white sail stays off your right wing.',
    par: 60,
    gravity: 13,
    sky: 'day-haze',
    ground: 'water',
    dress: ['water', 'sail', 'skyline'],
    cap: true,
    points: [
      { x: -4, y: 8, z: 90 },
      { x: 4, y: 10, z: 210 },
      { x: -3, y: 9, z: 340 },
      { x: 5, y: 12, z: 470 },
      { x: 0, y: 9, z: 610 },
      { x: -2, y: 8, z: 750 },
    ],
    build(g) {
      g.flank(160, 5, { h: 16, r: 0.8, style: 'pylon' });
      g.gate(280, { gapW: 14, gapH: 12, style: 'glass' });
      g.sweep(410, { len: 8, spin: 0.75, phase: 0.8 });
      g.gate(540, { gapW: 13, gapH: 11, style: 'steel' });
      g.flank(680, 5.2, { h: 14, r: 0.8, style: 'pylon' });
    },
  }),
  makeLevel({
    id: 'dubai-8',
    region: D,
    index: 8,
    name: 'Tower Forest',
    summary: 'A narrow weave and window-washers that travel.',
    par: 74,
    gravity: 15,
    wind: 4,
    sky: 'day-haze',
    ground: 'concrete',
    dress: ['skyline', 'highway'],
    cap: true,
    boundsX: 26,
    ring: 4.6,
    points: [
      { x: 5, y: 9, z: 80 },
      { x: -6, y: 10, z: 180 },
      { x: 6, y: 9, z: 290 },
      { x: -5, y: 11, z: 400 },
      { x: 6, y: 9, z: 520 },
      { x: -4, y: 10, z: 640 },
      { x: 0, y: 9, z: 770 },
    ],
    build(g) {
      g.flank(130, 8, { h: 28, r: 1.25, style: 'tower' });
      g.flank(230, 7.8, { h: 34, r: 1.3, style: 'tower' });
      g.flank(340, 7.8, { h: 26, r: 1.2, style: 'tower' });
      g.flank(450, 8, { h: 36, r: 1.35, style: 'tower' });
      g.flank(560, 7.8, { h: 30, r: 1.2, style: 'tower' });
      g.flank(680, 8.2, { h: 24, r: 1.15, style: 'tower' });
      g.mover(260, { amp: 4.8, speed: 1.3, w: 9, h: 1.4, style: 'washer' });
      g.mover(500, { amp: 5, speed: 1.15, phase: 1.1, w: 9, h: 1.4, style: 'washer' });
    },
  }),
  makeLevel({
    id: 'dubai-9',
    region: D,
    index: 9,
    name: 'The Spire',
    summary: 'Climb beside the tower. Lift is the whole level.',
    par: 80,
    gravity: 13,
    sky: 'golden',
    ground: 'concrete',
    dress: ['khalifa', 'skyline'],
    cap: true,
    capPad: 12,
    boundsX: 22,
    points: [
      { x: 2, y: 8, z: 70 },
      { x: -2, y: 22, z: 190 },
      { x: 3, y: 40, z: 320 },
      { x: -2, y: 62, z: 460 },
      { x: 2, y: 86, z: 600 },
      { x: 0, y: 108, z: 750 },
    ],
    build(g) {
      g.gate(140, { gapW: 18, gapH: 16, style: 'glass' });
      g.gate(270, { gapW: 17, gapH: 16, style: 'steel' });
      g.gate(410, { gapW: 17, gapH: 16, style: 'glass' });
      g.gate(540, { gapW: 16, gapH: 15, style: 'steel' });
      g.gate(680, { gapW: 17, gapH: 16, style: 'glass' });
      g.flank(360, 6.5, { h: 18, r: 0.7, style: 'mast' });
    },
  }),
  makeLevel({
    id: 'dubai-10',
    region: D,
    index: 10,
    name: 'Blue Hour',
    summary: 'Frame, ring, wheel, then a climb into the city.',
    par: 92,
    gravity: 16,
    wind: 5,
    sky: 'bluehour',
    ground: 'concrete',
    dress: ['skyline', 'desert', 'water-edge', 'night'],
    cap: true,
    capPad: 10,
    boundsX: 20,
    ring: 5,
    points: [
      { x: 0, y: 10, z: 80 },
      { x: 0, y: 16, z: 220 },
      { x: 0, y: 14, z: 400 },
      { x: 0, y: 22, z: 560 },
      { x: 3, y: 16, z: 720 },
      { x: -3, y: 18, z: 860 },
      { x: 0, y: 28, z: 1020 },
    ],
    build(g) {
      g.frameHero(220, { gapW: 22, gapH: 24, leg: 2.8 });
      g.jewel(400, { R: 15, tube: 2.2, rise: 0, mist: 0, style: 'museum' });
      g.wheel(560, { rise: 10, R: 15, tube: 0.65, hub: 2.2, spokes: 6, spin: 0.5 });
      g.gate(660, { gapW: 13, gapH: 11, style: 'goldfill' });
      g.sweep(800, { len: 8, spin: 0.9, phase: 0.3 });
      g.gate(940, { gapW: 13, gapH: 11, style: 'glass' });
    },
  }),
];

export function levelsIn(regionId) {
  return LEVELS.filter((l) => l.region === regionId);
}

export function regionById(id) {
  return REGIONS.find((r) => r.id === id);
}
