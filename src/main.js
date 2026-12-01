import '@fontsource-variable/fredoka';
import '@fontsource-variable/nunito';
import './style.css';
import * as THREE from 'three';
import { Net } from './net.js';
import { PLAYER_COLORS, HAT_NAMES, FACE_NAMES, SKIN_TONES, cleanLook, cleanSettings, DEFAULT_SETTINGS, colorIndex, hashString, seededRandom, SCORE } from './config.js';
import { nextStep, startScale } from './core/quality.js';
import { Directory } from './core/directory.js';
import { NEWS, CURRENT_VERSION } from './news.js';
import { makeSfx, announceBanner, confetti } from './core/fx.js';
import { mergeScene, outlineScene, outlineChar, makeOutlineMaterial } from './core/render.js';
import { AiGuard } from './ai.js';
import { MAPS, MAP_LIST, scatterDecor } from './maps.js';
import { createLobbyStage, STAGE_LAYER } from './lobbystage.js';
import { heightAt, settle, stairAt } from './floors.js';
import { buildCharacter, poseCharacter, drawLook, setCarry } from './character.js';
import { makePaintingTexture, drawPainting, paintingTitle, paintingCanvasSize } from './paintings.js';
import { SketchPad, similarity } from './sketch.js';
import { makeCrowd, randomLook } from './crowd.js';
import { CHECK_DEFS, initChecks, setCheck, runNetworkChecks, buildReport, setExtraReport } from './diag.js';

// Keep the first few problems so the report can show them (a black screen usually leaves a clue here).
const problems = [];
const noteProblem = (t) => { if (problems.length < 8 && !problems.includes(t)) problems.push(t); };
window.addEventListener('error', (e) => noteProblem(`error: ${e.message} (${(e.filename || '').split('/').pop()}:${e.lineno})`));
window.addEventListener('unhandledrejection', (e) => noteProblem(`promise: ${e.reason && e.reason.message || e.reason}`));
for (const k of ['error', 'warn']) { const o = console[k].bind(console); console[k] = (...a) => { noteProblem(`${k}: ${a.map((x) => String(x && x.message || x)).join(' ').slice(0, 220)}`); o(...a); }; }
let probe = 'not measured yet';

const $ = (id) => document.getElementById(id);
const params = new URLSearchParams(location.search);

// ---------------------------------------------------------------------------
// Panel
// ---------------------------------------------------------------------------

initChecks($('checks'), CHECK_DEFS);
runNetworkChecks();

function loadName() {
  try {
    const saved = localStorage.getItem('af-name');
    if (saved) return saved;
  } catch { /* storage can be blocked */ }
  return 'Player ' + (10 + Math.floor(Math.random() * 90));
}

function saveName(name) {
  try { localStorage.setItem('af-name', name); } catch { /* ignore */ }
}

const nameInput = $('name');
nameInput.value = loadName();
const myName = () => (nameInput.value.replace(/\s+/g, ' ').trim() || 'Player').slice(0, 14);
let committedName = myName();

// How I look: saved on this device, shared with the room.
function loadLook() {
  try {
    const raw = localStorage.getItem('af-look');
    if (raw) return cleanLook(JSON.parse(raw));
  } catch { /* storage can be blocked, or the saved value is junk */ }
  return cleanLook({ c: Math.floor(Math.random() * PLAYER_COLORS.length), s: Math.floor(Math.random() * SKIN_TONES.length) });
}
let myLook = loadLook();

// Called when the player finishes editing their tag (Enter, or clicking away).
function commitName() {
  if (!nameInput.value.trim()) nameInput.value = committedName; // an empty tag is not a name
  const next = myName();
  nameInput.value = next;
  if (next === committedName) return;
  committedName = next;
  saveName(next);
  if (net.role) net.rename(next);
  renderPlayers();
}
nameInput.addEventListener('change', commitName);
nameInput.addEventListener('blur', commitName);
nameInput.addEventListener('keydown', (e) => { if (e.key === 'Enter') { commitName(); nameInput.blur(); } });

function setStatus(text, level) {
  const el = $('status');
  el.textContent = text;
  el.dataset.level = level || 'info';
}

function setBusy(button, busy) {
  if (busy) button.setAttribute('aria-busy', 'true');
  else button.removeAttribute('aria-busy');
}

function showRoom(code) {
  const tiles = $('tiles');
  tiles.replaceChildren();
  for (const ch of code) {
    const tile = document.createElement('span');
    tile.className = 'tile';
    tile.textContent = ch;
    tiles.appendChild(tile);
  }
  $('room').hidden = false;
}

function hideRoom() {
  $('room').hidden = true;
  $('tiles').replaceChildren();
}

// Players in the room: id -> { name, avatar, x, z, yaw, tx, tz, tyaw, ms }
const players = new Map();

let meReady = false;

function tagEl(text, cls) {
  const t = document.createElement('span');
  t.className = 'tag ' + cls;
  t.textContent = text;
  return t;
}

function renderPlayers() {
  const list = $('players');
  list.replaceChildren();
  if (!net.role) { updateLobbyButton(); syncPublic(); paintLobbies(); return; }
  const rows = [{ id: net.myId || 'me', look: myLook, name: myName(), you: true, host: net.role === 'host', ready: net.role === 'host' || meReady }];
  for (const [id, p] of players) rows.push({ id, look: p.look, name: p.name, you: false, host: id === net.hostId, ready: !!p.ready });
  for (const r of rows) {
    const li = document.createElement('li');
    li.className = 'player';
    li.style.background = PLAYER_COLORS[cleanLook(r.look).c];
    const icon = document.createElement('canvas');
    icon.width = 56; icon.height = 56;
    icon.className = 'head-icon';
    drawLook(icon, r.look);
    li.append(icon);
    const label = document.createElement('span');
    label.textContent = r.name;
    li.append(label);
    if (r.you) {
      const you = document.createElement('span');
      you.className = 'you';
      you.textContent = 'you';
      li.append(you);
    }
    li.append(r.host ? tagEl('host', 'yes') : r.ready ? tagEl('ready', 'yes') : tagEl('not yet', 'wait'));
    list.appendChild(li);
  }
  renderRules();
  updateLobbyButton();
  syncPublic();
  paintLobbies();
}

// The big button in the ticket: Ready up for guests, Start game for the host, and a way back in once the game is on.
function updateLobbyButton() {
  const inRoom = !!net.role;
  $('play').hidden = inRoom;
  const b = $('btn-lobby');
  b.hidden = !inRoom;
  if (!inRoom) return;
  const main = $('lobby-main'), sub = $('lobby-sub');
  b.classList.toggle('ready', net.role === 'client' && meReady && !net.started);
  if (net.started) {
    main.textContent = 'Back to the game';
    sub.textContent = 'The heist is already on';
    b.disabled = false;
    return;
  }
  if (net.role === 'host') {
    const others = [...players.values()];
    const waiting = others.filter((p) => !p.ready).length;
    const s = net.settings || DEFAULT_SETTINGS;
    const solo = !others.length && s.guard === 'ai' && s.forgers === 1;
    main.textContent = solo ? 'Start solo heist' : 'Start game';
    if (solo) { sub.textContent = 'Just you against the AI guard'; b.disabled = false; }
    else if (!others.length) { sub.textContent = 'Waiting for someone to join'; b.disabled = true; }
    else if (waiting) { sub.textContent = `${others.length - waiting} of ${others.length} ready`; b.disabled = true; }
    else { sub.textContent = others.length === 1 ? 'Your friend is ready' : 'Everyone is ready'; b.disabled = false; }
  } else {
    main.textContent = meReady ? "You're ready" : 'Ready up';
    sub.textContent = meReady ? 'Tap again to take it back' : 'Tell the host you are set';
    b.disabled = false;
  }
}

// ---- Look picker ----

const wrap = (i, d, n) => (i + d + n) % n;

function paintLook() {
  drawLook($('look-preview'), myLook);
  $('look-h').textContent = HAT_NAMES[myLook.h];
  $('look-f').textContent = FACE_NAMES[myLook.f];
  for (const [id, key, list] of [['sw-c', 'c', PLAYER_COLORS], ['sw-s', 's', SKIN_TONES]]) {
    const box = $(id);
    if (!box.children.length) {
      list.forEach((color, i) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'swatch';
        b.style.background = color;
        b.setAttribute('aria-label', `${key === 'c' ? 'Shirt' : 'Skin'} ${i + 1}`);
        b.addEventListener('click', () => setLook({ [key]: i }));
        box.appendChild(b);
      });
    }
    [...box.children].forEach((b, i) => b.setAttribute('aria-pressed', String(i === myLook[key])));
  }
}

function setLook(patch) {
  myLook = cleanLook({ ...myLook, ...patch });
  try { localStorage.setItem('af-look', JSON.stringify(myLook)); } catch { /* ignore */ }
  net.setLook(myLook);
  paintLook();
  renderPlayers();
}

for (const b of document.querySelectorAll('.step[data-look]')) {
  b.addEventListener('click', () => {
    const key = b.dataset.look;
    const n = key === 'h' ? HAT_NAMES.length : FACE_NAMES.length;
    setLook({ [key]: wrap(myLook[key], Number(b.dataset.d), n) });
  });
}

// ---- Rules (the host changes them, everyone sees them) ----

function elt(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}

function renderRules() {
  const box = $('rules');
  box.replaceChildren();
  if (!net.role) return;
  const s = net.settings || DEFAULT_SETTINGS;
  const editable = net.role === 'host' && !net.started;
  box.append(elt('p', 'rules-label', editable ? 'Rules' : 'Rules (the host sets these)'));

  const row = (label) => {
    const r = elt('div', 'rule');
    r.append(elt('span', 'rule-name', label));
    return r;
  };
  const stepper = (key, label, lo, hi, unit, by = 1) => {
    const r = row(label);
    const ctl = elt('div', 'rule-ctl');
    const minus = elt('button', 'step', '\u2212');
    const plus = elt('button', 'step', '+');
    for (const b of [minus, plus]) { b.type = 'button'; b.disabled = !editable; }
    minus.setAttribute('aria-label', `Fewer ${label.toLowerCase()}`);
    plus.setAttribute('aria-label', `More ${label.toLowerCase()}`);
    minus.disabled = !editable || s[key] <= lo;
    plus.disabled = !editable || s[key] >= hi;
    minus.addEventListener('click', () => net.setSettings({ [key]: Math.max(lo, s[key] - by) }));
    plus.addEventListener('click', () => net.setSettings({ [key]: Math.min(hi, s[key] + by) }));
    ctl.append(minus, elt('span', 'rule-val', unit ? `${s[key]} ${unit}` : String(s[key])), plus);
    r.append(ctl);
    return r;
  };

  const g = row('Guard');
  const seg = elt('div', 'seg seg-sm');
  for (const [val, text] of [['player', 'A player'], ['ai', 'AI']]) {
    const b = elt('button', 'seg-btn', text);
    b.type = 'button';
    b.disabled = !editable;
    b.setAttribute('aria-pressed', String(s.guard === val));
    b.addEventListener('click', () => net.setSettings({ guard: val }));
    seg.append(b);
  }
  g.append(seg);
  box.append(g, stepper('forgers', 'Forgers', 1, 6));
  if (s.guard === 'player') box.append(stepper('guards', 'Guards', 1, 4));
  box.append(stepper('minutes', 'Round length', 3, 10, 'min'));
  box.append(stepper('crowd', 'Visitors', 0, 60, '', 2));
  const choice = (key, label, opts) => {
    const r = row(label);
    const sg = elt('div', 'seg seg-sm');
    for (const [val, text] of opts) {
      const b = elt('button', 'seg-btn', text);
      b.type = 'button'; b.disabled = !editable;
      b.setAttribute('aria-pressed', String(s[key] === val));
      b.addEventListener('click', () => net.setSettings({ [key]: val }));
      sg.append(b);
    }
    r.append(sg);
    return r;
  };
  box.append(choice('map', 'Map', [['vote', 'Vote'], ['museum', 'Museum'], ['atrium', 'Atrium'], ['manor', 'Manor']]));
  if (s.guard === 'player') box.append(choice('stamina', 'Guard tires', [[true, 'On'], [false, 'Off']]));
  box.append(choice('penalty', 'No-steal penalty', [[true, 'On'], [false, 'Off']]));
  if (s.guard === 'ai') {
    const d = row('AI difficulty');
    const dseg = elt('div', 'seg seg-sm');
    for (const [val, text] of [['easy', 'Easy'], ['normal', 'Normal'], ['hard', 'Hard']]) {
      const b = elt('button', 'seg-btn', text);
      b.type = 'button';
      b.disabled = !editable;
      b.setAttribute('aria-pressed', String(s.ai === val));
      b.addEventListener('click', () => net.setSettings({ ai: val }));
      dseg.append(b);
    }
    d.append(dseg);
    box.append(d);
  }

  // The plain sums: how many people, how many rounds, how long.
  const total = players.size + 1;
  const rounds = s.guard === 'player' ? Math.max(1, Math.ceil(total / s.guards)) : 3;
  const note = elt('p', 'rules-note', `${total} ${total === 1 ? 'player' : 'players'} \u00b7 ${rounds} ${rounds === 1 ? 'round' : 'rounds'} \u00b7 about ${rounds * s.minutes} min \u00b7 ${s.penalty ? `forgers who never get a painting into a van lose ${SCORE.noSteal}` : 'no penalty for not stealing'}`);
  box.append(note);
  if (s.guard === 'player') {
    const full = s.forgers + s.guards;
    if (total < full) note.append(elt('span', 'rules-warn', `Full game is ${s.forgers} forgers + ${s.guards} guard${s.guards > 1 ? 's' : ''}. Roles will adjust to who is here.`));
    else if (total % s.guards) note.append(elt('span', 'rules-warn', 'Uneven: someone would guard twice.'));
  }
}

// ---- Rounds ----

let round = null;       // { n, of, guards, forgers, secs } while a game is on
let phase = 'idle';     // idle | reveal | play | over
let roundEndsAt = 0;
let splashTimer = 0;
const REVEAL_MS = 3500;

const roleOf = (id) => (round ? (round.guards.includes(id) ? 'guard' : 'forger') : null);
const nameOf = (id) => (id === net.myId ? 'You' : (players.get(id) && players.get(id).name) || 'Someone');

function applyRoles() {
  for (const [id, p] of players) {
    const role = roleOf(id);
    if (p.role !== role) { p.role = role; rebuildAvatar(id); }
  }
}

function spawnMe() {
  if (!round) return;
  const m = currentMap || MAPS.museum;
  if (roleOf(net.myId) === 'guard') {
    const [x, z, yaw] = m.guardSpawn(Math.max(0, round.guards.indexOf(net.myId)));
    me.x = x; me.z = z; me.yaw = yaw;
  } else {
    const [x, z, yaw] = m.forgerSpawn(Math.max(0, round.forgers.indexOf(net.myId)), round.forgers.length);
    me.x = x; me.z = z; me.yaw = yaw;
  }
  me.fl = 0; me.y = 0;
  me.pitch = 0;
}

function showSplash(kicker, title, accentWord, accentClass, sub, button) {
  $('splash-kicker').textContent = kicker;
  const t = $('splash-title');
  t.replaceChildren(document.createTextNode(title + ' '));
  if (accentWord) { const em = document.createElement('em'); em.className = accentClass || ''; em.textContent = accentWord; t.append(em); }
  $('splash-sub').textContent = sub;
  $('splash-btn').hidden = !button;
  $('splash').hidden = false;
}
function hideSplash() { $('splash-skip').hidden = true; clearTimeout(splashTimer); $('splash').hidden = true; $('splash-copies').hidden = true; $('splash-board').hidden = true; }

function renderCopies() {
  const box = $('splash-copies');
  box.replaceChildren();
  box.hidden = copies.length === 0;
  for (const c of copies) {
    const row = elt('div', 'copy');
    const head = elt('div', 'copy-head');
    head.append(elt('span', '', c.title), elt('b', '', `${c.sim}% close`));
    const fig = (src, cap) => { const f = elt('figure'); const img = document.createElement('img'); img.src = src; img.alt = cap; f.append(img, elt('figcaption', '', cap)); return f; };
    row.append(head, fig(c.drawn, 'Yours'), fig(c.original, 'The real one'));
    box.append(row);
  }
}

// Swap the building for the map the players voted for. Cheap when it is the one already standing.
function loadMap(id) {
  if (!renderer || (currentMap && currentMap.id === id)) return;
  buildRoom(id);
  applyTier(tier);
  setStationsVisible();
}

function startRound(r) {
  round = r;
  $('vote').hidden = true; clearInterval(voteTimerId);
  loadMap(r.map || 'museum');
  if (r.n === 1) { copies.length = 0; studied = -1; }
  if (padOpen) pad.close();
  resetWalls();
  out = false; freezeUntil = 0; actUntil = 0;
  for (const p of players.values()) { p.seenAt = 0; p.out = false; if (p.avatar) p.avatar.visible = !!p.seen; }
  applyRoles();
  setStationsVisible();
  buildCrowd((net.settings || DEFAULT_SETTINGS).crowd, paintingSeed ^ (r.n * 7919));
  buildCans(paintingSeed ^ (r.n * 104729));
  const mp = currentMap || MAPS.museum, g0 = mp.guardSpawn(0);
  ai.hide(); ai.tx = ai.x = g0[0]; ai.tz = ai.z = g0[1]; ai.fl = 0;
  if (net.role === 'host' && r.guards.length === 0) { ai.brain.setGraph(mp.nodes, mp.edges); ai.brain.reset([g0[0], g0[1]]); }
  colorVans();
  $('hint').textContent = roleOf(net.myId) === 'guard' ? HINT_GUARD : HINT_FORGER;
  spawnMe();
  phase = 'reveal';
  roundEndsAt = performance.now() + REVEAL_MS + r.secs * 1000;
  if (mode !== 'play') setMode('play');
  const guard = roleOf(net.myId) === 'guard';
  const guardNames = r.guards.length ? r.guards.map(nameOf).join(', ') : 'the AI';
  const forgerNames = r.forgers.filter((id) => id !== net.myId).map(nameOf);
  const sub = guard
    ? (forgerNames.length ? `Forgers: ${forgerNames.join(', ')}` : '') + (r.guards.length > 1 ? ` \u00b7 Fellow guards: ${r.guards.filter((id) => id !== net.myId).map(nameOf).join(', ')}` : '')
    : `Guard: ${guardNames}` + (forgerNames.length ? ` \u00b7 Fellow forgers: ${forgerNames.join(', ')}` : '');
  SFX.round();
  showSplash(`Round ${r.n} of ${r.of}`, guard ? "You're the" : "You're a", guard ? 'Guard' : 'Forger', guard ? 'guard' : '', sub.replace(/^ \u00b7 /, ''), false);
  clearTimeout(splashTimer);
  splashTimer = setTimeout(() => { if (phase === 'reveal') { phase = 'play'; hideSplash(); } }, REVEAL_MS);
  renderPlayers();
}

