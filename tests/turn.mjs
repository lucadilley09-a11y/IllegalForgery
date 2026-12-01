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
const mk=()=>puppeteer.launch({executablePath:process.env.CHROME_PATH||'/usr/bin/google-chrome',headless:true,args,defaultViewport:{width:900,height:600}});
const ba=await mk(), bb=await mk(); const errs=[];
const A=await ba.newPage(), B=await bb.newPage(); for(const [P,l] of [[A,'A'],[B,'B']]) P.on('pageerror',e=>errs.push(l+': '+e.message));
const U='http://127.0.0.1:8093/artforger/?aa=0&scale=0.4&lobbies=0&news=0&broker=127.0.0.1:9013';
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
const G = rd.guards.includes(idA) ? A : B, F = G===A ? B : A, idF = G===A ? idB : idA;
await F.evaluate(()=>window.__af.setMode('play')); await G.evaluate(()=>window.__af.setMode('play'));
await sleep(1500);
// the forger strafes to the side (+x) while their camera keeps facing forward (yaw 0)
const walk=async(dirx,dirz,n=14)=>{for(let i=0;i<n;i++){const m=await F.evaluate(()=>window.__af.me()); await F.evaluate((x,z)=>window.__af.place(x,z,0),m.x+dirx*0.22,m.z+dirz*0.22); await sleep(90);} };
await F.evaluate(()=>window.__af.place(0,9,0)); await sleep(800);
await walk(1,0);
const yEast=await G.evaluate((id)=>window.__af.remoteYaw(id),idF);
console.log('body yaw walking east (camera yaw 0):',yEast);
expect(yEast!==null && Math.abs(Math.atan2(Math.sin(yEast+Math.PI/2),Math.cos(yEast+Math.PI/2)))<0.45,'guard sees the body turned toward the walking direction (east), not the camera yaw');
// now turn around: walk west and sample the turn
const samples=[];
for(let i=0;i<14;i++){const m=await F.evaluate(()=>window.__af.me()); await F.evaluate((x,z)=>window.__af.place(x,z,0),m.x-0.22,m.z); await sleep(90); samples.push(await G.evaluate((id)=>window.__af.remoteYaw(id),idF));}
console.log('turn samples',samples.map(v=>+v.toFixed(2)).join(' '));
const mid=samples.slice(0,5).some(v=>v>-Math.PI/2+0.25 && v<Math.PI/2-0.25 || (v>-1.2&&v<1.2));
const end=samples[samples.length-1];
expect(Math.abs(Math.atan2(Math.sin(end-Math.PI/2),Math.cos(end-Math.PI/2)))<0.5,'ends facing west');
const steps=samples.slice(1).map((v,i)=>Math.abs(Math.atan2(Math.sin(v-samples[i]),Math.cos(v-samples[i]))));
expect(Math.max(...steps)<1.4 && samples.filter(v=>v>-1.4&&v<1.4).length>=2,'the turn is gradual, not a snap (largest step '+Math.max(...steps).toFixed(2)+' rad)');
// stop: heading must hold, not swing back to the camera yaw
await sleep(1500);
const still=await G.evaluate((id)=>window.__af.remoteYaw(id),idF);
expect(Math.abs(Math.atan2(Math.sin(still-end),Math.cos(still-end)))<0.4,'standing still keeps the last heading');
console.log('errors:',errs.join('\n')||'none'); await ba.close(); await bb.close(); web.close(); peerServer.close?.(); process.exit(ok?0:1);
