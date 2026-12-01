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
expect((await pg.$eval('#btn-lobby',e=>e.disabled)),'alone with a player guard: cannot start');
await pg.evaluate(()=>window.__af.net.setSettings({guard:'ai',forgers:1})); await sleep(400);
expect(!(await pg.$eval('#btn-lobby',e=>e.disabled)),'AI guard + 1 forger: solo start enabled');
console.log('button:', await pg.$eval('#btn-lobby',e=>e.textContent.replace(/\s+/g,' ')));
await pg.evaluate(()=>window.__af.net.setSettings({forgers:3})); await sleep(300);
expect((await pg.$eval('#btn-lobby',e=>e.disabled)),'AI guard + 3 forgers alone: not solo');
await pg.evaluate(()=>window.__af.net.setSettings({forgers:1})); await sleep(300);
await pg.click('#btn-lobby'); await sleep(1500);
const r=await pg.evaluate(()=>window.__af.round());
expect(r && r.guards.length===0 && r.forgers.length===1,'round starts with you as the only forger: '+JSON.stringify(r&&{g:r.guards,f:r.forgers}));
expect((await pg.evaluate(()=>window.__af.mode()))==='play','in the game');
await sleep(2500); await pg.evaluate(()=>{window.__af.placeMe(0,14,0,0); window.__af.setPitch&&window.__af.setPitch(0.1);}); await sleep(1500);
await pg.setViewport({width:1000,height:600});await pg.evaluate(()=>window.__af.placeMe(0,14,Math.PI,0)); await sleep(1500); await pg.screenshot({path:'out/van.png'});
console.log('errors:',errs.join('\n')||'none'); await b.close(); web.close(); peerServer.close?.(); process.exit(ok?0:1);