function renderBoard(rows, awards, mode) {
  const box = $('splash-board');
  box.replaceChildren();
  box.hidden = false;
  if (awards && awards.length) {
    const aw = elt('div', 'awards');
    for (const a of awards) {
      const c = elt('div', 'award');
      c.append(elt('span', 'award-title', a.title), elt('b', '', a.name), elt('small', '', a.note));
      aw.append(c);
    }
    box.append(aw);
  }
  const tb = elt('div', 'rows');
  rows.forEach((r, i) => {
    const row = elt('div', 'brow' + (r.id === net.myId ? ' me' : '') + (mode === 'final' && i === 0 ? ' win' : ''));
    let detail = '';
    if (mode === 'round') detail = r.role === 'guard' ? `Guard · ${r.catches} caught · ${r.fakes} fake${r.fakes === 1 ? '' : 's'} found` : `${r.banked} in the van${r.caught ? ' · caught' : ''}`;
    if (mode === 'final' && r.penalty) detail = `\u2212${r.penalty} never stole a painting`;
    row.append(elt('span', 'bpos', String(i + 1)), elt('span', 'bname', r.name), elt('span', 'bdetail', detail), elt('b', 'bpts', mode === 'round' ? `+${r.gained}` : String(r.total)));
    if (mode === 'round') row.append(elt('span', 'btotal', String(r.total)));
    tb.append(row);
  });
  box.append(tb);
}

// ---- Map vote, before every round ----
let voteTimerId = 0, votePick = '';
function showVote(opts, ms, tally, n, of) {
  phase = 'over';
  $('splash').hidden = true;
  if (document.pointerLockElement) document.exitPointerLock();
  votePick = '';
  $('vote-kicker').textContent = `Round ${n} of ${of}`;
  const box = $('vote-opts');
  box.replaceChildren();
  for (const id of opts) {
    const m = MAPS[id];
    if (!m) continue;
    const b = elt('button', 'vote-opt');
    b.type = 'button'; b.dataset.id = id;
    b.append(elt('b', '', m.name), elt('span', '', m.blurb), elt('em', 'floors', m.floors > 1 ? `${m.floors} floors` : '1 floor'), elt('strong', 'count', '0'));
    b.addEventListener('click', () => {
      votePick = id;
      for (const o of box.children) o.classList.toggle('mine', o === b);
      net.castVote(id);
      SFX.take && SFX.take();
    });
    box.append(b);
  }
  paintTally(tally || {});
  $('vote').hidden = false;
  const end = performance.now() + ms;
  clearInterval(voteTimerId);
  const tick = () => { if (document.pointerLockElement) document.exitPointerLock(); const left = Math.max(0, Math.ceil((end - performance.now()) / 1000)); $('vote-time').textContent = `Choosing in ${left}…`; };
  tick(); voteTimerId = setInterval(tick, 250);
}

function paintTally(tally) {
  for (const b of $('vote-opts').children) { const c = b.querySelector('.count'); if (c) c.textContent = String((tally || {})[b.dataset.id] || 0); }
}

function voteWon(map, tally) {
  paintTally(tally);
  clearInterval(voteTimerId);
  for (const b of $('vote-opts').children) b.classList.toggle('won', b.dataset.id === map);
  $('vote-time').textContent = `${(MAPS[map] || {}).name || 'Map'} wins!`;
  setTimeout(() => { $('vote').hidden = true; }, 1100);
}

function showResults(res) {
  phase = 'over';
  ai.hide();
  if (document.pointerLockElement) document.exitPointerLock();
  if (padOpen) pad.close();
  $('splash-copies').hidden = true;
  showSplash(`Round ${res.n} of ${res.of}`, 'Round', 'over', '', res.last ? 'Final scores next.' : 'Next round starts in a moment.', false);
  renderBoard(res.rows, res.awards, 'round');
  $('splash-skip').hidden = net.role !== 'host' || !!res.last;
  SFX.bank();
  clearTimeout(splashTimer);
}

function showOver(board) {
  phase = 'over';
  ai.hide();
  if (document.pointerLockElement) document.exitPointerLock(); // the mouse has to be free to press the button
  const host = net.role === 'host';
  renderCopies();
  const top = board && board[0];
  showSplash("That's the game", top ? `${top.name}` : 'Everyone has guarded.', top ? 'wins' : '', '', host ? 'Head back to the lobby to go again.' : 'Waiting for the host to head back to the lobby.', host);
  if (board && board.length) renderBoard(board, [], 'final');
  confettiBurst();
}

function leaveGame() {
  clearCans();
  ai.hide();
  if (padOpen) pad.close();
  round = null;
  phase = 'idle';
  resetWalls();
  hideSplash();
  $('roundchip').hidden = true;
  applyRoles();
}

let lastChip = '';
function updateRoundChip(now) {
  const chip = $('roundchip');
  if (!round || mode !== 'play' || phase === 'over') { if (!chip.hidden) chip.hidden = true; return; }
  const left = Math.max(0, Math.ceil((roundEndsAt - now) / 1000) - (phase === 'reveal' ? 0 : 0));
  const secs = Math.min(left, round.secs);
  const text = `Round ${round.n} of ${round.of} \u00b7 ${roleOf(net.myId) === 'guard' ? 'Guard' : 'Forger'} \u00b7 ${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}`;
  if (text !== lastChip) { chip.textContent = text; lastChip = text; }
  chip.hidden = false;
  const late = phase === 'play' && secs <= 30;
  if (late !== chip.classList.contains('late')) { chip.classList.toggle('late', late); if (late) announce('30 seconds!', true); }
  if (phase === 'play' && net.role === 'host' && now >= roundEndsAt) net.endRound();
}

$('splash-btn').addEventListener('click', () => net.backToLobby());
$('splash-skip').addEventListener('click', () => { $('splash-skip').hidden = true; net.skipResults(); });

// ---- Studying and sketching ----

let studied = -1;        // the painting this player last looked at properly
let lookCandidate = -1;
let lookDwell = 0;
let padOpen = false;
let toastUntil = 0;
const copies = [];       // what this player has handed in: { key, title, sim, drawn, original }
const STUDY_RANGE = 4.8;

const pad = new SketchPad($('pad'), {
  onSubmit: (canvas, key) => handIn(canvas, key),
  onClose: () => { padOpen = false; if (mode === 'play') requestLook(); },
});

function canSketch() {
  return mode === 'play' && phase !== 'reveal' && phase !== 'over' && roleOf(net.myId) !== 'guard' && !out && performance.now() >= freezeUntil;
}

function openPad() {
  if (!canSketch()) return;
  if (studied < 0) { toast('Look at a painting for a moment first, then press Q.'); return; }
  const slot = paintingSlots[studied];
  padOpen = true;
  keys.clear();
  if (document.pointerLockElement) document.exitPointerLock();
  pad.open({ key: studied, title: paintingTitle(seedFor(studied)), aspect: slot.aspect });
}

function handIn(canvas, key) {
  const slot = paintingSlots[key];
  const seed = seedFor(key);
  const [ow, oh] = paintingCanvasSize(slot.aspect);
  const orig = document.createElement('canvas');
  orig.width = ow; orig.height = oh;
  drawPainting(orig, seed);
  const sim = similarity(canvas, orig);
  const thumb = (src) => { const c = document.createElement('canvas'); c.width = 200; c.height = Math.round((200 * src.height) / src.width); c.getContext('2d').drawImage(src, 0, 0, c.width, c.height); return c.toDataURL('image/jpeg', 0.8); };
  const fake = (() => { const c = document.createElement('canvas'); c.width = 256; c.height = Math.round((256 * ow ? 256 * oh / ow : 192)); c.getContext('2d').drawImage(canvas, 0, 0, c.width, c.height); return c.toDataURL('image/jpeg', 0.7); })();
  const entry = { key, title: paintingTitle(seed), sim, drawn: thumb(canvas), original: thumb(orig), fake, used: false };
  const at = copies.findIndex((c) => c.key === key);
  if (at >= 0) copies[at] = entry; else copies.push(entry);
  toast('Handed in. You find out how close it was when the game ends.');
}

function toast(text, ms = 2600) {
  $('studychip').textContent = text;
  $('studychip').hidden = false;
  toastUntil = performance.now() + ms;
}


// ---- Game-show moments: banners, confetti and little synth sounds (no audio files) ----

const sfx = makeSfx({ take: [[330, 494], 0.07], swap: [[392, 330, 523], 0.07], bank: [[523, 659, 784, 1047], 0.07, 'triangle', 0.07], round: [[262, 330, 392, 523], 0.11, 'triangle', 0.07], can: [[196, 147, 110, 131, 98], 0.045, 'sawtooth', 0.05] }, 'af-muted');
const SFX = sfx.play;
const beep = sfx.beep;
const toggleMute = () => sfx.toggle();
const announce = (text, hot) => announceBanner($('banner'), text, hot);
const confettiBurst = (n) => confetti($('confetti'), PLAYER_COLORS, n);

// ---- Taking paintings off the wall ----

const carried = [];      // { slot, concealed }
let lookDist = 99;
let holdT = 0;
let needRelease = false;
let vanHint = false;
let actUntil = 0;       // while this is in the future, other players can see you working on a painting
let out = false;        // arrested for this round
let freezeUntil = 0;    // searched, or a guard who tagged the wrong person
const HOLD_LOAD = 1.2, HOLD_CHANGE = 1.4;
const HINT_FORGER = 'W A S D walk \u00b7 Shift run \u00b7 Q sketchpad \u00b7 E hold to take \u00b7 H hide \u00b7 M sound \u00b7 Esc menu';
const HINT_GUARD = 'W A S D walk \u00b7 Shift run \u00b7 F arrest \u00b7 L flashlight \u00b7 hold R search \u00b7 hold E inspect a painting \u00b7 M sound \u00b7 Esc menu';
const HOLD_TAKE = 2.5, HOLD_SWAP = 4, ACT_RANGE = 3.2;
let emptyTex = null;

function emptyWallTexture() {
  if (emptyTex) return emptyTex;
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  g.fillStyle = '#2a222f'; g.fillRect(0, 0, 64, 64);
  g.strokeStyle = '#3a303f'; g.lineWidth = 3;
  for (let i = -64; i < 64; i += 10) { g.beginPath(); g.moveTo(i, 64); g.lineTo(i + 64, 0); g.stroke(); }
  emptyTex = new THREE.CanvasTexture(c);
  emptyTex.colorSpace = THREE.SRGBColorSpace;
  emptyTex.userData.shared = true;
  return emptyTex;
}

function setWall(i, state, img) {
  const s = paintingSlots[i];
  if (!s) return;
  s.state = state;
  if (s.fakeTex) { s.fakeTex.dispose(); s.fakeTex = null; }
  if (state === 'original') s.mat.map = s.origMap;
  else if (state === 'missing' || !img) s.mat.map = emptyWallTexture();
  else {
    s.mat.map = emptyWallTexture();
    const im = new Image();
    im.onload = () => {
      if (s.state !== 'fake') return;
      s.fakeTex = new THREE.Texture(im);
      s.fakeTex.colorSpace = THREE.SRGBColorSpace;
      s.fakeTex.needsUpdate = true;
      s.mat.map = s.fakeTex;
      s.mat.needsUpdate = true;
    };
    im.src = img;
  }
  s.mat.needsUpdate = true;
}

function resetWalls() {
  paintingSlots.forEach((_, i) => setWall(i, 'original'));
  carried.length = 0;
  banked.length = 0;
  updateCarryChip();
}

function myWallId() { return net.myId || 'solo'; }

function onWall(slot, state, img, by) {
  setWall(slot, state, img);
  if (by && by === myWallId() && state !== 'original') {
    if (!carried.some((c) => c.slot === slot)) carried.push({ slot, concealed: false });
    if (state === 'fake') { announce('Swapped!'); SFX.swap(); } else { announce('Nabbed!'); SFX.take(); }
    toast(state === 'fake' ? 'Nobody will notice. Probably.' : 'Press H to hide one under your coat.');
    updateCarryChip();
  }
}

function updateCarryChip() {
  const chip = $('carrychip');
  if (!carried.length) { chip.hidden = true; return; }
  const hid = carried.filter((c) => c.concealed).length;
  chip.textContent = `Carrying ${carried.length}` + (hid ? ` · ${hid} hidden` : '') + ' · H hides or shows one';
  chip.hidden = false;
}

function toggleConceal() {
  if (!carried.length) return;
  const hidden = carried.find((c) => c.concealed);
  if (hidden) hidden.concealed = false; else carried[0].concealed = true;
  updateCarryChip();
}

function copyFor(slot) { return copies.find((c) => c.key === slot && c.fake && !c.used); }

// ---- The guard: watching, arresting, searching, inspecting ----

const SEE_RANGE = 14, ARREST_RANGE = 3.6;
const guardHold = { kind: '', t: 0 };
let guardTarget = null;   // { id, evidence }

// Is there a wall or a block between two points on the floor?
function lineOfSight(ax, az, bx, bz, fl = 0) {
  for (const c of colliders) {
    if (c.circle || (c.f !== undefined && c.f !== (fl | 0))) continue;
    const x0 = c.x - c.hw, x1 = c.x + c.hw, z0 = c.z - c.hd, z1 = c.z + c.hd;
    let t0 = 0, t1 = 1;
    const dx = bx - ax, dz = bz - az;
    for (const [p, q, lo, hi] of [[ax, dx, x0, x1], [az, dz, z0, z1]]) {
      if (Math.abs(q) < 1e-9) { if (p < lo || p > hi) { t0 = 2; break; } continue; }
      let a = (lo - p) / q, b = (hi - p) / q;
      if (a > b) [a, b] = [b, a];
      t0 = Math.max(t0, a); t1 = Math.min(t1, b);
      if (t0 > t1) break;
    }
    if (t0 <= t1) return false;
  }
  return true;
}

function evidenceOf(pl) {
  if (pl.pad) return 'sketching';
  if (pl.acting) return 'taking a painting';
  if (pl.carry && pl.carry.length) return 'carrying a painting';
  return null;
}

function stepGuard(dt, now) {
  guardTarget = null;
  const isGuard = round && roleOf(net.myId) === 'guard' && mode === 'play' && phase === 'play';
  if (!isGuard) { guardHold.kind = ''; return; }
  const fx = -Math.sin(me.yaw), fz = -Math.cos(me.yaw);
  let best = null, bestDist = 99;
  for (const [id, pl] of players) {
    if (!pl.seen || pl.role !== 'forger' || pl.out || (pl.fl | 0) !== me.fl) continue;
    const dx = pl.x - me.x, dz = pl.z - me.z, dist = Math.hypot(dx, dz);
    if (dist > SEE_RANGE || dist < 0.01) continue;
    const facing = (dx * fx + dz * fz) / dist;
    if (facing < 0.55) continue;                          // outside the cone of view
    if (!lineOfSight(me.x, me.z, pl.x, pl.z, me.fl)) continue;
    const what = evidenceOf(pl);
    if (what) { pl.seenAt = now; pl.seenWhat = what; }
    if (dist < ARREST_RANGE && facing > 0.75 && dist < bestDist) { best = id; bestDist = dist; }
  }
  let npcBest = false;
  for (const it of crowd.items) {
    if ((it.fl | 0) !== me.fl) continue;
    const dx = it.x - me.x, dz = it.z - me.z, dist = Math.hypot(dx, dz);
    if (dist < ARREST_RANGE && dist < bestDist && (dx * fx + dz * fz) / dist > 0.75 && lineOfSight(me.x, me.z, it.x, it.z, me.fl)) { npcBest = true; bestDist = dist; }
  }
  if (npcBest) guardTarget = { id: null, npc: true, evidence: null };
  else if (best) {
    const pl = players.get(best);
    guardTarget = { id: best, evidence: pl.seenAt && now - pl.seenAt < 7000 ? pl.seenWhat : null };
  }
  // a fake on the wall comes down if the guard inspects it
  let wall = -1, wd = 3.2;
  for (let i = 0; i < paintingSlots.length; i++) {
    const s = paintingSlots[i];
    if (s.state !== 'fake') continue;
    const dx = s.x - me.x, dz = s.z - me.z, dist = Math.hypot(dx, dz);
    if (dist > wd || (dx * fx + dz * fz) / dist < 0.8) continue;
    wall = i; wd = dist;
  }
  const want = performance.now() < freezeUntil ? '' : keys.has('KeyR') && guardTarget ? 'search' : keys.has('KeyE') && wall >= 0 ? 'inspect' : '';
  const bar = $('holdbar');
  if (want !== guardHold.kind) { guardHold.kind = want; guardHold.t = 0; }
  if (want) {
    guardHold.t += dt;
    const need = want === 'search' ? 1.6 : 3;
    bar.hidden = false;
    $('holdfill').style.width = Math.min(100, (guardHold.t / need) * 100) + '%';
    if (guardHold.t >= need) {
      guardHold.t = 0; guardHold.kind = ''; keys.delete('KeyR'); keys.delete('KeyE'); bar.hidden = true;
      if (want === 'search') { if (guardTarget.npc) announce('Clean.'); else net.search(guardTarget.id); } else net.inspect(wall);
    }
  } else bar.hidden = true;
  if (now >= toastUntil) {
    const chip = $('studychip');
    if (guardTarget) {
      const nm = 'Someone';
      chip.textContent = guardTarget.evidence ? `${nm} · seen ${guardTarget.evidence} · F to arrest` : `${nm} · nothing seen · hold R to search`;
      chip.hidden = false;
    } else if (wall >= 0) { chip.textContent = 'Something is off about this one · hold E to inspect'; chip.hidden = false; }
    else if (!chip.hidden) chip.hidden = true;
  }
}

function guardArrest() {
  if (!guardTarget || performance.now() < freezeUntil) return;
  if (guardTarget.npc) { freezeUntil = performance.now() + 10000; announce('Wrong person!', true); toast('Just a visitor. Frozen for a moment.', 3000); return; }
  net.arrest(guardTarget.id);
}

function onCaught(id, by, how, what) {
  const pl = players.get(id);
  if (pl) { pl.out = true; if (pl.avatar) pl.avatar.visible = false; }
  if (id === myWallId()) {
    out = true; carried.length = 0; updateCarryChip();
    if (padOpen) pad.close();
    announce('Caught!', true);
    toast(how === 'search' ? 'They found it under your coat.' : `Seen ${what}. Sit tight until the round ends.`, 4000);
  } else if (by === myWallId()) {
    announce(`Got ${nameOf(id)}!`, true);
    SFX.bank();
  } else toast(`${nameOf(id)} was caught.`, 3000);
}

function onWrong(by, ms) {
  if (by === myWallId()) {
    freezeUntil = performance.now() + (ms || 10000);
    announce('Wrong person!', true);
    toast('You saw nothing. Frozen for a moment.', 3000);
  }
}

function onClean(id, by) {
  if (by === myWallId()) announce('Clean.');
  if (id === myWallId()) { freezeUntil = performance.now() + 2000; toast('Searched. Nothing on you.', 2500); }
}

function onFound() {
  announce('A fake was found!', true);
  SFX.take();
}

// ---- Paint cans: kick one over and everybody hears it ----

const cans = [];       // { x, z, fl, down }
const canGeo = new THREE.CylinderGeometry(0.17, 0.17, 0.32, 8);
const canLid = new THREE.CylinderGeometry(0.15, 0.15, 0.02, 8);
const spillGeo = new THREE.CircleGeometry(0.55, 9).rotateX(-Math.PI / 2);
const CAN_SOUNDS = [[196, 147, 110, 131, 98], [330, 262, 392, 196, 247, 147], [523, 392, 330, 262]]; // a can, a bucket and a tin tray each clatter differently
const CAN_COLORS = [0xc0392b, 0x2e86c1, 0xd4ac0d, 0x229954, 0x8e44ad, 0xe67e22];
// All the cans are three instanced meshes (bodies, lids, spills): three draw calls however many there are.
let canMeshes = null;
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _p = new THREE.Vector3(), _s = new THREE.Vector3(1, 1, 1), _e = new THREE.Euler();

