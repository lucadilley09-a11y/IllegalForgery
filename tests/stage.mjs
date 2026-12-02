import {fileURLToPath as __f} from 'node:url';
import http from 'node:http';import fs from 'node:fs';import path from 'node:path';import puppeteer from 'puppeteer-core';import { PeerServer } from 'peer';
const DOCS=__f(new globalThis.URL('../docs',import.meta.url));const MIME={'.html':'text/html','.js':'text/javascript','.css':'text/css','.woff2':'font/woff2'};
const peerServer=PeerServer({port:9007,path:'/',host:'0.0.0.0'});
const web=http.createServer((req,res)=>{let p=decodeURIComponent(req.url.split('?')[0]);if(p.endsWith('/'))p+='index.html';const f=path.join(DOCS,p);if(!fs.existsSync(f)){res.writeHead(404);res.end();return}res.writeHead(200,{'Content-Type':MIME[path.extname(f)]||'application/octet-stream'});fs.createReadStream(f).pipe(res)}).listen(8087,'127.0.0.1');
const sleep=(ms)=>new Promise(r=>setTimeout(r,ms));
const N=+process.argv[2]||1;
const b=await puppeteer.launch({executablePath:process.env.CHROME_PATH||'/usr/bin/google-chrome',headless:true,args:['--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-features=WebRtcHideLocalIpsWithMdns']});
const errs=[];const u='http://127.0.0.1:8087/artforger/?aa=0&scale=0.6&lobbies=0&news=0&broker=127.0.0.1:9007';
const mk=async(w=1200,h=800)=>{const p=await b.newPage();await p.setViewport({width:w,height:h});p.on('pageerror',e=>errs.push(e.message));p.on('console',m=>{if(m.type()==='error')console.log('C',m.text().slice(0,200))});await p.goto(u,{waitUntil:'load'});await sleep(1800);return p};
const A=await mk();
if(N>1){await A.evaluate(()=>document.getElementById('btn-host').click());await sleep(2500);
const code=await A.evaluate(()=>window.__af.net.code);
const others=[];for(let i=1;i<N;i++){const p=await mk(500,400);await p.evaluate((c)=>{document.getElementById('code').value=c;document.getElementById('btn-join').click()},code);others.push(p);await sleep(1800);}
await sleep(3000);}
await sleep(2500);
await A.screenshot({path:'out/stage'+N+'.png'});
console.log('errors:',errs.join('\n')||'none');await b.close();web.close();peerServer.close?.();process.exit(0);
