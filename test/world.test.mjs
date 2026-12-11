import assert from 'node:assert/strict';
import { districtAt, landField, measureLand, roadWidthAt } from '../src/map.js';
import { LANDMARKS, buildingAabb, findSpawn, generateLot } from '../src/lots.js';
import { INTERIOR_TYPES, layoutInterior, reachable } from '../src/interiors.js';

const land = measureLand(100);
assert.ok(land.km2 > 120, `land area ${land.km2}`);
assert.ok(land.spanZ > 15, `north-south span ${land.spanZ}`);

let gaps = 0;
for (let z = -11000; z <= 7000; z += 40) {
  if (landField(-4000, z) > 0 && roadWidthAt(-4000, z) <= 0) gaps += 1;
}
assert.equal(gaps, 0, 'keys highway should stay on land');

const spawn = findSpawn();
assert.ok(landField(spawn.x, spawn.z) > 0, 'spawn on land');
assert.equal(roadWidthAt(spawn.x, spawn.z), 0, 'spawn is off the roadway');
assert.equal(districtAt(spawn.x, spawn.z), 'downtown');

for (const landmark of LANDMARKS) {
  assert.ok(landField(landmark.x, landmark.z) > 0, landmark.id);
  const lot = generateLot(Math.floor(landmark.x / 80), Math.floor(landmark.z / 80));
  assert.ok(lot.buildings.some((building) => building.id === landmark.id), landmark.id);
}

let badDoor = 0;
let buildings = 0;
for (let i = -8; i <= 8; i += 3) {
  for (let j = -8; j <= 20; j += 3) {
    const lot = generateLot(i, j);
    for (const building of lot.buildings) {
      buildings += 1;
      const box = buildingAabb(building);
      const inside =
        building.door.x > box.minX &&
        building.door.x < box.maxX &&
        building.door.z > box.minZ &&
        building.door.z < box.maxZ;
      if (inside || landField(building.door.x, building.door.z) <= 0) badDoor += 1;
    }
  }
}
assert.ok(buildings > 20, 'expected buildings');
assert.equal(badDoor, 0);

for (const type of INTERIOR_TYPES) {
  const layout = layoutInterior(type, { withElevator: true, floors: [{ id: 'street', label: 'Street', type: 'street' }] });
  const result = reachable(layout);
  assert.ok(result.ok, `${type} unreachable: ${(result.missed || []).join(', ')} ${result.reason || ''}`);
}

const again = generateLot(3, 5);
const once = generateLot(3, 5);
assert.equal(JSON.stringify(again.buildings), JSON.stringify(once.buildings));

console.log(`Verano Bay ${land.km2.toFixed(1)} km², ${buildings} sampled buildings, ${INTERIOR_TYPES.length} interiors`);