function setCanMatrices(i, c) {
  const lay = c.down ? Math.PI / 2 : 0;
  _q.setFromEuler(_e.set(0, 0, lay));
  const by = (c.fl || 0) * FH;
  _m.compose(_p.set(c.x + (c.down ? 0.1 : 0), by + (c.down ? 0.17 : 0.16), c.z), _q, _s);
  canMeshes.body.setMatrixAt(i, _m);
  _m.compose(_p.set(c.x + (c.down ? 0.27 : 0), by + (c.down ? 0.17 : 0.33), c.z), _q, _s);
  canMeshes.lid.setMatrixAt(i, _m);
  const k = c.down ? 1 : 0.0001;
  _m.compose(_p.set(c.x + 0.35, by + 0.012, c.z), _q.identity(), _s.set(k, 1, k));
  _s.set(1, 1, 1);
  canMeshes.spill.setMatrixAt(i, _m);
  for (const m of [canMeshes.body, canMeshes.lid, canMeshes.spill]) m.instanceMatrix.needsUpdate = true;
}

function clearCans() {
  if (canMeshes) { for (const m of [canMeshes.body, canMeshes.lid, canMeshes.spill]) { scene.remove(m); m.dispose(); } canMeshes = null; }
  cans.length = 0;
}

function pointFree(x, z, pad, fl = 0) {
  if (stairAt(stairsNow, x, z)) return false;
  for (const c of colliders) {
    if (c.f !== undefined && c.f !== fl) continue;
    if (c.circle) { if (Math.hypot(x - c.x, z - c.z) < c.r + pad) return false; }
    else if (Math.abs(x - c.x) < c.hw + pad && Math.abs(z - c.z) < c.hd + pad) return false;
  }
  return true;
}

function buildCans(seed) {
  clearCans();
  if (!renderer) return;
  const rand = seededRandom(seed >>> 0);
  let tries = 0;
  const mp = currentMap || MAPS.museum;
  const upNodes = Object.values(mp.nodes || {}).filter((n) => n[2] === 1);
  // 12 cans: most on the ground floor, a few upstairs on the maps that have one (placed beside the guard's route so they are reachable).
  const want = upNodes.length ? 12 : 10, upWant = upNodes.length ? 4 : 0;
  while (cans.length < want && tries++ < 800) {
    const up = cans.filter((c) => c.fl).length < upWant && tries > 0 && (tries % 3 === 0);
    let x, z, fl = 0;
    if (up) {
      const n = upNodes[Math.floor(rand() * upNodes.length)];
      x = n[0] + (rand() * 2 - 1) * 1.6; z = n[1] + (rand() * 2 - 1) * 1.6; fl = 1;
    } else {
      x = (rand() * 2 - 1) * (ROOM - 2); z = (rand() * 2 - 1) * (ROOM - 2);
    }
    if (!pointFree(x, z, 0.9, fl)) continue;
    if (cans.some((c) => c.fl === fl && Math.hypot(c.x - x, c.z - z) < 3)) continue;
    if (!fl && Math.hypot(x, z - 12) < 4) continue; // keep the spawn clear
    cans.push({ x, z, fl, down: false });
  }
  const white = lambert(0xffffff);
  canMeshes = {
    body: new THREE.InstancedMesh(canGeo, lambert(0xb8bcc2), cans.length),
    lid: new THREE.InstancedMesh(canLid, white, cans.length),
    spill: new THREE.InstancedMesh(spillGeo, white, cans.length),
  };
  cans.forEach((c, i) => {
    const col = new THREE.Color(CAN_COLORS[i % CAN_COLORS.length]);
    canMeshes.lid.setColorAt(i, col);
    canMeshes.spill.setColorAt(i, col);
    setCanMatrices(i, c);
  });
  for (const m of [canMeshes.body, canMeshes.lid, canMeshes.spill]) { m.frustumCulled = false; scene.add(m); }
}

function onCan(i, x, z) {
  const c = cans[i];
  if (!c || c.down) return;
  c.down = true;
  setCanMatrices(i, c);
  const d = Math.hypot(x - me.x, z - me.z) + ((c.fl | 0) === (me.fl | 0) ? 0 : 8);
  if (d < 22) beep(CAN_SOUNDS[i % CAN_SOUNDS.length], 0.045, i % 3 === 1 ? 'square' : 'sawtooth', Math.max(0.01, 0.06 * (1 - d / 22)));
  if (net.role === 'host' && round && round.guards.length === 0) ai.brain.hear(x, z, c.fl | 0);
  if (round && roleOf(net.myId) === 'guard' && phase === 'play') {
    const a = Math.atan2(-(x - me.x), -(z - me.z)) - me.yaw;
    const rel = Math.atan2(Math.sin(a), Math.cos(a));
    const where = Math.abs(rel) < 0.6 ? 'ahead' : Math.abs(rel) > 2.5 ? 'behind you' : rel > 0 ? 'to your left' : 'to your right';
    announce('Noise!', true);
    toast(`Something clattered over, ${where}${(c.fl | 0) !== (me.fl | 0) ? ((c.fl | 0) > (me.fl | 0) ? ' upstairs' : ' downstairs') : ''}.`, 3500);
  }
}

function stepCans() {
  if (!cans.length || !round || phase === 'over' || mode !== 'play' || out) return;
  if (roleOf(net.myId) === 'guard') return;
  for (let i = 0; i < cans.length; i++) {
    const c = cans[i];
    if (c.down) continue;
    if ((me.fl | 0) === (c.fl | 0) && Math.hypot(me.x - c.x, me.z - c.z) < 0.55) { onCanLocal(i, c); }
  }
}
function onCanLocal(i, c) { net.knockCan(i, c.x, c.z); if (net.role !== 'host') onCan(i, c.x, c.z); }

// ---- The AI guard (the host plays it; everyone sees it) ----

const ai = {
  brain: new AiGuard({
    onCatch: (id, what) => net.aiCatch(id, what),
    onSearch: (id) => net.aiSearch(id),
    onFound: (slot) => net.aiFoundFake(slot),
  }),
  avatar: null, x: 8, z: 10.5, fl: 0, yaw: 0, tx: 8, tz: 10.5, tyaw: 0, moving: false,
  show() {
    if (this.avatar || !renderer) return;
    this.avatar = makeAvatar('ai', 'Guard', cleanLook({ c: 0, h: 0, f: 0, s: 1 }), 'guard');
    this.avatar.userData.tag.visible = false;
    this.x = this.tx; this.z = this.tz; this.yaw = this.tyaw;
  },
  hide() { if (this.avatar) { disposeAvatar(this.avatar); this.avatar = null; } },
};

function aiActive() {
  return round && round.guards.length === 0 && phase === 'play' && mode === 'play';
}

function stepAi(dt, now) {
  if (net.role === 'host' && aiActive()) {
    const forgers = [];
    for (const id of round.forgers) {
      if (id === net.myId) {
        if (out) continue;
        const vis = carried.filter((c) => !c.concealed).length;
        const what = padOpen ? 'sketching' : now < actUntil ? 'taking a painting' : vis ? 'carrying a painting' : null;
        forgers.push({ id, x: me.x, z: me.z, fl: me.fl, doing: !!what, doingWhat: what });
      } else {
        const pl = players.get(id);
        if (!pl || pl.out || !pl.seen) continue;
        const what = evidenceOf(pl);
        forgers.push({ id, x: pl.x, z: pl.z, fl: pl.fl | 0, doing: !!what, doingWhat: what });
      }
    }
    const slots = paintingSlots.map((s, i) => ({ x: s.x, z: s.z, nx: s.nx, nz: s.nz, fl: s.fl | 0, state: s.state, i }));
    ai.brain.step(dt, { forgers, slots, los: lineOfSight, level: (net.settings || DEFAULT_SETTINGS).ai }, now);
    resolveCollisions(ai.brain);
    ai.brain.z = Math.min(ai.brain.z, ROOM - 1.0); ai.brain.x = Math.max(-ROOM + 0.8, Math.min(ROOM - 0.8, ai.brain.x)); // the guard never steps out through the front door
    settle(stairsNow, FH, ai.brain);
    ai.fl = ai.brain.fl;
    ai.tx = ai.x = ai.brain.x; ai.tz = ai.z = ai.brain.z; ai.tyaw = ai.yaw = ai.brain.yaw; ai.moving = ai.brain.moving;
    if (!ai.avatar) ai.show();
    aiClock += dt;
    if (aiClock >= 1 / 15) { aiClock = 0; net.sendAi(ai.x, ai.z, ai.yaw, ai.moving, ai.fl); }
  } else if (net.role === 'host' && ai.avatar && !aiActive() && !(round && round.guards.length === 0)) ai.hide();
  if (!ai.avatar) return;
  if (ai.avatar.userData.beam) ai.avatar.userData.beam.visible = phase === 'play';
  const a = ai.avatar, k = 1 - Math.exp(-12 * dt);
  if (net.role !== 'host') {
    ai.x += (ai.tx - ai.x) * k; ai.z += (ai.tz - ai.z) * k;
    let dy = ai.tyaw - ai.yaw; dy = Math.atan2(Math.sin(dy), Math.cos(dy)); ai.yaw += dy * k;
  }
  a.position.set(ai.x, heightAt(stairsNow, FH, ai.x, ai.z, ai.fl), ai.z);
  a.rotation.y = ai.yaw;
  const u = a.userData;
  u.amount += ((ai.moving ? 1 : 0) - u.amount) * Math.min(1, dt * 10);
  if (ai.moving) u.phase += dt * 11;
  if (u.rig && u.rig.pad) u.rig.pad.visible = false;
  poseCharacter(a, u.phase, u.amount);
}
let aiClock = 0;

// ---- Visitors and quick-change booths ----

const crowd = { items: [], set: null };
const stations = [];   // { x, z, group }

function buildCrowd(count, seed) {
  if (crowd.set) { for (const m of crowd.set.meshes) scene.remove(m); crowd.set.dispose(); crowd.set = null; }
  crowd.items = [];
  if (!renderer) return;
  crowd.set = makeCrowd(count, seed, (currentMap || MAPS.museum).zones, 0x1c1722, paintingSlots.map((q) => ({ x: q.x, z: q.z, fl: q.fl | 0 })));
  crowd.items = crowd.set.items;
  for (const m of crowd.set.meshes) scene.add(m);
}

function stepCrowd(now) {
  if (crowd.set) crowd.set.update(now, me, me.yaw, FH);
}

function setStationsVisible() {
  const show = !round || roleOf(net.myId) !== 'guard'; // booths are for forgers only
  for (const s of stations) s.group.visible = show;
}

function nearStation() {
  if (roleOf(net.myId) === 'guard' || out || mode !== 'play') return null;
  if (me.fl) return null;
  return stations.find((s) => Math.hypot(me.x - s.x, me.z - s.z) < 1.9) || null;
}

// ---- Vans ----

function myVanIndex() {
  if (round) { const i = round.forgers.indexOf(net.myId); if (i >= 0) return Math.min(5, i); }
  return cleanLook(myLook).c;
}

function colorVans() {
  vans.forEach((v, i) => v.body.color.set(PLAYER_COLORS[i]));
  if (round) {
    round.forgers.slice(0, 6).forEach((id, i) => {
      const look = id === net.myId ? myLook : (players.get(id) || {}).look;
      if (look) vans[i].body.color.set(PLAYER_COLORS[cleanLook(look).c]);
    });
  }
}

// A bobbing "YOUR VAN" marker over your van, shown through walls so you can always find your way back to it.
let vanMark = null;
function stepVanMark(now) {
  if (!vanMark) {
    const c = document.createElement('canvas'); c.width = 256; c.height = 96;
    const g = c.getContext('2d');
    g.fillStyle = 'rgba(21,17,26,0.82)'; g.beginPath(); g.roundRect(8, 6, 240, 52, 16); g.fill();
    g.fillStyle = '#ffd36b'; g.font = '800 34px system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText('YOUR VAN', 128, 33);
    g.beginPath(); g.moveTo(104, 60); g.lineTo(152, 60); g.lineTo(128, 90); g.closePath(); g.fill();
    vanMark = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthTest: false, fog: false }));
    vanMark.scale.set(5, 1.9, 1); vanMark.renderOrder = 50;
    scene.add(vanMark);
  }
  const v = vans[myVanIndex()];
  const show = !!v && mode === 'play' && roleOf(net.myId) !== 'guard' && !!round;
  vanMark.visible = show;
  if (show) vanMark.position.set(v.x, 5.2 + Math.sin(now / 350) * 0.25, v.restZ + 2.9);
}

function nearMyVan() {
  const v = vans[myVanIndex()];
  return !!v && !me.fl && roleOf(net.myId) !== 'guard' && Math.hypot(me.x - v.x, me.z - v.restZ) < 2.6;
}

function changeLook() {
  setLook(randomLook());
  actUntil = 0;
  announce('New look!');
  SFX.swap();
}

function depositAll() {
  const slots = carried.map((c) => c.slot);
  if (!slots.length) return;
  carried.length = 0;
  for (const s of slots) if (!banked.includes(s)) banked.push(s);
  if (net.role === 'host') net.claimBank(net.myId, banked.slice());
  else if (net.role === 'client') net.actBank(banked.slice());
  updateCarryChip();
  announce(`Banked ${banked.length}!`, true);
  confettiBurst();
  SFX.bank();
  toast(`Loaded ${slots.length} into your van.`);
}

function actionTarget() {
  if (lookCandidate < 0 || lookDist > ACT_RANGE) return -1;
  if (paintingSlots[lookCandidate].state !== 'original') return -1;
  return lookCandidate;
}

function stepAction(dt) {
  const target = (mode === 'play' && !padOpen && !out && performance.now() >= freezeUntil && phase !== 'reveal' && phase !== 'over' && roleOf(net.myId) !== 'guard') ? actionTarget() : -1;
  const bar = $('holdbar');
  if (!keys.has('KeyE')) needRelease = false;
  const st = !padOpen && phase !== 'reveal' && phase !== 'over' && performance.now() >= freezeUntil ? nearStation() : null;
  if (st) {
    if (!keys.has('KeyE') || needRelease) { holdT = 0; bar.hidden = true; return; }
    holdT += dt;
    bar.hidden = false;
    $('holdfill').style.width = Math.min(100, (holdT / HOLD_CHANGE) * 100) + '%';
    if (holdT >= HOLD_CHANGE) { holdT = 0; needRelease = true; bar.hidden = true; changeLook(); }
    return;
  }
  const canLoad = mode === 'play' && !padOpen && phase !== 'reveal' && phase !== 'over' && carried.length > 0 && nearMyVan();
  if (canLoad) {
    if (!keys.has('KeyE') || needRelease) { holdT = 0; bar.hidden = true; vanHint = true; return; }
    holdT += dt;
    bar.hidden = false;
    $('holdfill').style.width = Math.min(100, (holdT / HOLD_LOAD) * 100) + '%';
    if (holdT >= HOLD_LOAD) { holdT = 0; needRelease = true; bar.hidden = true; depositAll(); }
    return;
  }
  vanHint = false;
  if (target < 0 || !keys.has('KeyE') || needRelease) {
    holdT = 0;
    bar.hidden = true;
    return;
  }
  const copy = copyFor(target);
  const need = copy ? HOLD_SWAP : HOLD_TAKE;
  holdT += dt;
  actUntil = performance.now() + 400; // anyone watching can see what you are up to
  bar.hidden = false;
  $('holdfill').style.width = Math.min(100, (holdT / need) * 100) + '%';
  if (holdT < need) return;
  holdT = 0; needRelease = true; bar.hidden = true;
  const state = copy ? 'fake' : 'missing';
  actUntil = performance.now() + 2500;
  if (copy) copy.used = true;
  if (net.role === 'host') net.claimWall(target, state, copy && copy.fake, myWallId());
  else if (net.role === 'client') net.actWall(target, state, copy && copy.fake);
  else onWall(target, state, copy && copy.fake, myWallId());
}

// Which painting is the player looking at, close up? Looking long enough counts as studying it.
function stepStudy(dt, now) {
  const chip = $('studychip');
  if (!renderer || mode !== 'play' || padOpen || phase === 'reveal' || phase === 'over' || roleOf(net.myId) === 'guard') {
    if (!chip.hidden && now > toastUntil) chip.hidden = true;
    return;
  }
  const fx = -Math.sin(me.yaw), fz = -Math.cos(me.yaw);
  let best = -1, bestDist = STUDY_RANGE;
  for (let i = 0; i < paintingSlots.length; i++) {
    const s = paintingSlots[i];
    if ((s.fl | 0) !== me.fl) continue;
    const dx = s.x - me.x, dz = s.z - me.z;
    const dist = Math.hypot(dx, dz);
    if (dist > bestDist || dist < 0.3) continue;
    if ((dx * fx + dz * fz) / dist < 0.82) continue;     // not looking at it
    if (-(dx * s.nx + dz * s.nz) / dist < 0.35) continue; // standing behind or beside its wall
    best = i; bestDist = dist;
  }
  lookDist = best >= 0 ? bestDist : 99;
  if (best !== lookCandidate) { lookCandidate = best; lookDwell = 0; }
  else if (best >= 0) lookDwell += dt;
  if (best >= 0 && lookDwell >= 0.8) studied = best;
  if (now < toastUntil) return;
  if (nearStation()) { chip.textContent = 'Quick-change booth \u00b7 hold E for a new look'; chip.hidden = false; return; }
  if (carried.length && nearMyVan()) { chip.textContent = 'Your van \u00b7 hold E to load what you are carrying'; chip.hidden = false; return; }
  if (best >= 0) {
    const can = actionTarget() === best;
    chip.textContent = `\u201c${paintingTitle(seedFor(best))}\u201d` + (paintingSlots[best].state !== 'original' ? ' \u00b7 gone from the wall' : (studied === best ? ' \u00b7 Q to sketch' : '') + (can ? (copyFor(best) ? ' \u00b7 hold E to swap in your copy' : ' \u00b7 hold E to take it down') : ''));
    chip.hidden = false;
  } else if (!chip.hidden) chip.hidden = true;
}

// ---------------------------------------------------------------------------
// Networking
// ---------------------------------------------------------------------------

let pingMs = null;

const net = new Net({
  onStatus: setStatus,
  onRoom: (code) => { showRoom(code); renderPlayers(); },
  onLink: (state, detail) => setCheck('link', state, detail),
  onPlayerJoined: (id, name, look) => addPlayer(id, name, look),
  onPlayerLooked: (id, look) => relookPlayer(id, look),
  onSettings: () => renderPlayers(),
  onRound: (r) => startRound(r),
  onOver: (board) => showOver(board),
  onResults: (res) => showResults(res),
  onVote: (opts, ms, tally, n, of) => showVote(opts, ms, tally, n, of),
  onTally: (tally) => paintTally(tally),
  onVoted: (map, tally) => voteWon(map, tally),
  onLobby: () => {
    meReady = false;
    for (const p of players.values()) p.ready = false;
    leaveGame();
    setMode('menu');
    setStatus('Back in the lobby.', 'info');
    renderPlayers();
  },
  onPlayerLeft: (id) => removePlayer(id),
  onReady: (id, ready) => {
    const p = players.get(id);
    if (p) { p.ready = !!ready; renderPlayers(); }
  },
  onPlayerRenamed: (id, name) => renamePlayer(id, name),
  onSeed: (seed) => reseedPaintings(seed),
  onStart: () => { setStatus('The host started the game.', 'ok'); setMode('play'); renderPlayers(); },
  onState: (id, p, r, f, c) => applyState(id, p, r, f, c),
  onWall: (slot, state, img, by) => onWall(slot, state, img, by),
  onBanked: () => {},
  onCaught: (id, by, how, what) => onCaught(id, by, how, what),
  onCan: (i, x, z) => onCan(i, x, z),
  onAi: (p, r, m) => { ai.tx = p[0]; ai.tz = p[1]; ai.fl = (p[2] | 0) === 1 ? 1 : 0; ai.tyaw = r; ai.moving = !!m; if (!ai.avatar) ai.show(); },
  onWrong: (by, ms) => onWrong(by, ms),
  onClean: (id, by) => onClean(id, by),
  onFound: () => onFound(),
  onPing: (ms) => { pingMs = ms; updateHud(); },
  onReset: () => {
    for (const id of [...players.keys()]) removePlayer(id, true);
    pingMs = null;
    meReady = false;
    leaveGame();
    hideRoom();
    renderPlayers();
    updateHud();
  },
});

