// Test hooks for any game built on glyphkit (used by tests/contract and the case tests). Cheap until called.
import * as THREE from 'three';

export function installDebug(kit, { step = null, input = () => ({ move: [0, 0], run: false, press: [] }) } = {}) {
  const { renderer, scene, atlasCanvas, SETS } = kit;
  window.__kit = kit;
  window.__fontOk = () => kit.fontOk && document.fonts.check('bold 20px GlyphFont');
  // ink pixels per glyph tile of every charset character: a glyph with no ink is missing from the font
  window.__atlasInk = () => {
    const g = atlasCanvas.getContext('2d'), TW = atlasCanvas.width / 16, TH = atlasCanvas.height / 6, out = {};
    for (const ch of new Set(SETS.join(''))) {
      const i = ch.charCodeAt(0) - 32, d = g.getImageData((i % 16) * TW, Math.floor(i / 16) * TH, TW, TH).data;
      let ink = 0; for (let k = 0; k < d.length; k += 4) if (d[k] > 128) ink++;
      out[ch] = ink;
    }
    return out;
  };
  // draw calls etc. over one whole frame (shadow pass + main pass + bloom), not just the last pass
  window.__info = () => {
    let instances = 0, layers = 0;
    scene.traverseVisible((o) => { if (o.geometry && o.geometry.isInstancedBufferGeometry) { instances += o.geometry.instanceCount; layers++; } });
    renderer.info.autoReset = false; renderer.info.reset(); kit.render();
    const r = { calls: renderer.info.render.calls, triangles: renderer.info.render.triangles, instances, layers };
    renderer.info.autoReset = true; return r;
  };
  // "every visible thing is a glyph": any mesh that writes colour must use a glyph material
  window.__audit = () => {
    const bad = [];
    scene.traverseVisible((o) => {
      if (!o.isMesh && !o.isPoints && !o.isLine && !o.isSprite) return;
      if (!o.layers.isEnabled(0)) return;
      const mats = Array.isArray(o.material) ? o.material : [o.material];
      for (const m of mats) if (m && m.colorWrite !== false && !m.userData.glyph) bad.push(`${o.type} "${o.name}" ${m.type}`);
    });
    return bad;
  };
  // CPU cost of the simulation: average ms per fixed step over n steps (continues the running game state)
  window.__bench = (n = 300) => { if (!step) return 0; const t0 = performance.now(); for (let i = 0; i < n; i++) step(input(), 1 / 60); return (performance.now() - t0) / n; };
  // Evaluate the GLSL field functions on the GPU at given points -> [[water, path, solid, grass], ...]
  window.__probe = (pts) => {
    const n = pts.length, data = new Float32Array(n * 4);
    pts.forEach(([x, z], i) => { data[i * 4] = x; data[i * 4 + 1] = z; });
    const tex = new THREE.DataTexture(data, n, 1, THREE.RGBAFormat, THREE.FloatType); tex.needsUpdate = true;
    const rt = new THREE.WebGLRenderTarget(n, 1, { type: THREE.FloatType });
    const mat = new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3, uniforms: { tP: { value: tex } },
      vertexShader: 'void main(){ gl_Position = vec4(position.xy, 0.0, 1.0); }',
      fragmentShader: `precision highp float; uniform sampler2D tP; out vec4 o;\n${kit.fields.GLSL}\nvoid main(){ vec2 p = texelFetch(tP, ivec2(gl_FragCoord.xy), 0).xy; o = vec4(waterMask(p), pathMask(p), solidMask(p), grassDensity(p)); }`,
    });
    const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat), sc = new THREE.Scene(); sc.add(quad);
    const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    renderer.setRenderTarget(rt); renderer.render(sc, cam); renderer.setRenderTarget(null);
    const out = new Float32Array(n * 4); renderer.readRenderTargetPixels(rt, 0, 0, n, 1, out);
    rt.dispose(); tex.dispose(); mat.dispose();
    return Array.from({ length: n }, (_, i) => [out[i * 4], out[i * 4 + 1], out[i * 4 + 2], out[i * 4 + 3]]);
  };
  // GLSL fields vs JS fields at n seeded points around (cx, cz) within r metres -> { n, bad, first }
  window.__parity = (cx = 0, cz = 0, r = 60, n = 3000) => {
    let s = 7; const R = () => ((s = (s * 16807) % 2147483647) / 2147483647);
    const pts = Array.from({ length: n }, () => [cx + (R() * 2 - 1) * r, cz + (R() * 2 - 1) * r]);
    const gpu = window.__probe(pts), F = kit.fields;
    let bad = 0, first = '';
    pts.forEach(([x, z], i) => {
      const js = [F.waterMask(x, z), F.pathMask(x, z), F.solidMask(x, z), F.grassDensity(x, z)], g = gpu[i];
      const edge = js[0] > -0.02 && js[0] < 0.02; // a hair from a shoreline float precision may flip the sign
      const ok = Math.abs(js[0] - g[0]) < 2e-3 && (edge || (js[1] === g[1] && js[2] === g[2] && Math.abs(js[3] - g[3]) < 2e-3));
      if (!ok) { bad++; if (!first) first = `(${x.toFixed(2)},${z.toFixed(2)}) js ${js.map((v) => v.toFixed(3))} gpu ${g.map((v) => v.toFixed(3))}`; }
    });
    return { n, bad, first };
  };
}
