// Every glyphkit preset has a Chinese label in the showcase (pitfall: a new preset added to presets.js / fx.js
// never shows up in the picker, or shows as "?").
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { COVER_PRESETS, WEATHER_PRESETS } from '../../../glyphkit/presets.js';
import { fxCatalogue } from '../../../glyphkit/fx.js';
import { COVER_ZH, WEATHER_ZH, FX_ZH } from '../labels.js';

for (const [what, presets, zh] of [['cover', COVER_PRESETS, COVER_ZH], ['weather', WEATHER_PRESETS, WEATHER_ZH], ['fx', fxCatalogue(), FX_ZH]]) {
  test(`showcase labels every ${what} preset, and nothing else`, () => {
    assert.deepEqual(Object.keys(zh).sort(), Object.keys(presets).sort());
  });
}