net.look = myLook;
paintLook();

// ---- News: pops up once after every update ----
function paintNews() {
  const body = $('news-body');
  body.replaceChildren();
  NEWS.forEach((n, i) => {
    const art = elt('article', 'news-entry' + (i === 0 ? ' latest' : ''));
    const head = elt('h2', '', n.title);
    head.append(elt('small', '', ` v${n.version} \u00b7 ${n.date}`));
    art.append(head);
    for (const [label, items] of n.sections) {
      art.append(elt('h3', '', label));
      const ul = elt('ul', '');
      for (const t of items) ul.append(elt('li', '', t));
      art.append(ul);
    }
    body.append(art);
  });
}
function openNews() {
  paintNews();
  if (document.pointerLockElement) document.exitPointerLock();
  $('news').hidden = false;
  try { localStorage.setItem('af-news-seen', CURRENT_VERSION); } catch { /* storage can be blocked */ }
  $('news-dot').hidden = true;
}
$('btn-news').addEventListener('click', openNews);
$('news-close').addEventListener('click', () => { $('news').hidden = true; });
$('news').addEventListener('click', (e) => { if (e.target === $('news')) $('news').hidden = true; });
{
  let seen = null;
  try { seen = localStorage.getItem('af-news-seen'); } catch { /* ignore */ }
  if (seen !== CURRENT_VERSION) {
    $('news-dot').hidden = false;
    if (!navigator.webdriver && params.get('news') !== '0') setTimeout(openNews, 600);   // new version since they last played: show what changed
  }
}

// ---- Public lobbies: the list on the main menu, and the host's Public switch ----
var LOBBY_MAX = 10;
var lobbyList = [], lobbyState = 'looking';
function paintLobbies() {
  const ul = $('lobby-list');
  ul.replaceChildren();
  const mineCode = net.role === 'host' ? net.code : null;
  const rows = lobbyList.filter((l) => l.code && l.code !== mineCode);
  $('lobbies-state').textContent = lobbyState === 'ready' ? (rows.length ? `${rows.length} open` : 'none right now') : 'Looking\u2026';
  if (!rows.length) {
    const li = document.createElement('li'); li.className = 'lobby-empty';
    li.textContent = lobbyState === 'ready' ? 'No public lobbies yet. Start a room and switch on Public to be the first.' : 'Checking who is hosting\u2026';
    ul.append(li);
    return;
  }
  for (const l of rows) {
    const li = document.createElement('li'); li.className = 'lobby';
    const name = document.createElement('span'); name.className = 'lobby-host'; name.textContent = `${l.host}'s room`;
    const meta = document.createElement('span'); meta.className = 'lobby-meta'; meta.textContent = `${l.players}/${l.max || LOBBY_MAX}${l.started ? ' \u00b7 in game' : ''}`;
    const join = document.createElement('button'); join.type = 'button'; join.className = 'btn small'; join.textContent = 'Join';
    join.disabled = !!l.started || l.players >= (l.max || LOBBY_MAX) || !!net.role;
    join.addEventListener('click', () => { $('code').value = l.code; $('btn-join').click(); });
    li.append(name, meta, join);
    ul.append(li);
  }
}
var lobbies = new Directory((list, state) => { lobbyList = list; lobbyState = state; paintLobbies(); });
// Automated tests set up their own rooms; they only get the list when asked for with ?lobbies=1.
if (params.get('lobbies') === '1' || (params.get('lobbies') !== '0' && !navigator.webdriver)) lobbies.start();

function syncPublic() {
  const host = net.role === 'host';
  $('public-wrap').hidden = !host;
  if (!host) { $('public-room').checked = false; if (lobbies) lobbies.setMine(null); return; }
  if (lobbies) lobbies.setMine($('public-room').checked ? { code: net.code, host: myName(), players: players.size + 1, max: LOBBY_MAX, started: !!net.started } : null);
}
$('public-room').addEventListener('change', syncPublic);
$('lobbies-refresh').addEventListener('click', () => { lobbies.refresh(); paintLobbies(); });
setInterval(() => { if (net.role === 'host') syncPublic(); paintLobbies(); }, 4000);

$('btn-host').addEventListener('click', async (e) => {
  const button = e.currentTarget;
  saveName(myName());
  hideRoom();
  setBusy(button, true);
  meReady = false;
  net.seed = paintingSeed;
  await net.host(myName());
  setBusy(button, false);
  renderPlayers();
});

$('btn-join').addEventListener('click', async (e) => {
  const button = e.currentTarget;
  saveName(myName());
  hideRoom();
  setBusy(button, true);
  meReady = false;
  await net.join($('code').value, myName());
  setBusy(button, false);
  renderPlayers();
});

$('code').addEventListener('input', (e) => {
  e.target.value = e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '');
});
$('code').addEventListener('keydown', (e) => {
  if (e.key === 'Enter') $('btn-join').click();
});

$('btn-lobby').addEventListener('click', () => {
  if (net.started) { enterPlay(); return; }
  if (net.role === 'host') {
    if (net.start()) { setStatus('Game started.', 'ok'); enterPlay(); net.startMatch(); renderPlayers(); }
  } else if (net.role === 'client') {
    meReady = !meReady;
    net.setReady(meReady);
    renderPlayers();
  }
});

$('btn-leave').addEventListener('click', () => {
  meReady = false;
  net.leave();
  setStatus('You left the room.', 'info');
  setCheck('link', 'idle', 'Not tried yet. Make a room on one device and join it from another.');
});

$('btn-copy-code').addEventListener('click', (e) => copyText(net.code || '', e.currentTarget, 'Copy code'));
$('btn-copy').addEventListener('click', (e) => copyText(buildReport(), e.currentTarget, 'Copy results'));

async function copyText(text, button, idleLabel) {
  let done = false;
  try {
    await navigator.clipboard.writeText(text);
    done = true;
  } catch {
    // Clipboard can be blocked; fall back to selecting text in a temporary box.
    const box = document.createElement('textarea');
    box.value = text;
    box.style.cssText = 'position:fixed;left:-999px;top:0';
    document.body.appendChild(box);
    box.select();
    try { done = document.execCommand('copy'); } catch { done = false; }
    box.remove();
  }
  button.textContent = done ? 'Copied' : 'Could not copy';
  setTimeout(() => { button.textContent = idleLabel; }, 1600);
}

// Menu or play. In the menu nothing moves; in play the menu is out of the way.
let mode = 'menu';
let glMissing = false;

function setMode(next) {
  mode = next;
  const playing = next === 'play';
  $('panel').hidden = playing;
  $('reopen').hidden = !playing;
  $('hint').hidden = !playing && !glMissing;
  if (!playing) {
    keys.clear();
    dragging = false;
    if (document.pointerLockElement) document.exitPointerLock();
  }
  if (playing && document.activeElement && document.activeElement !== document.body) document.activeElement.blur();
}

function enterPlay() {
  setMode('play');
  requestLook();
}

function requestLook() {
  if (document.pointerLockElement || !$('vote').hidden) return; // the vote needs a free mouse
  try {
    const pending = canvas.requestPointerLock();
    if (pending && pending.catch) pending.catch(() => {});
  } catch { /* drag-to-look still works */ }
}

$('btn-play').addEventListener('click', enterPlay);
$('reopen').addEventListener('click', () => setMode('menu'));

// ---------------------------------------------------------------------------
// 3D room
// ---------------------------------------------------------------------------

// ?copy=1: draw 3D on a hidden canvas and copy each frame onto the visible one, for screens whose GPU path shows the canvas blank.
const copyMode = params.get("copy") === "1";
let glCanvas = null, shown = null;
let renderer = null;
const safeMode = params.get('safe') === '1'; // plain display path for screens that show the picture black
if (safeMode) { document.documentElement.classList.add('safe'); }
try {
  // Smooth edges cost a little speed, so they are on for machines that can afford them (?aa=1 or ?aa=0 forces it).
  const strong = (navigator.hardwareConcurrency || 4) >= 6 && (navigator.deviceMemory || 8) >= 8;
  const wantAA = params.has('aa') ? params.get('aa') === '1' : true; // smooth edges on by default; ?aa=0 turns them off
  if (copyMode) { glCanvas = document.createElement('canvas'); shown = $('stage').getContext('2d'); }
  renderer = new THREE.WebGLRenderer({ canvas: glCanvas || $('stage'), antialias: safeMode ? false : wantAA, powerPreference: safeMode ? 'default' : 'high-performance' });
  renderer.debug.onShaderError = (gl, program, vs, fs) => noteProblem('shader: ' + String(gl.getProgramInfoLog(program)).slice(0, 200));
  (glCanvas || $('stage')).addEventListener('webglcontextlost', e => { e.preventDefault(); });
  (glCanvas || $('stage')).addEventListener('webglcontextrestored', () => { location.reload(); });
} catch {
  glMissing = true;
  $('hint').hidden = false;
  $('hint').textContent = '3D is not available in this browser, so only the connection test works here.';
}

if (renderer) {
  // A filmic curve gives the dim interior real contrast: deep shadows, warm highlights.
  renderer.toneMapping = safeMode ? THREE.NoToneMapping : THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.25;
}

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(72, 1, 0.3, 55);
camera.rotation.order = 'YXZ';
const colliders = [];
let hemiLight = null;
let moonLight = null;
const warmLights = [];
const ROOM = 15; // half the size of the square hall
const WALL_H = 4.4;
const YARD_W = 22;                 // half the width of the yard behind the front door
const VAN_Z = ROOM + 12;
const VAN_X = (i) => -12.5 + i * 5;
const vans = [];                   // { body, x, restX, restZ }
const banked = [];                 // painting slots this player has loaded into their van

const lambertCache = new Map();
function lambert(color) {
  if (!lambertCache.has(color)) lambertCache.set(color, new THREE.MeshLambertMaterial({ color, flatShading: true, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 }));
  return lambertCache.get(color);
}

