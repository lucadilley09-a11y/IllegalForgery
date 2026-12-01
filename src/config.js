// Shared settings for the Milestone 0 test page.

const params = new URLSearchParams(location.search);

// Room codes become matchmaking ids like "iforg-K7QM".
export const ROOM_PREFIX = 'iforg-';

// No I, L, O, 0 or 1: they get mixed up when read aloud.
export const CODE_CHARS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

// Player colours. The same list colours the 3D characters and the name tokens in the panel.
export const PLAYER_COLORS = ['#ef6a45', '#4a9be0', '#f2b632', '#55b57a', '#a67bd6', '#ee7aa8'];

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
