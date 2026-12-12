// Charsets: which glyphs a material may show. One string per material; where a material uses lightPick, the string
// runs light -> heavy (dark side of a surface shows the first glyphs, the lit side the last).
// These defaults ARE the look (solid letters on bodies, dotted 'i' strokes for grass, sparse ground marks).
// A game adds its own sets or overrides these by name in createGlyphKit({ charsets }). DOM-free for unit tests.
export const SET_LEN = 16;          // max glyphs per set (shader array stride)
export const DEFAULT_CHARSETS = {
  BODY: '=+xzsSZ#%@N',   // characters, creatures: solid letters, rows wrap the body
  GROUND: "^~-'.,:=^~",  // ground lattice marks
  PATH: '=+<>-_=:/\\',  // paved / stone ground
  WALL: '-cs=cSsHc',     // plastered walls
  ROOF: '=nm=Hnm=',      // tiles
  GLOW: '#H@8NB',        // lamps, windows: emissive blocks
  GRASS: 'iiiil!',       // one stretched stroke per blade: the dot on i/! reads as a seed head
  SPARK: "*+.*'",        // particles
  HALO: '=o0O=',         // glowing rings (hat brim, sash)
  SLASH: '/=-\\/=',      // weapon arcs
  POST: '|I!',           // posts, bars, trunks
  FAR: ".:-;,'",
  EDGE: '-',
  RAIN_WALL: '@#Il10ZX$&8|',
  EMBER: 'o0o.x*',
  WATER: '.-~=~o',       // water lattice, picked by wave height
  LEAF: "vY*^v'%",
  ROCK: '.:+=#%@',
  BEAM: '=-=+#',
  CRACK: '/\\-|',
  RAIN: "|/'",
  WISP: "^*o'A",
  GRID: '-|+',
  TRUNK: '|!Il',
  METAL: '[]=#HN%',
  BRICK: '[]_=#',
  // ground-cover presets (coverField): one set per material
  REEDS: '|!lI|',        // tall stiff stems
  WHEAT: 'Y!|iY',        // stalks with heavy heads
  FLOWER: '*o@%&*',      // flower heads (lifted off the ground on invisible stems)
  SNOW: '_~-=_~.',       // low drifts: flat strokes, a smooth white carpet
  SAND: '~-_~=',         // wind ripples
  RUBBLE: '#%@&8B',      // heavy chunky stones
  BONES: '=x+TY)(',      // bones, crossbones, grave stubs
  CABLE: '-=~-=',        // lying cable segments (wide glyphs)
  FUNGUS: 'TtfYn',       // mushroom caps
  MOSS: ".,:;'o",        // very low, dense specks
  // weather presets (weatherField)
  SNOWFALL: '*.+*',
  ASH: "*o.'",
  PETAL: 'o*%&v',
  FIREFLY: '*+.',
  DUST: ":.+'",
  DIGITAL: '01ZX#$&7',
  // particle-effect presets (fx.js): preferred sets; fx falls back to older sets if a kit lacks them
  FLAME: '^A^v^',       // tongues of fire
  SMOKE: 'oO0@o',       // puffs
  HEAL: '++++*',        // rising crosses
  BUBBLE: 'oO0o',       // poison / water bubbles
  CONFETTI: '*#%&@=',
  ZAP: '/\\|/\\',      // electric arcs
  INK: '.,o*:',         // splatter drops
  PUFF: '.:.,:',        // footstep dust puff
};
export const FX_CHARSETS = { FLAME: DEFAULT_CHARSETS.FLAME, SMOKE: DEFAULT_CHARSETS.SMOKE, HEAL: DEFAULT_CHARSETS.HEAL, BUBBLE: DEFAULT_CHARSETS.BUBBLE,
  CONFETTI: DEFAULT_CHARSETS.CONFETTI, ZAP: DEFAULT_CHARSETS.ZAP, INK: DEFAULT_CHARSETS.INK, PUFF: DEFAULT_CHARSETS.PUFF };
export const THIN = '.,:;\'`';       // never use these as the only glyphs of a solid body: it reads as dots

export function buildCharsets(user = {}) {
  const all = { ...DEFAULT_CHARSETS, ...user };
  const names = Object.keys(all), S = {}, SETS = [];
  names.forEach((n, i) => { S[n] = i; SETS.push(all[n]); });
  return { S, SETS };
}
