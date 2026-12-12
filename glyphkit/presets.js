// Ground-cover and weather presets: plain data, DOM-free (unit tests import it).
//
// coverField(preset | options) tiles glyphs over the ground round the view (iMode 2); weatherField(preset | options)
// fills the air round the view (iMode 5). Each call makes its own material, so several covers / weathers coexist,
// each with its own colours, motion and density. A preset is just a default options object: anything in it can be
// overridden per call, e.g. coverField({ preset: 'snow', density: 'open', count: 30000 }).
//
// Cover options
//   set           charset name (charsets.js); glyph picked at random per blade
//   colors        [[r,g,b], [r,g,b]]  per-glyph colour picked between the two (skewed toward the first)
//   width, height [min, max] metres per glyph (tall thin glyphs read as stems, small square ones as specks)
//   count, tile   glyphs in a tile x tile square that wraps round the view
//   motion        'sway' (wind + actors push + kit.cut flattens) | 'drift' (ripples travel, glyphs re-roll)
//                 | 'static' | 'pulse' (brightness breathes; usually emissive)
//   density       'field'  makeFields({ grass }) grassDensity (noisy meadow, reeds at shores; 0 if grass is off)
//                 | 'open' everywhere except water, solids and paths
//                 | 'all'  everywhere except water and solids (paths too)
//                 | 'shore' a band along water edges only
//   densityScale, densityOffset   density = clamp(density * scale + offset)
//   patch         0..1  clump the cover into patches (flowers, rubble, fungus)
//   heightK       0..1  how much sparse spots get shorter glyphs
//   sway, lean    wind strength, random lean per glyph
//   twinkle       0..1  share of glyphs glinting at a time (snow)
//   emissive      0 = lit (never blooms); > 0 self-lit brightness (> 1 blooms)
//   drift         drift speed (motion 'drift')
//   lift          [min, max] metres the glyph floats above the ground (flower heads)
//
// Weather options
//   set, color [r,g,b] (or colors: [[r,g,b], ...] picked per glyph), size [w, h], count, tile, height (metres of air)
//   fall          m/s downwards (negative rises: embers)
//   slant         sideways drift per metre fallen
//   swirl         [speed, radius] sideways wobble (snow, petals)
//   pick          'first' (always the first glyph) | 'random'
//   cycle         glyph re-rolls per second (digital rain)
//   head          1 = bright heads travel down each column (digital rain)
//   columns       metres: snap x/z onto a grid (columns of glyphs)
//   wander        metres: hover near the ground and wander (fireflies)
//   blink         blink rate (fireflies, embers)
//   gain          brightness; colour * gain > 1 blooms
//   fog           1 = fade with distance like the rest of the scene
//   near          metres: glyphs closer to the camera are dropped (no giant letters at the lens)
//   strength      0..1 initial strength (share of glyphs shown); set per frame with kit.setWeather(layer | preset, v).
//                 'rain' follows kit.setRain(v) as before.

export const MOTIONS = { sway: 0, drift: 1, static: 2, pulse: 3 };
export const DENSITIES = { field: 0, open: 1, all: 2, shore: 3 };

const COVER_BASE = {
  width: [0.1, 0.14], height: [0.12, 0.16], count: 40000, tile: 40, motion: 'static', density: 'open',
  densityScale: 1, densityOffset: 0, patch: 0, heightK: 0, sway: 0, lean: 0, twinkle: 0, emissive: 0, drift: 0, lift: [0, 0],
};

export const COVER_PRESETS = {
  // the original look: dotted i strokes, wind + push + cuts, density from makeFields({ grass })
  grass: { set: 'GRASS', colors: null /* style.grass */, width: [0.045, 0.075], height: [0.5, 1.2], count: 70000, tile: 44,
    motion: 'sway', density: 'field', sway: 1, lean: 1.3, heightK: 1 },
  reeds: { set: 'REEDS', colors: [[0.3, 0.42, 0.28], [0.72, 0.68, 0.42]], width: [0.05, 0.075], height: [1.1, 2.0], count: 70000, tile: 40,
    motion: 'sway', density: 'shore', sway: 0.6, lean: 0.5, heightK: 0.6 },
  wheat: { set: 'WHEAT', colors: [[0.62, 0.46, 0.16], [1.0, 0.84, 0.42]], width: [0.055, 0.08], height: [0.8, 1.25], count: 70000, tile: 40,
    motion: 'sway', density: 'open', sway: 0.75, lean: 0.35, heightK: 0.3 },
  flowers: { set: 'FLOWER', colors: [[1.0, 0.35, 0.55], [1.0, 0.92, 0.35]], width: [0.11, 0.15], height: [0.14, 0.2], count: 22000, tile: 40,
    motion: 'sway', density: 'open', patch: 0.7, sway: 0.25, lean: 0.15, lift: [0.08, 0.45] },
  snow: { set: 'SNOW', colors: [[0.7, 0.76, 0.95], [0.95, 0.97, 1.0]], width: [0.18, 0.26], height: [0.1, 0.14], count: 80000, tile: 40,
    motion: 'static', density: 'all', twinkle: 0.05 },
  sand: { set: 'SAND', colors: [[0.8, 0.62, 0.36], [1.0, 0.88, 0.6]], width: [0.16, 0.22], height: [0.11, 0.15], count: 65000, tile: 40,
    motion: 'drift', density: 'all', drift: 0.12 },
  rubble: { set: 'RUBBLE', colors: [[0.36, 0.34, 0.32], [0.7, 0.66, 0.6]], width: [0.11, 0.2], height: [0.14, 0.24], count: 30000, tile: 40,
    motion: 'static', density: 'open', patch: 0.6, densityScale: 0.8 },
  bones: { set: 'BONES', colors: [[0.55, 0.52, 0.44], [0.95, 0.92, 0.8]], width: [0.12, 0.17], height: [0.14, 0.2], count: 14000, tile: 40,
    motion: 'static', density: 'open', patch: 0.75 },
  cables: { set: 'CABLE', colors: [[0.1, 0.85, 1.0], [1.0, 0.2, 0.75]], width: [0.3, 0.45], height: [0.09, 0.12], count: 40000, tile: 40,
    motion: 'pulse', density: 'open', patch: 0.3, emissive: 1.7 },
  mushrooms: { set: 'FUNGUS', colors: [[0.3, 1.0, 0.7], [0.65, 0.5, 1.0]], width: [0.1, 0.15], height: [0.14, 0.24], count: 24000, tile: 40,
    motion: 'pulse', density: 'open', patch: 0.8, emissive: 1.5 },
  moss: { set: 'MOSS', colors: [[0.2, 0.45, 0.2], [0.5, 0.75, 0.32]], width: [0.09, 0.12], height: [0.09, 0.12], count: 110000, tile: 36,
    motion: 'static', density: 'all' },
};

