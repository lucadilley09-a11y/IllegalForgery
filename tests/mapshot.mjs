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
const errs=[]; const pg=await b.newPage(); await pg.setViewport({width:1200,height:800,deviceScaleFactor:1}); pg.on('console',m=>{ if(['error','warning'].includes(m.type())) console.log('CONSOLE',m.type(),m.text().slice(0,300)); }); pg.on('pageerror',e=>errs.push(e.message));
await pg.goto('http://127.0.0.1:8087/artforger/?aa=0&broker=127.0.0.1:9007',{waitUntil:'load'}); await sleep(1500);

const MAP=process.argv[2]||'atrium';
await pg.evaluate((m)=>window.__af.loadMap(m),MAP); await pg.evaluate(()=>{try{window.__af.setMode('play')}catch(e){}}); await sleep(800);
console.log('info',JSON.stringify(await pg.evaluate(()=>window.__af.mapInfo())), await pg.evaluate(()=>window.__af.mapId()));
console.log('edges bad',JSON.stringify(await pg.evaluate(()=>window.__af.aiEdgeCheck())));
const shots=JSON.parse(process.argv[3]||'[]');
let i=0; for(const [x,z,yaw,fl,pitch] of shots){ await pg.evaluate((x,z,yaw,fl,pitch)=>{window.__af.placeMe(x,z,yaw,fl); window.__af.setPitch&&window.__af.setPitch(pitch||0);},x,z,yaw,fl||0,pitch||0); await sleep(1300); await pg.screenshot({path:`out/${MAP}${i}.png`}); console.log('shot',i,JSON.stringify(await pg.evaluate(()=>window.__af.me()))); i++; }
console.log('errors',errs.join('|')||'none');
await b.close(); web.close(); peerServer.close?.(); process.exit(0);
