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



const sleep=(ms)=>new Promise(r=>setTimeout(r,ms));
const b=await puppeteer.launch({executablePath:process.env.CHROME_PATH||'/usr/bin/google-chrome',headless:true,args:['--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-features=WebRtcHideLocalIpsWithMdns']});
const errs=[]; const pg=await b.newPage(); pg.on('pageerror',e=>errs.push(e.message));
await pg.goto('http://127.0.0.1:8087/artforger/?aa=0&scale=0.5&broker=127.0.0.1:9007',{waitUntil:'load'}); await sleep(1500);
await pg.click('#btn-host'); await sleep(2500);
await pg.evaluate(()=>window.__af.net.setSettings({guard:'ai',forgers:1,crowd:20,ai:'normal',minutes:10})); await sleep(400);
await pg.click('#btn-lobby'); await sleep(4500);
await pg.evaluate(()=>window.__af.placeMe(0,12,0));
const seen=new Set(); let still=0, last=null, maxStill=0; const pts=[];
for(let i=0;i<100;i++){ await sleep(1000); const a=await pg.evaluate(()=>window.__af.ai());
  pts.push([Math.round(a.x),Math.round(a.z)]); seen.add(Math.round(a.x/4)+','+Math.round(a.z/4));
  if(last&&Math.hypot(a.x-last.x,a.z-last.z)<0.05) {still++; maxStill=Math.max(maxStill,still);} else still=0; last=a; }
console.log('cells visited',seen.size,'longest stand-still s',maxStill);
console.log(pts.filter((_,i)=>i%5==0).map(p=>p.join(',')).join(' | '));
console.log(JSON.stringify(await pg.evaluate(()=>window.__af.ai())));
console.log('errors:',errs.join('\n')||'none'); await b.close(); web.close(); peerServer.close?.(); process.exit(0);
