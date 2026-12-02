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
const errs=[]; const b2=await puppeteer.launch({executablePath:process.env.CHROME_PATH||'/usr/bin/google-chrome',headless:true,args:['--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-features=WebRtcHideLocalIpsWithMdns']}); const A=await b.newPage(); const B=await b2.newPage(); for(const p of [A,B]) p.on('pageerror',e=>errs.push(e.message));
const U='http://127.0.0.1:8087/example/index.html?broker=127.0.0.1:9007';
console.log('goto');await A.goto(U,{waitUntil:'load',timeout:20000}); console.log('A');await B.goto(U); await sleep(800);
await A.click('#host'); await sleep(2500);
const t=await A.$eval('#msg',e=>e.textContent); console.log('msg:',t); const code=(t.match(/code: (\w{4})/)||[])[1];
expect(!!code,'example host got a room code: '+code);
await B.type("#code",code); await B.click('#join'); await sleep(2500);
await A.click('#start'); await sleep(1200);
const ma=await A.$eval('#msg',e=>e.textContent), mb=await B.$eval('#msg',e=>e.textContent);
console.log(ma,'|',mb);
expect(/Round 1\/2|tagged/.test(ma)&&/Round 1\/2|tagged/.test(mb),'both players are in round 1 of 2');
expect((/CHASER/.test(ma))!==(/CHASER/.test(mb)),'exactly one of them is the chaser');
console.log('errors:',errs.join('\n')||'none'); await b.close(); web.close(); peerServer.close?.(); process.exit(ok?0:1);
