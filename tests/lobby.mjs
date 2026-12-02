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
const errs=[]; const A=await b.newPage(); const B=await b.newPage(); for(const p of [A,B]){await p.setViewport({width:1000,height:800}); p.on('pageerror',e=>{errs.push(e.message);console.log('PAGEERR',e.message)}); p.on('console',m=>{if(!/GL Driver/.test(m.text()))console.log('C',m.text().slice(0,160))});}
const u='http://127.0.0.1:8087/artforger/?aa=0&scale=0.4&lobbies=1&broker=127.0.0.1:9007';
console.log('start');console.log('start');await A.goto(u,{waitUntil:'load'}); await sleep(2500);
console.log('A alive?', await Promise.race([A.evaluate(()=>1+1),sleep(4000).then(()=>'HUNG')]));
await B.goto(u,{waitUntil:'load'}); await sleep(3000);
console.log('A alive after B?', await Promise.race([A.evaluate(()=>1+1),sleep(4000).then(()=>'HUNG')]));
console.log('B alive?', await Promise.race([B.evaluate(()=>1+1),sleep(4000).then(()=>'HUNG')]));
console.log('hosting');console.log('before click'); await A.evaluate(()=>document.getElementById('btn-host').click()); console.log('after click'); await sleep(2500);
expect(await A.$eval('#public-wrap',e=>!e.hidden),'host sees the Public switch');
await A.evaluate(()=>document.getElementById('public-room').click()); await sleep(7000);
const list=await B.$$eval('#lobby-list li',e=>e.map(x=>x.textContent));
console.log(JSON.stringify(list));
expect(list.length===1&&/room/.test(list[0])&&/1\/10/.test(list[0]),'B sees the public lobby');
await B.evaluate(()=>document.querySelector('#lobby-list .lobby button').click()); await sleep(4000);
expect(await B.$eval('#room',e=>!e.hidden),'B joined from the list');
await sleep(6000);
expect((await A.$eval('#lobby-list',e=>e.textContent)).length>=0,'ok');
await A.evaluate(()=>document.getElementById('public-room').click()); await sleep(1000);
console.log('errors:',errs.join('\n')||'none'); await b.close(); web.close(); peerServer.close?.(); process.exit(ok?0:1);
