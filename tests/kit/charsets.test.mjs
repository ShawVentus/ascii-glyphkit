// Pitfalls: (1) body glyphs read as sparse dots when the charset had . , : ; (2) a charset longer than the
// shader's per-set slot silently loses glyphs; (3) a glyph outside printable ASCII is not in the atlas;
// (4) a backslash ending a line inside a GLSL template literal becomes a line continuation and breaks the shader;
// (5) a game's own charsets must merge with, not replace, the ones the shader's fields need.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DEFAULT_CHARSETS, buildCharsets, SET_LEN, THIN } from '../../glyphkit/charsets.js';

const { S, SETS } = buildCharsets();
test('every default charset fits its slot and is printable ASCII', () => {
  for (const s of SETS) {
    assert.ok(s.length >= 1 && s.length <= SET_LEN, s);
    for (const ch of s) assert.ok(ch.charCodeAt(0) >= 32 && ch.charCodeAt(0) < 127, `${JSON.stringify(ch)} in ${s}`);
  }
});
test('solid surfaces use solid glyphs (no . , : ;)', () => {
  for (const k of ['BODY', 'WALL', 'METAL', 'BRICK', 'GLOW']) for (const ch of THIN) assert.ok(!DEFAULT_CHARSETS[k].includes(ch), `${ch} in ${k}`);
});
test('grass is drawn with dot-headed strokes (i ! l)', () => { assert.match(DEFAULT_CHARSETS.GRASS, /^[i!l|]+$/); });
test('the sets the shader needs exist (GROUND PATH WATER GRASS RAIN)', () => {
  for (const k of ['GROUND', 'PATH', 'WATER', 'GRASS', 'RAIN']) assert.ok(k in S, k);
});
test('game charsets add to the defaults and can override one', () => {
  const r = buildCharsets({ BODY: '#@', CARGO: '[]' });
  assert.equal(r.SETS[r.S.BODY], '#@'); assert.equal(r.SETS[r.S.CARGO], '[]'); assert.ok('GRASS' in r.S);
  assert.equal(r.S.GROUND, S.GROUND, 'built-in ids stay put');
});
test('no GLSL line ends with a backslash', () => {
  for (const f of ['shader.js', 'fields.js', 'debug.js']) {
    const src = readFileSync(new URL(`../../glyphkit/${f}`, import.meta.url), 'utf8');
    const shaders = src.match(/\/\* glsl \*\/`[\s\S]*?`;?/g) || [];
    for (const sh of shaders) sh.split('\n').forEach((line, i) => assert.ok(!/\\\s*$/.test(line), `${f} line ${i}: ${line}`));
  }
});
test('the shader source names no game (no lanterns, skirts, moons, houses)', () => {
  // the renderer must stay game-agnostic: every special effect is a material option, not a charset check
  const src = readFileSync(new URL('../../glyphkit/shader.js', import.meta.url), 'utf8') + readFileSync(new URL('../../glyphkit/index.js', import.meta.url), 'utf8');
  for (const w of ['LANTERN', 'SKIRT', 'uMoon', 'inBuilding', 'hero', 'enemy', 'dokkaebi']) assert.ok(!src.includes(w), `glyphkit mentions ${w}`);
});
// (6) two modules adding a set with the same name (weather DUST vs fx DUST): in an object literal the later key
// silently wins, so one of them draws the other's glyphs. Read the source: every key in DEFAULT_CHARSETS is unique.
test('no charset name is defined twice in DEFAULT_CHARSETS', () => {
  const src = readFileSync(new URL('../../glyphkit/charsets.js', import.meta.url), 'utf8');
  const body = src.slice(src.indexOf('export const DEFAULT_CHARSETS'), src.indexOf('};', src.indexOf('export const DEFAULT_CHARSETS')));
  const keys = [...body.matchAll(/^\s*([A-Z][A-Z0-9_]*)\s*:|,\s*([A-Z][A-Z0-9_]*)\s*:/gm)].map((m) => m[1] || m[2]);
  const dup = keys.filter((k, i) => keys.indexOf(k) !== i);
  assert.ok(keys.length >= Object.keys(DEFAULT_CHARSETS).length, `parsed ${keys.length} keys`);
  assert.deepEqual(dup, [], `defined twice: ${dup.join(', ')}`);
});
