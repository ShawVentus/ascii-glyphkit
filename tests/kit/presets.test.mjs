// Ground-cover and weather presets are plain data; a typo in one (a charset that does not exist, a glyph outside the
// atlas, a NaN colour) would only show up as an empty or black layer in the browser. Check them all here.
import test from 'node:test';
import assert from 'node:assert/strict';
import { COVER_PRESETS, WEATHER_PRESETS, WEATHER_ALIASES, coverOptions, weatherOptions, MOTIONS, DENSITIES } from '../../glyphkit/presets.js';
import { buildCharsets, SET_LEN } from '../../glyphkit/charsets.js';

const { S, SETS } = buildCharsets();
const finite3 = (c) => Array.isArray(c) && c.length === 3 && c.every((v) => Number.isFinite(v) && v >= 0);
const range = (r) => Array.isArray(r) && r.length === 2 && r.every(Number.isFinite) && r[0] <= r[1];
const printable = (s) => [...s].every((ch) => ch.charCodeAt(0) >= 32 && ch.charCodeAt(0) < 127);

test('the asked-for presets exist', () => {
  for (const k of ['grass', 'reeds', 'wheat', 'flowers', 'snow', 'sand', 'rubble', 'bones', 'cables', 'mushrooms', 'moss']) assert.ok(k in COVER_PRESETS, k);
  for (const k of ['rain', 'snow', 'embers', 'petals', 'fireflies', 'dust', 'digital']) assert.ok(k in WEATHER_PRESETS, k);
  for (const [a, b] of Object.entries(WEATHER_ALIASES)) assert.ok(b in WEATHER_PRESETS, a);
});
test('every cover preset: real charset, printable, fits its slot, finite colours and sizes, known motion/density', () => {
  for (const name of Object.keys(COVER_PRESETS)) {
    const o = coverOptions(name);
    assert.ok(o.set in S, `${name}: charset ${o.set}`);
    const str = SETS[S[o.set]];
    assert.ok(str.length >= 1 && str.length <= SET_LEN && printable(str), `${name}: ${str}`);
    if (o.colors !== null) { assert.equal(o.colors.length, 2, name); o.colors.forEach((c) => assert.ok(finite3(c), `${name} colour`)); }
    for (const k of ['width', 'height', 'lift']) assert.ok(range(o[k]), `${name}.${k}`);
    assert.ok(o.width[0] > 0 && o.height[0] > 0, name);
    for (const k of ['count', 'tile', 'densityScale', 'densityOffset', 'patch', 'heightK', 'sway', 'lean', 'twinkle', 'emissive', 'drift']) assert.ok(Number.isFinite(o[k]), `${name}.${k}`);
    assert.ok(o.count > 0 && o.count <= 120000 && o.tile >= 20, `${name}: count/tile`);
    assert.ok(o.motion in MOTIONS && o.density in DENSITIES, name);
    if (o.motion === 'drift') assert.ok(o.drift > 0, `${name}: drift motion needs a speed`);
  }
});
test('every weather preset: real charset, printable, finite colour/size/fall, strength in [0,1]', () => {
  for (const name of Object.keys(WEATHER_PRESETS)) {
    const o = weatherOptions(name);
    assert.ok(o.set in S, `${name}: charset ${o.set}`);
    const str = SETS[S[o.set]];
    assert.ok(str.length >= 1 && str.length <= SET_LEN && printable(str), `${name}: ${str}`);
    assert.ok(finite3(o.color), `${name} colour`);
    if (o.colors) o.colors.forEach((c) => assert.ok(finite3(c), `${name} colours`));
    assert.ok(o.size.length === 2 && o.size.every((v) => v > 0), name);
    for (const k of ['fall', 'slant', 'height', 'gain', 'cycle', 'head', 'columns', 'wander', 'blink']) assert.ok(Number.isFinite(o[k]), `${name}.${k}`);
    assert.ok(o.swirl.length === 2 && o.swirl.every(Number.isFinite), name);
    assert.ok(o.strength >= 0 && o.strength <= 1 && o.height > 0 && o.count > 0, name);
    assert.ok(['first', 'random'].includes(o.pick), name);
  }
});
test('emissive covers/weathers can bloom, lit ones cannot be asked to', () => {
  for (const k of ['cables', 'mushrooms']) assert.ok(COVER_PRESETS[k].emissive > 1, k);
  for (const k of ['embers', 'fireflies']) assert.ok(Math.max(...weatherOptions(k).color) * weatherOptions(k).gain > 1, k);
  for (const k of ['grass', 'snow', 'rubble', 'moss']) assert.equal(coverOptions(k).emissive, 0, k);
});
test('grass and rain presets keep the original look (same numbers as the old grassField / rainField)', () => {
  const g = coverOptions('grass');
  assert.deepEqual([g.set, g.tile, g.count, g.width, g.height, g.motion, g.density, g.sway, g.lean, g.heightK], ['GRASS', 44, 70000, [0.045, 0.075], [0.5, 1.2], 'sway', 'field', 1, 1.3, 1]);
  const r = weatherOptions('rain');
  assert.deepEqual([r.set, r.tile, r.count, r.size, r.fall, r.height, r.slant, r.pick, r.gain, r.fog, r.strength], ['RAIN', 30, 14000, [0.03, 0.42], 9, 10, 0.18, 'first', 0.85, 0, 0]);
});
test('options override a preset; unknown names fail loudly', () => {
  const o = coverOptions({ preset: 'snow', density: 'open', count: 5 });
  assert.equal(o.density, 'open'); assert.equal(o.count, 5); assert.equal(o.set, 'SNOW');
  assert.equal(coverOptions().preset, 'grass');
  assert.equal(weatherOptions('ash').preset, 'embers');
  assert.throws(() => coverOptions('lava')); assert.throws(() => weatherOptions('hail'));
  assert.throws(() => coverOptions({ preset: 'moss', motion: 'spin' })); assert.throws(() => coverOptions({ preset: 'moss', density: 'some' }));
  assert.equal(coverOptions({ set: 'ROCK' }).preset, null, 'custom cover from a charset alone');
});
