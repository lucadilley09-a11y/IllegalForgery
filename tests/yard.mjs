import {fileURLToPath as __f} from 'node:url';
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path'; import puppeteer from 'puppeteer-core';
const DOCS=__f(new globalThis.URL('../docs',import.meta.url)); const MIME={'.html':'text/html','.js':'text/javascript','.css':'text/css','.woff2':'font/woff2'};
const web=http.createServer((q,r)=>{let p=decodeURIComponent(q.url.split('?')[0]); if(p.endsWith('/'))p+='index.html'; const f=path.join(DOCS,p); if(!fs.existsSync(f)){r.writeHead(404);r.end();return;} r.writeHead(200,{'Content-Type':MIME[path.extname(f)]||'application/octet-stream'}); fs.createReadStream(f).pipe(r);}).listen(8088,'127.0.0.1');
const b=await puppeteer.launch({executablePath:process.env.CHROME_PATH||'/usr/bin/google-chrome',headless:true,args:['--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
const errs=[]; const pg=await b.newPage(); await pg.setViewport({width:1100,height:760}); pg.on('pageerror',e=>errs.push(e.message));
const sleep=(ms)=>new Promise(r=>setTimeout(r,ms)); let ok=true; const expect=(c,m)=>{console.log((c?'PASS ':'FAIL ')+m); if(!c) ok=false;};
await pg.goto('http://127.0.0.1:8088/artforger/?aa=0&scale=0.5',{waitUntil:'load'}); await sleep(1200);
await pg.click('#btn-play'); await sleep(300);
// Q before studying anything
const at=async(i)=>{const s=await pg.evaluate((i)=>window.__af.slots()[i],i); await pg.evaluate((s)=>window.__af.place(s.x+s.nx*2.5, s.z+s.nz*2.5, Math.atan2(s.nx, s.nz)), s);};
await at(3); await sleep(1500);
await pg.keyboard.down('KeyE'); await sleep(5000); await pg.keyboard.up('KeyE'); await sleep(300);
expect((await pg.evaluate(()=>window.__af.carried())).length===1,'took a painting');
// walk out the front door
await pg.evaluate(()=>window.__af.place(0,12,0)); await sleep(200);
await pg.keyboard.down('KeyS'); await sleep(2600); await pg.keyboard.up('KeyS');
let w=await pg.evaluate(()=>window.__af.where()); console.log('after walking south', JSON.stringify(w));
expect(w.z>16,'can walk out of the front door: z='+w.z.toFixed(1));
// walls still hold elsewhere
await pg.evaluate(()=>window.__af.place(8,13,0)); await pg.keyboard.down('KeyS'); await sleep(1500); await pg.keyboard.up('KeyS');
w=await pg.evaluate(()=>window.__af.where()); expect(w.z<15,'cannot walk through the wall beside the door: z='+w.z.toFixed(1));
// find my van
const vans=await pg.evaluate(()=>window.__af.vans()); let found=-1;
for(let i=0;i<vans.length;i++){ await pg.evaluate((v)=>window.__af.place(v.x,v.z-1.5,Math.PI),vans[i]); await sleep(150); if(await pg.evaluate(()=>window.__af.vanNear())){found=i;break;} }
expect(found>=0,'one van belongs to me: '+found);
await pg.screenshot({path:'out/yard.png'});
await pg.keyboard.down('KeyE'); await sleep(3000); await pg.keyboard.up('KeyE'); await sleep(300);
expect((await pg.evaluate(()=>window.__af.banked())).length===1 && (await pg.evaluate(()=>window.__af.carried())).length===0,'hold E at the van banks the painting');
await pg.evaluate(()=>window.__af.place(-2,18,Math.PI)); await sleep(500); await pg.screenshot({path:'out/yard2.png'});
await pg.evaluate(()=>window.__af.place(0,40,0)); await pg.keyboard.down('KeyS'); await sleep(2500); await pg.keyboard.up('KeyS');
w=await pg.evaluate(()=>window.__af.where()); expect(w.z<36.5,'fence stops you: z='+w.z.toFixed(1));
console.log('errors:',errs.join('\n')||'none'); await b.close(); web.close(); process.exit(ok?0:1);
