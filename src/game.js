import { LEVELS, REGIONS, levelsIn, regionById } from './levels.js';
import { createState, step, respawn, botIntent } from './sim.js';
import { createAudio } from './audio.js';

const SAVE_KEY = 'roadster-flight-test-v1';

function loadSave() {
  try {
    return JSON.parse(localStorage.getItem(SAVE_KEY) || '{}');
  } catch {
    return {};
  }
}

function writeSave(data) {
  localStorage.setItem(SAVE_KEY, JSON.stringify(data));
}

export function formatTime(seconds) {
  if (seconds == null || !Number.isFinite(seconds)) return '—';
  const m = Math.floor(seconds / 60);
  const s = seconds - m * 60;
  return `${m}:${s.toFixed(1).padStart(4, '0')}`;
}

function starsFor(level, time, hoops, crashes) {
  const all = level.hoops.length;
  if (time <= level.par && hoops === all && crashes === 0) return 3;
  if (time <= level.par * 1.45 && hoops >= all - 1) return 2;
  return 1;
}

function starMarks(n) {
  return [1, 2, 3].map((i) => `<i class="${i <= n ? 'on' : ''}">◆</i>`).join('');
}

export function createGame({ renderer, world }) {
  const audio = createAudio();
  const params = new URLSearchParams(location.search);
  const useBot = params.has('bot');
  const held = new Set();
  const touch = new Set();
  let save = loadSave();
  let regionId = 'changi';
  let mode = 'menu';
  let level = null;
  let state = null;
  let input = blank();
  let countdown = 0;
  let crashLeft = 0;
  let clock = 0;
  let hints = [];

  const menu = document.querySelector('#menu');
  const hud = document.querySelector('#hud');
  const dialog = document.querySelector('#dialog');
  const fade = document.querySelector('#fade');
  const vignette = document.querySelector('#vignette');
  const banner = document.querySelector('#banner');

  function blank() {
    return { rear: 0, brake: 0, lift: 0, sink: 0, left: 0, right: 0, yaw: 0, pitch: 0 };
  }

  function renderMenu() {
    const region = regionById(regionId);
    document.documentElement.style.setProperty('--accent', region.accent);
    const levels = levelsIn(regionId);
    menu.innerHTML = `
      <div class="panel">
        <p class="kicker">Flight test</p>
        <h1>Roadster</h1>
        <p class="lede">The flying Roadster. Ten cold-gas thrusters: four in the tail, four under the belly, two in the nose.</p>
        <div class="regions">
          ${REGIONS.map((r) => `<button type="button" data-region="${r.id}" class="${r.id === regionId ? 'active' : ''}"><strong>${r.name}</strong><span>${r.line}</span></button>`).join('')}
        </div>
        <dl class="keys">
          <dt>W</dt><dd>Rear thrust</dd>
          <dt>Space</dt><dd>Belly lift</dd>
          <dt>A / D</dt><dd>Side thrust</dd>
          <dt>Arrows</dt><dd>Nose up, down, and yaw</dd>
          <dt>S / Shift</dt><dd>Brake / sink</dd>
        </dl>
        <div class="sheet-head"><strong>${region.place}</strong><p>Par time is a clean run</p></div>
        <ol class="levels">
          ${levels.map((entry) => {
            const best = save[entry.id];
            return `<li><button type="button" data-level="${entry.id}">
              <span class="idx">${String(entry.index).padStart(2, '0')}</span>
              <span><b>${entry.name}</b><small>${entry.summary}</small></span>
              <span class="meta">${best ? formatTime(best.time) : '—'}<br><span class="stars">${starMarks(best?.stars || 0)}</span></span>
            </button></li>`;
          }).join('')}
        </ol>
      </div>`;
  }

  function showDialog(html) {
    dialog.innerHTML = html;
    dialog.hidden = false;
  }

  function hideDialog() {
    dialog.hidden = true;
    dialog.innerHTML = '';
  }

  function transition(fn) {
    fade.classList.add('on');
    setTimeout(() => {
      fn();
      fade.classList.remove('on');
    }, 260);
  }

  function beginLevel(id) {
    audio.unlock();
    audio.click();
    const next = LEVELS.find((entry) => entry.id === id);
    if (!next) return;
    transition(() => {
      level = next;
      state = createState(level);
      world.loadLevel(level);
      mode = 'countdown';
      countdown = 2.4;
      crashLeft = 0;
      hideDialog();
      menu.hidden = true;
      hud.hidden = false;
      vignette.classList.remove('hit');
      const region = regionById(level.region);
      document.documentElement.style.setProperty('--accent', region.accent);
      document.querySelector('#eyebrow').textContent = `${region.name}  ·  ${String(level.index).padStart(2, '0')}`;
      document.querySelector('#levelName').textContent = level.name;
      banner.textContent = '3';
      banner.classList.add('show');
      hints = level.index === 1 && level.region === 'changi'
        ? [
          { id: 'rear', text: 'Hold W — rear thrust', done: false },
          { id: 'lift', text: 'Hold Space — belly lift', done: false },
          { id: 'side', text: 'A and D — side thrust', done: false },
        ]
        : [];
      renderHints();
    });
  }

  function renderHints() {
    const list = document.querySelector('#hints');
    list.innerHTML = hints.map((hint) => `<li class="${hint.done ? 'done' : ''}">${hint.text}</li>`).join('');
  }

  function openMenu() {
    transition(() => {
      mode = 'menu';
      level = null;
      state = menuState();
      world.loadMenu(regionId);
      hud.hidden = true;
      menu.hidden = false;
      hideDialog();
      banner.classList.remove('show');
      vignette.classList.remove('hit');
      renderMenu();
    });
  }

  function menuState() {
    return { x: 0, y: 2.2, z: 6, vx: 0, vy: 0, vz: 0, yaw: 0, pitch: 0, taken: [], time: 0 };
  }

  function finishLevel() {
    mode = 'results';
    audio.finish();
    const stars = starsFor(level, state.time, state.hoops, state.crashes);
    const prev = save[level.id];
    const record = !prev || state.time < prev.time;
    save[level.id] = {
      time: record ? state.time : prev.time,
      stars: Math.max(stars, prev?.stars || 0),
      hoops: state.hoops,
      crashes: state.crashes,
    };
    writeSave(save);
    const next = LEVELS.find((entry) => entry.region === level.region && entry.index === level.index + 1);
    showDialog(`
      <div class="card">
        <p class="kicker">Level clear</p>
        <h3>${level.name}</h3>
        <p>Time ${formatTime(state.time)} · par ${formatTime(level.par)}</p>
        <p>Rings ${state.hoops}/${level.hoops.length} · contact ${state.crashes}</p>
        <p class="stars">${starMarks(stars)}</p>
        <div class="row">
          <button type="button" data-act="retry">Retry</button>
          ${next ? `<button type="button" class="primary" data-act="next" data-id="${next.id}">Next</button>` : ''}
          <button type="button" data-act="menu">Levels</button>
        </div>
      </div>`);
  }

  function pause() {
    if (mode !== 'fly') return;
    mode = 'pause';
    showDialog(`
      <div class="card">
        <p class="kicker">Hold</p>
        <h3>${level.name}</h3>
        <p>W rear · Space lift · A/D sides · arrows nose · Shift sink · S brake</p>
        <div class="row">
          <button type="button" class="primary" data-act="resume">Resume</button>
          <button type="button" data-act="retry">Retry</button>
          <button type="button" data-act="menu">Levels</button>
        </div>
      </div>`);
  }

  function readInput() {
    const next = blank();
    if (held.has('KeyW') || touch.has('rear')) next.rear = 1;
    if (held.has('KeyS')) next.brake = 1;
    if (held.has('Space') || touch.has('lift')) next.lift = 1;
    if (held.has('ShiftLeft') || held.has('ShiftRight') || touch.has('sink')) next.sink = 1;
    if (held.has('KeyA') || touch.has('left')) next.left = 1;
    if (held.has('KeyD') || touch.has('right')) next.right = 1;
    if (held.has('ArrowUp') || touch.has('pitchUp')) next.pitch += 1;
    if (held.has('ArrowDown') || touch.has('pitchDn')) next.pitch -= 1;
    if (held.has('ArrowLeft') || held.has('KeyQ') || touch.has('yawL')) next.yaw -= 1;
    if (held.has('ArrowRight') || held.has('KeyE') || touch.has('yawR')) next.yaw += 1;
    const pads = navigator.getGamepads?.() || [];
    const pad = pads[0];
    if (pad) {
      if ((pad.buttons[7]?.value || 0) > 0.25) next.rear = 1;
      if ((pad.buttons[6]?.value || 0) > 0.25) next.brake = 1;
      if (pad.buttons[0]?.pressed) next.lift = 1;
      if (pad.buttons[1]?.pressed) next.sink = 1;
      if (pad.axes[0] < -0.28) next.left = 1;
      if (pad.axes[0] > 0.28) next.right = 1;
      if (Math.abs(pad.axes[1]) > 0.28) next.pitch += -pad.axes[1];
      if (Math.abs(pad.axes[2] || 0) > 0.28) next.yaw += pad.axes[2];
    }
    next.pitch = Math.max(-1, Math.min(1, next.pitch));
    next.yaw = Math.max(-1, Math.min(1, next.yaw));
    if (useBot && state && level && mode === 'fly') return botIntent(state, level);
    return next;
  }

  function updateHud() {
    if (!state || !level) return;
    document.querySelector('#timer').textContent = formatTime(state.time);
    document.querySelector('#ringCount').textContent = `${state.hoops}/${level.hoops.length}`;
    const speed = Math.hypot(state.vx, state.vy, state.vz);
    document.querySelector('#spd').textContent = speed.toFixed(0);
    document.querySelector('#alt').textContent = Math.max(0, state.y).toFixed(0);
    const span = Math.max(1, level.finish.z);
    document.querySelector('#progress').style.width = `${Math.max(0, Math.min(100, (state.z / span) * 100))}%`;
    document.querySelector('#ind-rear').classList.toggle('on', input.rear > 0);
    document.querySelector('#ind-lift').classList.toggle('on', input.lift > 0);
    document.querySelector('#ind-left').classList.toggle('on', input.left > 0);
    document.querySelector('#ind-right').classList.toggle('on', input.right > 0);
  }

  function tick(dt) {
    clock += dt;
    if (mode === 'menu') {
      input = { ...blank(), lift: 0.45, rear: 0.25 };
      world.sync({ mode, state: state || menuState(), input, dt, time: clock, crash: false });
      return;
    }
    if (mode === 'countdown') {
      countdown -= dt;
      const n = Math.ceil(countdown / 0.8);
      banner.textContent = n > 0 ? String(n) : 'Fly';
      if (countdown <= 0) {
        mode = 'fly';
        banner.classList.remove('show');
      }
      world.sync({ mode, state, input: blank(), dt, time: clock, crash: false });
      updateHud();
      return;
    }
    if (mode === 'pause' || mode === 'results') {
      world.sync({ mode, state, input: blank(), dt: 0, time: clock, crash: false });
      return;
    }
    if (mode === 'crash') {
      crashLeft -= dt;
      world.sync({ mode, state, input: blank(), dt, time: clock, crash: true });
      if (crashLeft <= 0) {
        respawn(state, level);
        mode = 'fly';
        vignette.classList.remove('hit');
        banner.classList.remove('show');
      }
      return;
    }
    if (mode === 'fly') {
      input = readInput();
      if (input.rear) hints.forEach((h) => { if (h.id === 'rear') h.done = true; });
      if (input.lift) hints.forEach((h) => { if (h.id === 'lift') h.done = true; });
      if (input.left || input.right) hints.forEach((h) => { if (h.id === 'side') h.done = true; });
      if (hints.some((h) => h.done)) renderHints();
      if (hints.length && hints.every((h) => h.done)) {
        hints = [];
        renderHints();
      }
      step(state, input, level, dt);
      audio.update(input, Math.hypot(state.vx, state.vy, state.vz));
      if (state.signals.includes('hoop')) audio.hoop();
      if (state.signals.includes('crash')) {
        audio.crash();
        mode = 'crash';
        crashLeft = 0.7;
        vignette.classList.add('hit');
        banner.textContent = 'Contact  +2.5s';
        banner.classList.add('show');
      } else if (state.signals.includes('finish')) {
        world.sync({ mode, state, input, dt, time: clock, crash: false });
        updateHud();
        finishLevel();
        return;
      }
      world.sync({ mode, state, input, dt, time: clock, crash: mode === 'crash' });
      updateHud();
    }
  }

  let last = performance.now();
  function frame(now) {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    tick(dt);
    world.render();
    requestAnimationFrame(frame);
  }

  function onKey(e, down) {
    if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault();
    if (down) held.add(e.code);
    else held.delete(e.code);
    if (!down) return;
    audio.unlock();
    if (mode === 'menu') {
      if (e.code === 'BracketRight') {
        regionId = 'dubai';
        world.loadMenu(regionId);
        renderMenu();
      }
      if (e.code === 'BracketLeft') {
        regionId = 'changi';
        world.loadMenu(regionId);
        renderMenu();
      }
      const list = levelsIn(regionId);
      const num = { Digit1: 1, Digit2: 2, Digit3: 3, Digit4: 4, Digit5: 5, Digit6: 6, Digit7: 7, Digit8: 8, Digit9: 9, Digit0: 10 }[e.code];
      if (num) {
        const entry = list.find((item) => item.index === num);
        if (entry) beginLevel(entry.id);
      }
    }
    if (e.code === 'Escape') {
      if (mode === 'fly') pause();
      else if (mode === 'pause') {
        hideDialog();
        mode = 'fly';
      }
    }
    if (e.code === 'KeyR' && (mode === 'fly' || mode === 'crash' || mode === 'pause' || mode === 'results')) {
      beginLevel(level.id);
    }
    if (e.code === 'KeyM') audio.toggleMute();
  }

  menu.addEventListener('click', (e) => {
    const regionBtn = e.target.closest('[data-region]');
    if (regionBtn) {
      regionId = regionBtn.dataset.region;
      audio.unlock();
      audio.click();
      world.loadMenu(regionId);
      renderMenu();
      return;
    }
    const levelBtn = e.target.closest('[data-level]');
    if (levelBtn) beginLevel(levelBtn.dataset.level);
  });

  dialog.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-act]');
    if (!btn) return;
    audio.unlock();
    if (btn.dataset.act === 'resume') {
      hideDialog();
      mode = 'fly';
    } else if (btn.dataset.act === 'retry') beginLevel(level.id);
    else if (btn.dataset.act === 'next') beginLevel(btn.dataset.id);
    else if (btn.dataset.act === 'menu') openMenu();
  });

  document.querySelector('#pauseBtn').addEventListener('click', () => {
    audio.unlock();
    pause();
  });

  document.querySelectorAll('#touch button').forEach((button) => {
    const key = button.dataset.k;
    const start = (e) => {
      e.preventDefault();
      touch.add(key);
      audio.unlock();
    };
    const end = (e) => {
      e.preventDefault();
      touch.delete(key);
    };
    button.addEventListener('pointerdown', start);
    button.addEventListener('pointerup', end);
    button.addEventListener('pointerleave', end);
    button.addEventListener('pointercancel', end);
  });

  window.addEventListener('keydown', (e) => onKey(e, true));
  window.addEventListener('keyup', (e) => onKey(e, false));
  window.addEventListener('resize', () => world.resize(window.innerWidth, window.innerHeight));

  return {
    start() {
      world.resize(window.innerWidth, window.innerHeight);
      state = menuState();
      const queryLevel = params.get('level');
      if (queryLevel && LEVELS.some((entry) => entry.id === queryLevel)) {
        regionId = queryLevel.startsWith('dubai') ? 'dubai' : 'changi';
        renderMenu();
        beginLevel(queryLevel);
      } else {
        world.loadMenu(regionId);
        renderMenu();
        fade.classList.add('on');
        requestAnimationFrame(() => fade.classList.remove('on'));
      }
      requestAnimationFrame(frame);
    },
  };
}
