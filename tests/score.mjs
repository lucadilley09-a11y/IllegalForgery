import {fileURLToPath as __f} from 'node:url';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import puppeteer from 'puppeteer-core';
import { PeerServer } from 'peer';

const DOCS = __f(new globalThis.URL('../docs', import.meta.url));
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2' };

const peerServer = PeerServer({ port: 9007, path: '/', host: '0.0.0.0' });
const web = http.createServer((req, res) => {
  let p = decodeURIComponent(req.url.split('?')[0]);
  if (p.endsWith('/')) p += 'index.html';
  const file = path.join(DOCS, p);
  if (!file.startsWith(DOCS) || !fs.existsSync(file)) { res.writeHead(404); res.end('nope'); return; }
  res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream' });
  fs.createReadStream(file).pipe(res);
}).listen(8087, '127.0.0.1');



const sleep=(ms)=>new Promise(r=>setTimeout(r,ms)); let ok=true; const expect=(c,m)=>{console.log((c?'PASS ':'FAIL ')+m); if(!c) ok=false;};
const b=await puppeteer.launch({executablePath:process.env.CHROME_PATH||'/usr/bin/google-chrome',headless:true,args:['--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-features=WebRtcHideLocalIpsWithMdns']});
const errs=[]; const pg=await b.newPage(); await pg.setViewport({width:1200,height:800}); pg.on('pageerror',e=>errs.push(e.message));
await pg.goto('http://127.0.0.1:8087/artforger/?aa=0&scale=0.5&broker=127.0.0.1:9007',{waitUntil:'load'}); await sleep(1500);
await pg.click('#btn-host'); await sleep(2500);
await pg.evaluate(()=>window.__af.net.setSettings({guard:'ai',forgers:1,crowd:0})); await sleep(400);
await pg.click('#btn-lobby'); await sleep(4500);
await pg.evaluate(()=>window.__af.net.claimBank(window.__af.net.myId,[0,1]));
await pg.evaluate(()=>window.__af.net.endRound()); await sleep(600);
let t=await pg.$eval('#splash-board',e=>e.innerText.replace(/\s+/g,' '));
console.log(t);
expect(!(await pg.$eval('#splash-board',e=>e.hidden)),'results board shown');
expect(/\+200/.test(t),'2 paintings banked = +200');
expect(/master thief/i.test(t),'Master Thief award');
expect(!(await pg.$eval('#splash-skip',e=>e.hidden)),'host sees Skip button on results');
await pg.evaluate(()=>document.getElementById('splash-skip').click()); await sleep(900);
expect((await pg.evaluate(()=>window.__af.round())).n===2,'Skip moved straight to round 2');
await pg.evaluate(()=>window.__af.net.endRound()); await sleep(300);

t=await pg.$eval('#splash-board',e=>e.innerText.replace(/\s+/g,' '));
expect(/\+0/.test(t),'round 2 nothing banked: +0');
await pg.evaluate(()=>window.__af.net.nextRound()); await sleep(800);
await pg.evaluate(()=>window.__af.net.endRound()); await sleep(300);
await pg.evaluate(()=>window.__af.net.nextRound()); await sleep(800);
t=await pg.$eval('#splash-board',e=>e.innerText.replace(/\s+/g,' '));
console.log(t);
expect(/200/.test(t)&&!(await pg.$eval('#splash-board',e=>e.hidden)),'final board shows total 200');
console.log('errors:',errs.join('\n')||'none'); await b.close(); web.close(); peerServer.close?.(); process.exit(ok?0:1);
