import { CAR, gather, pointOnPath, sphereHits } from './course.js';

export const TUNING = {
  rear: 46,
  brake: 42,
  lift: 40,
  sink: 32,
  lat: 36,
  drag: 0.9,
  yawRate: 1.4,
  pitchMax: 0.5,
  pitchLerp: 4.2,
  maxSpeed: 54,
};

function blankInput() {
  return {
    rear: 0, brake: 0, lift: 0, sink: 0, left: 0, right: 0, yaw: 0, pitch: 0,
  };
}

export function createState(level) {
  return {
    x: level.start.x,
    y: level.start.y,
    z: level.start.z,
    vx: 0,
    vy: 0,
    vz: 0,
    yaw: 0,
    pitch: 0,
    time: 0,
    crashes: 0,
    invuln: 0,
    taken: level.hoops.map(() => false),
    hoops: 0,
    finished: false,
    crashed: false,
    signals: [],
    checkpoint: { x: level.start.x, y: level.start.y, z: level.start.z, yaw: 0 },
  };
}

function heading(yaw, pitch) {
  const cp = Math.cos(pitch);
  return {
    x: Math.sin(yaw) * cp,
    y: Math.sin(pitch),
    z: Math.cos(yaw) * cp,
  };
}

function hitCar(state, level, shapes) {
  const f = heading(state.yaw, state.pitch);
  const spots = [
    [state.x + f.x * CAR.nose, state.y + f.y * CAR.nose, state.z + f.z * CAR.nose],
    [state.x - f.x * CAR.tail, state.y - f.y * CAR.tail, state.z - f.z * CAR.tail],
  ];
  for (const [x, y, z] of spots) {
    if (sphereHits(x, y, z, CAR.radius, shapes)) return true;
  }
  return false;
}

function integrate(state, input, level, h) {
  const f = heading(state.yaw, state.pitch);
  const rx = Math.cos(state.yaw);
  const rz = -Math.sin(state.yaw);
  const rear = input.rear ? TUNING.rear : 0;
  const brake = input.brake ? TUNING.brake : 0;
  state.vx += f.x * (rear - brake) * h;
  state.vy += f.y * (rear - brake) * h;
  state.vz += f.z * (rear - brake) * h;
  if (input.lift) state.vy += TUNING.lift * h;
  if (input.sink) state.vy -= TUNING.sink * h;
  const lat = (input.right ? 1 : 0) - (input.left ? 1 : 0);
  state.vx += rx * lat * TUNING.lat * h;
  state.vz += rz * lat * TUNING.lat * h;
  state.vy -= level.gravity * h;
  if (level.wind) state.vx += Math.sin(state.time * 0.37 + 0.6) * level.wind * h;
  if (state.vy < 0 && state.y < level.floor + 3.4) {
    const k = (level.floor + 3.4 - state.y) / 3.4;
    state.vy += 9 * k * h;
  }
  const damp = Math.exp(-TUNING.drag * h);
  state.vx *= damp;
  state.vy *= damp;
  state.vz *= damp;
  const sp = Math.hypot(state.vx, state.vy, state.vz);
  if (sp > TUNING.maxSpeed) {
    const k = TUNING.maxSpeed / sp;
    state.vx *= k;
    state.vy *= k;
    state.vz *= k;
  }
  state.yaw += input.yaw * TUNING.yawRate * h;
  const pitchTarget = input.pitch * TUNING.pitchMax;
  const pitchBlend = 1 - Math.exp(-TUNING.pitchLerp * h);
  state.pitch += (pitchTarget - state.pitch) * pitchBlend;

  const prevZ = state.z;
  state.x += state.vx * h;
  state.y += state.vy * h;
  state.z += state.vz * h;
  state.time += h;

  const bound = level.boundsX ?? 34;
  if (state.x > bound) {
    state.x = bound;
    state.vx = Math.min(0, state.vx);
  } else if (state.x < -bound) {
    state.x = -bound;
    state.vx = Math.max(0, state.vx);
  }
  if (level.ceiling && state.y > level.ceiling - 1) {
    state.y = level.ceiling - 1;
    state.vy = Math.min(0, state.vy);
  }

  if (state.y - CAR.ground < level.floor) {
    state.y = level.floor + CAR.ground;
    state.crashed = true;
    state.signals.push('crash');
    return true;
  }

  if (state.invuln > 0) {
    state.invuln -= h;
  } else if (hitCar(state, level, gather(level.solids, state.time))) {
    state.crashed = true;
    state.signals.push('crash');
    return true;
  }

  for (let i = 0; i < level.hoops.length; i++) {
    const hoop = level.hoops[i];
    if (state.taken[i]) continue;
    if (prevZ < hoop.z && state.z >= hoop.z) {
      const dx = state.x - hoop.x;
      const dy = state.y - hoop.y;
      const rad = hoop.r * 0.9;
      if (dx * dx + dy * dy <= rad * rad) {
        state.taken[i] = true;
        state.hoops += 1;
        state.checkpoint = { x: hoop.x, y: hoop.y, z: hoop.z, yaw: state.yaw };
        state.signals.push('hoop');
      }
    }
  }

  const fin = level.finish;
  if (!state.finished && prevZ < fin.z && state.z >= fin.z) {
    const dx = state.x - fin.x;
    const dy = state.y - fin.y;
    const rad = fin.r * 0.9;
    if (dx * dx + dy * dy <= rad * rad) {
      state.finished = true;
      state.signals.push('finish');
    } else {
      state.crashed = true;
      state.signals.push('crash');
      return true;
    }
  }
  return false;
}

