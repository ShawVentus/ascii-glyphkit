// Unit tests for the DOM-free rules in ../logic.js (run by `npm test`, no browser needed).
// Pattern for your game: move any rule you want to test (movement, damage, scoring, spawning) into logic.js.
import test from 'node:test';
import assert from 'node:assert/strict';
import { layout, moveStep, HOUSE, SPEED, WADE } from '../logic.js';

const F = layout('third');
const walk = (x, z, move, secs) => { const P = { x, z, yaw: 0, walk: 0 }; for (let i = 0; i < secs * 60; i++) moveStep(P, move, 1 / 60, F, 'third'); return P; };
test('walking right moves +x at SPEED', () => { const P = walk(0, 6, [1, 0], 1); assert.ok(Math.abs(P.x - SPEED) < 0.01, `${P.x}`); });
test('water slows the walker', () => { const P = walk(4, 3, [1, 0], 0.5); assert.ok(Math.abs(P.x - 4 - SPEED * WADE * 0.5) < 0.05, `${P.x}`); });
test('the house blocks', () => { const P = walk(HOUSE[0], 0, [0, 1], 3); assert.ok(P.z > HOUSE[1] + HOUSE[3] / 2, `z ${P.z}`); });
