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

const cans=await pg.evaluate(()=>window.__af.cans());
expect(cans.length >= 8,'8 paint cans placed: '+cans.length);
expect(cans.every(c=>!c.down),'all upright at the start');
const c0=cans.find(c=>!c.fl)||cans[0];
await pg.evaluate(()=>window.__af.aiPlace(-10,-10,0));
const d0=Math.hypot(-10-c0.x,-10-c0.z);
await pg.evaluate((c)=>window.__af.placeMe(c.x,c.z,0),c0); await sleep(700);
expect((await pg.evaluate(()=>window.__af.cans())).find(c=>c.x===c0.x&&c.z===c0.z).down,'walking into a can knocks it over');
await sleep(4000);
const a=await pg.evaluate(()=>window.__af.ai());
const d1=Math.hypot(a.x-c0.x,a.z-c0.z);
console.log('AI distance to can before/after',d0.toFixed(1),d1.toFixed(1));
expect(d1<d0-2,'the AI guard goes to look at the noise');
await pg.keyboard.press('KeyM'); await sleep(200);
expect((await pg.evaluate(()=>localStorage.getItem('af-muted')))==='1','M mutes sound');
console.log('errors:',errs.join('\n')||'none'); await b.close(); web.close(); peerServer.close?.(); process.exit(ok?0:1);
