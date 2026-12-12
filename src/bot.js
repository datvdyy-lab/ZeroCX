import { selfCheck, validateLevel } from './course.js';
import { LEVELS } from './levels.js';
import { runLevel } from './sim.js';

const math = selfCheck();
if (math) {
  console.error('self-check failed:', math);
  process.exit(1);
}

let failed = 0;
for (const level of LEVELS) {
  const gate = validateLevel(level);
  if (!gate.ok) {
    failed += 1;
    console.error('INVALID', level.id, gate.reason);
    continue;
  }
  const run = runLevel(level);
  const flag = run.finished ? 'ok' : 'FAIL';
  console.log(
    `${flag}  ${level.id.padEnd(12)}  ${run.time.toFixed(1)}s  crashes ${run.crashes}  hoops ${run.hoops}/${run.hoopCount}  z ${run.z.toFixed(0)}  [${run.crashZs.slice(0, 8).join(',')}]`,
  );
  if (!run.finished) failed += 1;
}

if (failed) {
  console.error(`${failed} level(s) failed`);
  process.exit(1);
}
console.log(`all ${LEVELS.length} levels clear`);