// Warm oak boards: staggered joints, a little colour change from board to board.
function woodFloorTexture(rx, rz) {
  const S = 128, board = 8;
  const c = document.createElement('canvas');
  c.width = c.height = S;
  const g = c.getContext('2d');
  const r = seededRandom(11);
  for (let col = 0; col < S / board; col++) {
    let y = -Math.floor(r() * 40);
    while (y < S) {
      const len = 40 + Math.floor(r() * 56);
      const k = 0.82 + r() * 0.3;
      g.fillStyle = `rgb(${Math.round(150 * k)},${Math.round(104 * k)},${Math.round(62 * k)})`;
      g.fillRect(col * board, y, board, len);
      g.fillStyle = 'rgba(30,18,8,0.55)';
      g.fillRect(col * board, y, board, 1);
      y += len;
    }
    g.fillStyle = 'rgba(30,18,8,0.5)';
    g.fillRect(col * board + board - 1, 0, 1, S);
  }
  for (let i = 0; i < 160; i++) {
    g.fillStyle = `rgba(${r() < 0.5 ? '255,235,200' : '30,18,8'},${0.04 + r() * 0.05})`;
    g.fillRect(Math.floor(r() * S), Math.floor(r() * S), 1, 3 + Math.floor(r() * 9));
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(rx, rz); // one tile covers 4 metres
  t.magFilter = THREE.NearestFilter;
  t.anisotropy = 4;
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// Soft warm patch of light that sits on the wall behind each painting.
function washTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(64, 64, 4, 64, 64, 64);
  grad.addColorStop(0, 'rgba(255,226,170,0.62)');
  grad.addColorStop(0.55, 'rgba(255,214,150,0.22)');
  grad.addColorStop(1, 'rgba(255,214,150,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(c);
}

// Wall label: a card with a heading line and two lines of small print (drawn as bars, not words).
function labelTexture(seed) {
  const r = seededRandom(seed * 31 + 5);
  const c = document.createElement('canvas');
  c.width = 96; c.height = 60;
  const g = c.getContext('2d');
  g.fillStyle = '#f3efe4'; g.fillRect(0, 0, 96, 60);
  g.strokeStyle = '#bdb6a4'; g.lineWidth = 2; g.strokeRect(1, 1, 94, 58);
  g.fillStyle = '#3a3640'; g.fillRect(8, 10, 34 + Math.floor(r() * 30), 6);
  g.fillStyle = '#8b8591';
  g.fillRect(8, 26, 60 + Math.floor(r() * 20), 3);
  g.fillRect(8, 34, 50 + Math.floor(r() * 30), 3);
  g.fillRect(8, 42, 28 + Math.floor(r() * 20), 3);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function exitTexture() {
  const c = document.createElement('canvas');
  c.width = 128; c.height = 44;
  const g = c.getContext('2d');
  g.fillStyle = '#1f7a4a'; g.fillRect(0, 0, 128, 44);
  g.strokeStyle = '#d9f2e3'; g.lineWidth = 3; g.strokeRect(3, 3, 122, 38);
  g.fillStyle = '#f2fff7';
  g.font = '700 28px "Fredoka Variable", system-ui, sans-serif';
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText('EXIT', 64, 24);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// Every painting is a seed. The host's seed is shared so the whole room sees the same walls.
let paintingSeed = (Math.random() * 0xffffffff) >>> 0;
const paintingSlots = []; // { mat, aspect }

function seedFor(slot) { return (Math.imul(paintingSeed ^ 0x9e3779b9, 1) + Math.imul(slot + 1, 2246822519)) >>> 0; }

function reseedPaintings(seed) {
  paintingSeed = seed >>> 0;
  if (!renderer) return;
  paintingSlots.forEach((s, i) => {
    if (s.origMap) s.origMap.dispose();
    s.origMap = makePaintingTexture(seedFor(i), s.aspect);
    if (s.state === 'original') { s.mat.map = s.origMap; s.mat.needsUpdate = true; }
  });
}

function marbleTexture(rx, rz) {
  const S = 64;
  const c = document.createElement('canvas');
  c.width = c.height = S;
  const g = c.getContext('2d');
  const r = seededRandom(23);
  for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) {
    const k = 0.94 + r() * 0.1;
    g.fillStyle = (i + j) % 2 ? `rgb(${Math.round(70 * k)},${Math.round(88 * k)},${Math.round(84 * k)})` : `rgb(${Math.round(214 * k)},${Math.round(204 * k)},${Math.round(180 * k)})`;
    g.fillRect(i * 32, j * 32, 32, 32);
  }
  g.fillStyle = 'rgba(40,36,30,0.55)';
  g.fillRect(0, 0, S, 1); g.fillRect(0, 32, S, 1); g.fillRect(0, 0, 1, S); g.fillRect(32, 0, 1, S);
  for (let i = 0; i < 70; i++) {
    g.fillStyle = `rgba(${r() < 0.5 ? '255,255,255' : '60,55,48'},${0.05 + r() * 0.06})`;
    g.fillRect(Math.floor(r() * S), Math.floor(r() * S), 1 + Math.floor(r() * 5), 1);
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(rx, rz);
  t.magFilter = THREE.NearestFilter;
  t.anisotropy = 4;
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function concreteTexture(rx, rz) {
  const S = 64;
  const c = document.createElement('canvas');
  c.width = c.height = S;
  const g = c.getContext('2d');
  const r = seededRandom(37);
  g.fillStyle = '#7b7c73'; g.fillRect(0, 0, S, S);
  for (let i = 0; i < 260; i++) {
    const v = 90 + Math.floor(r() * 60);
    g.fillStyle = `rgba(${v},${v},${v - 6},${0.12 + r() * 0.2})`;
    g.fillRect(Math.floor(r() * S), Math.floor(r() * S), 1 + Math.floor(r() * 3), 1 + Math.floor(r() * 2));
  }
  g.strokeStyle = 'rgba(40,40,38,0.5)'; g.lineWidth = 1;
  g.beginPath(); g.moveTo(0, 41); g.lineTo(21, 44); g.lineTo(30, 39); g.lineTo(64, 43); g.stroke();
  g.fillStyle = 'rgba(30,30,28,0.35)'; g.fillRect(31, 0, 1, S);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(rx, rz);
  t.magFilter = THREE.NearestFilter;
  t.anisotropy = 4;
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// A soft pool of light lying on the floor. Cheap stand-in for a real light.
function poolTexture(r, g, b, a) {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const x = c.getContext('2d');
  const grad = x.createRadialGradient(64, 64, 2, 64, 64, 64);
  grad.addColorStop(0, `rgba(${r},${g},${b},${a})`);
  grad.addColorStop(0.6, `rgba(${r},${g},${b},${a * 0.35})`);
  grad.addColorStop(1, `rgba(${r},${g},${b},0)`);
  x.fillStyle = grad;
  x.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(c);
}

const world = new THREE.Group();   // everything that belongs to the map; swapped out when the map changes
scene.add(world);
const FH = 4.8;                    // floor to floor: the lower ceiling is FH - 0.4, the slab on top of it is the next floor
const stairsNow = [];              // { x0, x1, z0, z1, axis, lo, hi } of the map in play
const T = 0.4;                     // wall thickness
const DOOR_H = 3.0;

// The building kit every map shares: boxes, walls with doorways, floors, paintings, light pools.
function makeApi() {
  // Small helpers so props read as a list of boxes, not a wall of code.
  const glowMats = new Map();
  const glow = (color) => {
    if (!glowMats.has(color)) glowMats.set(color, new THREE.MeshBasicMaterial({ color }));
    return glowMats.get(color);
  };
  const poolMat = (r, g, b, a) => new THREE.MeshBasicMaterial({
    map: poolTexture(r, g, b, a), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false,
    polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
  });
  const pools = { warm: poolMat(255, 205, 140, 0.5), moon: poolMat(140, 170, 255, 0.3), cold: poolMat(190, 235, 215, 0.45) };
  const pool = (kind, x, z, w, d, ry = 0, fl = 0) => {
    const g = new THREE.Group();
    g.position.set(x, 0.03 + fl * FH, z);
    g.rotation.y = ry;
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), pools[kind]);
    m.rotation.x = -Math.PI / 2;
    g.add(m);
    world.add(g);
  };
  const part = (g, geo, mat, x, y, z, ry = 0) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.rotation.y = ry;
    g.add(m);
    return m;
  };
  const at = (x, z, ry = 0) => {
    const g = new THREE.Group();
    g.position.set(x, 0, z);
    g.rotation.y = ry;
    world.add(g);
    return g;
  };
  const bx = (g, w, h, d, color, x, y, z) => part(g, new THREE.BoxGeometry(w, h, d), lambert(color), x, y, z);
  const block = (x, z, hw, hd, f, wall = false) => colliders.push({ circle: false, x, z, hw, hd, f, wall });
  const round = (x, z, r, f) => colliders.push({ circle: true, x, z, r, f });

  const floorPatch = (x1, z1, x2, z2, kind, fl = 0, tex) => {
    const w = x2 - x1, d = z2 - z1;
    const map = tex || (kind === 'wood' ? woodFloorTexture(w / 4, d / 4) : kind === 'marble' ? marbleTexture(w / 2, d / 2) : concreteTexture(w / 3, d / 3));
    const f = new THREE.Mesh(new THREE.PlaneGeometry(w, d), new THREE.MeshLambertMaterial({ map }));
    f.rotation.x = -Math.PI / 2;
    f.position.set((x1 + x2) / 2, fl * FH + (fl ? 0.012 : 0), (z1 + z2) / 2);
    world.add(f);
    floorRects.push({ x1, z1, x2, z2, fl });
    if (fl) {   // the slab under an upper floor is the ceiling of the room below
      const slab = new THREE.Mesh(new THREE.BoxGeometry(w, 0.4, d), lambert(0xb4aabd));
      slab.position.set((x1 + x2) / 2, fl * FH - 0.2, (z1 + z2) / 2);
      world.add(slab);
    }
  };
  // A woven rug lying on the floor: border, inner field and a centre diamond. Cheap (one textured plane, no collider).
  const rugTex = new Map();
  const rug = (x, z, w, d, fl = 0, field = '#7a2f3a', trim = '#d9b66a', accent = '#2c2740') => {
    const key = field + trim + accent;
    let map = rugTex.get(key);
    if (!map) {
      const c = document.createElement('canvas'); c.width = 128; c.height = 128;
      const g = c.getContext('2d');
      g.fillStyle = trim; g.fillRect(0, 0, 128, 128);
      g.fillStyle = accent; g.fillRect(6, 6, 116, 116);
      g.fillStyle = trim; g.fillRect(12, 12, 104, 104);
      g.fillStyle = field; g.fillRect(16, 16, 96, 96);
      g.fillStyle = accent; g.beginPath(); g.moveTo(64, 32); g.lineTo(96, 64); g.lineTo(64, 96); g.lineTo(32, 64); g.closePath(); g.fill();
      g.fillStyle = trim; g.beginPath(); g.moveTo(64, 46); g.lineTo(82, 64); g.lineTo(64, 82); g.lineTo(46, 64); g.closePath(); g.fill();
      for (let i = 0; i < 300; i++) { g.fillStyle = `rgba(${i % 2 ? '255,255,255' : '0,0,0'},0.05)`; g.fillRect((i * 37) % 128, (i * 59) % 128, 2, 1); }
      map = new THREE.CanvasTexture(c); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 4;
      rugTex.set(key, map);
    }
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), new THREE.MeshLambertMaterial({ map, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }));
    m.rotation.x = -Math.PI / 2;
    m.position.set(x, fl * FH + (fl ? 0.012 : 0) + 0.02, z);
    world.add(m);
  };
  const ceilingAt = (x1, z1, x2, z2, y, color = 0xb4aabd) => {
    const c = new THREE.Mesh(new THREE.PlaneGeometry(x2 - x1, z2 - z1), lambert(color));
    c.rotation.x = Math.PI / 2;
    c.position.set((x1 + x2) / 2, y, (z1 + z2) / 2);
    world.add(c);
  };
  // ---- Walls ----
  const skirting = lambert(0x4a3524);
  const cornice = lambert(0xcfc8b8);
  const jamb = lambert(0x6a4a2b);
  const panel = lambert(0x3a2820);
  const panelRail = lambert(0x6a4a2b);
    // Runs along x at z = fixed (axis 'x'), or along z at x = fixed (axis 'z'). Each opening is [centre, width].
  let wallCount = 0;
  const wall = (axis, fixed, a, b, color, openings = [], dado = true, o = {}) => {
    // Each wall is a hair thicker or thinner than the last, so where two walls overlap at a corner their faces never share a plane (that flickers).
    const wk = wallCount++, Tw = T + (wk % 11) * 0.0008, jt = (wk % 9) * 0.003, jh = (wk % 7) * 0.002;
    const fl = o.fl | 0, y0 = fl * FH, WH = o.h || WALL_H, cf = o.both ? undefined : fl;
    const body = lambert(color);
    const cuts = [...openings].sort((p, q) => p[0] - q[0]);
    const segs = [];
    let cur = a;
    for (const [c, w] of cuts) {
      if (c - w / 2 > cur) segs.push([cur, c - w / 2]);
      cur = c + w / 2;
    }
    if (cur < b) segs.push([cur, b]);
    const size = (len, h, th) => (axis === 'x' ? new THREE.BoxGeometry(len, h, th) : new THREE.BoxGeometry(th, h, len));
    const put = (m, along, y) => { if (axis === 'x') m.position.set(along, y + y0, fixed); else m.position.set(fixed, y + y0, along); world.add(m); };
    for (const [s, e] of segs) {
      const len = e - s, mid = (s + e) / 2;
      put(new THREE.Mesh(size(len, WH, Tw), body), mid, WH / 2);
      put(new THREE.Mesh(size(len + 0.012 + jt, 0.3 + jh, Tw + 0.12 + jt), skirting), mid, 0.15);
      if (dado) {
        put(new THREE.Mesh(size(len + 0.006 + jt, 1.0 + jh, Tw + 0.04 + jt), panel), mid, 0.5);
        put(new THREE.Mesh(size(len + 0.002 + jt, 0.07 + jh, Tw + 0.09 + jt), panelRail), mid, 1.04);
      }
      if (axis === 'x') block(mid, fixed, len / 2, T / 2, cf, true); else block(fixed, mid, T / 2, len / 2, cf, true);
    }
    put(new THREE.Mesh(size(b - a + 0.016 + jt, 0.2, Tw + 0.16 + jt), cornice), (a + b) / 2, WH - 0.104);
    for (const [c, w] of cuts) {
      put(new THREE.Mesh(size(w, WH - DOOR_H, Tw), body), c, DOOR_H + (WH - DOOR_H) / 2);
      // The trim is thicker than the wall and sits slightly inside the opening, so none of its faces lie flat against the wall's.
      put(new THREE.Mesh(size(w + 0.2, 0.16, Tw + 0.14), jamb), c, DOOR_H + 0.02);
      put(new THREE.Mesh(size(0.16, DOOR_H - 0.06, Tw + 0.14), jamb), c - w / 2 + 0.03, (DOOR_H - 0.06) / 2);
      put(new THREE.Mesh(size(0.16, DOOR_H - 0.06, Tw + 0.14), jamb), c + w / 2 - 0.03, (DOOR_H - 0.06) / 2);
    }
  };
  // ---- Paintings ----
  const frameColors = [0xc9a24a, 0x7a5230, 0x201a18, 0xa8843f, 0x5b3a29, 0xb89040];
  const brass = lambert(0xb08d4b);
  const headMat = lambert(0x15161b);
  const washMat = new THREE.MeshBasicMaterial({
    map: washTexture(), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false,
    polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
  });
  const labelMats = [0, 1, 2, 3].map((i) => new THREE.MeshLambertMaterial({
    map: labelTexture(i + 1), polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1,
  }));
  let n = 0;
  // (x, z) is a point on the wall surface; rotY turns the painting to face into the room.
  const hang = (x, z, rotY, w, h, y = 2.3, fl = 0) => {
    n++;
    y += fl * FH;
    const g = new THREE.Group();
    const wash = new THREE.Mesh(new THREE.PlaneGeometry(w * 1.7, h * 1.75), washMat);
    wash.position.z = 0.05;
    const frame = new THREE.Mesh(new THREE.BoxGeometry(w + 0.34, h + 0.34, 0.16), lambert(frameColors[n % frameColors.length]));
    frame.position.z = 0.1;
    const artMat = new THREE.MeshLambertMaterial({
      map: makePaintingTexture(seedFor(n - 1), w / h), polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1,
    });
    paintingSlots.push({ mat: artMat, aspect: w / h, x, z, nx: Math.sin(rotY), nz: Math.cos(rotY), state: 'original', origMap: artMat.map, fakeTex: null, fl });
    const art = new THREE.Mesh(new THREE.PlaneGeometry(w, h), artMat);
    art.position.z = 0.2; // the frame's face is at 0.18; stay clear of it
    const label = new THREE.Mesh(new THREE.PlaneGeometry(0.46, 0.29), labelMats[n % 4]);
    label.position.set(0, -h / 2 - 0.4, 0.06); // under the frame, so it always has wall behind it
    const bar = new THREE.Mesh(new THREE.BoxGeometry(w * 0.5, 0.05, 0.08), brass);
    bar.position.set(0, h / 2 + 0.2, 0.12); // rests on top of the frame
    g.add(wash, frame, art, label, bar);
    g.position.set(x, y, z);
    g.rotation.y = rotY;
    world.add(g);

    pool('warm', x + Math.sin(rotY) * 1.25, z + Math.cos(rotY) * 1.25, w * 1.9, 2.6, rotY, fl);

    // A track-light head on the ceiling, aimed at the painting.
    const head = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.16, 0.34), headMat);
    head.position.set(x + Math.sin(rotY) * 1.4, fl * FH + WALL_H - 0.3, z + Math.cos(rotY) * 1.4);
    head.lookAt(x, y, z);
    world.add(head);
    const stem = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.3, 0.05), headMat); // holds the light to the ceiling
    stem.position.set(head.position.x, fl * FH + WALL_H - 0.15, head.position.z);
    world.add(stem);
  };
  const F = Math.PI / 2, NORTHFACE = 0, SOUTHFACE = Math.PI, EASTFACE = F, WESTFACE = -F;
  return { THREE, world, FH, WALL_H, ROOM, T, DOOR_H, lambert, glow, pool, part, at, bx, block, round, wall, hang, floorPatch, rug, ceilingAt, skirting, cornice, jamb, brass, F, NORTHFACE, SOUTHFACE, EASTFACE, WESTFACE, tex: { marble: marbleTexture, concrete: concreteTexture, wood: woodFloorTexture }, exitTexture, labelTexture, poolTexture, washTexture };
}

// The original museum: a hall, three galleries, a lobby and four back rooms. One floor.
function buildMuseum(api) {
  const { lambert, glow, pool, part, at, bx, block, round, wall, hang, floorPatch, rug, F, NORTHFACE, SOUTHFACE, EASTFACE, WESTFACE, brass } = api;
  floorPatch(-15, -15, -5, -3, 'wood');
  floorPatch(-5, -15, 5, -3, 'wood');
  rug(0, -9, 4, 7, 0);
  floorPatch(5, -15, 15, -3, 'wood');
  floorPatch(-15, -3, 15, 3, 'marble');
  floorPatch(-6, 3, 6, 15, 'marble');
  floorPatch(-15, 3, -6, 15, 'concrete');
  floorPatch(6, 3, 15, 15, 'concrete');

  const ceiling = new THREE.Mesh(new THREE.PlaneGeometry(ROOM * 2, ROOM * 2), lambert(0xb4aabd));
  ceiling.rotation.x = Math.PI / 2;
  ceiling.position.y = WALL_H;
  world.add(ceiling);

  // A long skylight over each gallery, letting in a little moonlight.
  for (const x of [-10, 0, 10]) {
    const frame = new THREE.Mesh(new THREE.BoxGeometry(4.2, 0.1, 8.4), lambert(0x15161b));
    frame.position.set(x, WALL_H - 0.05, -9);
    const glass = new THREE.Mesh(new THREE.BoxGeometry(3.7, 0.05, 7.9), glow(0x34456e));
    glass.position.set(x, WALL_H - 0.12, -9);
    world.add(frame, glass);
  }

  const WEST = 0x7a3a40, CENTRAL = 0x2f5e5a, EAST = 0x9a7433, HALL = 0xc9b998, LOBBY = 0x2f3f5e, BACK = 0x6e8b80;
  const O = ROOM + T / 2; // outer wall centre line
  // outside
  wall('x', -O, -15.6, -5, WEST);
  wall('x', -O, -5, 5, CENTRAL);
  wall('x', -O, 5, 15.6, EAST);
  wall('x', O, -15.6, -6, BACK, [], false);
  wall('x', O, -6, 6, LOBBY, [[0, 2.2]]);
  wall('x', O, 6, 15.6, BACK, [], false);
  wall('z', -O, -15, -3, WEST);
  wall('z', -O, -3, 3, HALL);
  wall('z', -O, 3, 15, BACK, [], false);
  wall('z', O, -15, -3, EAST);
  wall('z', O, -3, 3, HALL);
  wall('z', O, 3, 15, BACK, [], false);
  // the three galleries
  wall('z', -5, -15, -3, CENTRAL, [[-9, 3]]);
  wall('z', 5, -15, -3, CENTRAL, [[-9, 3]]);
  // hall: three doors north to the galleries, three south to the lobby and back rooms
  wall('x', -3, -15, 15, HALL, [[-10, 3], [0, 3], [10, 3]]);
  wall('x', 3, -15, 15, HALL, [[-10.5, 3], [0, 6], [10.5, 3]]);
  // back rooms: maintenance and storage on the west, restoration studio and security office on the east
  wall('z', -6, 3, 15, LOBBY, [[12, 3]]);
  wall('z', 6, 3, 15, LOBBY, [[12, 3]]);
  wall('x', 9, -15, -6, BACK, [[-12, 3]], false);
  wall('x', 9, 6, 15, BACK, [[12, 3]], false);

  const wN = -ROOM + 0.02, wS = ROOM - 0.02;
  // west gallery
  hang(-12.3, wN, NORTHFACE, 2.6, 2.0); hang(-7.6, wN, NORTHFACE, 2.2, 1.9);
  hang(-ROOM + 0.02, -9, EASTFACE, 3.2, 2.3);
  hang(-5.21, -12.9, WESTFACE, 2.0, 1.8); hang(-5.21, -5.25, WESTFACE, 2.0, 1.8);
  hang(-13.25, -3.21, SOUTHFACE, 1.7, 1.7); hang(-6.75, -3.21, SOUTHFACE, 1.7, 1.7);
  hang(-10.21, -9, WESTFACE, 2.8, 2.0); hang(-9.79, -9, EASTFACE, 2.8, 2.0);
  // central gallery
  hang(-2.5, wN, NORTHFACE, 2.2, 1.9); hang(2.5, wN, NORTHFACE, 2.2, 1.9);
  hang(-4.79, -12.9, EASTFACE, 2.0, 1.8); hang(-4.79, -5.25, EASTFACE, 2.0, 1.8);
  hang(4.79, -12.9, WESTFACE, 2.0, 1.8); hang(4.79, -5.25, WESTFACE, 2.0, 1.8);
  hang(-3.25, -3.21, SOUTHFACE, 1.7, 1.7); hang(3.25, -3.21, SOUTHFACE, 1.7, 1.7);
  // east gallery
  hang(7.6, wN, NORTHFACE, 2.2, 1.9); hang(12.3, wN, NORTHFACE, 2.6, 2.0);
  hang(ROOM - 0.02, -9, WESTFACE, 3.2, 2.3);
  hang(5.21, -12.9, EASTFACE, 2.0, 1.8); hang(5.21, -5.25, EASTFACE, 2.0, 1.8);
  hang(6.75, -3.21, SOUTHFACE, 1.7, 1.7); hang(13.25, -3.21, SOUTHFACE, 1.7, 1.7);
  hang(9.79, -9, WESTFACE, 2.8, 2.0); hang(10.21, -9, EASTFACE, 2.8, 2.0);
  // the long hall
  hang(-5, -2.79, NORTHFACE, 2.8, 2.0); hang(5, -2.79, NORTHFACE, 2.8, 2.0);
  hang(-13.25, -2.79, NORTHFACE, 1.7, 1.7); hang(13.25, -2.79, NORTHFACE, 1.7, 1.7);
  hang(-6, 2.79, SOUTHFACE, 2.8, 2.0); hang(6, 2.79, SOUTHFACE, 2.8, 2.0);

  // Free-standing walls in the west and east galleries: paintings on both sides, a corner to hide behind.
  for (const x of [-10, 10]) {
    const g = at(x, -9);
    bx(g, 0.4, 3.7, 5, WEST, 0, 1.85, 0);
    bx(g, 0.52, 0.3, 5.12, 0x4a3524, 0, 0.15, 0);
    bx(g, 0.48, 0.1, 5.08, 0xcfc8b8, 0, 3.75, 0);
    block(x, -9, 0.26, 2.56);
  }

  // ---- Entrance, with the exit sign above ----
  const doorFrame = lambert(0x6a4a2b);
  const post = (x) => {
    const p = new THREE.Mesh(new THREE.BoxGeometry(0.25, 3.3, 0.3), doorFrame);
    p.position.set(x, 1.65, ROOM - 0.12);
    world.add(p);
  };
  post(-1.1); post(1.1);
  const lintel = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.28, 0.3), doorFrame);
  lintel.position.set(0, 3.3, ROOM - 0.12);
  const doorLeaf = new THREE.Mesh(new THREE.BoxGeometry(1.95, 3.1, 0.08), lambert(0x2c3a34));
  doorLeaf.position.set(0, 1.55, ROOM - 0.05);
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(1.1, 0.38), new THREE.MeshBasicMaterial({ map: exitTexture() }));
  sign.position.set(0, 3.8, ROOM - 0.08);
  sign.rotation.y = Math.PI;
  world.add(lintel, sign); // the door stands open: the way out to the vans
  void doorLeaf;

  // ---- Roped-off sculpture in the central gallery ----
  const sx = 0, sz = -9;
  const plinth = bx(at(sx, sz), 1.1, 1.0, 1.1, 0xcfc8b8, 0, 0.5, 0);
  void plinth;
  bx(at(sx, sz), 1.25, 0.14, 1.25, 0x8d8778, 0, 0.07, 0);
  [[0.62, 0.34, 0], [0.5, 0.36, 0.42], [0.36, 0.34, 0.85], [0.2, 0.3, 1.3]].forEach(([s, hh, rot], i) => {
    const piece = new THREE.Mesh(new THREE.BoxGeometry(s, hh, s), lambert(0x9a6b3a));
    piece.position.set(sx, 1.0 + 0.17 + i * 0.32, sz);
    piece.rotation.y = rot;
    world.add(piece);
  });
  const postGeo = new THREE.CylinderGeometry(0.055, 0.07, 0.95, 8);
  const capGeo = new THREE.IcosahedronGeometry(0.09, 0);
  const rc = 1.65;
  [[-rc, -rc], [rc, -rc], [rc, rc], [-rc, rc]].forEach(([dx, dz]) => {
    const p = new THREE.Mesh(postGeo, brass);
    p.position.set(sx + dx, 0.475, sz + dz);
    const cap = new THREE.Mesh(capGeo, brass);
    cap.position.set(sx + dx, 0.99, sz + dz);
    world.add(p, cap);
  });
  [[0, -rc, rc * 2, 0.04, 0.04], [0, rc, rc * 2, 0.04, 0.04], [-rc, 0, 0.04, 0.04, rc * 2], [rc, 0, 0.04, 0.04, rc * 2]].forEach(([dx, dz, w, h, d]) => {
    const rope = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), lambert(0x7a1f26));
    rope.position.set(sx + dx, 0.82, sz + dz);
    world.add(rope);
  });
  block(sx, sz, rc + 0.05, rc + 0.05);

  // ---- Benches in the hall and lobby ----
  const bench = (x, z) => {
    const g = at(x, z);
    bx(g, 3.2, 0.14, 0.95, 0x2d2a2e, 0, 0.52, 0);
    bx(g, 3.0, 0.42, 0.6, 0x4a3524, 0, 0.21, 0);
    block(x, z, 1.7, 0.55);
  };
  bench(-6, 0); bench(6, 0); bench(-3.4, 9); bench(3.4, 9);

  // ---- Potted plants in the lobby ----
  [[-5, 14], [5, 14], [-5, 4.4], [5, 4.4]].forEach(([x, z], i) => {
    const g = at(x, z);
    part(g, new THREE.CylinderGeometry(0.34, 0.26, 0.55, 7), lambert(0x7a4a34), 0, 0.28, 0);
    part(g, new THREE.IcosahedronGeometry(0.55 + (i % 2) * 0.08, 0), lambert(0x3f6b44), 0, 1.05, 0);
    part(g, new THREE.IcosahedronGeometry(0.36, 0), lambert(0x4f7d4f), 0.18, 1.55, 0.06);
    round(x, z, 0.4);
  });

  // ---- Back rooms: shelves, crates, a boiler, a desk of monitors ----
  const rnd = seededRandom(404);
  const crateColors = [0x8a6a3e, 0x7a5c36, 0x9a7846];
  const crate = (x, z, s, ry = 0, y = 0, solidCol = true) => {
    const g = at(x, z, ry);
    const col = crateColors[Math.floor(rnd() * 3)];
    bx(g, s, s, s, col, 0, y + s / 2, 0);
    bx(g, s + 0.03, 0.1, s + 0.03, 0x4a3524, 0, y + s * 0.3, 0);
    bx(g, s + 0.03, 0.1, s + 0.03, 0x4a3524, 0, y + s * 0.8, 0);
    if (solidCol) round(x, z, s * 0.62);
  };
  const shelf = (x, z, len, ry) => {
    const g = at(x, z, ry);
    for (const sxm of [-1, 1]) {
      bx(g, 0.07, 1.95, 0.5, 0x5a5a56, sxm * (len / 2 - 0.04), 0.98, 0);
    }
    [0.3, 0.85, 1.4, 1.95].forEach((y) => {
      bx(g, len, 0.05, 0.46, 0x7a6a50, 0, y, 0);
      if (y < 1.9) for (let i = 0; i < 3 + Math.floor(rnd() * 3); i++) {
        const w = 0.25 + rnd() * 0.35, h = 0.2 + rnd() * 0.3;
        bx(g, w, h, 0.3 + rnd() * 0.15, [0x9a9186, 0xb08d4b, 0x5d7a8a, 0xa5503a, 0x6a7a52][Math.floor(rnd() * 5)], (rnd() - 0.5) * (len - 0.8), y + 0.03 + h / 2, (rnd() - 0.5) * 0.1);
      }
    });
    if (Math.abs(Math.sin(ry)) > 0.5) block(x, z, 0.3, len / 2); else block(x, z, len / 2, 0.3);
  };
  const can = (x, z, y, color) => {
    const g = at(x, z);
    part(g, new THREE.CylinderGeometry(0.13, 0.13, 0.22, 8), lambert(0x9a9a98), 0, y + 0.11, 0);
    part(g, new THREE.CylinderGeometry(0.115, 0.115, 0.03, 8), lambert(color), 0, y + 0.235, 0);
  };
  const strip = (x, z, ry = 0) => {
    const g = at(x, z, ry);
    part(g, new THREE.BoxGeometry(2.2, 0.06, 0.22), glow(0xe9f1e4), 0, WALL_H - 0.12, 0);
  };

  // maintenance (west, north)
  const boiler = at(-13.2, 5.4);
  part(boiler, new THREE.CylinderGeometry(0.95, 0.95, 2.4, 10), lambert(0x6b6f6a), 0, 1.2, 0);
  part(boiler, new THREE.CylinderGeometry(1.0, 1.0, 0.18, 10), lambert(0x3b3d3a), 0, 2.45, 0);
  part(boiler, new THREE.CylinderGeometry(0.1, 0.1, 2.0, 6), lambert(0x8d6a3a), 0.5, 3.4, 0);
  part(boiler, new THREE.BoxGeometry(0.5, 0.35, 0.1), lambert(0xc0392b), 0, 1.4, 0.98);
  round(-13.2, 5.4, 1.05);
  const bench2 = at(-14.45, 7.6);
  bx(bench2, 0.9, 0.08, 2.8, 0x6b5030, 0, 0.9, 0);
  bx(bench2, 0.8, 0.9, 0.08, 0x3a3a38, 0, 0.45, -1.3);
  bx(bench2, 0.8, 0.9, 0.08, 0x3a3a38, 0, 0.45, 1.3);
  block(-14.45, 7.6, 0.5, 1.45);
  can(-14.4, 7.0, 0.94, 0xcf4119); can(-14.5, 7.9, 0.94, 0x4a9be0);
  const bucket = at(-7.6, 8.1);
  part(bucket, new THREE.CylinderGeometry(0.28, 0.2, 0.42, 8), lambert(0xd9a521), 0, 0.21, 0);
  part(bucket, new THREE.CylinderGeometry(0.03, 0.03, 1.5, 5), lambert(0x8a6a3a), 0.22, 0.85, 0.05).rotation.z = 0.25;
  round(-7.6, 8.1, 0.32);
  crate(-7.0, 4.0, 0.9, 0.3); crate(-7.0, 5.0, 0.7, -0.2); crate(-7.0, 4.4, 0.6, 0.5, 0.9, false);
  strip(-10.5, 6, 0); strip(-12.5, 6, 0);

  // storage (west, south)
  shelf(-14.55, 12.0, 5.2, F);
  shelf(-10.0, 14.55, 5.2, 0);
  crate(-8.2, 13.3, 1.0, 0.2); crate(-8.2, 12.2, 0.8, -0.3); crate(-8.1, 13.3, 0.7, 0.1, 1.0, false);
  crate(-12.3, 10.0, 0.75, 0.4);
  strip(-10.5, 12, 0);

  // restoration studio (east, north)
  const table = at(11.3, 6.2);
  bx(table, 3.4, 0.08, 1.5, 0x8a6a3e, 0, 0.9, 0);
  [[-1.55, -0.6], [1.55, -0.6], [-1.55, 0.6], [1.55, 0.6]].forEach(([lx, lz]) => bx(table, 0.1, 0.9, 0.1, 0x3d3028, lx, 0.45, lz));
  bx(table, 1.1, 0.04, 0.8, 0xe8dcc0, -0.7, 0.96, 0);
  bx(table, 0.7, 0.04, 0.5, 0xc8553d, 0.9, 0.96, 0.2);
  block(11.3, 6.2, 1.75, 0.8);
  can(12.2, 5.9, 0.94, 0x2e2a3b); can(12.5, 6.4, 0.94, 0xf2c14e); can(10.2, 6.5, 0.94, 0x7fb7a4);
  const easel = at(13.4, 7.7, -0.6);
  bx(easel, 0.07, 1.9, 0.07, 0x7a5a34, -0.45, 0.95, 0.2);
  bx(easel, 0.07, 1.9, 0.07, 0x7a5a34, 0.45, 0.95, 0.2);
  bx(easel, 0.07, 1.9, 0.07, 0x7a5a34, 0, 0.95, -0.3);
  bx(easel, 1.0, 0.9, 0.05, 0xe8dcc0, 0, 1.25, 0.25);
  round(13.4, 7.7, 0.7);
  bx(at(8.3, 8.0, 0.2), 1.6, 0.04, 1.1, 0x6a7a52, 0, 0.02, 0); // paint tarp on the floor
  shelf(14.55, 5.6, 3.6, F);
  strip(9.5, 6, 0); strip(12.5, 6, 0);

  // security office (east, south)
  shelf(10.0, 14.55, 4.0, 0);
  const desk = at(13.7, 12.0);
  bx(desk, 0.95, 0.08, 3.4, 0x2d2a2e, 0, 0.78, 0);
  bx(desk, 0.9, 0.78, 3.3, 0x4a4a48, 0, 0.39, 0);
  block(13.7, 12.0, 0.5, 1.72);
  const wallScreens = at(14.95, 12.0);
  [[-1.1, 0x2a9d7a], [0, 0x24608a], [1.1, 0x2a9d7a]].forEach(([lz, color]) => {
    bx(wallScreens, 0.06, 0.78, 1.0, 0x15161b, 0, 1.95, lz);
    part(wallScreens, new THREE.PlaneGeometry(0.88, 0.62), glow(color), -0.06, 1.95, lz, -F);
  });
  const chair = at(12.6, 12.0);
  part(chair, new THREE.CylinderGeometry(0.28, 0.25, 0.1, 8), lambert(0x2b2d36), 0, 0.5, 0);
  part(chair, new THREE.BoxGeometry(0.1, 0.55, 0.5), lambert(0x2b2d36), -0.25, 0.8, 0);
  round(12.6, 12.0, 0.35);
  crate(7.2, 10.2, 0.8, 0.1);
  strip(11, 12, F);

  // ---- Lights in the ceiling of the hall and lobby ----
  [-9, -3, 3, 9].forEach((x) => { const g = at(x, 0); part(g, new THREE.BoxGeometry(1.6, 0.06, 0.5), glow(0xfff0d0), 0, WALL_H - 0.12, 0); });
  [7, 12].forEach((z) => { const g = at(0, z); part(g, new THREE.BoxGeometry(2.0, 0.06, 0.5), glow(0xfff0d0), 0, WALL_H - 0.12, 0); });

  // ---- Security cameras in the corners ----
  const camBody = lambert(0x20222a);
  [[-14.6, -14.6, -10, -9], [14.6, -14.6, 10, -9], [-4.6, -14.6, 0, -9], [14.6, 2.5, 0, 0], [-14.6, 2.5, 0, 0], [5.4, 14.6, 0, 9], [-5.4, 14.6, 0, 9]].forEach(([cx, cz, tx, tz]) => {
    const g = new THREE.Group();
    const bracket = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.3, 0.1), camBody);
    bracket.position.y = 0.15;
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.4, 8), camBody);
    body.rotation.x = Math.PI / 2;
    g.add(bracket, body);
    g.position.set(cx, WALL_H - 0.5, cz);
    g.lookAt(tx, 1.2, tz);
    world.add(g);
  });

  for (const x of [-10, 0, 10]) pool('moon', x, -9, 4.4, 8.6);
  [-9, -3, 3, 9].forEach((x) => pool('warm', x, 0, 4.2, 3.6));
  [7, 12].forEach((z) => pool('warm', 0, z, 4.4, 4.2));
  [[-10.5, 6], [-12.5, 6], [9.5, 6], [12.5, 6], [-10.5, 12]].forEach(([x, z]) => pool('cold', x, z, 3.6, 3.2));
  pool('cold', 12.4, 12, 3.6, 3.4);


  buildBooths(api, [[-13.4, -13.4, Math.PI / 4], [13.6, 13.4, -Math.PI * 0.75]]);
}

