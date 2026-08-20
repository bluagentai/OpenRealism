// Regression test for the Long Room barrel-vault ceiling in library3d.js.
//
// Zero dependencies — runs with plain Node:  node tests/vault-geometry.test.mjs
//
// The barrel is a half-cylinder (openEnded) rotated so its axis runs along the
// corridor (Z). The vault must arch UP over the corridor:
//   - the arc's midpoint (apex) must be HIGHER than its ends (a dome, not a bowl),
//   - nothing may dip below the case-post tops (spring line),
//   - the vault must rise above the bookcases,
//   - the spring line must sit at the bookcase wall, not float wide outside it.
//
// The test parses the barrel construction straight out of library3d.js, so it
// stays in sync with the source. If the orientation regresses (the "upside-down
// ceiling / arched ceiling on the floor" bug), these assertions fail.

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
import path from 'node:path';

const src = readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'library3d.js'), 'utf8');

// --- extract constants + barrel parameters from the source ---
const num = (name) => {
  // constants live on one comma-separated line: const BD = 3.2, HX = 2.2, …
  const m = src.match(new RegExp(`(?:const|,)\\s*${name} = ([\\d.]+)`));
  assert.ok(m, `could not find "${name} = <number>" in library3d.js`);
  return parseFloat(m[1]);
};
const HX = num('HX');          // half-corridor width (bookcase wall x)
const CASE_H = num('CASE_H');  // case height

const geom = src.match(/CylinderGeometry\((HX \+ ([\d.]+)),\s*\1,\s*len \+ VEST,\s*\d+,\s*1,\s*true,\s*(-?Math\.PI \/ [\d.]+),\s*Math\.PI\)/);
assert.ok(geom, 'could not parse the barrel CylinderGeometry(radius, radius, len+VEST, seg, 1, true, thetaStart, PI)');
const R = HX + parseFloat(geom[2]);        // geom[2] = the radius delta after "HX +"
const thetaStart = evalPi(geom[3]);        // geom[3] = thetaStart

const rot = src.match(/barrel\.rotation\.set\((-?Math\.PI \/ [\d.]+),\s*0,\s*0\)/);
assert.ok(rot, 'could not parse barrel.rotation.set(<x>, 0, 0)');
const rotX = evalPi(rot[1]);

const pos = src.match(/barrel\.position\.set\(0,\s*([-\d.]+),\s*z/);
assert.ok(pos, 'could not parse barrel.position.set(0, <y>, z …)');
const cy = parseFloat(pos[1]);

// evalPi turns "Math.PI / 2" / "-Math.PI / 2" into a number.
function evalPi(s) {
  const m = s.match(/^(-?)Math\.PI \/ ([\d.]+)$/);
  if (!m) throw new Error(`unparseable angle literal: ${s}`);
  return (m[1] === '-' ? -1 : 1) * Math.PI / parseFloat(m[2]);
}
assert.ok(Math.abs(rotX - Math.PI / 2) < 1e-9, 'barrel must be rotated x = π/2 (axis along the corridor)');

// --- world-space profile of the vault cross-section ---
// A CylinderGeometry ring point at angle a is (R·sin a, 0, R·cos a) in local
// space. After rotation.x = π/2  (x, y, z) → (x, −z, y)  and the y-translation:
//   X(a) = R·sin a
//   Y(a) = cy − R·cos a
// (verified against three@0.160.0: apex 6.40 / rim 4.10 for the fixed build.)
const thetaEnd = thetaStart + Math.PI;
const Y = (a) => cy - R * Math.cos(a);
const thetaMid = (thetaStart + thetaEnd) / 2;
const midY = Y(thetaMid);      // the arc's midpoint
const edgeY = Y(thetaStart);   // both ends of the half-cylinder
let minY = Infinity, maxY = -Infinity;
for (let i = 0; i <= 200; i++) minY = Math.min(minY, Y(thetaStart + (i / 200) * Math.PI));
for (let i = 0; i <= 200; i++) maxY = Math.max(maxY, Y(thetaStart + (i / 200) * Math.PI));

const springY = CASE_H + 0.4; // top of the case posts

// --- assertions ---
// 1. Dome, not bowl: the arc's midpoint must sit clearly ABOVE its ends.
//    (Broken build: θ₀ = −π/2 → midY = cy − R ≈ 0.70, edgeY = cy ≈ 3.60 → fails.)
assert.ok(midY > edgeY + 0.5,
  `vault arches the wrong way: midpoint y=${midY.toFixed(2)} is not above the rim y=${edgeY.toFixed(2)} — ceiling dips toward the floor (thetaStart=${thetaStart.toFixed(2)})`);

// 2. Nothing may dip toward the floor: the lowest point of the vault stays at
//    or above the case-post tops (the spring line).
assert.ok(minY >= springY - 0.05,
  `vault dips below the spring line: min y=${minY.toFixed(2)} < case-post tops y=${springY}`);

// 3. The vault rises above the bookcases (a real ceiling, not a flat line at the case tops).
assert.ok(maxY > CASE_H + 0.5,
  `vault does not clear the cases: max y=${maxY.toFixed(2)} ≤ case height ${CASE_H}`);

// 4. The spring line sits at the bookcase wall (|x| = R at the rim), not floating
//    wide outside it — the vault should meet the walls.
assert.ok(R - HX < 0.5,
  `vault floats outside the walls: spring |x|=${R.toFixed(2)} is >0.5 beyond the bookcase wall x=${HX}`);

// 5. The spring line clears the books (tallest books ≈ top row + book height ≈ 3.44).
assert.ok(springY > 3.44, 'spring line sits above the tallest books');

console.log(`✓ barrel vault geometry OK  (θ₀=${thetaStart.toFixed(2)}, R=${R}, cy=${cy})`);
console.log(`  apex y=${maxY.toFixed(2)}   rim/spring y=${minY.toFixed(2)}   case tops y=${springY}`);