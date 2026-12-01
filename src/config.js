// Shared settings for the Milestone 0 test page.

const params = new URLSearchParams(location.search);

// Room codes become matchmaking ids like "iforg-K7QM".
export const ROOM_PREFIX = 'iforg-';

// No I, L, O, 0 or 1: they get mixed up when read aloud.
export const CODE_CHARS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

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

export const SCORE = { paint: 100, catch: 150, fake: 100 };
export const RESULTS_MS = 9000;

export const DEFAULT_SETTINGS = { guard: 'player', forgers: 3, guards: 1, minutes: 5, crowd: 8, ai: 'normal' };

export function cleanSettings(s) {
  s = s || {};
  const n = (v, lo, hi, d) => { v = Math.floor(Number(v)); return v >= lo && v <= hi ? v : d; };
  return {
    guard: s.guard === 'ai' ? 'ai' : 'player',
    forgers: n(s.forgers, 1, 6, DEFAULT_SETTINGS.forgers),
    guards: n(s.guards, 1, 3, DEFAULT_SETTINGS.guards),
    minutes: n(s.minutes, 3, 10, DEFAULT_SETTINGS.minutes),
    crowd: n(s.crowd, 0, 20, DEFAULT_SETTINGS.crowd),
    ai: ['easy', 'normal', 'hard'].includes(s.ai) ? s.ai : 'normal',
  };
}

export function hashString(text) {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h >>> 0;
}

export function colorIndex(id) {
  return hashString(String(id)) % PLAYER_COLORS.length;
}

// By default we use the free public PeerJS matchmaking server.
// For testing, add ?broker=localhost:9000 to the address to use a different one
// (add &secure=1 when that server uses https).
export function brokerOptions() {
  const custom = params.get('broker');
  if (!custom) return {};
  const [host, port] = custom.split(':');
  return { host, port: Number(port) || 9000, path: '/', secure: params.get('secure') === '1' };
}

export function brokerWebSocketUrl(id, token) {
  const o = brokerOptions();
  if (!o.host) return `wss://0.peerjs.com/peerjs?key=peerjs&id=${id}&token=${token}`;
  return `${o.secure ? 'wss' : 'ws'}://${o.host}:${o.port}/peerjs?key=peerjs&id=${id}&token=${token}`;
}

export function peerOptions() {
  return { ...brokerOptions(), debug: 0 };
}

// Small seeded random generator so "random" details look the same on every load.
export function seededRandom(seed) {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

// Who guards in which round. Everyone guards once; with an uneven count the wrap-around gives a few
// players a second turn. With an AI guard nobody rotates and the host's three rounds are all forger rounds.
export function planMatch(ids, settings, rand = Math.random) {
  const order = [...ids];
  for (let i = order.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [order[i], order[j]] = [order[j], order[i]];
  }
  if (settings.guard === 'ai') return { of: 3, guardsOf: () => [] };
  const per = Math.min(settings.guards, Math.max(1, order.length - 1));
  const of = Math.max(1, Math.ceil(order.length / per));
  return { of, guardsOf: (r) => Array.from({ length: per }, (_, k) => order[(r * per + k) % order.length]) };
}
