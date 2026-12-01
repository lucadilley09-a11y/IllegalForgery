// Where the matchmaking server lives. By default the free public PeerJS one.

const params = new URLSearchParams(location.search);

// No I, L, O, 0 or 1: they get mixed up when read aloud.
export const CODE_CHARS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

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
