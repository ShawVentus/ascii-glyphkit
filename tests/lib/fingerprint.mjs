// Style fingerprint of a screenshot: a few numbers that say "this looks like the glyph style".
// fingerprintIn runs INSIDE a browser page (page.evaluate) on a base64 PNG, so it must stay self-contained.
export async function fingerprintIn(b64) {
  const img = new Image(); img.src = 'data:image/png;base64,' + b64; await img.decode();
  const c = document.createElement('canvas'); c.width = img.width; c.height = img.height;
  const g = c.getContext('2d'); g.drawImage(img, 0, 0);
  const W = c.width, H = c.height, d = g.getImageData(0, 0, W, H).data, n = W * H;
  let lum = 0, bright = 0, blown = 0, red = 0, warm = 0, grass = 0, pink = 0, cyan = 0, lit = 0, edge = 0, sat = 0;
  const hue = [0, 0, 0, 0, 0, 0]; let hueN = 0;
  const L = new Float32Array(n);
  for (let i = 0, p = 0; i < d.length; i += 4, p++) {
    const r = d[i] / 255, gg = d[i + 1] / 255, b = d[i + 2] / 255, l = 0.3 * r + 0.55 * gg + 0.15 * b;
    L[p] = l; lum += l; if (l > 0.92) blown++; if (l > 0.7) bright++;
    if (r > 0.55 && gg < 0.4 && b < 0.4) red++;
    if (r > 0.8 && gg > 0.55 && b < 0.55) warm++;
    if (gg > 0.25 && gg >= r && b < gg * 1.15 && r < 0.8) grass++;
    if (r > 0.85 && b > 0.7 && gg < r) pink++;
    if (b > 0.5 && gg > 0.5 && r < 0.6) cyan++;
    if (l > 0.08) {
      lit++;
      const mx = Math.max(r, gg, b), mn = Math.min(r, gg, b), s = mx > 0 ? (mx - mn) / mx : 0; sat += s;
      if (s > 0.2) {
        let h = mx === r ? (gg - b) / (mx - mn) : mx === gg ? 2 + (b - r) / (mx - mn) : 4 + (r - gg) / (mx - mn);
        h = ((h % 6) + 6) % 6; hue[Math.floor(h)]++; hueN++;
      }
    }
  }
  // glyph texture: share of pixels with a sharp step to the right neighbour (glyph strokes on a dark field).
  // Relative contrast, not an absolute step: a dim indoor frame of crisp glyphs is still glyphs (pitfall: an
  // absolute 0.12 step called the torch-lit dungeon "smooth" while a bright blur could pass).
  for (let y = 0; y < H; y++) for (let x = 0; x < W - 1; x++) {
    const a = L[y * W + x], b = L[y * W + x + 1], m = Math.max(a, b);
    if (m > 0.04 && Math.abs(a - b) > 0.5 * m) edge++;
  }
  return { lum: lum / n, bright: bright / n, blown: blown / n, red: red / n, warm: warm / n, grass: grass / n, pink: pink / n, cyan: cyan / n,
    lit: lit / n, edge: edge / n, sat: lit ? sat / lit : 0, hue: hue.map((v) => (hueN ? v / hueN : 0)) };
}

// Tolerances are wide on purpose: a new world/layout may differ, but the LOOK (darkness, glyph density, palette) must hold.
export function compareFingerprint(a, ref) {
  const rel = (k) => a[k] / Math.max(ref[k], 1e-6);
  const hueL1 = a.hue.reduce((s, v, i) => s + Math.abs(v - ref.hue[i]), 0);
  const fails = [];
  if (rel('lum') < 0.6 || rel('lum') > 1.6) fails.push(`brightness x${rel('lum').toFixed(2)}`);
  if (rel('lit') < 0.6 || rel('lit') > 1.6) fails.push(`lit area x${rel('lit').toFixed(2)}`);
  if (rel('edge') < 0.65 || rel('edge') > 1.5) fails.push(`glyph edges x${rel('edge').toFixed(2)}`);
  if (Math.abs(a.sat - ref.sat) > 0.15) fails.push(`saturation ${a.sat.toFixed(2)} vs ${ref.sat.toFixed(2)}`);
  if (hueL1 > 0.6) fails.push(`palette distance ${hueL1.toFixed(2)}`);
  if (a.blown > Math.max(0.01, ref.blown * 3)) fails.push(`blown ${(a.blown * 100).toFixed(2)}%`);
  const detail = `lum x${rel('lum').toFixed(2)}, lit x${rel('lit').toFixed(2)}, edges x${rel('edge').toFixed(2)}, sat ${a.sat.toFixed(2)}/${ref.sat.toFixed(2)}, palette Δ${hueL1.toFixed(2)}`;
  return { ok: fails.length === 0, detail: fails.length ? `${fails.join('; ')}  (${detail})` : detail };
}

// The glyph look in absolute numbers, for ANY game built on glyphkit (not relative to one reference):
// a dark frame of separate, sharp glyphs, moderately coloured, nothing blown out. Calibrated on the three cases
// and on blurred / over-exposed copies of their frames (negative controls):
//   sharpness = glyph edges per lit pixel. Real frames 0.26..1.06; the same frames blurred by 1.5 px 0.01..0.19.
//   (Edge density alone does not separate them: a blurred busy frame keeps more edges than a sharp dim one.)
//   Exposure x3 pushes near-white to 4.7..27%; real frames stay under 1%.
export const FAMILY = { lum: [0.02, 0.3], lit: [0.06, 0.7], edge: 0.05, sharp: 0.22, blown: 0.02, sat: 0.5 };
export function styleFamily(a, F = FAMILY) {
  const fails = [];
  if (a.lum < F.lum[0] || a.lum > F.lum[1]) fails.push(`mean brightness ${(a.lum * 100).toFixed(1)}% outside ${F.lum.map((v) => v * 100)}%`);
  if (a.lit < F.lit[0] || a.lit > F.lit[1]) fails.push(`lit area ${(a.lit * 100).toFixed(1)}% outside ${F.lit.map((v) => v * 100)}%`);
  if (a.edge < F.edge) fails.push(`glyph edges ${(a.edge * 100).toFixed(1)}% < ${F.edge * 100}% (smooth / blurred)`);
  const sharp = a.edge / Math.max(a.lit, 1e-6);
  if (sharp < F.sharp) fails.push(`sharpness ${sharp.toFixed(2)} < ${F.sharp} (glyphs smeared: blur, haze or bloom)`);
  if (a.blown > F.blown) fails.push(`blown ${(a.blown * 100).toFixed(2)}% > ${F.blown * 100}%`);
  if (a.sat > F.sat) fails.push(`saturation ${a.sat.toFixed(2)} > ${F.sat}`);
  const detail = `lum ${(a.lum * 100).toFixed(1)}%, lit ${(a.lit * 100).toFixed(1)}%, edges ${(a.edge * 100).toFixed(1)}%, sharp ${(a.edge / Math.max(a.lit, 1e-6)).toFixed(2)}, blown ${(a.blown * 100).toFixed(2)}%, sat ${a.sat.toFixed(2)}`;
  return { ok: fails.length === 0, detail: fails.length ? `${fails.join('; ')}  (${detail})` : detail };
}