// Quick-change booths: forgers only, so they stay out of the merged scenery.
function buildBooths(api, spots) {
  const { at, bx, part, glow, block, lambert } = api;
  // ---- Quick-change booths: forgers only, so they stay out of the merged scenery ----
  for (const [bxp, bzp, ry] of spots) {
    const g = at(bxp, bzp, ry);
    g.userData.noMerge = true;
    bx(g, 1.5, 2.3, 0.14, 0x6a4f9a, 0, 1.15, 0.42);          // back panel
    bx(g, 0.14, 2.3, 0.95, 0x6a4f9a, -0.68, 1.15, 0);        // sides
    bx(g, 0.14, 2.3, 0.95, 0x6a4f9a, 0.68, 1.15, 0);
    part(g, new THREE.BoxGeometry(1.5, 0.14, 0.95), glow(0xff8a5a), 0, 2.37, 0);   // glowing roof stripe, easy to spot
    const mirror = new THREE.Mesh(new THREE.BoxGeometry(0.9, 1.5, 0.03), glow(0x8fb4d6));
    mirror.position.set(0, 1.3, 0.34); g.add(mirror);
    for (const [hx, hc] of [[-0.45, 0xd2451e], [-0.15, 0x4a9be0], [0.15, 0xf2b632], [0.45, 0x55b57a]]) bx(g, 0.2, 0.55, 0.06, hc, hx, 1.45, -0.42);
    block(bxp, bzp, 0.85, 0.85);
    stations.push({ x: bxp, z: bzp, group: g });
  }
}

// Outside every map: the yard, the fence, one van per forger and the way back to the door.
function buildYard(api) {
  const { at, bx, pool, glow, block, round, lambert, part } = api;
  // ---- Outside: the yard, the fence and one van per forger ----
  const yardGround = new THREE.Mesh(new THREE.PlaneGeometry(120, 70), lambert(0x3a3944));
  yardGround.rotation.x = -Math.PI / 2;
  yardGround.position.set(0, -0.01, ROOM + 0.4 + 35);
  world.add(yardGround);
  const path = bx(at(0, 0), 3.2, 0.03, 9, 0x3b3943, 0, 0.01, ROOM + 0.4 + 4.5);
  void path;
  for (let i = 0; i < 6; i++) {
    const vx = VAN_X(i);
    const g = at(vx, VAN_Z);
    for (const s of [-1.35, 1.35]) bx(g, 0.1, 0.02, 5.6, 0x8b8794, s, 0.02, 0);
    const body = new THREE.MeshLambertMaterial({ color: PLAYER_COLORS[i], flatShading: true });
    const shell = new THREE.Mesh(new THREE.BoxGeometry(2.3, 1.75, 3.6), body); shell.position.set(0, 1.45, -0.7);
    const cab = new THREE.Mesh(new THREE.BoxGeometry(2.3, 1.15, 1.5), body); cab.position.set(0, 1.07, 1.85);
    const hood = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.5, 0.7), body); hood.position.set(0, 0.8, 2.85);
    g.add(shell, cab, hood);
    bx(g, 2.34, 0.14, 5.0, 0x15161b, 0, 0.5, 0.35);              // bumper line
    bx(g, 2.0, 0.55, 0.06, 0x1d2630, 0, 1.45, 2.61);              // windscreen
    bx(g, 2.32, 0.5, 0.05, 0x1d2630, 0, 1.5, 1.7).scale.x = 1;
    bx(g, 0.05, 1.6, 0.06, 0x15161b, 0, 1.45, -2.52);             // seam between the rear doors
    for (const s of [-0.12, 0.12]) bx(g, 0.07, 0.3, 0.08, 0xc9c2b0, s, 1.4, -2.55);   // handles
    bx(g, 2.34, 0.06, 0.06, 0x15161b, 0, 2.28, -2.52);
    bx(g, 2.34, 0.06, 0.06, 0x15161b, 0, 0.7, -2.52);
    bx(g, 0.5, 0.18, 0.06, 0xc9c2b0, -0.8, 0.55, -2.55);          // plate
    for (const [wx, wz] of [[-1.15, 1.9], [1.15, 1.9], [-1.15, -1.4], [1.15, -1.4]]) {
      const w = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.3, 8), lambert(0x101114));
      w.rotation.z = Math.PI / 2; w.position.set(wx, 0.42, wz); g.add(w);
    }
    for (const s of [-0.8, 0.8]) bx(g, 0.3, 0.2, 0.06, 0xffe2a8, s, 0.85, 3.22);   // headlamps
    for (const s of [-0.95, 0.95]) bx(g, 0.2, 0.3, 0.06, 0xb8262e, s, 1.0, -2.53);  // tail lamps
    block(vx, VAN_Z + 0.2, 1.25, 2.95);
    vans.push({ body, x: vx, restX: vx, restZ: VAN_Z - 2.9 });
  }
  // fence, with posts
  const fenceMat = lambert(0x4a4752);
  const YZ = VAN_Z + 9.5;
  for (const [fx, fz, w, d] of [[0, YZ, YARD_W * 2, 0.08], [-YARD_W, (YZ + ROOM) / 2, 0.08, YZ - ROOM], [YARD_W, (YZ + ROOM) / 2, 0.08, YZ - ROOM]]) {
    bx(at(fx, fz), w, 0.06, d, 0x4a4752, 0, 1.25, 0);
    bx(at(fx, fz), w, 0.06, d, 0x4a4752, 0, 0.55, 0);
  }
  void fenceMat;
  for (let x = -YARD_W; x <= YARD_W; x += 4) bx(at(x, YZ), 0.14, 1.5, 0.14, 0x3a3842, 0, 0.75, 0);
  for (let z = ROOM + 3; z < YZ; z += 4) for (const s of [-1, 1]) bx(at(s * YARD_W, z), 0.14, 1.5, 0.14, 0x3a3842, 0, 0.75, 0);
  // street lights
  for (const [lx, lz] of [[-10, ROOM + 6], [10, ROOM + 6], [0, VAN_Z + 6]]) {
    bx(at(lx, lz), 0.14, 4.6, 0.14, 0x2a2a32, 0, 2.3, 0);
    bx(at(lx, lz), 0.9, 0.12, 0.3, 0x2a2a32, 0, 4.6, 0);
    bx(at(lx, lz), 0.5, 0.1, 0.22, 0x000000, 0, 4.52, 0);
    const bulb = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.08, 0.22), glow(0xffe1a6));
    bulb.position.set(lx, 4.5, lz); world.add(bulb);
    pool('warm', lx, lz, 12, 12);
    round(lx, lz, 0.2);
  }
  // two lanterns either side of the front door, so the way out reads from the yard
  for (const sx2 of [-2.4, 2.4]) {
    bx(at(sx2, ROOM + 0.5), 0.3, 0.5, 0.3, 0x2a2a32, 0, 2.7, 0);
    const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.34, 0.2), glow(0xffd9a0));
    lamp.position.set(sx2, 2.7, ROOM + 0.68); world.add(lamp);
    pool('warm', sx2 * 0.6, ROOM + 2.2, 6, 5);
  }
  const doorLight = new THREE.PointLight(0xffcf98, 34, 24, 2);
  doorLight.position.set(0, 3.6, ROOM + 5);
  world.add(doorLight);
  warmLights.push(doorLight);
  for (let i = 0; i < 6; i++) pool('warm', VAN_X(i), VAN_Z - 4, 5, 5);
  // low-poly trees past the fence
  const r2 = seededRandom(77);
  for (let i = 0; i < 16; i++) {
    const tx = -30 + (i % 8) * 8.5 + r2() * 3, tz = YZ + 4 + Math.floor(i / 8) * 6 + r2() * 3, s = 0.8 + r2() * 0.7;
    bx(at(tx, tz), 0.4 * s, 1.6 * s, 0.4 * s, 0x3b2a22, 0, 0.8 * s, 0);
    const crown = new THREE.Mesh(new THREE.ConeGeometry(1.5 * s, 3.8 * s, 6), lambert(0x1d3a2c));
    crown.position.set(tx, 3.2 * s, tz); world.add(crown);
  }


}


function disposeWorld() {
  const own = new Set(lambertCache.values());
  world.traverse((o) => {
    if (o.geometry) o.geometry.dispose();
    const mats = Array.isArray(o.material) ? o.material : o.material ? [o.material] : [];
    for (const m of mats) { if (own.has(m)) continue; if (m.map) m.map.dispose(); m.dispose(); }
  });
  for (const s of paintingSlots) { if (s.origMap) s.origMap.dispose(); if (s.fakeTex) s.fakeTex.dispose(); }
  world.clear();
  floorRects.length = 0; colliders.length = 0; paintingSlots.length = 0; stations.length = 0; vans.length = 0; warmLights.length = 0; stairsNow.length = 0;
  banked.length = 0;
}

