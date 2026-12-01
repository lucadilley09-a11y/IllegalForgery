import {fileURLToPath as __f} from 'node:url';
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path'; import puppeteer from 'puppeteer-core';
const DOCS=__f(new globalThis.URL('../docs',import.meta.url)); const MIME={'.html':'text/html','.js':'text/javascript','.css':'text/css','.woff2':'font/woff2'};
const web=http.createServer((q,r)=>{let p=decodeURIComponent(q.url.split('?')[0]); if(p.endsWith('/'))p+='index.html'; const f=path.join(DOCS,p); if(!fs.existsSync(f)){r.writeHead(404);r.end();return;} r.writeHead(200,{'Content-Type':MIME[path.extname(f)]||'application/octet-stream'}); fs.createReadStream(f).pipe(r);}).listen(8082,'127.0.0.1');
const b=await puppeteer.launch({executablePath:process.env.CHROME_PATH||'/usr/bin/google-chrome',headless:true,args:['--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist']});
const errs=[]; const pg=await b.newPage(); await pg.setViewport({width:1100,height:640}); pg.on('pageerror',e=>errs.push(e.message)); pg.on('console',m=>{if(m.type()==='error')errs.push(m.text())});
await pg.goto('http://127.0.0.1:8082/artforger/?aa=0&scale=0.7',{waitUntil:'load'}); await new Promise(r=>setTimeout(r,1500));
await pg.screenshot({path:'out/menu-top.png'}); await pg.evaluate(()=>{const c=document.querySelector('.checks-box'); c.scrollIntoView();}); await pg.screenshot({path:'out/menu-bottom.png'}); await pg.click('#btn-play'); await new Promise(r=>setTimeout(r,500));
const views=[['lobby',0,13,0],['hall-west',5,0,Math.PI/2],['gallery-central',0,-4.2,0],['gallery-west',-12,-5,0.5],['maint',-8,7,Math.PI/2*1.0+0.4],['office',8,10.5,-Math.PI/2+0.3],['studio',8,4.2,-Math.PI/2-0.5]];
for (const [n,x,z,yaw] of views){ await pg.evaluate((x,z,yaw)=>window.__af.place(x,z,yaw),x,z,yaw); await new Promise(r=>setTimeout(r,900)); await pg.screenshot({path:`out/room-${n}.png`}); }
console.log(JSON.stringify(await pg.evaluate(()=>window.__af.drawInfo())));
console.log('errors:', errs.length?errs.join('\n'):'none'); await b.close(); web.close(); process.exit(0);
