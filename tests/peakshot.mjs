import {fileURLToPath as __f} from 'node:url';
import puppeteer from 'puppeteer-core';import http from 'http';import fs from 'fs';import path from 'path';
const DOCS=__f(new globalThis.URL('../docs',import.meta.url));const MIME={'.html':'text/html','.js':'text/javascript','.css':'text/css'};
http.createServer((q,s)=>{let f=path.join(DOCS,q.url.split('?')[0]);if(f.endsWith('/'))f+='index.html';if(!fs.existsSync(f)){s.writeHead(404);s.end();return}s.writeHead(200,{'Content-Type':MIME[path.extname(f)]||'application/octet-stream'});fs.createReadStream(f).pipe(s)}).listen(8095);
const b=await puppeteer.launch({executablePath:process.env.CHROME_PATH||'/usr/bin/google-chrome',headless:true,args:['--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
const errs=[];const p=await b.newPage();await p.setViewport({width:1100,height:650});p.on('pageerror',e=>errs.push(e.message));p.on('console',m=>{if(m.type()==='error')errs.push(m.text())});
const sl=ms=>new Promise(r=>setTimeout(r,ms));
await p.goto('http://127.0.0.1:8095/peak/',{waitUntil:'load'});await sl(600);
await p.evaluate(()=>{document.getElementById('intro').hidden=true;__peak.me.p.set(0,0,-8);__peak.me.yaw=0;});
await p.keyboard.press('Digit4');await sl(400);await p.screenshot({path:'out/p-idle.png'});
await p.keyboard.down('KeyW');await sl(500);await p.screenshot({path:'out/p-walk.png'});
await sl(1800);await p.keyboard.down('KeyE');await sl(1200);await p.screenshot({path:'out/p-climb.png'});
await p.keyboard.up('KeyW');await p.keyboard.up('KeyE');await p.evaluate(()=>{__peak.st.max=70;__peak.st.cur=45});await sl(500);await p.screenshot({path:'out/p-fall.png'});
console.log('errors',errs.join('|')||'none');process.exit(0)
