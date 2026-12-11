export function hash2(a, b) {
  let t = Math.imul(a | 0, 374761393) + Math.imul(b | 0, 668265263);
  t = Math.imul(t ^ (t >>> 13), 1274126177);
  return t >>> 0;
}

export function hash3(a, b, c) {
  return hash2(hash2(a, b), c);
}

export function mulberry32(seed) {
  let s = seed >>> 0;
  return function rand() {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function pick(rng, list) {
  return list[Math.floor(rng() * list.length) % list.length];
}

export function range(rng, a, b) {
  return a + (b - a) * rng();
}
