import * as THREE from 'three';
import { districtAt, districtName, landField, measureLand, roadWidthAt } from './map.js';
import { findSpawn, openNear } from './lots.js';
import { canWalk, layoutInterior } from './interiors.js';
import { bakeOverview, createInteriorView, createWorld, makeCar, makePerson, overviewPoint } from './city.js';

const PED_COLORS = [0xe07a5f, 0x355c6e, 0xf0c36a, 0x2c3338, 0xf4f1ea, 0x8e3d4a, 0x3d6ea8];

export function mountGame(root) {
  const canvas = root.querySelector('#view');
  const hud = {
    district: root.querySelector('#district'),
    place: root.querySelector('#place'),
    prompt: root.querySelector('#prompt'),
    speed: root.querySelector('#speed'),
    speedWrap: root.querySelector('#speed-wrap'),
    minimap: root.querySelector('#minimap'),
    clock: root.querySelector('#clock'),
    load: root.querySelector('#load'),
    loadStat: root.querySelector('#load-stat'),
    loadMap: root.querySelector('#load-map'),
    enter: root.querySelector('#enter'),
    map: root.querySelector('#map-screen'),
    mapCanvas: root.querySelector('#world-map'),
    mapTitle: root.querySelector('#map-title'),
    help: root.querySelector('#help'),
    elevator: root.querySelector('#elevator'),
    floors: root.querySelector('#floors'),
    fade: root.querySelector('#fade'),
  };

  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.08;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0xf0d2ae);
  scene.fog = new THREE.Fog(0xf0d2ae, 70, 520);
  const camera = new THREE.PerspectiveCamera(62, 1, 0.12, 8000);

  const sky = new THREE.Mesh(
    new THREE.SphereGeometry(3800, 24, 16),
    new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: {
        uTop: { value: new THREE.Color(0x7eb6e6) },
        uHor: { value: new THREE.Color(0xf0d2ae) },
      },
      vertexShader: 'varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
      fragmentShader:
        'varying vec3 vP; uniform vec3 uTop; uniform vec3 uHor; void main(){ float h = normalize(vP).y; gl_FragColor = vec4(mix(uHor, uTop, smoothstep(-0.02, 0.62, h)), 1.0); }',
    }),
  );
  scene.add(sky);

  const hemi = new THREE.HemisphereLight(0xffe2c4, 0x6d7a58, 0.9);
  const sun = new THREE.DirectionalLight(0xfff0d4, 2.35);
  sun.position.set(-320, 480, 180);
  scene.add(hemi, sun);
  const head = new THREE.SpotLight(0xfff1d0, 0, 36, 0.62, 0.45, 1.1);
  scene.add(head, head.target);

  const city = createWorld(scene);
  const interiors = createInteriorView(scene);

  const keys = new Set();
  const look = { yaw: 0.8, pitch: 0.32, dist: 6.4 };
  const player = { x: 0, z: 0, y: 0, vy: 0, yaw: 0.8 };
  const testMode = new URLSearchParams(location.search).has('test');
  let mode = 'world';
  let started = false;
  let night = false;
  let mapOpen = false;
  let helpOpen = false;
  let menuIndex = -1;
  let speed = 0;
  let vehicle = null;
  let freezeCam = false;
  let currentBuilding = null;
  let floorType = null;
  let saved = null;
  let fps = 60;
  let audio = null;
  const parkedMeshes = new Map();
  const peds = [];
  const pedGroup = new THREE.Group();
  scene.add(pedGroup);

  const playerCar = makeCar({ x: 0, z: 0, yaw: 0.4, color: 0xf4f1ea, kind: 'sport', uid: 'player' });
  scene.add(playerCar);
  const body = makePerson(0x2a6fdb);
  scene.add(body);

  function resize() {
    const w = canvas.clientWidth || window.innerWidth;
    const h = canvas.clientHeight || window.innerHeight;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }
  window.addEventListener('resize', resize);

  function applyLook() {
    const fogColor = night ? 0x1a2744 : 0xf0d2ae;
    const top = night ? 0x10182c : 0x7eb6e6;
    scene.background.setHex(fogColor);
    if (!scene.fog) scene.fog = new THREE.Fog(fogColor, 70, 520);
    scene.fog.color.setHex(fogColor);
    scene.fog.near = night ? 30 : 70;
    scene.fog.far = night ? 460 : 520;
    sky.material.uniforms.uTop.value.setHex(top);
    sky.material.uniforms.uHor.value.setHex(fogColor);
    hemi.color.setHex(night ? 0x223055 : 0xffe2c4);
    hemi.groundColor.setHex(night ? 0x1a1c18 : 0x6d7a58);
    hemi.intensity = night ? 0.38 : 0.9;
    sun.color.setHex(night ? 0x9eb4d8 : 0xfff0d4);
    sun.intensity = night ? 0.18 : 2.35;
    renderer.toneMappingExposure = night ? 0.72 : 1.08;
    city.stucco.emissiveIntensity = night ? 0.85 : 0.12;
    city.glass.emissiveIntensity = night ? 1.05 : 0.18;
    city.lampMat.emissiveIntensity = night ? 2.4 : 0.35;
    hud.clock.textContent = night ? 'Night' : 'Late day';
  }

  function blocked(x, z, radius) {
    if (mode === 'interior' && interiors.layout) return !canWalk(interiors.layout, x, z, radius);
    for (const building of city.colliders()) {
      if (
        x > building.x - building.w / 2 - radius &&
        x < building.x + building.w / 2 + radius &&
        z > building.z - building.d / 2 - radius &&
        z < building.z + building.d / 2 + radius
      ) {
        return true;
      }
    }
    return false;
  }

  function move(dx, dz, radius) {
    if (!blocked(player.x + dx, player.z, radius)) player.x += dx;
    if (!blocked(player.x, player.z + dz, radius)) player.z += dz;
  }

  function nearestDoor(maxDist) {
    let best = null;
    let bestD = maxDist;
    for (const door of city.doors()) {
      const d = Math.hypot(door.x - player.x, door.z - player.z);
      if (d < bestD) {
        bestD = d;
        best = door;
      }
    }
    return best;
  }

  function nearestCar(maxDist) {
    let best = playerCar;
    let bestD = Math.hypot(playerCar.position.x - player.x, playerCar.position.z - player.z);
    for (const mesh of parkedMeshes.values()) {
      const d = Math.hypot(mesh.position.x - player.x, mesh.position.z - player.z);
      if (d < bestD) {
        bestD = d;
        best = mesh;
      }
    }
    return bestD <= maxDist ? best : null;
  }

  function carFrontBlocked(x, z, yaw, length) {
    const points = [
      [x, z],
      [x + Math.sin(yaw) * length * 0.46, z + Math.cos(yaw) * length * 0.46],
    ];
    for (const [px, pz] of points) {
      if (landField(px, pz) <= 0) return true;
      if (blocked(px, pz, 0.7)) return true;
    }
    return false;
  }

  function syncParked() {
    const keep = new Set();
    if (vehicle && vehicle !== playerCar) keep.add(vehicle.userData.uid);
    for (const car of city.parked()) {
      if (Math.hypot(car.x - player.x, car.z - player.z) > 140) continue;
      if (vehicle && car.uid === vehicle.userData.uid) continue;
      keep.add(car.uid);
      if (!parkedMeshes.has(car.uid)) {
        const mesh = makeCar(car);
        scene.add(mesh);
        parkedMeshes.set(car.uid, mesh);
      }
    }
    for (const [uid, mesh] of parkedMeshes) {
      if (keep.has(uid)) continue;
      scene.remove(mesh);
      parkedMeshes.delete(uid);
    }
  }

  function ensureAudio() {
    if (audio || !started) return;
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const buffer = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    const noise = ctx.createBufferSource();
    noise.buffer = buffer;
    noise.loop = true;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 400;
    const gain = ctx.createGain();
    gain.gain.value = 0.015;
    noise.connect(filter).connect(gain).connect(ctx.destination);
    noise.start();
    const engine = ctx.createOscillator();
    engine.type = 'sawtooth';
    engine.frequency.value = 40;
    const engineGain = ctx.createGain();
    engineGain.gain.value = 0;
    const engineFilter = ctx.createBiquadFilter();
    engineFilter.type = 'lowpass';
    engineFilter.frequency.value = 180;
    engine.connect(engineFilter).connect(engineGain).connect(ctx.destination);
    engine.start();
    audio = { ctx, gain, engine, engineGain };
  }

  function fade(run) {
    hud.fade.classList.add('on');
    setTimeout(() => {
      try {
        run();
      } catch (err) {
        window.__verano.lastError = String(err && err.stack ? err.stack : err);
      }
      hud.fade.classList.remove('on');
    }, 160);
  }

  function enterBuilding(building) {
    fade(() => {
      const layout = layoutInterior(building.interior, {
        withElevator: Boolean(building.elevatorFloors),
        floors: building.elevatorFloors || [],
      });
      interiors.show(layout);
      saved = { x: player.x, z: player.z };
      currentBuilding = building;
      floorType = building.interior;
      mode = 'interior';
      player.x = layout.spawn.x;
      player.z = layout.spawn.z;
      player.y = 0;
      player.vy = 0;
      city.group.visible = false;
      pedGroup.visible = false;
      scene.fog = null;
    });
  }

  function leaveBuilding() {
    if (!currentBuilding) return;
    const door = currentBuilding.door;
    fade(() => {
      player.x = door.x;
      player.z = door.z;
      player.y = 0;
      mode = 'world';
      interiors.hide();
      currentBuilding = null;
      floorType = null;
      menuIndex = -1;
      hud.elevator.classList.add('hidden');
      city.group.visible = true;
      pedGroup.visible = true;
      scene.fog = new THREE.Fog(night ? 0x1a2744 : 0xf0d2ae, night ? 30 : 70, night ? 460 : 520);
      applyLook();
    });
  }

  function openElevator() {
    const floors = [...(currentBuilding?.elevatorFloors || []), { id: 'street', label: 'Street', type: 'street' }];
    hud.floors.innerHTML = '';
    floors.forEach((floor, index) => {
      const button = document.createElement('button');
      button.textContent = floor.label;
      button.addEventListener('click', () => chooseFloor(floor));
      if (index === 0) button.classList.add('active');
      hud.floors.appendChild(button);
    });
    menuIndex = 0;
    hud.elevator.classList.remove('hidden');
  }

  function chooseFloor(floor) {
    hud.elevator.classList.add('hidden');
    menuIndex = -1;
    if (!floor || floor.type === 'street') {
      leaveBuilding();
      return;
    }
    floorType = floor.type;
    fade(() => {
      const layout = layoutInterior(floor.type, {
        withElevator: true,
        floors: currentBuilding.elevatorFloors || [],
      });
      interiors.show(layout);
      player.x = layout.elevator?.x ?? layout.spawn.x;
      player.z = layout.elevator?.z ?? layout.spawn.z;
    });
  }

  function highlightFloor() {
    const buttons = [...hud.floors.children];
    buttons.forEach((button, index) => button.classList.toggle('active', index === menuIndex));
  }

  function interact() {
    if (mode === 'interior' && interiors.layout) {
      const layout = interiors.layout;
      const exitD = layout.exit ? Math.hypot(layout.exit.x - player.x, layout.exit.z - player.z) : 99;
      const elevD = layout.elevator ? Math.hypot(layout.elevator.x - player.x, layout.elevator.z - player.z) : 99;
      if (exitD < 1.8 && exitD <= elevD) leaveBuilding();
      else if (elevD < 1.8) openElevator();
      return;
    }
    const door = nearestDoor(2.15);
    if (door) enterBuilding(door.building);
  }

  function toggleVehicle() {
    if (mode !== 'world') return;
    if (vehicle) {
      const yaw = vehicle.rotation.y;
      player.x = vehicle.position.x + Math.cos(yaw) * 1.8;
      player.z = vehicle.position.z - Math.sin(yaw) * 1.8;
      player.y = 0;
      vehicle = null;
      speed = 0;
      return;
    }
    const car = nearestCar(2.8);
    if (!car) return;
    vehicle = car;
    speed = 0;
    look.yaw = car.rotation.y + Math.PI;
  }

  function travel(x, z) {
    if (mode !== 'world' || landField(x, z) <= 2) return;
    const spot = openNear(x, z) || { x, z };
    if (vehicle) {
      vehicle.position.set(spot.x, 0, spot.z);
      player.x = spot.x;
      player.z = spot.z;
    } else {
      player.x = spot.x;
      player.z = spot.z;
    }
    speed = 0;
    city.sync(x, z, false);
    for (let i = 0; i < 8; i++) city.pump();
  }

  function updatePeds(dt) {
    if (mode !== 'world') return;
    while (peds.length < 14) {
      const ped = { mesh: makePerson(PED_COLORS[peds.length % PED_COLORS.length]), yaw: Math.random() * Math.PI * 2, speed: 1.1 + Math.random() };
      pedGroup.add(ped.mesh);
      peds.push(ped);
      respawnPed(ped);
    }
    for (const ped of peds) {
      const nx = ped.mesh.position.x + Math.sin(ped.yaw) * ped.speed * dt;
      const nz = ped.mesh.position.z + Math.cos(ped.yaw) * ped.speed * dt;
      const far = Math.hypot(ped.mesh.position.x - player.x, ped.mesh.position.z - player.z) > 90;
      if (far || landField(nx, nz) <= 0 || blocked(nx, nz, 0.4) || Math.random() < dt * 0.15) {
        if (far || landField(nx, nz) <= 0) respawnPed(ped);
        else ped.yaw += Math.PI * (0.5 + Math.random() * 0.5);
      } else {
        ped.mesh.position.x = nx;
        ped.mesh.position.z = nz;
        ped.mesh.rotation.y = ped.yaw;
      }
    }
  }

  function respawnPed(ped) {
    for (let i = 0; i < 8; i++) {
      const angle = Math.random() * Math.PI * 2;
      const dist = 18 + Math.random() * 50;
      const x = player.x + Math.sin(angle) * dist;
      const z = player.z + Math.cos(angle) * dist;
      if (landField(x, z) > 4 && !blocked(x, z, 0.4)) {
        ped.mesh.position.set(x, 0, z);
        ped.yaw = Math.random() * Math.PI * 2;
        return;
      }
    }
  }

  function updateMinimap() {
    const map = hud.minimap;
    const ctx = map.getContext('2d');
    const w = map.width;
    const h = map.height;
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = 'rgba(20, 24, 22, 0.72)';
    ctx.fillRect(0, 0, w, h);
    const span = 180;
    const cx = vehicle ? vehicle.position.x : player.x;
    const cz = vehicle ? vehicle.position.z : player.z;
    const step = 6;
    for (let y = 0; y < h; y += 3) {
      const z = cz + ((y / h) - 0.5) * span;
      for (let x = 0; x < w; x += 3) {
        const wx = cx + ((x / w) - 0.5) * span;
        const road = roadWidthAt(wx, z);
        if (landField(wx, z) <= 0) ctx.fillStyle = '#1d6e86';
        else if (road >= 20) ctx.fillStyle = '#d7d2c6';
        else if (road > 0) ctx.fillStyle = '#8d928c';
        else if (districtAt(wx, z) === 'downtown' || districtAt(wx, z) === 'city') ctx.fillStyle = '#6d6a62';
        else ctx.fillStyle = '#3e6a45';
        ctx.fillRect(x, h - y, step, step);
      }
    }
    ctx.fillStyle = '#f4f1ea';
    ctx.beginPath();
    ctx.arc(w / 2, h / 2, 3.5, 0, Math.PI * 2);
    ctx.fill();
  }

  function updateHud() {
    if (mode === 'interior' && interiors.layout) {
      const room = interiors.layout.markers.reduce((best, marker) => {
        const d = Math.hypot(marker.x - player.x, marker.z - player.z);
        return d < best.d ? { d, name: marker.name } : best;
      }, { d: 99, name: currentBuilding?.name || 'Indoors' });
      hud.district.textContent = currentBuilding?.name || 'Indoors';
      hud.place.textContent = room.d < 8 ? room.name : 'Indoors';
      const layout = interiors.layout;
      const exitD = layout.exit ? Math.hypot(layout.exit.x - player.x, layout.exit.z - player.z) : 99;
      const elevD = layout.elevator ? Math.hypot(layout.elevator.x - player.x, layout.elevator.z - player.z) : 99;
      if (menuIndex >= 0) hud.prompt.textContent = '↑↓ choose a floor · Enter';
      else if (exitD < 1.8 && exitD <= elevD) hud.prompt.textContent = 'E · Leave';
      else if (elevD < 1.8) hud.prompt.textContent = 'E · Elevator';
      else hud.prompt.textContent = '';
      hud.speedWrap.classList.add('hidden');
      hud.minimap.classList.add('hidden');
      return;
    }
    hud.minimap.classList.remove('hidden');
    const district = districtAt(player.x, player.z);
    hud.district.textContent = districtName(district);
    hud.place.textContent = `${(player.x / 1000).toFixed(1)} km, ${(player.z / 1000).toFixed(1)} km`;
    if (vehicle) {
      hud.prompt.textContent = 'F · Get out';
      hud.speed.textContent = Math.round(Math.abs(speed) * 3.6).toString();
      hud.speedWrap.classList.remove('hidden');
    } else {
      const door = nearestDoor(2.15);
      const car = nearestCar(2.8);
      if (door) hud.prompt.textContent = `E · ${door.building.name}`;
      else if (car) hud.prompt.textContent = 'F · Drive';
      else hud.prompt.textContent = '';
      hud.speedWrap.classList.add('hidden');
    }
  }

  function frameCamera() {
    if (freezeCam) return;
    sky.position.set(player.x, 0, player.z);
    const focus = vehicle
      ? { x: vehicle.position.x, z: vehicle.position.z, yaw: vehicle.rotation.y + Math.PI }
      : { x: player.x, z: player.z, yaw: look.yaw };
    if (vehicle) look.yaw = THREE.MathUtils.damp(look.yaw, focus.yaw, 4, 0.016);
    const dist = mode === 'interior' ? 4.1 : vehicle ? 8.4 : look.dist;
    const pitch = mode === 'interior' ? Math.min(look.pitch, 0.7) : look.pitch;
    let cx = focus.x + Math.sin(look.yaw) * Math.cos(pitch) * dist;
    let cz = focus.z + Math.cos(look.yaw) * Math.cos(pitch) * dist;
    let cy = 1.45 + Math.sin(pitch) * dist + player.y;
    if (mode === 'interior' && interiors.layout) {
      const layout = interiors.layout;
      cx = THREE.MathUtils.clamp(cx, 0.4, layout.w - 0.4);
      cz = THREE.MathUtils.clamp(cz, 0.4, layout.d - 0.4);
      if (layout.ceiling) cy = Math.min(cy, layout.ceiling - 0.25);
    }
    camera.position.set(cx, Math.max(0.4, cy), cz);
    camera.lookAt(focus.x, 1.35 + player.y, focus.z);
  }

  let minimapTick = 0;
  let last = performance.now();

  function tick(now) {
    const dt = Math.min(0.05, (now - last) / 1000 || 0.016);
    last = now;
    fps = fps * 0.9 + (1 / Math.max(dt, 0.001)) * 0.1;
    if (started && menuIndex < 0 && !mapOpen) {
      if (vehicle && mode === 'world') {
        const drive = (keys.has('w') || keys.has('arrowup') ? 1 : 0) - (keys.has('s') || keys.has('arrowdown') ? 1 : 0);
        const steer = (keys.has('a') || keys.has('arrowleft') ? 1 : 0) - (keys.has('d') || keys.has('arrowright') ? 1 : 0);
        const onHighway = roadWidthAt(vehicle.position.x, vehicle.position.z) >= 20;
        const max = onHighway ? 58 : 42;
        if (drive > 0) speed = Math.min(max, speed + 16 * dt);
        else if (drive < 0) speed = Math.max(-11, speed - 26 * dt);
        else speed *= Math.max(0, 1 - 1.4 * dt);
        if (Math.abs(speed) > 0.4) {
          vehicle.rotation.y += steer * dt * 1.25 * Math.min(1, Math.abs(speed) / 7) * Math.sign(speed);
        }
        const yaw = vehicle.rotation.y;
        const nx = vehicle.position.x + Math.sin(yaw) * speed * dt;
        const nz = vehicle.position.z + Math.cos(yaw) * speed * dt;
        if (!carFrontBlocked(nx, nz, yaw, vehicle.userData.length || 4.4)) {
          vehicle.position.x = nx;
          vehicle.position.z = nz;
        } else speed *= 0.35;
        for (const wheel of vehicle.userData.wheels) wheel.rotation.x += speed * dt * 1.4;
        player.x = vehicle.position.x;
        player.z = vehicle.position.z;
        body.visible = false;
        if (audio) {
          audio.engine.frequency.value = 42 + Math.abs(speed) * 3.2;
          audio.engineGain.gain.value = Math.min(0.03, Math.abs(speed) * 0.0008);
        }
      } else if (!vehicle) {
        body.visible = mode === 'world';
        const forward = keys.has('w') || keys.has('arrowup');
        const back = keys.has('s') || keys.has('arrowdown');
        const left = keys.has('a') || keys.has('arrowleft');
        const right = keys.has('d') || keys.has('arrowright');
        let mx = 0;
        let mz = 0;
        const fx = -Math.sin(look.yaw);
        const fz = -Math.cos(look.yaw);
        const lx = Math.cos(look.yaw);
        const lz = -Math.sin(look.yaw);
        if (forward) {
          mx += fx;
          mz += fz;
        }
        if (back) {
          mx -= fx;
          mz -= fz;
        }
        if (left) {
          mx += lx;
          mz += lz;
        }
        if (right) {
          mx -= lx;
          mz -= lz;
        }
        const len = Math.hypot(mx, mz) || 1;
        const water = mode === 'world' && landField(player.x, player.z) <= 0;
        const pace = (keys.has('shift') ? 8.4 : 5.1) * (water ? 0.42 : 1);
        move((mx / len) * pace * dt, (mz / len) * pace * dt, 0.32);
        if (mode === 'world' && !water && player.y <= 0 && keys.has(' ')) player.vy = 6.2;
        player.vy += -22 * dt;
        player.y += player.vy * dt;
        if (player.y < 0 || mode === 'interior') {
          player.y = 0;
          player.vy = 0;
        }
        if (mx || mz) {
          player.yaw = Math.atan2(mx, mz);
          body.rotation.y = player.yaw;
        }
        body.position.set(player.x, player.y, player.z);
        if (audio) audio.engineGain.gain.value = 0;
      }
      if (vehicle) head.intensity = night ? 7 : 0;
      else head.intensity = 0;
      if (vehicle && night) {
        const yaw = vehicle.rotation.y;
        head.position.set(vehicle.position.x + Math.sin(yaw) * 2.2, 0.85, vehicle.position.z + Math.cos(yaw) * 2.2);
        head.target.position.set(vehicle.position.x + Math.sin(yaw) * 18, 0.6, vehicle.position.z + Math.cos(yaw) * 18);
      }
    }
    if (started) {
      if (mode === 'world') city.sync(player.x, player.z, false);
      city.pump();
      if (mode === 'world' && city.loaded) syncParked();
      updatePeds(dt);
      const people = interiors.group.userData.people || [];
      people.forEach((person, index) => {
        person.position.y = Math.sin(now * 0.002 + index) * 0.03;
      });
    }
    frameCamera();
    updateHud();
    minimapTick += dt;
    if (minimapTick > 0.25 && mode === 'world') {
      minimapTick = 0;
      updateMinimap();
    }
    renderer.render(scene, camera);
    requestAnimationFrame(tick);
  }

  function begin() {
    started = true;
    hud.load.classList.add('hidden');
    ensureAudio();
    if (!testMode) canvas.requestPointerLock?.();
    applyLook();
  }

  window.addEventListener('keydown', (event) => {
    const key = event.key.toLowerCase();
    keys.add(key);
    if ([' ', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'].includes(key)) event.preventDefault();
    if (event.repeat || !started) return;
    if (key === 'e') interact();
    if (key === 'f') toggleVehicle();
    if (key === 'n') {
      night = !night;
      applyLook();
    }
    if (key === 'm' && mode === 'world') {
      mapOpen = !mapOpen;
      hud.map.classList.toggle('hidden', !mapOpen);
    }
    if (key === 'h' || key === '?') {
      helpOpen = !helpOpen;
      hud.help.classList.toggle('hidden', !helpOpen);
    }
    if (key === 'escape') {
      menuIndex = -1;
      hud.elevator.classList.add('hidden');
      mapOpen = false;
      hud.map.classList.add('hidden');
    }
    if (menuIndex >= 0) {
      const buttons = [...hud.floors.children];
      if (key === 'arrowup') menuIndex = (menuIndex + buttons.length - 1) % buttons.length;
      if (key === 'arrowdown') menuIndex = (menuIndex + 1) % buttons.length;
      highlightFloor();
      if (key === 'enter') chooseFloor([...(currentBuilding?.elevatorFloors || []), { type: 'street' }][menuIndex]);
    }
  });
  window.addEventListener('keyup', (event) => keys.delete(event.key.toLowerCase()));
  canvas.addEventListener('click', () => {
    if (started && !testMode) canvas.requestPointerLock?.();
  });
  window.addEventListener('mousemove', (event) => {
    if (!started || document.pointerLockElement !== canvas) return;
    look.yaw -= event.movementX * 0.003;
    look.pitch = THREE.MathUtils.clamp(look.pitch + event.movementY * 0.0022, 0.18, 1.15);
  });
  window.addEventListener('wheel', (event) => {
    look.dist = THREE.MathUtils.clamp(look.dist + Math.sign(event.deltaY) * 0.6, 3.5, 14);
  }, { passive: true });

  hud.enter.addEventListener('click', begin);
  root.querySelector('#close-help').addEventListener('click', () => {
    helpOpen = false;
    hud.help.classList.add('hidden');
  });
  hud.mapCanvas.addEventListener('click', (event) => {
    const point = overviewPoint(hud.mapCanvas, event);
    travel(point.x, point.z);
    mapOpen = false;
    hud.map.classList.add('hidden');
  });

  function parkOnRoad(x, z) {
    for (let r = 4; r <= 22; r += 2) {
      for (let a = 0; a < 12; a++) {
        const px = x + Math.cos((a / 12) * Math.PI * 2) * r;
        const pz = z + Math.sin((a / 12) * Math.PI * 2) * r;
        if (roadWidthAt(px, pz) < 8 || landField(px, pz) <= 0) continue;
        const i = Math.round(px / 80);
        const j = Math.round(pz / 80);
        const vertical = Math.abs(px - i * 80) <= Math.abs(pz - j * 80);
        if (vertical) return { x: i * 80, z: pz, yaw: 0 };
        return { x: px, z: j * 80, yaw: Math.PI / 2 };
      }
    }
    return { x: x + 4, z, yaw: Math.PI / 2 };
  }

  const spawn = findSpawn();
  player.x = spawn.x;
  player.z = spawn.z;
  const parked = parkOnRoad(spawn.x, spawn.z);
  playerCar.position.set(parked.x, 0, parked.z);
  playerCar.rotation.y = parked.yaw;
  body.position.set(spawn.x, 0, spawn.z);
  hud.enter.disabled = true;
  hud.loadStat.textContent = 'Drawing the coast…';
  requestAnimationFrame(tick);

  setTimeout(() => {
    const land = measureLand(140);
    bakeOverview(hud.loadMap);
    const mapCtx = hud.mapCanvas.getContext('2d');
    mapCtx.drawImage(hud.loadMap, 0, 0, hud.mapCanvas.width, hud.mapCanvas.height);
    hud.loadStat.textContent = `${land.km2.toFixed(0)} km² of coast · ${land.spanX.toFixed(0)} by ${land.spanZ.toFixed(0)} km · every door opens`;
    hud.mapTitle.textContent = `Verano Bay · ${land.km2.toFixed(0)} km²`;
    city.sync(spawn.x, spawn.z, true);
    applyLook();
    resize();
    hud.enter.disabled = false;
    if (testMode) begin();
  }, 40);

  window.__verano = {
    teleport: travel,
    place(x, z) {
      player.x = x;
      player.z = z;
    },
    enterNearest(maxDist = 25) {
      const door = nearestDoor(maxDist);
      if (!door) return null;
      enterBuilding(door.building);
      return door.building.name;
    },
    leave: leaveBuilding,
    state: () => ({
      ready: started,
      mode,
      x: player.x,
      z: player.z,
      interior: mode === 'interior' ? floorType : null,
      name: currentBuilding?.name || null,
      district: districtName(districtAt(player.x, player.z)),
      chunks: city.loaded,
      fps: Math.round(fps),
      inCar: Boolean(vehicle),
      speed: Math.round(Math.abs(speed) * 3.6),
      car: Math.hypot(playerCar.position.x - player.x, playerCar.position.z - player.z),
      carX: playerCar.position.x,
      carZ: playerCar.position.z,
      carYaw: playerCar.rotation.y,
      error: window.__verano?.lastError || null,
      doors: city.doors().length,
    }),
    freeze(x, y, z, lx, ly, lz) {
      freezeCam = true;
      camera.position.set(x, y, z);
      camera.lookAt(lx, ly, lz);
    },
  };

  return { resize };
}
