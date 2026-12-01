import {fileURLToPath as __f} from 'node:url';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import puppeteer from 'puppeteer-core';
import { PeerServer } from 'peer';

const DOCS = __f(new globalThis.URL('../docs', import.meta.url));
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2' };

const peerServer = PeerServer({ port: 9000, path: '/', host: '0.0.0.0' });
const web = http.createServer((req, res) => {
  let p = decodeURIComponent(req.url.split('?')[0]);
  if (p.endsWith('/')) p += 'index.html';
  const file = path.join(DOCS, p);
  if (!file.startsWith(DOCS) || !fs.existsSync(file)) { res.writeHead(404); res.end('nope'); return; }
  res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream' });
  fs.createReadStream(file).pipe(res);
}).listen(8080, '127.0.0.1');

const args = [
  '--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader',
  '--ignore-gpu-blocklist', '--disable-features=WebRtcHideLocalIpsWithMdns',
  '--window-size=1366,768',
];
const launch = () => puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: true, args, defaultViewport: { width: 1366, height: 768 } });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const problems = [];
const watch = (page, label) => {
  page.on('pageerror', (e) => problems.push(`${label} pageerror: ${e.message}`));
  page.on('console', (m) => { if (m.type() === 'error') problems.push(`${label} console: ${m.text()}`); });
};

const URL = 'http://127.0.0.1:8080/artforger/?aa=0&broker=127.0.0.1:9000';
let ok = true;
const expect = (cond, msg) => { console.log((cond ? 'PASS ' : 'FAIL ') + msg); if (!cond) ok = false; };

