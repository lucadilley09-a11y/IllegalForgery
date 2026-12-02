import {fileURLToPath as __f} from 'node:url';
import puppeteer from 'puppeteer-core';import http from 'http';import fs from 'fs';import path from 'path';
const DOCS=__f(new globalThis.URL('../docs',import.meta.url));const MIME={'.html':'text/html','.js':'text/javascript'};
http.createServer((q,s)=>{let f=path.join(DOCS,q.url.split('?')[0]);if(f.endsWith('/'))f+='index.html';if(!fs.existsSync(f)){s.writeHead(404);s.end();return}s.writeHead(200,{'Content-Type':MIME[path.extname(f)]||'application/octet-stream'});fs.createReadStream(f).pipe(s)}).listen(8094);
const b=await puppeteer.launch({executablePath:process.env.CHROME_PATH||'/usr/bin/google-chrome',headless:true,args:['--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
const errs=[];const p=await b.newPage();await p.setViewport({width:900,height:600});p.on('pageerror',e=>errs.push(e.message));
await p.goto('http://127.0.0.1:8094/peak/',{waitUntil:'load'});const sl=ms=>new Promise(r=>setTimeout(r,ms));await sl(600);
const S=()=>p.evaluate(()=>({y:+__peak.me.p.y.toFixed(2),z:+__peak.me.p.z.toFixed(2),cur:+__peak.st.cur.toFixed(1),max:+__peak.st.max.toFixed(1)}));
await p.keyboard.down('KeyW');await sl(4500);await p.keyboard.up('KeyW');console.log('at wall',await S());
await p.keyboard.down('KeyE');await p.keyboard.down('KeyW');await sl(2500);console.log('climbing',await S());
await p.screenshot({path:'out/climb.png'});
await p.keyboard.up('KeyW');await sl(1500);console.log('hanging',await S());
await p.keyboard.up('KeyE');await sl(2500);console.log('fell',await S());
await p.evaluate(()=>{__peak.me.p.set(0,15,-12.4);__peak.st.cur=0});await p.keyboard.down('KeyE');await sl(2500);await p.keyboard.up('KeyE');console.log('exhausted fall',await S());
console.log('errors',errs.join('|')||'none');process.exit(0)
