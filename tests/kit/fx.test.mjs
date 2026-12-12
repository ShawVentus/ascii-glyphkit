// FX presets (glyphkit/fx.js): every preset must emit sane particles through pool.emit only,
// repeat exactly for the same seed, scale with opts.count, and emitters must go quiet once stopped.
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeFx, fxCatalogue, FX_CHARSETS } from '../../glyphkit/fx.js';
import { makeRng } from '../../glyphkit/sim.js';
import { buildCharsets } from '../../glyphkit/charsets.js';

function rig(seed = 7, extra = {}) {
  const log = [];
  const pool = { emit: (...a) => { log.push(a); return log.length - 1; } };
  const kit = { rnd: makeRng(seed), S: buildCharsets(extra).S, ripple() { kit.ripples++; }, ripples: 0 };
  return { fx: makeFx(kit, pool), log, kit };
}
const at = { x: 0, y: 0.5, z: 0 };
function run(name, kind, seed = 7, o = {}, extra) {
  const r = rig(seed, extra);
  if (kind === 'burst') r.fx.burst(name, 0, 0.5, 0, o);
  else { const em = r.fx.emitter(name, { ...at, ...o }); for (let i = 0; i < 60; i++) em.setPosition(i * 0.03, 0.5, 0).update(1 / 60); }
  return r;
}
const cat = fxCatalogue();
const names = Object.keys(cat);
const kindOf = (n) => (cat[n].kind === 'emitter' ? 'emitter' : 'burst');

test('catalogue lists at least 20 presets with kind/about', () => {
  assert.ok(names.length >= 20, names.join());
  for (const n of names) { assert.ok(['burst', 'emitter', 'both'].includes(cat[n].kind), n); assert.ok(cat[n].about, n); }
});

test('every preset emits finite particles with a valid charset', () => {
  const { kit } = rig();
  const ids = new Set(Object.values(kit.S));
  for (const n of names) for (const kind of new Set([kindOf(n), 'burst'])) {
    const { log } = run(n, kind);
    assert.ok(log.length > 0, `${n}/${kind} emitted nothing`);
    for (const a of log) {
      const [x, y, z, vx, vy, vz, life, col, set, size, grav = 0, drag = 0] = a;
      for (const v of [x, y, z, vx, vy, vz, life, size, grav, drag, ...col]) assert.ok(Number.isFinite(v), `${n}: ${a}`);
      assert.ok(life > 0 && size > 0, `${n}: life/size ${life}/${size}`);
      assert.equal(col.length, 3, n);
      assert.ok(typeof set === 'string' ? set in kit.S : ids.has(set), `${n}: set ${set}`);
    }
  }
});

test('same seed -> identical emits; other seed -> different', () => {
  for (const n of names) {
    const a = run(n, kindOf(n), 11).log, b = run(n, kindOf(n), 11).log, c = run(n, kindOf(n), 12).log;
    assert.deepEqual(a, b, n);
    assert.notDeepEqual(a, c, n);
  }
});

test('burst counts scale with opts.count', () => {
  for (const n of names.filter((n) => cat[n].kind !== 'emitter' && n !== 'lightning' && n !== 'trail')) {
    const one = run(n, 'burst', 3).log.length, three = run(n, 'burst', 3, { count: 3 }).log.length;
    assert.ok(three > one * 1.8, `${n}: ${one} -> ${three}`);
  }
});

test('emitters stop emitting once stopped', () => {
  for (const n of names) {
    const r = rig(5);
    const em = r.fx.emitter(n, { ...at, every: 0.2 });
    for (let i = 0; i < 60; i++) em.setPosition(i * 0.03, 0.5, 0).update(1 / 60);
    assert.ok(r.log.length > 0, n);
    em.stop(); const k = r.log.length;
    for (let i = 0; i < 120; i++) em.setPosition(2 + i * 0.03, 0.5, 0).update(1 / 60);
    assert.equal(r.log.length, k, n);
  }
});

test('trail fills the path it moved along and is silent when still', () => {
  const r = rig(); const em = r.fx.emitter('trail', at);
  for (let i = 0; i < 10; i++) em.update(1 / 60);
  assert.equal(r.log.length, 0);
  em.setPosition(1.2, 0.5, 0).update(1 / 60);
  assert.ok(r.log.length >= 15 && r.log.every((a) => a[0] >= -0.05 && a[0] <= 1.25), String(r.log.length));
});

test('scale and color options reach the pool', () => {
  const a = run('sparks', 'burst', 9).log, b = run('sparks', 'burst', 9, { scale: 2, color: [0.1, 0.2, 0.3] }).log;
  assert.equal(a.length, b.length);
  assert.ok(Math.abs(b[0][9] - a[0][9] * 2) < 1e-9, 'size scaled');
  assert.deepEqual(b[0][7], [0.1, 0.2, 0.3]);
});

test('preferred sets ship by default; fallbacks only for a kit without them', () => {
  const rich = run('fire', 'emitter').log;
  assert.ok(Object.keys(FX_CHARSETS).every((k) => k in buildCharsets().S), 'FX sets are part of DEFAULT_CHARSETS');
  assert.ok(rich.some((a) => a[8] === 'FLAME'));
  // a kit whose charset table lacks FLAME (e.g. built by hand) falls back to WISP
  const log = []; const kit = { rnd: makeRng(7), S: { WISP: 0, EMBER: 1, HALO: 2 }, ripple() {} };
  const em = makeFx(kit, { emit: (...a) => { log.push(a); return 0; } }).emitter('fire', at);
  for (let i = 0; i < 30; i++) em.update(1 / 60);
  assert.ok(log.length && !log.some((a) => a[8] === 'FLAME') && log.some((a) => a[8] === 'WISP'));
});

test('explosion/splash/shockwave ripple the water unless shock:false', () => {
  const r = rig(); r.fx.burst('explosion', 0, 0, 0); assert.ok(r.kit.ripples > 0);
  const q = rig(); q.fx.burst('explosion', 0, 0, 0, { shock: false }); assert.equal(q.kit.ripples, 0);
});
