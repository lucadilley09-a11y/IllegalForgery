import {fileURLToPath as __f} from 'node:url';
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path'; import puppeteer from 'puppeteer-core';
const DOCS=__f(new globalThis.URL('../docs',import.meta.url)); const MIME={'.html':'text/html','.js':'text/javascript','.css':'text/css','.woff2':'font/woff2'};
const web=http.createServer((q,r)=>{let p=decodeURIComponent(q.url.split('?')[0]); if(p.endsWith('/'))p+='index.html'; const f=path.join(DOCS,p); if(!fs.existsSync(f)){r.writeHead(404);r.end();return;} r.writeHead(200,{'Content-Type':MIME[path.extname(f)]||'application/octet-stream'}); fs.createReadStream(f).pipe(r);}).listen(8092,'127.0.0.1');
const b=await puppeteer.launch({executablePath:process.env.CHROME_PATH||'/usr/bin/google-chrome',headless:true,args:['--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
const errs=[]; const pg=await b.newPage(); await pg.setViewport({width:1100,height:760}); pg.on('pageerror',e=>errs.push(e.message));
const sleep=(ms)=>new Promise(r=>setTimeout(r,ms)); let ok=true; const expect=(c,m)=>{console.log((c?'PASS ':'FAIL ')+m); if(!c) ok=false;};
await pg.goto('http://127.0.0.1:8092/artforger/?aa=0&scale=0.5',{waitUntil:'load'}); await sleep(1200);
await pg.click('#btn-play'); await sleep(300);
// Q before studying anything
for(let i=0;i<4;i++) await pg.evaluate((i)=>window.__af.addFake(i),i);
for (const [n,x,z,yaw] of [['a',0,12,0],['b',0,-4,0]]) {
  await pg.evaluate((x,z,yaw)=>window.__af.place(x,z,yaw),x,z,yaw); await sleep(1800);
  console.log(n, JSON.stringify(await pg.evaluate(()=>window.__af.drawInfo())));
  await pg.screenshot({path:`out/ol-${n}.png`});
}
console.log('errors:',errs.join('\n')||'none'); await b.close(); web.close(); process.exit(0);
