// Shared settings for the Milestone 0 test page.
import { hashString } from './core/rng.js';

// Room codes become matchmaking ids like "iforg-K7QM".
export const ROOM_PREFIX = 'iforg-';

// Player colours. The same list colours the 3D characters and the name tokens in the panel.
export const PLAYER_COLORS = ['#ef6a45', '#4a9be0', '#f2b632', '#55b57a', '#a67bd6', '#ee7aa8'];

// What a player can change about how they look. Indexes, so they are cheap to send.
export const HAT_NAMES = ['No hat', 'Beret', 'Top hat', 'Flat cap', 'Fedora', 'Party cone'];
export const FACE_NAMES = ['Smile', 'Cool', 'Worried', 'Grumpy', 'Wink'];
export const SKIN_TONES = ['#f1c9a0', '#d9a273', '#b87a4b', '#8a5634'];

export function cleanLook(l) {
  const n = (v, max) => { v = Math.floor(Number(v)); return v >= 0 && v < max ? v : 0; };
  l = l || {};
  return { c: n(l.c, PLAYER_COLORS.length), h: n(l.h, HAT_NAMES.length), f: n(l.f, FACE_NAMES.length), s: n(l.s, SKIN_TONES.length) };
}

export const MAP_IDS = ['museum', 'atrium', 'manor'];
export const SCORE = { paint: 100, catch: 150, fake: 100, noSteal: 300 }; // noSteal: taken off a forger who gets nothing into a van all game
export const RESULTS_MS = 9000;

export const DEFAULT_SETTINGS = { guard: 'player', forgers: 3, guards: 1, minutes: 5, crowd: 8, ai: 'normal', map: 'vote', stamina: true, penalty: true };

export function cleanSettings(s) {
  s = s || {};
  const n = (v, lo, hi, d) => { v = Math.floor(Number(v)); return v >= lo && v <= hi ? v : d; };
  return {
    guard: s.guard === 'ai' ? 'ai' : 'player',
    forgers: n(s.forgers, 1, 6, DEFAULT_SETTINGS.forgers),
    guards: n(s.guards, 1, 3, DEFAULT_SETTINGS.guards),
    minutes: n(s.minutes, 3, 10, DEFAULT_SETTINGS.minutes),
    crowd: n(s.crowd, 0, 60, DEFAULT_SETTINGS.crowd),
    ai: ['easy', 'normal', 'hard'].includes(s.ai) ? s.ai : 'normal',
    map: s.map === 'vote' || MAP_IDS.includes(s.map) ? s.map : 'vote',   // 'vote' = players pick before each round
    stamina: s.stamina !== false,                                          // guards tire when they sprint
    penalty: s.penalty !== false,                                          // forgers who never steal lose points
  };
}

export function colorIndex(id) {
  return hashString(String(id)) % PLAYER_COLORS.length;
}

// Shared helpers now live in core/. Re-exported so older imports keep working.
export { hashString, seededRandom } from './core/rng.js';
export { CODE_CHARS, brokerOptions, brokerWebSocketUrl, peerOptions } from './core/broker.js';
export { planMatch } from './core/match.js';
