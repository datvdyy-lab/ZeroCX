/** Shared course math. No rendering — the simulator and the meshes both read this. */

export const CAR = {
  radius: 0.92,
  nose: 1.05,
  tail: 0.82,
  ground: 0.9,
};

/** Sphere radius used to prove the ring path stays clear of static geometry. */
export const PATH_CLEAR = 2.5;

export function pose(def, t) {
  const amp = def.amp || 0;
  const wave = amp ? Math.sin(t * (def.speed ?? 1) + (def.phase || 0)) * amp : 0;
  let x = def.x || 0;
  let y = def.y || 0;
  let z = def.z || 0;
  const axis = def.axis || 'x';
  if (axis === 'x') x += wave;
  else if (axis === 'y') y += wave;
  else z += wave;
  const spin = t * (def.spin || 0) + (def.phase || 0);
  return { x, y, z, spin };
}

export function pointOnPath(path, z) {
  if (z <= path[0].z) return { x: path[0].x, y: path[0].y, z: path[0].z };
  for (let i = 0; i < path.length - 1; i++) {
    const a = path[i];
    const b = path[i + 1];
    if (z <= b.z + 1e-6) {
      const span = b.z - a.z || 1;
      const u = (z - a.z) / span;
      return {
        x: a.x + (b.x - a.x) * u,
        y: a.y + (b.y - a.y) * u,
        z,
      };
    }
  }
  const last = path[path.length - 1];
  return { x: last.x, y: last.y, z: last.z };
}

function box(minX, minY, minZ, maxX, maxY, maxZ) {
  if (maxX - minX < 0.05 || maxY - minY < 0.05 || maxZ - minZ < 0.05) return null;
  return {
    min: { x: minX, y: minY, z: minZ },
    max: { x: maxX, y: maxY, z: maxZ },
  };
}

function frameBoxes(def, p) {
  const gapW = def.gapW ?? 14;
  const gapH = def.gapH ?? 12;
  const leg = def.leg ?? 2.2;
  const hx = gapW / 2;
  const hy = gapH / 2;
  const thick = def.thick ?? Math.max(leg, 2.2);
  const hz = thick / 2;
  const padBottom = def.padBottom ?? def.y ?? p.y;
  const foot = p.y - padBottom;
  const padTop = def.padTop ?? 6;
  const top = p.y + hy + padTop;
  const cz0 = p.z - hz;
  const cz1 = p.z + hz;
  const boxes = [];
  const push = (b) => {
    if (b) boxes.push(b);
  };

  if (def.fill) {
    const span = def.spanW ?? 110;
    const hs = span / 2;
    push(box(p.x - hs, foot, cz0, p.x - hx, top, cz1));
    push(box(p.x + hx, foot, cz0, p.x + hs, top, cz1));
    push(box(p.x - hx, p.y + hy, cz0, p.x + hx, top, cz1));
    if (!def.openBottom) push(box(p.x - hx, foot, cz0, p.x + hx, p.y - hy, cz1));
    return boxes;
  }

  // Thin picture-frame members. A plinth closes the gap under the hole and a
  // crown closes the gap above it, so the rectangle is the only way through.
  const sideBottom = def.plinth ? foot : p.y - hy - leg;
  push(box(p.x - hx - leg, sideBottom, cz0, p.x - hx, p.y + hy, cz1));
  push(box(p.x + hx, sideBottom, cz0, p.x + hx + leg, p.y + hy, cz1));
  push(box(p.x - hx - leg, p.y + hy, cz0, p.x + hx + leg, p.y + hy + leg, cz1));
  push(box(p.x - hx - leg, p.y - hy - leg, cz0, p.x + hx + leg, p.y - hy, cz1));
  if (def.plinth) {
    const beamBottom = p.y - hy - leg;
    if (beamBottom > 0.4) push(box(p.x - hx - leg, 0, cz0, p.x + hx + leg, beamBottom, cz1));
  }
  if (def.crownY && def.crownY > p.y + hy + leg + 0.4) {
    push(box(p.x - hx - leg, p.y + hy + leg, cz0, p.x + hx + leg, def.crownY, cz1));
  }
  return boxes;
}

