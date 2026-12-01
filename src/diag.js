// Network and device checks, shown as a list in the panel.
// "Copy results" turns them into plain text so they can be pasted into a chat.

import { brokerWebSocketUrl } from './config.js';

export const CHECK_DEFS = [
  ['page', 'Where the game loaded from'],
  ['webgl', '3D graphics'],
  ['webrtc', 'Direct connections'],
  ['broker', 'Matchmaking server'],
  ['stun', 'Public address lookup'],
  ['link', 'Two-player link'],
  ['fps', 'Frame rate'],
];

const ICONS = {
  ok: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5.5 12.5l4.2 4.2L18.5 7.8"/></svg>',
  warn: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5.5v8"/><path d="M12 18.4v.2"/></svg>',
  fail: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6.5 6.5l11 11M17.5 6.5l-11 11"/></svg>',
  pending: '<svg class="spin" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 4.5a7.5 7.5 0 1 1-7.5 7.5"/></svg>',
  idle: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 12h10"/></svg>',
};

const STATE_WORDS = { ok: 'OK', warn: 'Careful', fail: 'Problem', pending: 'Checking', idle: 'Not tried yet' };

const rows = new Map();
let gpuName = 'unknown';

export function initChecks(listEl, defs) {
  for (const [key, label] of defs) {
    const li = document.createElement('li');
    li.className = 'check pending';
    li.innerHTML =
      '<span class="badge"></span><span class="what"><strong class="lb"></strong><span class="dt"></span></span>';
    li.querySelector('.lb').textContent = label;
    listEl.appendChild(li);
    rows.set(key, { label, status: 'pending', detail: '', li });
    paint(key);
  }
}

function paint(key) {
  const row = rows.get(key);
  row.li.className = 'check ' + row.status;
  row.li.querySelector('.badge').innerHTML = ICONS[row.status];
  row.li.querySelector('.dt').textContent = row.detail;
  row.li.setAttribute('aria-label', `${row.label}: ${STATE_WORDS[row.status]}. ${row.detail}`);
  summarise();
}

// One line next to the "Connection check" heading, so it can stay folded.
function summarise() {
  const el = document.getElementById('check-sum');
  if (!el) return;
  const counts = { ok: 0, warn: 0, fail: 0, pending: 0, idle: 0 };
  for (const r of rows.values()) counts[r.status]++;
  let level = 'ok';
  let text = 'All fine';
  if (counts.fail) { level = 'fail'; text = counts.fail === 1 ? '1 problem' : counts.fail + ' problems'; }
  else if (counts.warn) { level = 'warn'; text = counts.warn === 1 ? '1 to watch' : counts.warn + ' to watch'; }
  else if (counts.pending) { level = 'pending'; text = 'Checking'; }
  el.dataset.level = level;
  el.textContent = text;
}

export function setCheck(key, status, detail = '') {
  const row = rows.get(key);
  if (!row) return;
  row.status = status;
  row.detail = detail;
  paint(key);
}

export function checkStatus(key) {
  const row = rows.get(key);
  return row ? row.status : null;
}

let extraLines = () => [];
export function setExtraReport(fn) { extraLines = fn; }

export function buildReport() {
  const mark = { ok: 'OK', warn: 'CAREFUL', fail: 'PROBLEM', pending: 'CHECKING', idle: 'NOT TRIED' };
  const lines = ['Art Forger, Milestone 0 results', new Date().toISOString(), ''];
  for (const row of rows.values()) {
    lines.push(`${mark[row.status]}  ${row.label}: ${row.detail || '-'}`);
  }
  lines.push(
    '',
    'Version: ' + (typeof __VERSION__ === 'undefined' ? 'dev' : __VERSION__),
    'Page: ' + location.origin + location.pathname,
    'Browser: ' + navigator.userAgent,
    'Screen: ' + screen.width + 'x' + screen.height + ' at ' + (window.devicePixelRatio || 1) + 'x',
    'Graphics: ' + gpuName,
    ...extraLines(),
  );
  return lines.join('\n');
}

// ---- The individual checks ----

function checkPage() {
  const secure = window.isSecureContext ? 'secure page' : 'not a secure page';
  setCheck('page', 'ok', `${location.host || 'local file'} (${secure})`);
}

function checkWebGL() {
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
    if (!gl) throw new Error('none');
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    gpuName = ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : 'unknown graphics chip';
    setCheck('webgl', 'ok', gpuName);
  } catch {
    setCheck('webgl', 'fail', 'This browser cannot draw 3D. The game will not run here.');
  }
}

function checkWebRTC() {
  if (typeof RTCPeerConnection === 'undefined') {
    setCheck('webrtc', 'fail', 'Not available in this browser or blocked by policy.');
  } else {
    setCheck('webrtc', 'ok', 'Available');
  }
}

function checkBroker() {
  return new Promise((resolve) => {
    const id = 'probe' + Math.random().toString(36).slice(2, 10);
    const token = Math.random().toString(36).slice(2, 10);
    let ws = null;
    let done = false;
    const end = (status, detail) => {
      if (done) return;
      done = true;
      try { if (ws) ws.close(); } catch { /* ignore */ }
      setCheck('broker', status, detail);
      resolve();
    };
    try {
      ws = new WebSocket(brokerWebSocketUrl(id, token));
    } catch (err) {
      end('fail', 'Blocked: ' + err.message);
      return;
    }
    ws.onopen = () => end('ok', 'Reached it');
    ws.onerror = () => end('fail', 'Could not connect. The network is probably blocking it.');
    ws.onclose = () => end('fail', 'Connection closed straight away.');
    setTimeout(() => end('fail', 'No answer after 8 seconds. Probably blocked.'), 8000);
  });
}

function checkStun() {
  return new Promise((resolve) => {
    if (typeof RTCPeerConnection === 'undefined') {
      setCheck('stun', 'fail', 'Needs direct connections, which are not available.');
      resolve();
      return;
    }
    let pc = null;
    let done = false;
    let sawPublic = false;
    let sawLocal = false;
    const finish = () => {
      if (done) return;
      done = true;
      try { if (pc) pc.close(); } catch { /* ignore */ }
      if (sawPublic) setCheck('stun', 'ok', 'Found this network\'s public address');
      else if (sawLocal) setCheck('stun', 'warn', 'No public address. Players on the same network should still connect.');
      else setCheck('stun', 'fail', 'No way to connect found at all.');
      resolve();
    };
    try {
      pc = new RTCPeerConnection({ iceServers: [{ urls: 'stun:stun.l.google.com:19302' }] });
    } catch {
      setCheck('stun', 'fail', 'Could not start a test connection.');
      resolve();
      return;
    }
    pc.createDataChannel('probe');
    pc.onicecandidate = (e) => {
      if (!e.candidate) { finish(); return; }
      const text = e.candidate.candidate;
      if (text.includes(' typ srflx')) { sawPublic = true; finish(); }
      else if (text.includes(' typ host')) sawLocal = true;
    };
    pc.createOffer().then((offer) => pc.setLocalDescription(offer)).catch(finish);
    setTimeout(finish, 8000);
  });
}

export function runNetworkChecks() {
  checkPage();
  checkWebGL();
  checkWebRTC();
  setCheck('link', 'idle', 'Not tried yet. Make a room on one device and join it from another.');
  setCheck('fps', 'pending', 'Measuring…');
  // Start these two together; each reports on its own.
  return Promise.all([checkBroker(), checkStun()]);
}