let currentMap = null;
const floorRects = [];
function buildRoom(mapId = 'museum') {
  disposeWorld();
  const m = MAPS[mapId] || MAPS.museum;
  currentMap = m;
  const night = m.night || 0x15101a;
  scene.background = new THREE.Color(night);
  scene.fog = new THREE.Fog(night, 10, m.fog || 44);
  hemiLight = new THREE.HemisphereLight(0x86a3c8, 0x6a4632, m.hemi || 1.05);
  world.add(hemiLight);
  moonLight = new THREE.DirectionalLight(0x9db2ff, 0.5);
  moonLight.position.set(-6, 14, 8);
  world.add(moonLight);
  for (const [x, y, z, color, power] of m.lights) {
    const warm = new THREE.PointLight(color, power, 20, 2);
    warm.position.set(x, y, z);
    world.add(warm);
    warmLights.push(warm);
  }
  for (const st of m.stairs || []) stairsNow.push(st);
  const api = makeApi();
  if (m.id === 'museum') buildMuseum(api); else m.build(api, buildBooths);
  buildYard(api);
  if (params.get('decor') !== '0') scatterDecor(api, { free: (x, z, pad, fl) => pointFree(x, z, pad, fl), walls: colliders.filter((c) => c.wall), rects: floorRects, nodes: m.nodes || {}, edges: m.edges || [], slots: paintingSlots, floors: m.floors || 1, seed: m.id.split('').reduce((a, c) => a * 31 + c.charCodeAt(0), 7) });
  if (params.has('floatcheck')) { window.__floaters = findFloaters(); window.__zfights = findZFights(); }
  mergeStatic();
  outlineWorld();
  world.traverse((o) => { o.updateMatrix(); o.matrixAutoUpdate = false; });
}

const outlineMat = makeOutlineMaterial();
const mergeStatic = () => mergeScene(world);

// Debug (?floatcheck=1): faces of two different meshes lying in the very same plane, facing the same way and overlapping.
// Those flicker (z-fighting) unless one has a polygon offset.
function findZFights() {
  world.updateMatrixWorld(true);
  const planes = new Map();
  const v = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  let id = 0;
  world.traverse((o) => {
    if (!o.isMesh || !o.geometry || !o.geometry.attributes.position) return;
    const m = o.material;
    const off = !!(m && m.polygonOffset);
    const additive = !!(m && m.blending === THREE.AdditiveBlending);
    const pos = o.geometry.attributes.position, idx = o.geometry.index;
    const tri = idx ? idx.count / 3 : pos.count / 3;
    const mid = id++;
    for (let t = 0; t < tri; t++) {
      for (let k = 0; k < 3; k++) { const i = idx ? idx.getX(t * 3 + k) : t * 3 + k; v[k].fromBufferAttribute(pos, i).applyMatrix4(o.matrixWorld); }
      const e1 = v[1].clone().sub(v[0]), e2 = v[2].clone().sub(v[0]), n = e1.cross(e2);
      const len = n.length(); if (len < 1e-6) continue;
      n.divideScalar(len);
      let ax = -1;
      for (let a = 0; a < 3; a++) if (Math.abs(Math.abs(n.getComponent(a)) - 1) < 1e-3) ax = a;
      if (ax < 0) continue;
      const sign = n.getComponent(ax) > 0 ? 1 : -1;
      const c = Math.round(v[0].getComponent(ax) * 5000) / 5000;
      const key = ax + ':' + sign + ':' + c;
      const o1 = (ax + 1) % 3, o2 = (ax + 2) % 3;
      const r = { tag: o.geometry.type.replace('Geometry', '') + '#' + ((m && m.color && m.color.getHexString()) || '') + (o.parent && o.parent !== world ? '^g' : ''), mid, off, additive, a0: Math.min(v[0].getComponent(o1), v[1].getComponent(o1), v[2].getComponent(o1)), a1: Math.max(v[0].getComponent(o1), v[1].getComponent(o1), v[2].getComponent(o1)), b0: Math.min(v[0].getComponent(o2), v[1].getComponent(o2), v[2].getComponent(o2)), b1: Math.max(v[0].getComponent(o2), v[1].getComponent(o2), v[2].getComponent(o2)), ax, c };
      if (!planes.has(key)) planes.set(key, []);
      planes.get(key).push(r);
    }
  });
  const out = [];
  for (const [key, list] of planes) {
    if (list.length < 2) continue;
    for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) {
      const A = list[i], B = list[j];
      if (A.mid === B.mid || (A.off && B.off) === false && (A.off || B.off) || A.additive || B.additive) continue;
      const w = Math.min(A.a1, B.a1) - Math.max(A.a0, B.a0), h = Math.min(A.b1, B.b1) - Math.max(A.b0, B.b0);
      if (w > 0.05 && h > 0.05) out.push({ tags: A.tag + ' | ' + B.tag, plane: key, w: +w.toFixed(2), h: +h.toFixed(2), at: [+Math.max(A.a0, B.a0).toFixed(1), +Math.max(A.b0, B.b0).toFixed(1)] });
    }
  }
  return out;
}

// Debug (?floatcheck=1): meshes that touch nothing at all (no floor, wall, ceiling or neighbour within a hand's width).
function findFloaters() {
  world.updateMatrixWorld(true);
  const boxes = [];
  world.traverse((o) => { if (o.isMesh && o.geometry && !(o.material && o.material.transparent)) { const b = new THREE.Box3().setFromObject(o); if (isFinite(b.min.y)) boxes.push(b); } });
  const out = [];
  for (const b of boxes) {
    const e = b.clone().expandByScalar(0.1);
    if (b.min.y < 0.1) continue; // sits on the ground floor
    let held = false;
    for (const q of boxes) { if (q !== b && q.intersectsBox(e)) { held = true; break; } }
    if (!held) { const size = b.getSize(new THREE.Vector3()); out.push({ x: +((b.min.x + b.max.x) / 2).toFixed(2), y: +b.min.y.toFixed(2), z: +((b.min.z + b.max.z) / 2).toFixed(2), w: +size.x.toFixed(2), h: +size.y.toFixed(2), d: +size.z.toFixed(2) }); }
  }
  return out;
}
const outlineWorld = () => outlineScene(world, outlineMat);
const outlineCharacter = (root) => outlineChar(root, outlineMat);

if (renderer) {
  buildRoom('museum');
  buildCrowd(DEFAULT_SETTINGS.crowd, paintingSeed);
  setStationsVisible();
}

// ---- Characters ----

function nameSprite(name) {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 72;
  const g = c.getContext('2d');
  g.fillStyle = '#fdf7e8';
  g.strokeStyle = '#2b2433';
  g.lineWidth = 6;
  g.beginPath();
  g.roundRect(6, 6, 244, 60, 14);
  g.fill(); g.stroke();
  g.fillStyle = '#2b2433';
  g.font = '600 32px "Fredoka Variable", system-ui, sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(name, 128, 38, 220);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, transparent: true, fog: false }));
  s.scale.set(1.5, 0.42, 1);
  return s;
}

// Flashlight beam: one cheap see-through cone per guard, so everyone can see where a guard is looking from across a gallery.
const BEAM_GEO = new THREE.ConeGeometry(2.2, 10, 14, 1, true).translate(0, -5, 0).rotateX(Math.PI / 2);
const BEAM_MAT = new THREE.MeshBasicMaterial({ color: 0xfff1c4, transparent: true, opacity: 0.09, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
let flashOn = true, flashLight = null;
function ensureFlashLight() {
  if (flashLight || !renderer || safeMode || tier === 'low') return;
  flashLight = new THREE.SpotLight(0xfff0cf, 0, 20, 0.5, 0.55, 1.6);
  flashLight.position.set(0.15, -0.1, 0);
  flashLight.target.position.set(0, 0, -1);
  camera.add(flashLight, flashLight.target);
  if (!camera.parent) scene.add(camera);
}
function stepFlash() {
  const guard = round && roleOf(net.myId) === 'guard' && mode === 'play';
  if (guard) ensureFlashLight();
  if (flashLight) flashLight.intensity = guard && flashOn && phase === 'play' ? 40 : 0;
}

function makeAvatar(id, name, look, role) {
  const g = buildCharacter(look, role);
  outlineCharacter(g);
  const tag = nameSprite(name);
  tag.position.y = g.userData.tagY;
  g.add(tag);
  g.userData.tag = tag;
  if (role === 'guard') { const cone = new THREE.Mesh(BEAM_GEO, BEAM_MAT); cone.position.set(0, 1.35, -0.25); cone.visible = false; cone.renderOrder = 2; g.add(cone); g.userData.beam = cone; }
  g.userData.phase = 0;
  g.userData.amount = 0;
  scene.add(g);
  return g;
}

function disposeAvatar(avatar) {
  scene.remove(avatar);
  avatar.traverse((o) => {
    if (o.geometry) o.geometry.dispose();
    const mats = Array.isArray(o.material) ? o.material : o.material ? [o.material] : [];
    for (const mt of mats) {
      if (mt.map && !mt.map.userData.shared) mt.map.dispose();
      if (!mt.userData.shared) mt.dispose();
    }
  });
}

function addPlayer(id, name, look) {
  if (players.has(id)) return;
  look = cleanLook(look);
  const role = roleOf(id);
  const avatar = renderer ? makeAvatar(id, name, look, role) : null;
  if (avatar) avatar.visible = false; // shown once we know where they are
  players.set(id, { name, look, role, avatar, x: 0, z: 0, yaw: 0, tx: 0, tz: 0, tyaw: 0, seen: false, moving: false });
  renderPlayers();
}

function rebuildAvatar(id) {
  const p = players.get(id);
  if (!p || !p.avatar) return;
  const old = p.avatar;
  p.avatar = makeAvatar(id, p.name, p.look, p.role);
  p.avatar.visible = old.visible;
  p.avatar.position.copy(old.position);
  p.avatar.rotation.y = old.rotation.y;
  disposeAvatar(old);
}

function relookPlayer(id, look) {
  const p = players.get(id);
  if (!p) return;
  p.look = cleanLook(look);
  p.seenAt = 0;
  rebuildAvatar(id);
  renderPlayers();
}

function renamePlayer(id, name) {
  const p = players.get(id);
  if (!p) return;
  p.name = name;
  if (p.avatar) {
    const old = p.avatar.userData.tag;
    const next = nameSprite(name);
    next.position.y = p.avatar.userData.tagY;
    p.avatar.remove(old);
    old.material.map.dispose();
    old.material.dispose();
    p.avatar.add(next);
    p.avatar.userData.tag = next;
  }
  renderPlayers();
}

function removePlayer(id, silent) {
  const p = players.get(id);
  if (!p) return;
  if (p.avatar) disposeAvatar(p.avatar);
  players.delete(id);
  if (!silent) renderPlayers();
}

function applyState(id, p, r, f, c) {
  const pl = players.get(id);
  if (!pl || !Array.isArray(p)) return;
  pl.acting = ((Number(f) || 0) & 2) === 2;
  pl.carry = Array.isArray(c) ? c.slice(0, 6).map((n) => Math.floor(Number(n))).filter((n) => n >= 0 && n < 200) : [];
  pl.pad = ((Number(f) || 0) & 1) === 1;
  pl.flash = ((Number(f) || 0) & 4) === 4;
  pl.tx = Number(p[0]) || 0;
  pl.tz = Number(p[1]) || 0;
  pl.fl = (Number(p[2]) | 0) === 1 ? 1 : 0;
  pl.tyaw = Number(r) || 0;
  if (!pl.seen) {
    pl.seen = true;
    pl.x = pl.tx; pl.z = pl.tz; pl.yaw = pl.tyaw;
    if (pl.avatar) pl.avatar.visible = true;
  }
}

// ---------------------------------------------------------------------------
// Movement
// ---------------------------------------------------------------------------

const keys = new Set();
const me = { x: 0, z: 12, y: 0, fl: 0, yaw: 0, pitch: 0, bob: 0 };
let dragging = false;

const typing = (e) => e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA');
window.addEventListener('keydown', (e) => {
  if (padOpen) {
    if (e.code === 'Escape' || e.code === 'KeyQ') { e.preventDefault(); pad.close(); }
    return;
  }
  if (typing(e)) return;
  if (mode !== 'play') return;
  if (e.code === 'Escape') { setMode('menu'); return; }
  if (e.code === 'KeyQ' && !e.repeat) { openPad(); return; }
  if (e.code === 'KeyM' && !e.repeat && mode === 'play') { toast(toggleMute() ? 'Sound off (M)' : 'Sound on (M)', 1500); return; }
  if (e.code === 'KeyH' && !e.repeat) { toggleConceal(); return; }
  if (e.code === 'KeyF' && !e.repeat) { guardArrest(); return; }
  if (e.code === 'KeyL' && !e.repeat && mode === 'play' && round && roleOf(net.myId) === 'guard') { flashOn = !flashOn; toast(flashOn ? 'Flashlight on (L)' : 'Flashlight off (L)', 1200); return; }
  keys.add(e.code);
  if (e.code.startsWith('Arrow') || e.code === 'Space') e.preventDefault();
});
window.addEventListener('keyup', (e) => keys.delete(e.code));
window.addEventListener('blur', () => keys.clear());
document.addEventListener('visibilitychange', () => { if (document.hidden) keys.clear(); });
document.addEventListener('pointerlockerror', () => { /* drag-to-look still works */ });
// If the browser drops the GPU context, say so instead of freezing on a dead picture.

const canvas = $('stage');
canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); setStatus('The graphics card hiccuped. Reload the page if the picture stays frozen.', 'bad'); setMode('menu'); });
canvas.addEventListener('click', () => {
  if (mode === 'menu') enterPlay();
  else requestLook();
});
canvas.addEventListener('mousedown', () => { if (mode === 'play') dragging = true; });
window.addEventListener('mouseup', () => { dragging = false; });
// Esc while the mouse is captured: the browser releases it, so bring the menu back.
document.addEventListener('pointerlockchange', () => {
  if (!document.pointerLockElement && mode === 'play' && phase !== 'over' && !padOpen) setMode('menu');
});
window.addEventListener('mousemove', (e) => {
  if (mode !== 'play') return;
  if (document.pointerLockElement !== canvas && !dragging) return;
  me.yaw -= e.movementX * 0.0023;
  me.pitch = Math.max(-1.2, Math.min(1.2, me.pitch - e.movementY * 0.0023));
});

function resolveCollisions(pos) {
  const R = 0.35;
  const lim = ROOM - R - 0.1;
  const yardZ = ROOM + 12 + 9.5 - R - 0.2;
  const outside = pos.z > ROOM;
  const guard = roleOf(net.myId) === 'guard' && pos === me;
  const xl = outside ? YARD_W - R - 0.1 : lim;
  pos.x = Math.max(-xl, Math.min(xl, pos.x));
  pos.z = Math.max(-lim, Math.min(guard ? lim : yardZ, pos.z));
  const pf = pos.fl | 0;
  for (const c of colliders) {
    if (c.f !== undefined && c.f !== pf) continue;
    if (c.circle) {
      const dx = pos.x - c.x, dz = pos.z - c.z;
      const dist = Math.hypot(dx, dz);
      const min = c.r + R;
      if (dist < min && dist > 0.0001) { pos.x = c.x + (dx / dist) * min; pos.z = c.z + (dz / dist) * min; }
    } else {
      const dx = pos.x - c.x, dz = pos.z - c.z;
      const ox = c.hw + R - Math.abs(dx), oz = c.hd + R - Math.abs(dz);
      if (ox > 0 && oz > 0) {
        if (ox < oz) pos.x += Math.sign(dx || 1) * ox; else pos.z += Math.sign(dz || 1) * oz;
      }
    }
  }
}

let stamina = 1, winded = false;
function stepStamina(dt) {
  const guard = roleOf(net.myId) === 'guard' && mode === 'play' && !!round && (net.settings || DEFAULT_SETTINGS).stamina !== false;
  const bar = $('stambar');
  bar.hidden = !guard;
  if (!guard) { stamina = 1; winded = false; return; }
  const sprinting = (keys.has('ShiftLeft') || keys.has('ShiftRight')) && !winded && (keys.has('KeyW') || keys.has('KeyA') || keys.has('KeyS') || keys.has('KeyD'));
  if (!sprinting) stamina = Math.min(1, stamina + 0.13 * dt);
  $('stamfill').style.width = Math.round(stamina * 100) + '%';
  bar.classList.toggle('winded', winded);
}

// ---- The lobby stage: while the menu is open outside a round, everyone in the room stands on a little museum podium ----
var lobbyStage = null, stageOn = false, stageWas = false, stageSig = '', stageClock = 0, viewOff = null;
function stepStage(dt) {
  if (!lobbyStage && renderer && !safeMode) { try { lobbyStage = createLobbyStage({ scene, makeAvatar, disposeAvatar }); } catch (e) { noteProblem('stage: ' + e.message); lobbyStage = false; } }
  stageOn = !!lobbyStage && mode === 'menu' && !round && !glMissing && params.get('stage') !== '0';
  if (!lobbyStage) return;
  lobbyStage.show(stageOn);
  // Lights must be on the stage layer too, or the stage would be unlit; the museum (layer 0) is skipped while the stage shows.
  if (stageOn) { for (const c of scene.children) if (c.isLight && !c.layers.isEnabled(STAGE_LAYER)) c.layers.enable(STAGE_LAYER); }
  if (stageOn !== stageWas) { stageWas = stageOn; if (stageOn) camera.layers.set(STAGE_LAYER); else camera.layers.set(0); }
  const off = stageOn && window.innerWidth > 720 ? -Math.round(($('panel').offsetWidth || 0) / 2) : 0;
  if (off !== viewOff) {
    viewOff = off;
    if (off) camera.setViewOffset(window.innerWidth, window.innerHeight, off, 0, window.innerWidth, window.innerHeight); else camera.clearViewOffset();
    camera.updateProjectionMatrix();
  }
  if (!stageOn) return;
  stageClock -= dt;
  if (stageClock <= 0) {
    stageClock = 0.4;
    const rows = [{ id: net.myId || 'me', name: myName(), look: cleanLook(myLook), host: net.role === 'host', ready: net.role === 'host' || meReady, you: true, none: !net.role }];
    for (const [id, p] of players) rows.push({ id, name: p.name, look: p.look, host: id === net.hostId, ready: !!p.ready });
    const sig = JSON.stringify(rows);
    if (sig !== stageSig) { stageSig = sig; lobbyStage.setPlayers(rows); }
  }
  lobbyStage.update(dt);
}

function stepMe(dt) {
  if (mode !== 'play') {
    const t = performance.now() / 1000;
    if (stageOn) { const p = lobbyStage.cameraPose(t); camera.position.set(p.x, p.y, p.z); camera.lookAt(p.lx, p.ly, p.lz); return; }
    // Menu without the stage: stand still and let the camera drift a little, like a slow look around the hall.
    camera.position.set(me.x, me.y + 1.62, me.z);
    camera.rotation.set(me.pitch * 0.5, me.yaw + Math.sin(t * 0.18) * 0.5, 0);
    return;
  }
  const frozen = phase === 'reveal' || phase === 'over' || padOpen || out || performance.now() < freezeUntil;
  const f = frozen ? 0 : (keys.has('KeyW') || keys.has('ArrowUp') ? 1 : 0) - (keys.has('KeyS') || keys.has('ArrowDown') ? 1 : 0);
  const s = frozen ? 0 : (keys.has('KeyD') || keys.has('ArrowRight') ? 1 : 0) - (keys.has('KeyA') || keys.has('ArrowLeft') ? 1 : 0);
  if (f || s) {
    const len = Math.hypot(f, s);
    const vis = carried.filter((c) => !c.concealed).length, hid = carried.length - vis;
    let sprint = keys.has('ShiftLeft') || keys.has('ShiftRight');
    // A guard tires: about four seconds of sprinting, then a breather. Forgers can outrun a guard who has been chasing them.
    if (roleOf(net.myId) === 'guard' && (net.settings || DEFAULT_SETTINGS).stamina !== false) {
      if (stamina < 0.02) winded = true;
      if (winded && stamina > 0.35) winded = false;
      if (sprint && winded) sprint = false;
      if (sprint) stamina = Math.max(0, stamina - 0.24 * dt);
    }
    const speed = (sprint ? 6.2 : 3.8) * Math.max(0.55, 1 - 0.08 * vis - 0.03 * hid);
    const sin = Math.sin(me.yaw), cos = Math.cos(me.yaw);
    me.x += ((-sin * f + cos * s) / len) * speed * dt;
    me.z += ((-cos * f - sin * s) / len) * speed * dt;
    me.bob += dt * speed * 2.4;
    resolveCollisions(me);
    settle(stairsNow, FH, me);
  }
  camera.position.set(me.x, me.y + 1.62 + (f || s ? Math.sin(me.bob) * 0.035 : 0), me.z);
  camera.rotation.set(me.pitch, me.yaw, 0);
}

