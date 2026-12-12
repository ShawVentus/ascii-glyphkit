// The courtyard's ground fields, built from the world config with glyphkit's makeFields
// (one description -> JS masks for gameplay AND GLSL masks for rendering).
import { makeFields } from '../../glyphkit/fields.js';
import { CONFIG } from './config/index.js';

export function makeWorld(C) {
  const F = makeFields({ water: C.ponds, river: C.river, paths: C.paths, solids: (C.houses || []).map(([cx, cz, w, d]) => [cx, cz, w, d]), grass: {} });
  return { C, PONDS: C.ponds || [], HOUSES: C.houses || [], PATHS: C.paths || [], RIVER: C.river, LANTERNS: C.lanterns || [],
    waterMask: F.waterMask, pathMask: F.pathMask, inBuilding: F.solidMask, grassDensity: F.grassDensity, fields: F, WORLD_GLSL: F.GLSL };
}
const W = makeWorld(CONFIG);
export const { PONDS, HOUSES, LANTERNS, RIVER, waterMask, pathMask, inBuilding, grassDensity, fields, WORLD_GLSL } = W;
export { CONFIG };
