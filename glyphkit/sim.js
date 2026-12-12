// Deterministic simulation helpers. The whole workflow depends on these: ?t=6 must give the same frame every time,
// so screenshots can be compared and tests can assert on state.
// Pitfall 1: `st >= x && st - dt < x` can be false on EVERY step when st is a sum of float dt's
//            (0.2499999 then 0.2666667 - 0.0166667 = 0.2500000003), so a skill silently never fires -> crossed().
// Pitfall 2: matching script presses by `t - ts < dt` drops presses on float drift -> consume by index.
// Pitfall 3: Math.random() anywhere in the sim makes every frame different -> one seeded rnd().

/** true on exactly one step: the step whose interval (st - dt, st] contains x. */
export function crossed(st, dt, x) {
  return st >= x - 1e-9 && st - dt < x - 1e-9;
}

/**
 * Scripted input. Entries [time, action]:
 *   {move:[right, forward]}  held until the next move      {press:key}  fires once ('shift' latches run)
 *   any other field, e.g. {aim: 1.57} or {fire: 1}        held state, returned on every step until changed
 * Entries are sorted by time first (a stable copy), so an out-of-order entry is not silently delayed.
 */
export function makeScript(entries) {
  const list = entries.map((e, i) => [e, i]).sort((a, b) => a[0][0] - b[0][0] || a[1] - b[1]).map(([e]) => e);
  let idx = 0, move = [0, 0], run = false;
  const held = {};
  return {
    step(t) {
      const press = [];
      while (idx < list.length && list[idx][0] <= t + 1e-6) {
        const a = list[idx][1]; idx++;
        for (const [k, v] of Object.entries(a)) {
          if (k === 'move') move = v;
          else if (k === 'press') { if (v === 'shift') run = true; else press.push(v); }
          else held[k] = v;
        }
      }
      return { ...held, move, run, press };
    },
  };
}

/** Seeded Park–Miller RNG; returns a function () => [0,1). */
export function makeRng(seed = 777) {
  let s = seed;
  return () => ((s = (s * 16807) % 2147483647) / 2147483647);
}

/** Keyboard state for live play: held keys + presses since the last read.
 *  opts.move: which keys drive move [right, forward] (default WASD + arrows). Pass e.g. {up:['w'],down:['s'],left:['a'],right:['d']}
 *  to free the arrows (or IJKL) for an aim stick; read the raw `keys` set for anything else. */
export function keyboard(target = globalThis, { move = { up: ['w', 'arrowup'], down: ['s', 'arrowdown'], left: ['a', 'arrowleft'], right: ['d', 'arrowright'] } } = {}) {
  const keys = new Set(), pressed = new Set();
  target.addEventListener?.('keydown', (e) => { const k = e.key.toLowerCase(); if (!keys.has(k)) pressed.add(k); keys.add(k); if ([' ', 'arrowup', 'arrowdown'].includes(k)) e.preventDefault(); });
  target.addEventListener?.('keyup', (e) => keys.delete(e.key.toLowerCase()));
  return {
    keys, pressed,
    read() {
      const any = (ks) => (ks.some((k) => keys.has(k)) ? 1 : 0);
      const f = any(move.up) - any(move.down), r = any(move.right) - any(move.left);
      const press = [...pressed]; pressed.clear();
      return { move: [r, f], run: keys.has('shift'), press };
    },
  };
}

/**
 * Fixed-step loop with the screenshot contract:
 *   ?t=6     run the script for 6 s at fixed dt, render once, set window.__ready (frozen; for tests and shots)
 *   ?demo=1  play the script live;  otherwise live input.
 *            Caveat: headless SwiftShader renders slowly and each frame advances at most 0.1 s, so a live demo runs
 *            slower than real time there. Never screenshot ?demo=1 after N wall-clock seconds: use ?t=N.
 * step(input, dt) advances the sim; sync() copies sim state to visuals; draw() renders; hud() optional.
 */
export function startLoop({ step, sync, draw, hud = () => {}, script, live, DT = 1 / 60, query = new URLSearchParams(location.search) }) {
  const freeze = query.has('t') ? parseFloat(query.get('t')) : null;
  const demo = freeze !== null || query.get('demo') === '1';
  const scripted = makeScript(script || []);
  let t = 0;
  const input = () => (demo ? scripted.step(t) : live());
  const tick = () => { step(input(), DT); t += DT; };
  if (freeze !== null) {
    document.body.classList.add('shot');
    const n = Math.round(freeze / DT);
    for (let i = 0; i < n; i++) { tick(); sync(DT); }
    sync(0); draw(); hud();
    requestAnimationFrame(() => { draw(); window.__ready = true; });
  } else {
    let last = performance.now(), acc = 0, first = true;
    const loop = () => {
      const now = performance.now();
      acc += Math.min((now - last) / 1000, 0.1); last = now;
      while (acc >= DT) { tick(); acc -= DT; sync(DT); }
      draw(); hud();
      if (first) { first = false; window.__ready = true; }
      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
  }
  return { freeze, demo, input: (tt) => scripted.step(tt) };
}
