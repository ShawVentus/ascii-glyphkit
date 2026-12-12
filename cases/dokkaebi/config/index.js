// Pick the world: ?world=<name> (default: the first entry).
import dokkaebi from './dokkaebi.js';
export const WORLDS = { dokkaebi };
const q = typeof location !== 'undefined' ? new URLSearchParams(location.search).get('world') : null;
export const CONFIG = WORLDS[q] || Object.values(WORLDS)[0];