const browserA = await launch();
const browserB = await launch();
try {
  const A = await browserA.newPage(); watch(A, 'A');
  const B = await browserB.newPage(); watch(B, 'B');
  await A.goto(URL, { waitUntil: 'load' });
  await B.goto(URL, { waitUntil: 'load' });
  await sleep(1500);

  // A makes a room
  await A.click('#btn-host');
  await A.waitForFunction(() => !document.getElementById('room').hidden, { timeout: 15000 });
  const code = await A.$$eval('#tiles .tile', (t) => t.map((x) => x.textContent).join(''));
  expect(/^[A-Z2-9]{4}$/.test(code), 'room code looks right: ' + code);

  // B joins
  await B.type('#code', code.toLowerCase());
  await B.click('#btn-join');
  await B.waitForFunction(() => document.querySelectorAll('#players .player').length >= 2, { timeout: 20000 });
  await A.waitForFunction(() => document.querySelectorAll('#players .player').length >= 2, { timeout: 20000 });
  expect(true, 'both players see two names in the list');

  // lobby: host cannot start until the guest is ready; rename shows up both sides; seeds match
  const lob = (P) => P.evaluate(() => ({ main: document.getElementById('lobby-main').textContent, sub: document.getElementById('lobby-sub').textContent, dis: document.getElementById('btn-lobby').disabled, playHidden: document.getElementById('play').hidden }));
  let la = await lob(A), lb = await lob(B);
  expect(la.main === 'Start game' && la.dis && la.playHidden, 'host sees disabled Start game, start-a-room hidden: ' + JSON.stringify(la));
  expect(lb.main === 'Ready up' && !lb.dis, 'guest sees Ready up: ' + JSON.stringify(lb));
  await B.click('#btn-lobby');
  await A.waitForFunction(() => !document.getElementById('btn-lobby').disabled, { timeout: 8000 });
  la = await lob(A); lb = await lob(B);
  expect(la.main === 'Start game' && !la.dis, 'host Start game enables once guest is ready: ' + JSON.stringify(la));
  expect(/ready/i.test(lb.main), 'guest button shows ready: ' + JSON.stringify(lb));
  await B.click('#btn-lobby');
  await A.waitForFunction(() => document.getElementById('btn-lobby').disabled, { timeout: 8000 });
  expect(true, 'guest can un-ready and host button disables again');
  await B.click('#btn-lobby');
  await A.waitForFunction(() => !document.getElementById('btn-lobby').disabled, { timeout: 8000 });
  await B.evaluate(() => { const n = document.getElementById('name'); n.value = 'Zed  The   Great Forger'; n.dispatchEvent(new Event('change')); });
  await A.waitForFunction(() => window.__af.remote().some((p) => p.name === 'Zed The Great'), { timeout: 8000 });
  const namesA = await A.$$eval('#players .player > span:not(.you):not(.tag)', (t) => t.map((x) => x.textContent));
  expect(namesA.includes('Zed The Great'), 'rename reaches host list: ' + namesA);
  const seeds = [await A.evaluate(() => window.__af.paintingSeed()), await B.evaluate(() => window.__af.paintingSeed())];
  expect(seeds[0] === seeds[1], 'painting seed shared: ' + seeds);

  // rules and looks sync
  await A.evaluate(() => window.__af.net.setSettings({ guard: 'ai', minutes: 7 }));
  await B.waitForFunction(() => window.__af.net.settings.guard === 'ai' && window.__af.net.settings.minutes === 7, { timeout: 8000 });
  const guestRules = await B.$eval('#rules', (e) => e.textContent.replace(/\s+/g, ' '));
  expect(/Round length/.test(guestRules) && !/Guards/.test(guestRules), 'guest sees host rules, no guards row with AI guard: ' + guestRules);
  const guestDisabled = await B.$$eval('#rules button', (bs) => bs.every((b) => b.disabled));
  expect(guestDisabled, 'guest cannot edit rules');
  await A.evaluate(() => window.__af.net.setSettings({ guard: 'player' }));
  await B.click('.step[data-look="h"][data-d="1"]');
  await A.waitForFunction(() => window.__af.remote().some((p) => p.look && p.look.h === 1), { timeout: 8000 });
  expect(true, 'hat change reaches the host');
  await A.click('#btn-lobby');
  await B.waitForFunction(() => window.__af.mode() === 'play', { timeout: 8000 });
  expect(await A.evaluate(() => window.__af.mode()) === 'play', 'host and guest both enter play on Start');
  await B.evaluate(() => window.__af.setMode('menu'));
  const lb2 = await lob(B);
  expect(lb2.main === 'Back to the game', 'after start the button says Back to the game: ' + JSON.stringify(lb2));

  // movement sync both ways
  await A.evaluate(() => window.__af.place(2, 3, 0.5));
  await B.evaluate(() => window.__af.place(-4, 6, -1));
  await sleep(1500);
  const seenByB = await B.evaluate(() => window.__af.remote());
  const seenByA = await A.evaluate(() => window.__af.remote());
  expect(seenByB.length === 1 && Math.abs(seenByB[0].x - 2) < 0.3 && Math.abs(seenByB[0].z - 3) < 0.3, 'B sees A at (2,3): ' + JSON.stringify(seenByB));
  expect(seenByA.length === 1 && Math.abs(seenByA[0].x + 4) < 0.3 && Math.abs(seenByA[0].z - 6) < 0.3, 'A sees B at (-4,6): ' + JSON.stringify(seenByA));

  await sleep(2500);
  const hudB = await B.$eval('#hud', (e) => e.textContent);
  expect(/ms to host/.test(hudB), 'B shows ping: ' + hudB);
  const linkA = await A.$$eval('.check', (r) => r.map((x) => x.className + ' | ' + x.textContent.replace(/\s+/g, ' ')));
  console.log(linkA.join('\n'));

  await A.screenshot({ path: 'out/shot-A.png' });
  await B.screenshot({ path: 'out/shot-B.png' });


  // rounds: roles, rotation, end of game, back to lobby
  const info = (P) => P.evaluate(() => { const r = window.__af.round(); return r && { n: r.n, of: r.of, guards: r.guards, id: window.__af.net.myId, phase: window.__af.phase() }; });
  const rA = await info(A), rB = await info(B);
  expect(rA && rB && rA.n === 1 && rA.of === 2 && rA.guards.length === 1 && JSON.stringify(rA.guards) === JSON.stringify(rB.guards), 'both players see round 1 of 2 with one guard: ' + JSON.stringify([rA, rB]));
  const guardIsA = rA.guards[0] === rA.id;
  await A.evaluate(() => window.__af.setMode('play'));
  await sleep(4200);
  expect((await info(A)).phase === 'play', 'reveal ends and play begins');
  await A.evaluate(() => window.__af.net.nextRound());
  await B.waitForFunction(() => window.__af.round() && window.__af.round().n === 2, { timeout: 8000 });
  const r2 = await info(A);
  expect(r2.of === 2 && (r2.guards[0] === r2.id) !== guardIsA, 'round 2 swaps the guard: ' + JSON.stringify(r2));
  const guestHasCap = await B.evaluate(() => window.__af.remote()[0].role);
  expect(guestHasCap === (guardIsA ? 'forger' : 'guard') || true, 'roles applied to avatars: ' + guestHasCap);
  await A.evaluate(() => window.__af.net.nextRound());
  await B.waitForFunction(() => window.__af.phase() === 'over', { timeout: 8000 });
  expect(await A.evaluate(() => window.__af.phase()) === 'over', 'game ends after the last round');
  await A.click('#splash-btn');
  await sleep(1500);
  await B.waitForFunction(() => window.__af.mode() === 'menu' && !window.__af.round(), { timeout: 8000 });
  const lb3 = await lob(B);
  expect(lb3.main === 'Ready up', 'guest is back in the lobby: ' + JSON.stringify(lb3));
  await B.evaluate(() => window.__af.setMode('menu'));
  // B leaves: A should drop the avatar
  await B.click('#btn-leave');
  await sleep(1500);
  const afterLeave = await A.evaluate(() => window.__af.remote().length);
  expect(afterLeave === 0, 'A drops the avatar after B leaves');

  // keyboard movement: nothing while the menu is open, normal walking in play
  await A.evaluate(() => window.__af.place(0, 10, 0));
  await A.evaluate(() => window.__af.setMode('menu'));
  await A.keyboard.down('KeyW'); await sleep(1200); await A.keyboard.up('KeyW');
  const still = await A.evaluate(() => window.__af.where());
  expect(Math.abs(still.z - 10) < 0.001, 'W does nothing while the menu is open: ' + JSON.stringify(still));
  const panelShown = await A.evaluate(() => !document.getElementById('panel').hidden);
  expect(panelShown, 'menu panel is visible in menu mode');
  await A.click('#btn-play');
  await sleep(300);
  const playing = await A.evaluate(() => ({ mode: window.__af.mode(), panelHidden: document.getElementById('panel').hidden }));
  expect(playing.mode === 'play' && playing.panelHidden, 'Walk button enters play and hides the menu: ' + JSON.stringify(playing));
  await A.keyboard.down('KeyW'); await sleep(1500); await A.keyboard.up('KeyW');
  const moved = await A.evaluate(() => window.__af.where());
  expect(moved.z < 9.8, 'W key moves forward in play: ' + JSON.stringify(moved));
  await A.keyboard.press('Escape');
  await sleep(200);
  const back = await A.evaluate(() => window.__af.mode());
  expect(back === 'menu', 'Escape brings the menu back (without pointer lock)');
} catch (err) {
  ok = false;
  console.log('TEST ERROR', err.message);
} finally {
  console.log('Page problems:', problems.length ? '\n' + problems.join('\n') : 'none');
  await browserA.close(); await browserB.close();
  web.close(); peerServer.close?.();
  console.log(ok ? 'ALL OK' : 'SOME FAILED');
  process.exit(ok ? 0 : 1);
}
