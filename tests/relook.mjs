import {fileURLToPath as __f} from 'node:url';
import http from 'node:http';import fs from 'node:fs';import path from 'node:path';import puppeteer from 'puppeteer-core';
const DOCS=__f(new globalThis.URL('../docs',import.meta.url));const MIME={'.html':'text/html','.js':'text/javascript','.css':'text/css','.woff2':'font/woff2'};
const web=http.createServer((req,res)=>{let p=decodeURIComponent(req.url.split('?')[0]);if(p.endsWith('/'))p+='index.html';const f=path.join(DOCS,p);if(!fs.existsSync(f)){res.writeHead(404);res.end();return}res.writeHead(200,{'Content-Type':MIME[path.extname(f)]||'application/octet-stream'});fs.createReadStream(f).pipe(res)}).listen(8094,'127.0.0.1');
const sleep=(ms)=>new Promise(r=>setTimeout(r,ms));
const b=await puppeteer.launch({executablePath:process.env.CHROME_PATH||'/usr/bin/google-chrome',headless:true,args:['--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
const pg=await b.newPage();await pg.setViewport({width:1100,height:700});const errs=[];pg.on('pageerror',e=>errs.push(e.message));
await pg.goto('http://127.0.0.1:8094/artforger/?aa=0&scale=0.4&lobbies=0&news=0',{waitUntil:'load'});await sleep(5000);
const before=await pg.evaluate(()=>window.__af.stagePos());console.log('before',JSON.stringify(before));
let maxJump=0;const track=[];
const sigs=new Set();
for(let k=0;k<4;k++){await pg.evaluate(()=>document.querySelector('button[data-look="h"][data-d="1"]').click());
 for(let i=0;i<8;i++){await sleep(110);const p=await pg.evaluate(()=>window.__af.stagePos());track.push(JSON.stringify(p&&p[0]));}}
console.log([...new Set(track)].join('\n'));
console.log('errors:',errs.join('|')||'none');await b.close();web.close();process.exit(0);
