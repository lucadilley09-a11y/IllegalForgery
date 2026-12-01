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
await pg.evaluate(()=>window.__af.net.setSettings({guard:'ai',forgers:1,crowd:8})); await sleep(400);
await pg.click('#btn-lobby'); await sleep(4500);


for (const [x,z,yaw,n] of [[0,12,0,'spawn'],[0,-1,Math.PI,'hall north'],[0,-1,0,'hall south'],[-10,-3,1.57,'west'],[0,-10,0,'central back'],[0,22,Math.PI,'yard']]) {
 await pg.evaluate((x,z,yaw)=>window.__af.placeMe(x,z,yaw),x,z,yaw); await sleep(900);
 console.log(n, JSON.stringify(await pg.evaluate(()=>window.__af.calls()))); }
console.log(JSON.stringify(await pg.evaluate(()=>window.__af.sceneInfo())));
await b.close(); web.close(); peerServer.close?.(); process.exit(0);
