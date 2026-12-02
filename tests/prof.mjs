import {fileURLToPath as __f} from 'node:url';
import http from 'node:http';import fs from 'node:fs';import path from 'node:path';import puppeteer from 'puppeteer-core';import { PeerServer } from 'peer';
const DOCS=__f(new globalThis.URL('../docs',import.meta.url));const MIME={'.html':'text/html','.js':'text/javascript','.css':'text/css','.woff2':'font/woff2'};
const peerServer=PeerServer({port:9007,path:'/',host:'0.0.0.0'});
const web=http.createServer((req,res)=>{let p=decodeURIComponent(req.url.split('?')[0]);if(p.endsWith('/'))p+='index.html';const f=path.join(DOCS,p);if(!fs.existsSync(f)){res.writeHead(404);res.end();return}res.writeHead(200,{'Content-Type':MIME[path.extname(f)]||'application/octet-stream'});fs.createReadStream(f).pipe(res)}).listen(8087,'127.0.0.1');
const sleep=(ms)=>new Promise(r=>setTimeout(r,ms));
const b=await puppeteer.launch({executablePath:process.env.CHROME_PATH||'/usr/bin/google-chrome',headless:true,args:['--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-features=WebRtcHideLocalIpsWithMdns']});
const pg=await b.newPage();await pg.setViewport({width:1000,height:700});
await pg.goto('http://127.0.0.1:8087/artforger/?aa=0&scale=0.5&lobbies=0&news=0&broker=127.0.0.1:9007',{waitUntil:'load'});await sleep(2000);
console.log('menu stage',JSON.stringify(await pg.evaluate(()=>window.__af.calls())));
for(const m of ['museum','atrium','manor']){
  await pg.evaluate((m)=>{window.__af.loadMap(m);window.__af.setMode('play')},m);await sleep(1200);
  const spots=[[0,12,0,0],[0,0,0,0],[0,-8,3.14,0],[-10,-9,1.57,0],[10,3,-1.57,0]];
  const out=[];for(const [x,z,yaw,fl] of spots){await pg.evaluate((x,z,yaw,fl)=>window.__af.placeMe(x,z,yaw,fl),x,z,yaw,fl);await sleep(500);out.push(await pg.evaluate(()=>window.__af.calls()));}
  console.log(m,out.map(o=>`${o.calls}c/${(o.tris/1000).toFixed(0)}kt`).join(' '),'geos',out[0].geos,'tex',out[0].tex);
}
await b.close();web.close();peerServer.close?.();process.exit(0);
