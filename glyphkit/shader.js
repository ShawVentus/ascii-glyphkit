// The one glyph shader. Every visible thing is an instanced quad showing one glyph from the atlas; iMode says how
// the quad is placed:  0 billboard (upright, faces the camera)   1 surface (lies on the surface, rows follow it)
//   2 ground cover (tiled round the view: grass, snow, sand, rubble...)   4 ground lattice (tiled; ground / path / water / hidden by the fields)
//   5 weather (tiled: rain, snow, ash, petals, fireflies...)   3 = 0 (kept for old data)
// Lighting is per glyph in the vertex shader: ambient + key light x shadow map + up to NPL point lights.
// Lit glyphs are clamped below 1.0, so only emissive glyphs reach the bloom threshold (pitfall: whole body glowed).
import { NPL, NRIP, NCUT, NPUSH, NSW } from './limits.js';
import { SET_LEN } from './charsets.js';

export function vertexShader(S, SETS, FIELDS) {
  return /* glsl */`
in vec3 iPos; in vec3 iNrm; in vec2 iSize; in float iSeed; in float iSet; in float iMode; in float iParam; in vec3 iCol;
uniform sampler2D tSets;   // charsets as a data texture: row = set, columns 0..15 = glyph codes, column 16 = length
float setCode(float set, float i){ return texelFetch(tSets, ivec2(int(i), int(set)), 0).r; }
float setLen(float set){ return texelFetch(tSets, ivec2(${SET_LEN}, int(set)), 0).r; }
uniform float uTime; uniform vec3 uCamPos; uniform vec2 uCenter; uniform float uFogNear, uFogFar;
uniform vec3 uKeyDir, uKeyCol, uAmb;
uniform vec4 uPL[${NPL}]; uniform vec3 uPC[${NPL}];
uniform vec4 uRip[${NRIP}]; uniform vec4 uCut[${NCUT}]; uniform vec3 uPush[${NPUSH}];
uniform float uSwitch[${NSW}]; uniform float uRain; uniform vec3 uGroundCol, uPathCol, uWaterCol;
// ground cover (mode 2) and weather (mode 5): per-material, so several covers / weathers can coexist
uniform float uCoverSet, uMotion, uDenMode, uDenScale, uDenOffset, uPatch, uHeightK, uSway, uLean, uTwinkle, uCoverEmis, uDrift;
uniform vec3 uColA, uColB; uniform vec2 uLift;
uniform float uWSet, uWStrength, uWFall, uWHeight, uWSlant, uWPick, uWGain, uWWander, uWBlink, uWHead, uWCycle, uWFog, uWNear; uniform vec3 uWCol; uniform vec2 uWSwirl;
uniform float uNearCull, uGroundY, uShadowTexel, uFlickerSet;
uniform sampler2D tShadow; uniform mat4 uShadowMat; uniform float uShadowOn;
uniform vec3 uTint; uniform float uGain, uEmissive, uLightPick, uMinB, uFade, uReveal, uTail, uClipY, uTile, uFlat, uSwitchable, uFlicker, uCycle; uniform vec2 uStripe;
out vec2 vUv; flat out float vCode; out vec3 vCol;
float h11(float x){ return fract(sin(x * 91.3458) * 47453.5453); }
${FIELDS}
float shadowAt(vec3 p){
  if (uShadowOn < 0.5) return 1.0;
  if (uShadowOn > 2.5) return 0.5;
  vec4 sp = uShadowMat * vec4(p, 1.0);
  vec3 q = sp.xyz / sp.w * 0.5 + 0.5;
  if (q.x < 0.0 || q.x > 1.0 || q.y < 0.0 || q.y > 1.0) return 1.0;
  float s = 0.0; vec2 tx = vec2(uShadowTexel);
  for (int i = 0; i < 4; i++) {
    vec2 o = vec2(float(i % 2) - 0.5, float(i / 2) - 0.5) * tx * 1.5;
    s += (q.z - 0.0015 > textureLod(tShadow, q.xy + o, 0.0).r) ? 0.0 : 1.0;
  }
  return s * 0.25;
}
vec3 lightAt(vec3 p, vec3 n, float sh){
  vec3 L = uAmb + uKeyCol * max(dot(n, uKeyDir), 0.0) * sh;
  for (int i = 0; i < ${NPL}; i++) {
    vec3 d = uPL[i].xyz - p; float r = length(d);
    if (r > uPL[i].w) continue;
    float f = (1.0 - r / uPL[i].w); f *= f;
    L += uPC[i] * max(dot(n, d / max(r, 1e-3)), 0.3) * f;
  }
  return L;
}
void collapse(){ gl_Position = vec4(0.0, 0.0, -2.0, 1.0); vCol = vec3(0.0); vCode = 0.0; vUv = vec2(0.0); }
vec3 tilePos(vec3 p){
  vec2 w = p.xz + uTile * floor((uCenter - p.xz) / uTile + 0.5);
  return vec3(w.x, p.y, w.y);
}
void main(){
  bool tiled = iMode > 1.5 && iMode < 2.5 || iMode > 3.5 && iMode < 5.5;
  vec3 wPos; vec3 wN;
  if (tiled) { wPos = tilePos(iPos); wN = vec3(0.0, 1.0, 0.0); }
  else { wPos = (modelMatrix * vec4(iPos, 1.0)).xyz; wN = normalize(mat3(modelMatrix) * iNrm); }
  float seed = iSeed;
  if (tiled) seed = floor(wPos.x * 7.13) * 13.7 + floor(wPos.z * 5.31) * 71.3 + iSeed * 0.001;
  // ---- dissolve / reveal ----
  if (uFade > 0.0 && h11(iSeed * 1.7 + 5.0) < uFade) { collapse(); return; }
  if (uReveal < 98.0 && (iParam > uReveal || iParam < uReveal - uTail)) { collapse(); return; }
  float set = iSet;
  float n = setLen(set);
  float idx = floor(h11(seed + 3.0) * n);
  float extra = 0.0;      // added brightness
  vec3 tint = uTint * iCol;
  vec2 size = iSize;
  float lean = 0.0;
  float distC = length(wPos.xz - uCenter);
  // ================= ground lattice (mode 4): ground / path / water / hidden =================
  if (iMode > 3.5 && iMode < 4.5) {
    if (distC > uTile * 0.5) { collapse(); return; }
    if (solidMask(wPos.xz) > 0.0) { collapse(); return; }
    float wat = waterMask(wPos.xz), pth = pathMask(wPos.xz);
    if (wat > 0.0) {
      set = ${S.WATER}.0; n = setLen(set);
      vec2 q = wPos.xz;
      float wave = sin(q.x * 1.3 + q.y * 0.7 - uTime * 1.6) * 0.5 + sin(q.x * -0.6 + q.y * 1.9 - uTime * 1.1) * 0.35 + (h11(seed) - 0.5) * 0.3;
      float rip = 0.0;
      for (int i = 0; i < ${NRIP}; i++) {
        float age = uTime - uRip[i].z; if (age < 0.0 || age > 3.0) continue;
        float d = length(q - uRip[i].xy);
        float front = age * 2.2;
        float band = exp(-pow((d - front) * 3.0, 2.0)) + 0.6 * exp(-pow((d - front * 0.7) * 3.5, 2.0));
        rip += band * uRip[i].w * exp(-age * 1.1);
      }
      if (uRain > 0.0) { // raindrop rings: one random drop per 0.9m cell, period ~1.2s
        vec2 cell = floor(q / 0.9); float hc = h11(cell.x * 17.0 + cell.y * 131.0);
        float ph = fract(uTime / 1.2 + hc);
        vec2 c0 = (cell + vec2(h11(hc * 9.0), h11(hc * 13.0))) * 0.9;
        float d = length(q - c0);
        rip += exp(-pow((d - ph * 0.6) * 9.0, 2.0)) * (1.0 - ph) * uRain * 1.4;
      }
      // glints: reflected moon / lights off the wave-tilted surface
      vec3 nrm = normalize(vec3(-cos(q.x * 1.3 + q.y * 0.7 - uTime * 1.6) * 0.25, 1.0, sin(q.y * 1.9 - uTime * 1.1) * 0.25));
      vec3 V = normalize(uCamPos - wPos);
      vec3 R = reflect(-V, nrm);
      float glint = pow(max(dot(R, uKeyDir), 0.0), 40.0) * 1.2;
      vec3 lglint = vec3(0.0);
      for (int i = 0; i < ${NPL}; i++) {
        vec3 dl = uPL[i].xyz - wPos; float r = length(dl);
        if (r > uPL[i].w * 1.6) continue;
        lglint += uPC[i] * pow(max(dot(R, dl / r), 0.0), 24.0) * 1.4;
      }
      // cap point-light glints: a bright lamp next to water bloomed into a haze that washed out the glyphs
      lglint = min(lglint, vec3(1.1));
      float sh = shadowAt(wPos);
      float b = 0.1 + max(wave, 0.0) * 0.18 + rip * 0.9;
      idx = clamp(floor((0.25 + wave * 0.35 + rip * 1.2) * n), 0.0, n - 1.0);
      vec3 base = uWaterCol * b + vec3(0.8, 0.9, 1.0) * glint * sh + lglint;
      float fog = clamp((distance(wPos, uCamPos) - uFogNear) / (uFogFar - uFogNear), 0.0, 1.0);
      vCol = base * (1.0 - fog * 0.9) * tint;
      vCode = setCode(set, idx);
      vUv = vec2(position.x + 0.5, position.y + 0.5);
      vec4 mv = viewMatrix * vec4(wPos.x, uGroundY + 0.02, wPos.z, 1.0);
      mv.xy += position.xy * size * vec2(1.0, 0.85);
      gl_Position = projectionMatrix * mv;
      return;
    }
    float gd = grassDensity(wPos.xz);
    if (pth > 0.0) { set = ${S.PATH}.0; extra = 0.05; }
    else if (h11(seed + 7.0) < gd * 0.85) { collapse(); return; }     // under thick grass the ground is hidden
    n = setLen(set);
    idx = floor(h11(seed + 3.0) * n);
    // shock rings over the ground: brighten into slash marks
    float rip = 0.0;
    for (int i = 0; i < ${NRIP}; i++) {
      float age = uTime - uRip[i].z; if (age < 0.0 || age > 1.5) continue;
      float d = length(wPos.xz - uRip[i].xy);
      rip += exp(-pow((d - age * 3.0) * 4.0, 2.0)) * uRip[i].w * (1.0 - age / 1.5);
    }
    if (rip > 0.25) { vCode = mod(floor(seed), 2.0) < 1.0 ? 15.0 : 60.0; extra += rip * 0.5; }
    else vCode = setCode(set, idx);
    float sh = shadowAt(wPos);
    vec3 L = lightAt(wPos + vec3(0.0, 0.1, 0.0), vec3(0.0, 1.0, 0.0), sh);
    float b = (pth > 0.0 ? 0.62 : 0.42) * uGain;
    float fog = clamp((distance(wPos, uCamPos) - uFogNear) / (uFogFar - uFogNear), 0.0, 1.0);
    vec3 col = (pth > 0.0 ? uPathCol : uGroundCol) * L * b + extra * vec3(0.8, 0.9, 1.0);
    vCol = col * (1.0 - fog * 0.92) * tint;
    if (uShadowOn > 1.5) vCol = vec3(sh);
    vUv = vec2(position.x + 0.5, position.y + 0.5);
    vec4 mv = viewMatrix * vec4(wPos.x, uGroundY + 0.09, wPos.z, 1.0);
    mv.xy += position.xy * size;
    gl_Position = projectionMatrix * mv;
    return;
  }
  // ================= grass (mode 2): tiled blades =================
  if (iMode > 1.5 && iMode < 2.5) {
    if (distC > uTile * 0.5) { collapse(); return; }
    vec2 p = wPos.xz;
    // density: 0 field (grassDensity from makeFields), 1 open ground, 2 everywhere but water/solids, 3 shore band
    float gd;
    if (uDenMode < 0.5) gd = grassDensity(p);
    else {
      float w = waterMask(p);
      bool off = w > 0.0 || solidMaskPad(p, 0.4) > 0.0 || (uDenMode < 1.5 && pathMask(p) > 0.0) || (uDenMode > 2.5 && pathMask(p) > 0.0);
      gd = off ? 0.0 : (uDenMode > 2.5 ? smoothstep(-0.55, -0.15, w) : 1.0);
    }
    if (uPatch > 0.0) { // clumps: flowers, fungus, rubble come in patches, not as a carpet
      float c = 0.5 + 0.3 * sin(p.x * 0.43 + 2.1) * cos(p.y * 0.37 - 1.3) + 0.25 * sin(p.x * 1.1 - p.y * 0.9);
      gd *= mix(1.0, smoothstep(0.45, 0.8, c), uPatch);
    }
    gd = clamp(gd * uDenScale + uDenOffset, 0.0, 1.0);
    if (h11(seed + 1.3) > gd) { collapse(); return; }
    float hgt = size.y * mix(1.0, 0.55 + gd * 0.6, uHeightK);
    for (int i = 0; i < ${NCUT}; i++) {
      float age = uTime - uCut[i].w; if (age < 0.0 || age > 9.0) continue;
      float d = length(wPos.xz - uCut[i].xy);
      if (d < uCut[i].z) hgt *= mix(0.12, 1.0, smoothstep(2.0, 9.0, age));
    }
    size.y = hgt;
    float hs = h11(seed + 21.0) - 0.5;
    float set2 = uCoverSet, n2 = setLen(set2);
    float pick = floor(h11(seed + 3.0) * n2);
    float bright = 1.0;
    if (uMotion < 0.5 || uMotion > 2.5) {          // 0 sway: wind gusts + random lean + pushed aside by actors
      float gust = sin(wPos.x * 0.35 - uTime * 1.5 + h11(seed) * 1.2) * 0.6 + sin(wPos.z * 0.8 + uTime * 0.7) * 0.4;
      lean = uSway * (gust * (0.35 + uRain * 0.4) + 0.2) + hs * uLean;
      vec3 push = vec3(0.0);
      for (int i = 0; i < ${NPUSH}; i++) {
        vec2 away = wPos.xz - uPush[i].xz; float da = length(away);
        float k = smoothstep(1.1, 0.2, da);
        push.xz += away / max(da, 1e-3) * k;
      }
      vec3 pushV = mat3(viewMatrix) * push;   // bend toward the pushed direction in view space
      lean += pushV.x * 1.6 * min(uSway, 1.0);
    } else if (uMotion < 1.5) {                     // 1 drift: wind ripples travel across, glyphs re-roll as a band passes
      lean = hs * uLean;
      float band = fract((p.x * 0.7 + p.y * 0.25) * 0.45 - uTime * uDrift);
      pick = floor(fract(band + h11(seed + 3.0) * 0.25) * n2);
      bright = 0.6 + 0.6 * smoothstep(0.55, 0.95, band);
      wPos.x += sin(uTime * 0.8 + p.y * 0.5) * 0.04;
    } else {                                        // 2 static
      lean = hs * uLean;
    }
    if (uMotion > 2.5) bright = 0.45 + 0.55 * (0.5 + 0.5 * sin(uTime * 2.2 + p.x * 0.7 + h11(seed + 5.0) * 6.28));  // 3 pulse
    if (uTwinkle > 0.0 && h11(seed + floor(uTime * 3.0 + h11(seed) * 3.0) * 1.7) < uTwinkle) bright *= 2.2;       // glints (snow)
    tint *= mix(uColA, uColB, pow(h11(seed + 9.0), 1.3)) * 1.05;
    float fog = clamp((distance(wPos, uCamPos) - uFogNear) / (uFogFar - uFogNear), 0.0, 1.0);
    if (uCoverEmis > 0.0) vCol = tint * uCoverEmis * bright * (1.0 - fog * 0.9);     // self-lit: may bloom
    else {
      float sh = shadowAt(wPos + vec3(0.0, 0.25, 0.0));
      vec3 L = lightAt(wPos + vec3(0.0, 0.3, 0.0), normalize(vec3(0.0, 1.0, 0.0) + (uCamPos - wPos) * 0.05), sh);
      vCol = min(tint * L * uGain * bright * (1.0 - fog * 0.92), vec3(0.95));         // lit: never blooms
      if (uShadowOn > 1.5) vCol = vec3(sh);
    }
    vCode = setCode(set2, pick);
    vUv = vec2(position.x + 0.5, position.y + 0.5);
    vec3 base = wPos; base.y += uLift.x + h11(seed + 13.0) * (uLift.y - uLift.x);
    vec4 mv = viewMatrix * vec4(base, 1.0);
    vec2 off = position.xy * size;
    off.y += size.y * 0.5;
    off.x += lean * (position.y + 0.5) * size.y * 0.55;
    off.y -= abs(lean) * (position.y + 0.5) * size.y * 0.12;
    mv.xy += off;
    gl_Position = projectionMatrix * mv;
    return;
  }
  // ================= weather (mode 5): tiled falling / drifting glyphs round the view =================
  if (iMode > 4.5 && iMode < 5.5) {
    if (uWStrength <= 0.01 || h11(iSeed) > uWStrength) { collapse(); return; }
    float fall = mod(iPos.y - uTime * uWFall, uWHeight);
    vec3 p = wPos; p.y = fall; p.x += fall * uWSlant;
    if (uWSwirl.y > 0.0) p.xz += vec2(sin(uTime * uWSwirl.x + iSeed * 1.7 + fall), cos(uTime * uWSwirl.x * 0.8 + iSeed * 2.3)) * uWSwirl.y;
    if (uWWander > 0.0) { // fireflies: hover near the ground and wander
      p.y = 0.3 + h11(iSeed + 4.0) * 2.2 + sin(uTime * 0.9 + iSeed * 3.1) * 0.25;
      p.xz += vec2(sin(uTime * 0.37 + iSeed * 5.0), cos(uTime * 0.29 + iSeed * 7.0)) * uWWander;
    }
    if (distance(p, uCamPos) < uWNear) { collapse(); return; }   // no giant glyphs at the lens
    float nW = setLen(uWSet);
    float idx2 = uWPick < 0.5 ? 0.0 : floor(h11(iSeed + 3.0 + (uWCycle > 0.0 ? floor(uTime * uWCycle + h11(iSeed) * 9.0) : 0.0)) * nW);
    vCode = setCode(uWSet, idx2);
    float b = uWGain;
    if (uWBlink > 0.0) b *= 0.15 + 0.85 * smoothstep(0.3, 1.0, sin(uTime * uWBlink + iSeed * 7.0));
    if (uWHead > 0.0) b *= 0.3 + 2.2 * pow(fract(-uTime * 0.5 + h11(floor(iPos.x * 4.0) + floor(iPos.z * 4.0) * 31.0) + fall / uWHeight), 6.0);
    vCol = uWCol * iCol * b * uWStrength;
    if (uWFog > 0.0) vCol *= 1.0 - clamp((distance(p, uCamPos) - uFogNear) / (uFogFar - uFogNear), 0.0, 1.0) * 0.9;
    vUv = vec2(position.x + 0.5, position.y + 0.5);
    vec4 mv = viewMatrix * vec4(p, 1.0);
    mv.xy += position.xy * size;
    gl_Position = projectionMatrix * mv;
    return;
  }
  // ================= everything else: billboards / surface glyphs =================
  if (distance(wPos, uCamPos) < uNearCull) { collapse(); return; }   // never let props smother the camera
  float sh = shadowAt(wPos + wN * 0.04);
  vec3 L = lightAt(wPos, wN, sh);
  float lum = dot(L, vec3(0.3, 0.55, 0.15));
  if (uLightPick > 0.5) idx = clamp(floor(pow(clamp(lum * uGain, 0.0, 1.0), 1.1) * (n - 0.01) + (h11(seed) - 0.5) * 1.2), 0.0, n - 1.0);
  float b = uEmissive > 0.0 ? uEmissive : max(pow(lum * uGain, uLightPick > 0.5 ? 1.4 : 1.0), uMinB);
  if (uStripe.y > 0.0 && iPos.y < uStripe.x) b *= mod(floor(iPos.y * uStripe.y), 2.0) < 1.0 ? 1.15 : 0.55;
  if (uFlicker > 0.5 || abs(set - uFlickerSet) < 0.5) b *= 0.55 + 0.45 * sin(uTime * 9.0 + iSeed * 3.1);
  if (uSwitchable > 0.5) { float on = uSwitch[int(iParam)]; b *= mix(0.12, 1.0 + 0.1 * sin(uTime * 7.0 + iSeed), on); if (on < 0.5) tint = vec3(0.6, 0.55, 0.5); }
  if (iPos.y > uClipY) { collapse(); return; }
  if (uCycle > 0.5) {
    idx = floor(h11(iSeed + floor(uTime * 9.0 + h11(iSeed) * 9.0)) * n);
    float head = fract(-uTime * 0.9 + h11(floor(iPos.z * 9.0 + iPos.x * 3.0)) + iPos.y * 0.22);
    b *= 0.35 + pow(head, 5.0) * 1.8;
  }
  float code = setCode(set, max(idx, 0.0));
  vCode = code;
  float fog = clamp((distance(wPos, uCamPos) - uFogNear) / (uFogFar - uFogNear), 0.0, 1.0);
  vCol = tint * b * (1.0 - fog * 0.9);
  if (uEmissive <= 0.0) { vCol *= mix(vec3(1.0), normalize(L + 0.001) * 1.7, 0.3); vCol = min(vCol, vec3(0.95)); }
  if (uShadowOn > 1.5) vCol = vec3(sh, lum, 0.0);
  vUv = vec2(position.x + 0.5, position.y + 0.5);
  vec4 mv;
  if (iMode > 0.5 && iMode < 1.5) {
    vec3 up = abs(iNrm.y) > 0.92 ? vec3(0.0, 0.0, -1.0) : vec3(0.0, 1.0, 0.0);
    vec3 tx = normalize(cross(up, iNrm));
    vec3 ty = normalize(cross(iNrm, tx));
    vec3 p = iPos + iNrm * 0.006 + tx * position.x * size.x + ty * position.y * size.y;
    mv = modelViewMatrix * vec4(p, 1.0);
  } else {
    mv = modelViewMatrix * vec4(iPos, 1.0);
    if (uFlat > 0.5) { // lies flat on the ground (cracks, grid): offset in world xz
      vec3 wp = (modelMatrix * vec4(iPos, 1.0)).xyz + vec3(position.x * size.x, 0.0, -position.y * size.y);
      mv = viewMatrix * vec4(wp, 1.0);
    } else mv.xy += position.xy * size;
  }
  gl_Position = projectionMatrix * mv;
}`;
}

export const fragmentShader = /* glsl */`
precision highp float;
uniform sampler2D tAtlas;
in vec2 vUv; flat in float vCode; in vec3 vCol;
out vec4 outColor;
void main(){
  vec2 tile = vec2(mod(vCode, 16.0), floor(vCode / 16.0));
  vec2 auv = (tile + vec2(vUv.x, 1.0 - vUv.y)) / vec2(16.0, 6.0);
  auv.y = 1.0 - auv.y;
  float m = texture(tAtlas, auv).r;
  if (m < 0.35) discard;
  outColor = vec4(vCol * m, 1.0);
}`;