const WEATHER_BASE = {
  color: [1, 1, 1], colors: null, size: [0.08, 0.1], count: 8000, tile: 30, height: 10, fall: 1, slant: 0, swirl: [0, 0],
  pick: 'random', cycle: 0, head: 0, columns: 0, wander: 0, blink: 0, gain: 1, fog: 1, strength: 1, near: 1.2,
};

export const WEATHER_PRESETS = {
  // the original rain: first glyph only, strength = kit.setRain(v)
  rain: { set: 'RAIN', color: [0.6, 0.7, 0.95], size: [0.03, 0.42], count: 14000, tile: 30, fall: 9, slant: 0.18, pick: 'first', gain: 0.85, fog: 0, strength: 0, near: 0 },
  snow: { set: 'SNOWFALL', color: [0.85, 0.9, 1.0], size: [0.1, 0.12], count: 22000, fall: 1.1, slant: 0.08, swirl: [0.8, 0.3], gain: 0.95 },
  embers: { set: 'ASH', color: [1.0, 0.45, 0.15], size: [0.09, 0.11], count: 9000, fall: -0.7, swirl: [0.6, 0.35], blink: 1.5, gain: 2.8, height: 8 },
  petals: { set: 'PETAL', colors: [[1.0, 0.55, 0.7], [1.0, 0.85, 0.9], [0.95, 0.6, 0.25], [0.85, 0.75, 0.3]], size: [0.12, 0.14], count: 9000,
    fall: 0.7, slant: 0.25, swirl: [1.3, 0.6], gain: 0.9 },
  fireflies: { set: 'FIREFLY', color: [0.85, 1.0, 0.3], size: [0.1, 0.12], count: 5000, fall: 0, wander: 1.6, blink: 2.2, gain: 2.2 },
  dust: { set: 'DUST', color: [0.85, 0.72, 0.5], size: [0.08, 0.1], count: 24000, fall: 0.1, swirl: [0.35, 0.6], gain: 0.8, height: 4 },
  digital: { set: 'DIGITAL', color: [0.3, 1.0, 0.45], size: [0.12, 0.16], count: 16000, tile: 24, height: 8, fall: 3.2, cycle: 5, head: 1, columns: 0.6, gain: 0.7 },
};
export const WEATHER_ALIASES = { ash: 'embers', leaves: 'petals', matrix: 'digital' };

/** Resolve a cover preset name / options into a full options object. */
export function coverOptions(arg = 'grass') {
  const o = typeof arg === 'string' ? { preset: arg } : { ...arg };
  const name = o.preset ?? (o.set ? null : 'grass');
  if (name !== null && !(name in COVER_PRESETS)) throw new Error(`unknown cover preset ${name} (${Object.keys(COVER_PRESETS).join(', ')})`);
  const r = { ...COVER_BASE, ...(name ? COVER_PRESETS[name] : {}), ...o, preset: name };
  if (!(r.motion in MOTIONS)) throw new Error(`cover motion ${r.motion} not one of ${Object.keys(MOTIONS)}`);
  if (!(r.density in DENSITIES)) throw new Error(`cover density ${r.density} not one of ${Object.keys(DENSITIES)}`);
  return r;
}
/** Resolve a weather preset name / options into a full options object. */
export function weatherOptions(arg = 'rain') {
  const o = typeof arg === 'string' ? { preset: arg } : { ...arg };
  let name = o.preset ?? (o.set ? null : 'rain');
  if (name && name in WEATHER_ALIASES) name = WEATHER_ALIASES[name];
  if (name !== null && !(name in WEATHER_PRESETS)) throw new Error(`unknown weather preset ${name} (${Object.keys(WEATHER_PRESETS).join(', ')})`);
  return { ...WEATHER_BASE, ...(name ? WEATHER_PRESETS[name] : {}), ...o, preset: name };
}