function stepRemote(dt, now) {
  const k = 1 - Math.exp(-12 * dt);
  for (const p of players.values()) {
    if (!p.avatar || !p.seen) continue;
    const dx = p.tx - p.x, dz = p.tz - p.z;
    p.moving = Math.hypot(dx, dz) > 0.03;
    p.x += dx * k;
    p.z += dz * k;
    const ck = (p.carry || []).join(',');
    if (ck !== p.carryKey) {
      p.carryKey = ck;
      setCarry(p.avatar, (p.carry || []).map((n) => paintingSlots[n] && paintingSlots[n].origMap).filter(Boolean));
    }
    // A visitor's body turns toward where it walks, slowly. A forger seen by a guard does the same instead of snapping to where the camera looks.
    const disg = round && roleOf(net.myId) === 'guard' && p.role === 'forger';
    if (disg) { if (p.moving) p.dYaw = Math.atan2(-dx, -dz); } else p.dYaw = undefined;
    let dy = (p.dYaw === undefined ? p.tyaw : p.dYaw) - p.yaw;
    dy = Math.atan2(Math.sin(dy), Math.cos(dy));
    p.yaw += disg ? Math.max(-4.5 * dt, Math.min(4.5 * dt, dy)) : dy * k;   // a visitor-style turn: a steady swing, never a snap
    p.avatar.position.set(p.x, heightAt(stairsNow, FH, p.x, p.z, p.fl), p.z);
    p.avatar.rotation.y = p.yaw;
    const u = p.avatar.userData;
    // To a guard a forger must look exactly like a visitor: visitors do not swing their arms and legs, they just bob along.
    const disguised = round && roleOf(net.myId) === 'guard' && p.role === 'forger';
    u.amount += ((p.moving && !disguised ? 1 : 0) - u.amount) * Math.min(1, dt * 10);
    if (p.moving) u.phase += dt * 11;
    if (disguised && p.moving) p.avatar.position.y += Math.abs(Math.sin(now / 1000 * 9 + p.x)) * 0.035;
    if (u.tag) u.tag.visible = !(round && roleOf(net.myId) === 'guard' && p.role === 'forger');
    if (u.beam) u.beam.visible = !!p.flash && round && phase === 'play';
    u.rig = u.rig || p.avatar.userData.rig;
    u.rig.pad.visible = !!p.pad;
    poseCharacter(p.avatar, u.phase, u.amount);
  }
}

// ---------------------------------------------------------------------------
// Loop, size and the little stats chip
// ---------------------------------------------------------------------------

// 60 fps is the floor. When a machine falls short the game gives things up in an order that
// costs the picture least: lights first, then the film curve and vignette, and only then pixels.
// Changes are applied right before a draw, so the canvas never shows a blank frame.
const baseScale = startScale(window.devicePixelRatio, parseFloat(params.get('scale')) || 1);
const SCALE_FLOOR = 0.75;
let renderScale = baseScale;
let scaleDirty = false;

const TIERS = ['high', 'medium', 'low'];
const TIER_NAMES = { high: 'High', medium: 'Medium', low: 'Low' };
let gfxSetting = 'auto'; // what the player chose: auto, high, medium or low
let tier = 'high';       // what is actually running
try {
  const saved = localStorage.getItem('af-graphics');
  if (['auto', 'high', 'medium', 'low'].includes(saved)) gfxSetting = saved;
} catch { /* storage can be blocked */ }
if (gfxSetting !== 'auto') tier = gfxSetting;

function applyTier(next) {
  tier = next;
  if (!renderer) return;
  // warmLights: 0 west, 1 central, 2 east, 3 hall, 4 front yard
  warmLights.forEach((l, i) => {
    l.visible = tier === 'high' || (tier === 'medium' && (i === 1 || i === 3 || i === 4));
  });
  if (hemiLight) hemiLight.intensity = tier === 'high' ? 1.05 : tier === 'medium' ? 1.25 : 1.6;
  if (moonLight) moonLight.intensity = tier === 'low' ? 0.7 : 0.5;
  renderer.toneMapping = (tier === 'low' || safeMode) ? THREE.NoToneMapping : THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.25;
  $('vignette').hidden = tier === 'low' || safeMode;
  renderer.toneMappingExposure = tier === 'low' ? 1.25 : 1.3; // the colour grade now lives in the renderer, not a CSS filter that can blank the canvas
  paintGfxControls();
}

function paintGfxControls() {
  for (const btn of document.querySelectorAll('.gfx .seg-btn')) {
    btn.setAttribute('aria-pressed', String(btn.dataset.q === gfxSetting));
  }
  const now = $('gfx-now');
  if (now) {
    now.textContent = gfxSetting === 'auto' ? `Auto, running ${TIER_NAMES[tier]}` : `${TIER_NAMES[tier]}`;
  }
}

function setGraphics(choice) {
  gfxSetting = choice;
  try { localStorage.setItem('af-graphics', choice); } catch { /* ignore */ }
  slowSeconds = 0;
  settleSeconds = 4;
  gaveUp = false;
  renderScale = baseScale;
  scaleDirty = true;
  applyTier(choice === 'auto' ? 'high' : choice);
}

for (const btn of document.querySelectorAll('.gfx .seg-btn')) {
  btn.addEventListener('click', () => setGraphics(btn.dataset.q));
}

function resize() {
  if (!renderer) return;
  const w = window.innerWidth, h = window.innerHeight;
  renderer.setPixelRatio(renderScale);
  renderer.setSize(w, h, false);
  if (shown) { $('stage').width = renderer.domElement.width; $('stage').height = renderer.domElement.height; }
  camera.aspect = w / h;
  viewOff = null;
  camera.updateProjectionMatrix();
}
// A window resize also blanks the canvas, so it waits for the next draw too.
window.addEventListener('resize', () => { scaleDirty = true; });
resize();
if (renderer) applyTier(tier);

// Read a grid of pixels right after drawing: tells a truly black picture apart from a merely dark one.
function probeCanvas() {
  try {
    const gl = renderer.getContext(), w = gl.drawingBufferWidth, h = gl.drawingBufferHeight, px = new Uint8Array(4);
    let sum = 0, n = 0, max = 0;
    for (let i = 1; i < 8; i++) for (let j = 1; j < 6; j++) {
      gl.readPixels(Math.floor((w * i) / 8), Math.floor((h * j) / 6), 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
      const v = px[0] + px[1] + px[2]; sum += v; n++; max = Math.max(max, v);
    }
    return `average brightness ${Math.round(sum / n / 3)} of 255, brightest sample ${Math.round(max / 3)} (${w}x${h}, GL error ${gl.getError()}, context lost: ${gl.isContextLost()})`;
  } catch (e) { return 'could not read: ' + e.message; }
}

let fps = 0;
function updateHud() {
  const hud = $('hud');
  if (!fps && pingMs === null) { hud.hidden = true; return; }
  hud.hidden = false;
  const sharp = Math.round((renderScale / baseScale) * 100);
  hud.textContent = `${fps} fps · ${TIER_NAMES[tier]}` + (sharp < 100 ? ` · ${sharp}% sharp` : '') + (pingMs !== null ? ` · ${pingMs} ms to host` : '');
}

let last = performance.now();
let frames = 0;
let fpsStart = last;
let sendClock = 0;
const fpsSamples = [];
let slowSeconds = 0;
let settleSeconds = 4; // ignore the first seconds: shaders compile and the numbers are not real yet
let gaveUp = false;

function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min((now - last) / 1000, 0.1);
  last = now;

  try { // one failing step must never stop the picture from being drawn
    stepStage(dt);
    stepMe(dt);
    stepStudy(dt, now);
    stepAction(dt);
    stepGuard(dt, now);
    stepAi(dt, now);
    stepCans();
    stepCrowd(now);
    stepVanMark(now);
    stepStamina(dt);
    stepFlash();
    updateRoundChip(now);
    stepRemote(dt, now);
  } catch (e) { noteProblem('frame: ' + (e && e.stack ? e.stack.split('\n').slice(0, 2).join(' | ') : e)); }

  sendClock += dt;
  if (sendClock >= 1 / 15) {
    sendClock = 0;
    net.sendState(me.x, me.z, me.yaw, (padOpen ? 1 : 0) | (performance.now() < actUntil ? 2 : 0) | (flashOn && roleOf(net.myId) === 'guard' ? 4 : 0), carried.filter((c) => !c.concealed).map((c) => c.slot), carried.filter((c) => c.concealed).length, me.fl);
  }

  if (scaleDirty) { scaleDirty = false; resize(); }
  if (renderer) {
    renderer.render(scene, camera);
    if (shown) shown.drawImage(glCanvas, 0, 0);
    if (frames === 30) probe = probeCanvas();
  }

  frames++;
  if (now - fpsStart >= 1000) {
    if (document.visibilityState === 'visible') {
      fps = Math.round((frames * 1000) / (now - fpsStart));
      fpsSamples.push(fps);
      if (fpsSamples.length > 5) fpsSamples.shift();
      const avg = Math.round(fpsSamples.reduce((a, b) => a + b, 0) / fpsSamples.length);
      const sharp = Math.round((renderScale / baseScale) * 100);
      if (fpsSamples.length >= 2) {
        setCheck(
          'fps',
          avg >= 57 ? 'ok' : avg >= 30 ? 'warn' : 'fail',
          `${avg} frames per second on ${TIER_NAMES[tier]} graphics` + (sharp < 100 ? `, picture at ${sharp}% sharpness` : '') + (avg < 57 ? ' (the goal is 60)' : ''),
        );
      }
      // Auto mode only: after a settling period, four slow seconds in a row means give something up.
      if (renderer && gfxSetting === 'auto' && !params.has('scale') && !gaveUp) {
        if (settleSeconds > 0) {
          settleSeconds--;
        } else if (fps < 55) {
          slowSeconds++;
          if (slowSeconds >= 4) {
            slowSeconds = 0;
            settleSeconds = 3;
            const step = nextStep({ scale: renderScale, tier, tiers: TIERS, floor: SCALE_FLOOR });
            if (step.tier) applyTier(step.tier);
            else if (step.scale) { renderScale = step.scale; scaleDirty = true; }
            else gaveUp = true; // nothing left to give; the slowness is somewhere else
          }
        } else {
          slowSeconds = 0;
        }
      }
      updateHud();
      paintGfxControls();
    }
    frames = 0;
    fpsStart = now;
  }
}
requestAnimationFrame(frame);

// What the browser actually puts on screen over the 3D area: tells a hidden canvas from a covered one.
function layerCheck() {
  try {
    const c = $('stage'), r = c.getBoundingClientRect(), cs = getComputedStyle(c);
    const out = [];
    for (const [x, y] of [[0.6, 0.5], [0.9, 0.9]]) {
      const el = document.elementFromPoint(window.innerWidth * x, window.innerHeight * y);
      out.push(el ? el.tagName + (el.id ? '#' + el.id : '') : 'nothing');
    }
    let seen = '';
    if (shown) { const d = shown.getImageData(Math.floor(c.width * 0.7), Math.floor(c.height * 0.5), 1, 1).data; seen = ` copy-canvas pixel ${d.join(',')};`; }
    return `canvas ${Math.round(r.width)}x${Math.round(r.height)} at ${Math.round(r.left)},${Math.round(r.top)}, display ${cs.display}, visibility ${cs.visibility}, opacity ${cs.opacity}, size ${c.width}x${c.height};${seen} on top at two spots: ${out.join(' / ')}; page ${document.visibilityState}, mode ${mode}`;
  } catch (e) { return 'could not read: ' + e.message; }
}

setExtraReport(() => [
  `Graphics setting: ${gfxSetting}, running ${TIER_NAMES[tier]}`,
  `Picture sharpness: ${Math.round((renderScale / baseScale) * 100)}%`,
  `Frame rate right now: ${fps}`,
  `Picture check: ${probe}`,
  `Map: ${currentMap && currentMap.id}`,
  `Screen layers: ${layerCheck()}`,
  ...(problems.length ? problems.map((p) => 'Problem: ' + p) : ['No errors seen']),
  renderer ? `Draw calls per frame: ${renderer.info.render.calls}, triangles: ${renderer.info.render.triangles}` : 'No 3D renderer',
]);

// Handy for automated checks. Not used by the game.
window.__af = {
  scene,
  stagePos: () => (lobbyStage ? lobbyStage.positions() : null),
  remoteYaw: (id) => { const p = players.get(id); return p && p.avatar ? p.avatar.rotation.y : null; },
  floaters: () => window.__floaters || null,
  zfights: () => window.__zfights || null,
  // Walk-grid audit for the current map: which spots a player can stand on, and which of those connect to the spawn.
  walkAudit: (fl) => {
    const step = 0.25, R = 15, n = Math.round((2 * R) / step), free = new Uint8Array(n * n);
    const idx = (i, j) => j * n + i;
    const saveFl = me.fl;
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const p = { x: -R + (i + 0.5) * step, z: -R + (j + 0.5) * step, fl };
      const x0 = p.x, z0 = p.z; resolveCollisions(p);
      free[idx(i, j)] = Math.abs(p.x - x0) < 1e-4 && Math.abs(p.z - z0) < 1e-4 ? 1 : 0;
    }
    me.fl = saveFl;
    return { n, step, R, free: Array.from(free).join('') };
  },
  net,
  players,
  me,
  where: () => ({ x: me.x, z: me.z, yaw: me.yaw }),
  place: (x, z, yaw = 0) => { me.x = x; me.z = z; me.yaw = yaw; },
  slots: () => paintingSlots.map((s) => ({ x: s.x, z: s.z, nx: s.nx, nz: s.nz, aspect: s.aspect })),
  paintPadWithOriginal: () => {
    const slot = paintingSlots[studied];
    const [ow, oh] = paintingCanvasSize(slot.aspect);
    const t = document.createElement('canvas'); t.width = ow; t.height = oh;
    drawPainting(t, seedFor(studied));
    pad.ctx.drawImage(t, 0, 0, pad.canvas.width, pad.canvas.height);
  },
  copies: () => copies,
  banked: () => banked.slice(),
  crowd: () => crowd.items.map((i) => ({ x: i.x, z: i.z })),
  stations: () => stations.map((s) => ({ x: s.x, z: s.z })),
  buildCrowd: (n) => buildCrowd(n, paintingSeed),
  out: () => out,
  frozen: () => performance.now() < freezeUntil,
  guardTarget: () => guardTarget,
  ai: () => ({ x: ai.brain.x, z: ai.brain.z, mode: ai.brain.mode, path: ai.brain.path.slice(0,3), goal: ai.brain.goal, dwell: ai.brain.dwell, hold: ai.brain.hold, avatar: !!ai.avatar, ax: ai.x, az: ai.z }),
  aiPlace: (x, z, yaw) => { ai.brain.x = x; ai.brain.z = z; ai.brain.yaw = yaw; },
  giveCarry: (slot, concealed) => { carried.push({ slot, concealed: !!concealed, fake: false }); },
  aiEdgeCheck: () => {
    const bad = [], N = currentMap.nodes;
    for (const [a, b] of currentMap.edges) for (const [f, t] of [[a, b], [b, a]]) {
      const p = { x: N[f][0], z: N[f][1], fl: N[f][2] | 0, y: 0 }, [tx, tz] = N[t];
      let ok = false;
      for (let i = 0; i < 900; i++) {
        const dx = tx - p.x, dz = tz - p.z, d = Math.hypot(dx, dz);
        if (d < 0.1) { ok = true; break; }
        const st = Math.min(d, 0.1);
        p.x += dx / d * st; p.z += dz / d * st; resolveCollisions(p); settle(stairsNow, FH, p);
      }
      if (!ok || p.fl !== (N[t][2] | 0)) bad.push(f + '>' + t + '@' + p.x.toFixed(1) + ',' + p.z.toFixed(1) + ',f' + p.fl);
    }
    return bad;
  },
  loadMap: (id) => loadMap(id),
  mapId: () => currentMap && currentMap.id,
  aiFl: () => ai.brain.fl,
  me: () => ({ x: me.x, z: me.z, y: me.y, fl: me.fl }),
  mapInfo: () => ({ slots: paintingSlots.length, colliders: colliders.length, stations: stations.length, vans: vans.length, lights: warmLights.length, stairs: stairsNow.length }),
  calls: () => renderer && ({ calls: renderer.info.render.calls, tris: renderer.info.render.triangles, geos: renderer.info.memory.geometries, tex: renderer.info.memory.textures }),
  sceneInfo: () => { const out = {}; scene.traverse((o) => { if (!o.isMesh && !o.isLine && !o.isSprite) return; const k = (o.isSprite ? 'sprite' : o.isLine ? 'line' : (o.geometry.type + ':' + (o.geometry.attributes.position.count > 400 ? 'big' : 'small'))) + (o.visible ? '' : ':hidden'); out[k] = (out[k] || 0) + 1; }); return out; },
  cans: () => cans.map((c) => ({ x: c.x, z: c.z, down: c.down })),
  setPitch: (p) => { me.pitch = p; },
  placeMe: (x, z, yaw, fl = 0) => { me.x = x; me.z = z; me.yaw = yaw; me.fl = fl; settle(stairsNow, FH, me); },
  pressKey: (k, on) => { on ? keys.add(k) : keys.delete(k); },
  vans: () => vans.map((v) => ({ x: v.x, z: v.restZ })),
  vanNear: () => nearMyVan(),
  carried: () => carried.map((c) => ({ ...c })),
  wallState: (i) => paintingSlots[i] && paintingSlots[i].state,
  hold: (on) => { on ? keys.add('KeyE') : keys.delete('KeyE'); },
  conceal: () => toggleConceal(),
  look: () => ({ cand: lookCandidate, dist: lookDist }),
  remoteCarry: (id) => { const p = players.get(id); return p && p.carry; },
  studied: () => studied,
  openPad: () => openPad(),
  padInfo: () => ({ open: padOpen }),
  round: () => round,
  phase: () => phase,
  mode: () => mode,
  setMode,
  paintingSeed: () => paintingSeed,
  addFake: (i) => {
    const id = 'fake' + i;
    addPlayer(id, ['Mina', 'Otto', 'Bea', 'Jun', 'Wren', 'Pip'][i], { c: i, h: i, f: i % 5, s: i % 4 });
    applyState(id, [-7.5 + i * 3, 7], Math.PI + (i % 2 ? 0.3 : -0.3));
  },
  sheet: (first, count, cols) => {
    const cw = 256, ch = 190, rows = Math.ceil(count / cols);
    const c = document.createElement('canvas'); c.width = cw * cols; c.height = ch * rows;
    const g = c.getContext('2d');
    for (let i = 0; i < count; i++) {
      const t = document.createElement('canvas'); t.width = cw; t.height = ch; drawPainting(t, first + i);
      g.drawImage(t, (i % cols) * cw, Math.floor(i / cols) * ch);
    }
    return c.toDataURL('image/png');
  },
  drawInfo: () => ({ calls: renderer.info.render.calls, triangles: renderer.info.render.triangles }),
  remote: () => [...players.entries()].map(([id, p]) => ({ id, role: p.role, look: p.look, name: p.name, x: p.x, z: p.z, yaw: p.yaw, seen: p.seen })),
};
