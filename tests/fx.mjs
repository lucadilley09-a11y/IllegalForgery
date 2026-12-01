import {fileURLToPath as __f} from 'node:url';
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path'; import puppeteer from 'puppeteer-core';
const DOCS=__f(new globalThis.URL('../docs',import.meta.url)); const MIME={'.html':'text/html','.js':'text/javascript','.css':'text/css','.woff2':'font/woff2'};
const web=http.createServer((q,r)=>{let p=decodeURIComponent(q.url.split('?')[0]); if(p.endsWith('/'))p+='index.html'; const f=path.join(DOCS,p); if(!fs.existsSync(f)){r.writeHead(404);r.end();return;} r.writeHead(200,{'Content-Type':MIME[path.extname(f)]||'application/octet-stream'}); fs.createReadStream(f).pipe(r);}).listen(8091,'127.0.0.1');
const b=await puppeteer.launch({executablePath:process.env.CHROME_PATH||'/usr/bin/google-chrome',headless:true,args:['--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
const errs=[]; const pg=await b.newPage(); await pg.setViewport({width:1100,height:760}); pg.on('pageerror',e=>errs.push(e.message));
const sleep=(ms)=>new Promise(r=>setTimeout(r,ms)); let ok=true; const expect=(c,m)=>{console.log((c?'PASS ':'FAIL ')+m); if(!c) ok=false;};
await pg.goto('http://127.0.0.1:8091/artforger/?aa=0&scale=0.5',{waitUntil:'load'}); await sleep(1200);
await pg.click('#btn-play'); await sleep(300);
// Q before studying anything
const at=async(i)=>{const s=await pg.evaluate((i)=>window.__af.slots()[i],i); await pg.evaluate((s)=>window.__af.place(s.x+s.nx*2.5, s.z+s.nz*2.5, Math.atan2(s.nx, s.nz)), s);};
await at(3); await sleep(1500);
await pg.keyboard.down('KeyE'); let seen=false; for(let i=0;i<40&&!seen;i++){ await sleep(200); seen=await pg.$eval('#banner',e=>!e.hidden && /Nabbed/.test(e.textContent)); } await pg.keyboard.up('KeyE');
expect(seen,'a banner slams in when you take a painting');
await pg.screenshot({path:'out/fx1.png'});
const vans=await pg.evaluate(()=>window.__af.vans()); await pg.evaluate(()=>window.__af.place(0,12,0));
for(let i=0;i<vans.length;i++){ await pg.evaluate((v)=>window.__af.place(v.x,v.z-1.5,Math.PI),vans[i]); await sleep(150); if(await pg.evaluate(()=>window.__af.vanNear())) break; }
await pg.keyboard.down('KeyE'); let conf=false; for(let i=0;i<40&&!conf;i++){ await sleep(150); conf=await pg.$eval('#confetti',e=>e.children.length>5); } await pg.screenshot({path:'out/fx2.png'}); await pg.keyboard.up('KeyE');
expect(conf,'confetti bursts when you bank a painting');
console.log('errors:',errs.join('\n')||'none'); await b.close(); web.close(); process.exit(ok?0:1);
