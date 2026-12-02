import {fileURLToPath as __f} from 'node:url';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import puppeteer from 'puppeteer-core';
import { PeerServer } from 'peer';

const DOCS = __f(new globalThis.URL('../docs', import.meta.url));
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2' };

const peerServer = PeerServer({ port: 9013, path: '/', host: '0.0.0.0' });
const web = http.createServer((req, res) => {
  let p = decodeURIComponent(req.url.split('?')[0]);
  if (p.endsWith('/')) p += 'index.html';
  const file = path.join(DOCS, p);
  if (!file.startsWith(DOCS) || !fs.existsSync(file)) { res.writeHead(404); res.end('nope'); return; }
  res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream' });
  fs.createReadStream(file).pipe(res);
}).listen(8093, '127.0.0.1');

const sleep=(ms)=>new Promise(r=>setTimeout(r,ms)); let ok=true; const expect=(c,m)=>{console.log((c?'PASS ':'FAIL ')+m); if(!c) ok=false;};
const args=['--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-features=WebRtcHideLocalIpsWithMdns'];
const mk=()=>puppeteer.launch({executablePath:process.env.CHROME_PATH||'/usr/bin/google-chrome',headless:true,args,defaultViewport:{width:1100,height:700}});
const ba=await mk(), bb=await mk(); const errs=[];
const A=await ba.newPage(), B=await bb.newPage(); for(const [P,l] of [[A,'A'],[B,'B']]) P.on('pageerror',e=>errs.push(l+': '+e.message));
const U='http://127.0.0.1:8093/artforger/?aa=0&scale=0.5&broker=127.0.0.1:9013';
await A.goto(U); await B.goto(U); await sleep(1500);
await A.click('#btn-host'); await A.waitForFunction(()=>!document.getElementById('room').hidden,{timeout:15000});
const code=await A.$$eval('#tiles .tile',t=>t.map(x=>x.textContent).join(''));
await B.type('#code',code); await B.click('#btn-join');
await A.waitForFunction(()=>document.querySelectorAll('#players .player').length>=2,{timeout:20000});
await A.evaluate(()=>window.__af.net.setSettings({guard:'player',forgers:1,guards:1})); await sleep(500);
await B.waitForFunction(()=>document.querySelectorAll('#players .player').length>=2,{timeout:20000});
await B.click('#btn-lobby'); await A.waitForFunction(()=>!document.getElementById('btn-lobby').disabled,{timeout:8000});
await A.click('#btn-lobby'); await sleep(2500);
await B.waitForFunction(()=>window.__af.round(),{timeout:10000}); await sleep(4000);
const idA=await A.evaluate(()=>window.__af.net.myId), idB=await B.evaluate(()=>window.__af.net.myId);
const rd=await A.evaluate(()=>window.__af.round());
const G = rd.guards.includes(idA) ? A : B, F = G===A ? B : A;
console.log('guard is', G===A?'host':'guest');
await F.evaluate(()=>window.__af.setMode('play')); await G.evaluate(()=>window.__af.setMode('play'));
const sl=await F.evaluate(()=>window.__af.slots()[2]);
await F.evaluate((s)=>window.__af.place(s.x+s.nx*2.5,s.z+s.nz*2.5,Math.atan2(s.nx,s.nz)),sl); await sleep(1500);
await F.evaluate(()=>window.__af.hold(true)); await sleep(5500); await F.evaluate(()=>window.__af.hold(false)); await sleep(500);
await F.keyboard.press('KeyH'); await sleep(200);
expect((await F.evaluate(()=>window.__af.carried()))[0].concealed,'forger hid the painting under the coat');
await F.evaluate(()=>window.__af.place(0,10,0)); await G.evaluate(()=>window.__af.place(0,12.2,0));
await sleep(9500);
const tgt=await G.evaluate(()=>window.__af.guardTarget());
expect(tgt && !tgt.evidence,'guard sees the forger but has nothing on them: '+JSON.stringify(tgt));
await G.keyboard.press('KeyF'); await sleep(1500);
expect(await G.evaluate(()=>window.__af.frozen()),'a wrong arrest freezes the guard');
expect(!(await F.evaluate(()=>window.__af.out())),'the forger is not arrested without evidence');
await sleep(10500);
await G.evaluate(()=>window.__af.pressKey('KeyR',true)); await sleep(4500); await G.evaluate(()=>window.__af.pressKey('KeyR',false)); await sleep(1500);
expect(await F.evaluate(()=>window.__af.out()),'searching finds the hidden painting and the forger is caught');
console.log('errors:',errs.join('\n')||'none'); await ba.close(); await bb.close(); web.close(); peerServer.close?.(); process.exit(ok?0:1);