export function step(state, input, level, dt) {
  state.signals.length = 0;
  if (state.finished || state.crashed) return state;
  const sub = Math.max(1, Math.min(6, Math.ceil(dt / (1 / 120))));
  const h = dt / sub;
  for (let i = 0; i < sub; i++) {
    if (integrate(state, input, level, h)) break;
  }
  return state;
}

export function respawn(state, level) {
  const c = state.checkpoint;
  let nx = 0;
  let nz = 1;
  const upcoming = level.hoops.find((h, i) => !state.taken[i] && h.z > c.z + 2) || level.finish;
  if (upcoming) {
    nx = upcoming.x - c.x;
    nz = upcoming.z - c.z;
    const mag = Math.hypot(nx, nz) || 1;
    nx /= mag;
    nz /= mag;
  }
  state.x = c.x;
  state.y = c.y;
  state.z = c.z;
  state.vx = nx * 11;
  state.vy = 1.5;
  state.vz = nz * 11;
  state.yaw = Math.atan2(nx, nz);
  state.pitch = 0;
  state.invuln = 0.45;
  state.crashes += 1;
  state.time += 2.5;
  state.crashed = false;
}

function blocked(x, y, z, shapes) {
  return sphereHits(x, y, z, CAR.radius + 0.45, shapes);
}

export function botIntent(state, level) {
  const input = blankInput();
  const rail = [level.start, ...level.hoops, level.finish];
  let target = pointOnPath(rail, state.z + 22);
  for (let i = 0; i < level.hoops.length; i++) {
    const hoop = level.hoops[i];
    if (!state.taken[i] && hoop.z > state.z - 1 && hoop.z < state.z + 26) {
      target = hoop;
      break;
    }
  }
  if (state.z > level.hoops[level.hoops.length - 1].z - 4) target = level.finish;
  const dx = target.x - state.x;
  const dy = target.y - state.y;
  const dz = Math.max(6, target.z - state.z);
  const desiredYaw = Math.atan2(dx, Math.max(8, dz));
  let yawErr = desiredYaw - state.yaw;
  while (yawErr > Math.PI) yawErr -= Math.PI * 2;
  while (yawErr < -Math.PI) yawErr += Math.PI * 2;
  input.yaw = Math.max(-1, Math.min(1, yawErr * 2.4));
  input.pitch = Math.max(-1, Math.min(1, (dy * 0.8 - state.vy * 0.15) / 18));
  const wantVy = Math.max(-10, Math.min(12, dy * 1.15));
  if (state.vy < wantVy - 0.6) input.lift = 1;
  if (state.vy > wantVy + 0.7 && state.y > level.floor + 3) input.sink = 1;
  const wantVx = Math.max(-14, Math.min(14, dx * 1.25));
  if (state.vx < wantVx - 0.55) input.right = 1;
  if (state.vx > wantVx + 0.55) input.left = 1;
  const misaligned = Math.abs(dx) > 3.4 || Math.abs(dy) > 4 || (state.vz > 34 && Math.abs(dx) > 2.2);
  if (misaligned && state.vz > 20) {
    input.rear = 0;
    input.brake = 0.7;
  } else {
    input.rear = misaligned ? 0.45 : 1;
  }

  const look = Math.max(9, Math.min(26, state.vz * 0.48));
  const shapes = gather(level.solids, state.time);
  const ahead = blocked(state.x, state.y, state.z + look, shapes)
    || blocked(state.x, state.y, state.z + look * 0.45, shapes);
  if (ahead) {
    const options = [
      [0, 6], [0, -4], [7, 1], [-7, 1], [6, 5], [-6, 5], [0, 10], [0, -7], [11, 2], [-11, 2],
    ];
    let pick = null;
    for (const [ox, oy] of options) {
      const y = state.y + oy;
      if (y < level.floor + 2.2) continue;
      if (level.ceiling && y > level.ceiling - 2) continue;
      if (Math.abs(state.x + ox) > (level.boundsX ?? 34) - 1) continue;
      if (!blocked(state.x + ox, y, state.z + look, shapes)
        && !blocked(state.x + ox * 0.6, state.y + oy * 0.5, state.z + 4, shapes)) {
        pick = [ox, oy];
        break;
      }
    }
    if (pick) {
      input.rear = 0.4;
      if (pick[1] > 0.5) {
        input.lift = 1;
        input.sink = 0;
      }
      if (pick[1] < -0.5) {
        input.sink = 1;
        input.lift = 0;
      }
      if (pick[0] > 0.5) {
        input.right = 1;
        input.left = 0;
      }
      if (pick[0] < -0.5) {
        input.left = 1;
        input.right = 0;
      }
    } else {
      input.rear = 0;
      input.brake = 1;
      input.left = 0;
      input.right = 0;
      if (state.vy < 0.4) input.lift = 1;
      else input.lift = 0;
      input.sink = 0;
    }
  }
  if (state.y < level.floor + 2.5) {
    input.lift = 1;
    input.sink = 0;
  }
  return input;
}

export function runLevel(level, limit = 110) {
  const state = createState(level);
  const dt = 1 / 60;
  let steps = 0;
  const maxSteps = limit * 60;
  const crashZs = [];
  while (!state.finished && steps < maxSteps && state.crashes < 14) {
    const input = botIntent(state, level);
    step(state, input, level, dt);
    if (state.crashed) {
      crashZs.push(Math.round(state.z));
      respawn(state, level);
    }
    steps += 1;
  }
  return {
    id: level.id,
    finished: state.finished,
    time: state.time,
    crashes: state.crashes,
    hoops: state.hoops,
    hoopCount: level.hoops.length,
    z: state.z,
    crashZs,
  };
}
