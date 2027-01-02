// What each district asks of the player. One file per mission, all on the same base (mission.js).
import './missions.css';
import { Blackout } from './blackout.js';
import { Thief } from './thief.js';
import { Valves } from './valves.js';
import { Storm } from './storm.js';
import { Seed } from './seed.js';

export const MISSIONS = { blackout: Blackout, thief: Thief, valves: Valves, storm: Storm, seed: Seed };
export { MissionHud } from './mission.js';
