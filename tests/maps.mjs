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
await pg.goto('http://127.0.0.1:8087/artforger/?aa=0&scale=0.5&votems=6000&broker=127.0.0.1:9007',{waitUntil:'load'}); await sleep(1500);

await pg.click('#btn-host'); await sleep(2500);
await pg.evaluate(()=>window.__af.net.setSettings({guard:'ai',forgers:1,crowd:6})); await sleep(400);
await pg.click('#btn-lobby'); await sleep(800);
expect(!(await pg.$eval('#vote',e=>e.hidden)),'vote screen is up before round 1');
const names=await pg.$$eval('.vote-opt b',els=>els.map(e=>e.textContent));
expect(names.length===3,'three maps offered: '+names.join(' | '));
await pg.click('.vote-opt[data-id="manor"]'); expect((await pg.$$eval('.vote-opt.mine',e=>e.length))===1,'real click registers a vote'); await sleep(3500);
let r=await pg.evaluate(()=>window.__af.round());
expect(r&&r.map==='manor','vote picked the manor: '+(r&&r.map));
expect((await pg.evaluate(()=>window.__af.mapId()))==='manor','manor is built');
expect((await pg.$eval('#vote',e=>e.hidden)),'vote screen gone once round starts');
// climb the west stair
await pg.evaluate(()=>window.__af.setMode('play'));
await pg.evaluate(()=>{window.__af.placeMe(0,6,0,0); window.__af.net; });
await pg.keyboard.down('KeyW'); await sleep(200);
let maxy=0, fl=0;
for(let i=0;i<30;i++){ await sleep(500); const m=await pg.evaluate(()=>window.__af.me()); maxy=Math.max(maxy,m.y); fl=m.fl; if(fl===1&&m.y>4.7)break; }
await pg.keyboard.up('KeyW');
const m2=await pg.evaluate(()=>window.__af.me());
expect(maxy>3 && m2.fl===1,'walked up the stairs to floor 1: '+JSON.stringify(m2));
console.log('ai',JSON.stringify(await pg.evaluate(()=>window.__af.ai())).slice(0,200));
console.log('errors:',errs.join('\n')||'none'); await b.close(); web.close(); peerServer.close?.(); process.exit(ok?0:1);