function spokeSpheres(cx, cy, cz, angle, inner, outer, thick) {
  const spheres = [];
  const len = Math.max(0.5, outer - inner);
  const n = Math.max(2, Math.ceil(len / 2.2));
  for (let i = 0; i <= n; i++) {
    const r = inner + (len * i) / n;
    spheres.push({
      x: cx + Math.cos(angle) * r,
      y: cy + Math.sin(angle) * r,
      z: cz,
      r: thick,
    });
  }
  return spheres;
}

export function shapesAt(def, t) {
  const p = pose(def, t);
  const boxes = [];
  const spheres = [];
  const tori = [];
  const pushB = (b) => {
    if (b) boxes.push(b);
  };

  switch (def.kind) {
    case 'wall': {
      const w = def.w ?? 140;
      const h = def.h ?? 6;
      const thick = def.thick ?? 2.2;
      pushB(box(p.x - w / 2, 0, p.z - thick / 2, p.x + w / 2, h, p.z + thick / 2));
      break;
    }
    case 'frame':
      boxes.push(...frameBoxes(def, p));
      break;
    case 'pillar':
    case 'rod': {
      if (def.kind === 'rod') {
        const r = def.r ?? 0.3;
        const y1 = (def.yTop ?? 20) - (def.len ?? 16);
        const y2 = def.yTop ?? 20;
        pushB(box(p.x - r, y1, p.z - r, p.x + r, y2, p.z + r));
      } else {
        const r = def.r ?? 1;
        const h = def.h ?? 12;
        pushB(box(p.x - r, 0, p.z - r, p.x + r, h, p.z + r));
      }
      break;
    }
    case 'bar':
    case 'plane':
    case 'boat':
    case 'truck':
    case 'curtain': {
      const w = def.w ?? 8;
      const h = def.h ?? 2;
      const d = def.d ?? 2;
      pushB(box(p.x - w / 2, p.y - h / 2, p.z - d / 2, p.x + w / 2, p.y + h / 2, p.z + d / 2));
      break;
    }
    case 'arch': {
      const R = def.r ?? 9;
      const tube = def.tube ?? 0.7;
      const base = def.baseY ?? 0;
      const n = 12;
      for (let i = 0; i <= n; i++) {
        const a = Math.PI * (i / n);
        spheres.push({
          x: p.x + Math.cos(a) * R,
          y: base + Math.sin(a) * R,
          z: p.z,
          r: tube,
        });
      }
      break;
    }
    case 'sweep': {
      const len = def.len ?? 12;
      const thick = def.thick ?? 0.7;
      spheres.push(...spokeSpheres(p.x, p.y, p.z, p.spin, 0, len, thick));
      spheres.push(...spokeSpheres(p.x, p.y, p.z, p.spin + Math.PI, 0, len, thick));
      break;
    }
    case 'torus': {
      tori.push({ x: p.x, y: p.y, z: p.z, R: def.R ?? 20, tube: def.tube ?? 3 });
      break;
    }
    case 'wheel': {
      const R = def.R ?? 16;
      const tube = def.tube ?? 0.8;
      const hub = def.hub ?? 2.6;
      const spokes = def.spokes ?? 6;
      tori.push({ x: p.x, y: p.y, z: p.z, R, tube });
      spheres.push({ x: p.x, y: p.y, z: p.z, r: hub });
      for (let i = 0; i < spokes; i++) {
        const a = p.spin + (i * Math.PI * 2) / spokes;
        spheres.push(...spokeSpheres(p.x, p.y, p.z, a, hub, R - tube, def.thick ?? 0.62));
      }
      break;
    }
    default:
      break;
  }
  return { boxes, spheres, tori };
}

export function gather(solids, t) {
  const boxes = [];
  const spheres = [];
  const tori = [];
  for (let i = 0; i < solids.length; i++) {
    const s = shapesAt(solids[i], t);
    for (let k = 0; k < s.boxes.length; k++) boxes.push(s.boxes[k]);
    for (let k = 0; k < s.spheres.length; k++) spheres.push(s.spheres[k]);
    for (let k = 0; k < s.tori.length; k++) tori.push(s.tori[k]);
  }
  return { boxes, spheres, tori };
}

