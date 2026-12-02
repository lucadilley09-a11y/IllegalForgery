import {fileURLToPath as __f} from 'node:url';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import puppeteer from 'puppeteer-core';
import { PeerServer } from 'peer';

const DOCS = __f(new globalThis.URL('../docs', import.meta.url));
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2' };

const peerServer = PeerServer({ port: 9010, path: '/', host: '0.0.0.0' });
const web = http.createServer((req, res) => {
  let p = decodeURIComponent(req.url.split('?')[0]);
  if (p.endsWith('/')) p += 'index.html';
  const file = path.join(DOCS, p);
  if (!file.startsWith(DOCS) || !fs.existsSync(file)) { res.writeHead(404); res.end('nope'); return; }
  res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream' });
  fs.createReadStream(file).pipe(res);
}).listen(8090, '127.0.0.1');

const sleep=(ms)=>new Promise(r=>setTimeout(r,ms)); let ok=true; const expect=(c,m)=>{console.log((c?'PASS ':'FAIL ')+m); if(!c) ok=false;};
const args=['--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-features=WebRtcHideLocalIpsWithMdns'];
const mk=()=>puppeteer.launch({executablePath:process.env.CHROME_PATH||'/usr/bin/google-chrome',headless:true,args,defaultViewport:{width:1100,height:700}});
const ba=await mk(), bb=await mk(); const errs=[];
const A=await ba.newPage(), B=await bb.newPage(); for(const [P,l] of [[A,'A'],[B,'B']]) P.on('pageerror',e=>errs.push(l+': '+e.message));
const U='http://127.0.0.1:8090/artforger/?aa=0&scale=0.5&broker=127.0.0.1:9010';
await A.goto(U); await B.goto(U); await sleep(1500);
await A.click('#btn-host'); await A.waitForFunction(()=>!document.getElementById('room').hidden,{timeout:15000});
const code=await A.$$eval('#tiles .tile',t=>t.map(x=>x.textContent).join(''));
await B.type('#code',code); await B.click('#btn-join');
await A.waitForFunction(()=>document.querySelectorAll('#players .player').length>=2,{timeout:20000});
await A.evaluate(()=>window.__af.net.setSettings({guard:'ai',forgers:2})); await sleep(500);
await B.waitForFunction(()=>document.querySelectorAll('#players .player').length>=2,{timeout:20000});
await B.click('#btn-lobby'); await A.waitForFunction(()=>!document.getElementById('btn-lobby').disabled,{timeout:8000});
await A.click('#btn-lobby'); await sleep(2500);
await B.waitForFunction(()=>window.__af.round(),{timeout:10000});
await sleep(4000);
const sl=await B.evaluate(()=>window.__af.slots()[2]);
await B.evaluate((s)=>{window.__af.setMode('play');window.__af.place(s.x+s.nx*2.5,s.z+s.nz*2.5,Math.atan2(s.nx,s.nz));},sl); await sleep(1500);
await B.evaluate(()=>window.__af.hold(true)); await sleep(5000); await B.evaluate(()=>window.__af.hold(false)); await sleep(1500);
expect((await B.evaluate(()=>window.__af.wallState(2)))==='missing','B took painting 2');
expect((await A.evaluate(()=>window.__af.wallState(2)))==='missing','host sees painting 2 gone');
const idB=await B.evaluate(()=>window.__af.net.myId);
expect(JSON.stringify(await A.evaluate((id)=>window.__af.remoteCarry(id),idB))==='[2]','host sees B carrying painting 2 on their back: '+JSON.stringify(await A.evaluate((id)=>window.__af.remoteCarry(id),idB)));
// B walks to their van and loads it
const vans=await B.evaluate(()=>window.__af.vans()); let f=-1;
for(let i=0;i<6;i++){ await B.evaluate((v)=>window.__af.place(v.x,v.z-1.5,Math.PI),vans[i]); await sleep(150); if(await B.evaluate(()=>window.__af.vanNear())){f=i;break;} }
expect(f>=0,'B finds own van: '+f);
await B.evaluate(()=>window.__af.hold(true)); await sleep(3000); await B.evaluate(()=>window.__af.hold(false)); await sleep(1200);
expect(JSON.stringify(await A.evaluate((id)=>[...window.__af.net.bank.get(id)||[]],idB))==='[2]','host recorded B banked painting 2');
// a guest joining late would see it too: check host wall list
expect(await A.evaluate(()=>window.__af.net.walls.has(2)),'host keeps the wall change for late joiners');
console.log('errors:',errs.join('\n')||'none'); await ba.close(); await bb.close(); web.close(); peerServer.close?.(); process.exit(ok?0:1);
