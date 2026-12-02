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
await pg.evaluate(()=>window.__af.net.setSettings({guard:'ai',forgers:1,crowd:0,ai:'hard'})); await sleep(400);
console.log('difficulty buttons:', await pg.$$eval('.seg-btn',e=>e.map(x=>x.textContent+':'+x.getAttribute('aria-pressed')).join(' ')));
await pg.click('#btn-lobby'); await sleep(5500);
expect((await pg.evaluate(()=>window.__af.phase()))==='play','round in play');
let a=await pg.evaluate(()=>window.__af.ai());
expect(a.avatar,'AI guard avatar exists');
const a0=a;
await sleep(6000);
a=await pg.evaluate(()=>window.__af.ai());
expect(Math.hypot(a.x-a0.x,a.z-a0.z)>1,'AI patrols and moves: '+JSON.stringify([a0.x,a0.z,'->',a.x,a.z]));
// forger sketching/carrying in plain view gets caught
await pg.evaluate(()=>{window.__af.aiPlace(0,-1.9,Math.PI);window.__af.placeMe(0,-4,0);window.__af.giveCarry(0,false);});
let out=false; for(let i=0;i<40&&!out;i++){await sleep(250); out=await pg.evaluate(()=>window.__af.out());
  if(!out) await pg.evaluate(()=>{window.__af.placeMe(0,-4,0);});}
expect(out,'forger carrying a painting in view is caught by the AI');
await b.close();
// second run: hidden painting search
const b2=await puppeteer.launch({executablePath:process.env.CHROME_PATH||'/usr/bin/google-chrome',headless:true,args:['--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-features=WebRtcHideLocalIpsWithMdns']});
const p2=await b2.newPage(); p2.on('pageerror',e=>errs.push(e.message));
await p2.goto('http://127.0.0.1:8087/artforger/?aa=0&scale=0.5&broker=127.0.0.1:9007',{waitUntil:'load'}); await sleep(1500);
await p2.click('#btn-host'); await sleep(2500);
await p2.evaluate(()=>window.__af.net.setSettings({guard:'ai',forgers:1,crowd:0,ai:'hard'})); await sleep(400);
await p2.click('#btn-lobby'); await sleep(5500);
await p2.evaluate(()=>{window.__af.giveCarry(0,true);});
let caught=false;
for(let i=0;i<120&&!caught;i++){ await p2.evaluate(()=>{const a=window.__af.ai();window.__af.placeMe(a.x+Math.sin(0)*0, a.z-1.8, 0);window.__af.aiPlace(a.x,a.z,Math.PI);}); await sleep(250); caught=await p2.evaluate(()=>window.__af.out()); }
expect(caught,'AI patting down a forger with a hidden painting catches them');
console.log('errors:',errs.join('\n')||'none'); await b2.close(); web.close(); peerServer.close?.(); process.exit(ok?0:1);