export function sphereHits(x, y, z, rad, shapes) {
  const { boxes, spheres, tori } = shapes;
  for (let i = 0; i < boxes.length; i++) {
    const b = boxes[i];
    const cx = x < b.min.x ? b.min.x : x > b.max.x ? b.max.x : x;
    const cy = y < b.min.y ? b.min.y : y > b.max.y ? b.max.y : y;
    const cz = z < b.min.z ? b.min.z : z > b.max.z ? b.max.z : z;
    const dx = x - cx;
    const dy = y - cy;
    const dz = z - cz;
    if (dx * dx + dy * dy + dz * dz < rad * rad) return true;
  }
  for (let i = 0; i < spheres.length; i++) {
    const s = spheres[i];
    const dx = x - s.x;
    const dy = y - s.y;
    const dz = z - s.z;
    const rr = rad + s.r;
    if (dx * dx + dy * dy + dz * dz < rr * rr) return true;
  }
  for (let i = 0; i < tori.length; i++) {
    const tor = tori[i];
    const dx = x - tor.x;
    const dy = y - tor.y;
    const dz = z - tor.z;
    const radial = Math.hypot(dx, dy);
    const qx = radial - tor.R;
    const dist = Math.hypot(qx, dz);
    if (dist < tor.tube + rad) return true;
  }
  return false;
}

function isDynamic(def) {
  return (def.amp || 0) > 0.05 || (def.spin || 0) > 0.05;
}

export function validateLevel(level) {
  const path = [level.start, ...level.hoops, level.finish];
  for (let i = 1; i < path.length; i++) {
    if (path[i].z <= path[i - 1].z + 0.5) {
      return { ok: false, reason: `path z not increasing at ${path[i].z}` };
    }
  }
  const statics = level.solids.filter((d) => !isDynamic(d));
  const dynamics = level.solids.filter(isDynamic);
  const staticShapes = gather(statics, 0);
  const zs = new Set();
  const z0 = level.start.z;
  const z1 = level.finish.z;
  for (let z = z0; z <= z1; z += 2) zs.add(Math.round(z * 10) / 10);
  for (const s of level.solids) zs.add(s.z || 0);

  for (const z of zs) {
    const p = pointOnPath(path, z);
    if (sphereHits(p.x, p.y, p.z, PATH_CLEAR, staticShapes)) {
      return { ok: false, reason: `static blocks path at z ${z.toFixed(1)} (${p.x.toFixed(1)}, ${p.y.toFixed(1)})` };
    }
    const near = dynamics.filter((d) => Math.abs((d.z || 0) - z) < ((d.d || d.thick || 8) + (d.R || 0) + 14));
    if (!near.length) continue;
    let window = 0;
    let best = 0;
    for (let t = 0; t <= 14; t += 0.2) {
      const shapes = gather(near, t);
      if (sphereHits(p.x, p.y, p.z, PATH_CLEAR, shapes)) {
        best = Math.max(best, window);
        window = 0;
      } else {
        window += 0.2;
      }
    }
    best = Math.max(best, window);
    if (best < 0.6) {
      return { ok: false, reason: `no timing window at z ${z.toFixed(1)}` };
    }
  }

  // Resume corridor ahead of each ring stays clear of statics.
  const checks = [...level.hoops, level.start];
  for (const c of checks) {
    for (let s = 0; s <= 6; s += 1.5) {
      if (sphereHits(c.x, c.y, c.z + s, CAR.radius + 0.3, staticShapes)) {
        return { ok: false, reason: `checkpoint corridor blocked at z ${(c.z + s).toFixed(1)}` };
      }
    }
  }
  return { ok: true };
}

export function selfCheck() {
  const frame = {
    kind: 'frame',
    x: 0,
    y: 12,
    z: 40,
    gapW: 10,
    gapH: 8,
    fill: true,
    spanW: 40,
    padTop: 4,
    thick: 2,
  };
  const shapes = shapesAt(frame, 0);
  if (sphereHits(0, 12, 40, 0.4, shapes)) return 'hole should be open';
  if (!sphereHits(0, 12 + 5, 40, 0.4, shapes)) return 'lintel should be solid';
  if (!sphereHits(-8, 12, 40, 0.4, shapes)) return 'side fill should be solid';
  if (sphereHits(30, 12, 40, 0.4, shapes)) return 'outside span should be open';
  const thin = shapesAt({ ...frame, fill: false, plinth: true, leg: 2 }, 0);
  if (sphereHits(0, 12, 40, 0.4, thin)) return 'thin frame hole should be open';
  if (!sphereHits(0, 12 + 4 + 1, 40, 0.4, thin)) return 'thin frame top should be solid';
  return null;
}
