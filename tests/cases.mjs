import {fileURLToPath as __f} from 'node:url';
import http from 'node:http';import fs from 'node:fs';import path from 'node:path';import puppeteer from 'puppeteer-core';import { PeerServer } from 'peer';
const DOCS=__f(new globalThis.URL('../docs',import.meta.url));const MIME={'.html':'text/html','.js':'text/javascript','.css':'text/css','.woff2':'font/woff2'};
const peerServer=PeerServer({port:9007,path:'/',host:'0.0.0.0'});
const web=http.createServer((req,res)=>{let p=decodeURIComponent(req.url.split('?')[0]);if(p.endsWith('/'))p+='index.html';const f=path.join(DOCS,p);if(!fs.existsSync(f)){res.writeHead(404);res.end();return}res.writeHead(200,{'Content-Type':MIME[path.extname(f)]||'application/octet-stream'});fs.createReadStream(f).pipe(res)}).listen(8087,'127.0.0.1');
const sleep=(ms)=>new Promise(r=>setTimeout(r,ms));
const b=await puppeteer.launch({executablePath:process.env.CHROME_PATH||'/usr/bin/google-chrome',headless:true,args:['--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-features=WebRtcHideLocalIpsWithMdns']});
const pg=await b.newPage();await pg.setViewport({width:1000,height:700});
await pg.goto('http://127.0.0.1:8087/artforger/?aa=1&scale=1&lobbies=0&news=0&broker=127.0.0.1:9007',{waitUntil:'load'});await sleep(1500);
const MAP=process.argv[2]||'manor';
await pg.evaluate((m)=>{window.__af.loadMap(m);window.__af.setMode('play')},MAP);await sleep(800);
const cs=await pg.evaluate(()=>window.__cases);console.log(MAP,JSON.stringify(cs));
let i=0;for(const [x,z,dx,dz,fl,kind] of [...cs.filter(c=>c[5]===1).slice(0,2),...cs.filter(c=>c[5]===0).slice(0,1)]){const yaw=Math.atan2(dx,dz);const px=x-dx*2.6,pz=z-dz*2.6; // stand in front looking at the case: forward=(-sin yaw,-cos yaw)
 await pg.evaluate((x,z,yaw,fl)=>{window.__af.placeMe(x,z,yaw,fl);window.__af.setPitch&&window.__af.setPitch(0)},px,pz,Math.atan2(-dx,-dz),fl);await sleep(1200);await pg.screenshot({path:`out/case${MAP}${i}.png`});i++}
await b.close();web.close();peerServer.close?.();process.exit(0);
