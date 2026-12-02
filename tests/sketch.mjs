import {fileURLToPath as __f} from 'node:url';
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path'; import puppeteer from 'puppeteer-core';
const DOCS=__f(new globalThis.URL('../docs',import.meta.url)); const MIME={'.html':'text/html','.js':'text/javascript','.css':'text/css','.woff2':'font/woff2'};
const web=http.createServer((q,r)=>{let p=decodeURIComponent(q.url.split('?')[0]); if(p.endsWith('/'))p+='index.html'; const f=path.join(DOCS,p); if(!fs.existsSync(f)){r.writeHead(404);r.end();return;} r.writeHead(200,{'Content-Type':MIME[path.extname(f)]||'application/octet-stream'}); fs.createReadStream(f).pipe(r);}).listen(8085,'127.0.0.1');
const b=await puppeteer.launch({executablePath:process.env.CHROME_PATH||'/usr/bin/google-chrome',headless:true,args:['--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
const errs=[]; const pg=await b.newPage(); await pg.setViewport({width:1100,height:760}); pg.on('pageerror',e=>errs.push(e.message));
const sleep=(ms)=>new Promise(r=>setTimeout(r,ms)); let ok=true; const expect=(c,m)=>{console.log((c?'PASS ':'FAIL ')+m); if(!c) ok=false;};
await pg.goto('http://127.0.0.1:8085/artforger/?aa=0&scale=0.5',{waitUntil:'load'}); await sleep(1200);
await pg.click('#btn-play'); await sleep(300);
// Q before studying anything
await pg.keyboard.press('KeyQ'); await sleep(200);
expect(!(await pg.evaluate(()=>window.__af.padInfo().open)), 'Q with nothing studied does not open the pad');
const s0 = await pg.evaluate(()=>window.__af.slots()[3]);
await pg.evaluate((s)=>window.__af.place(s.x+s.nx*3, s.z+s.nz*3, Math.atan2(s.nx, s.nz)), s0);
await sleep(2500);
expect((await pg.evaluate(()=>window.__af.studied()))===3, 'standing in front of painting 3 for a moment counts as studying it');
console.log('chip:', await pg.$eval('#studychip',e=>e.textContent));
// walk away: still remembered
await pg.evaluate(()=>window.__af.place(0,12,0)); await sleep(800);
await pg.keyboard.press('KeyQ'); await sleep(300);
expect(await pg.evaluate(()=>window.__af.padInfo().open), 'Q opens the pad from anywhere once a painting was studied');
// draw with the mouse
const box = await pg.$eval('.pad-canvas', e=>{const r=e.getBoundingClientRect(); return {x:r.x,y:r.y,w:r.width,h:r.height};});
await pg.mouse.move(box.x+40, box.y+40); await pg.mouse.down(); await pg.mouse.move(box.x+200, box.y+120,{steps:8}); await pg.mouse.up();
const inked = await pg.evaluate(()=>{const c=document.querySelector('.pad-canvas'); const d=c.getContext('2d').getImageData(0,0,c.width,c.height).data; let n=0; for(let i=0;i<d.length;i+=4){ if(d[i]<80&&d[i+1]<80) n++; } return n;});
expect(inked>200, 'mouse drawing leaves ink: '+inked);
// fill tool
await pg.click('.pad-tools .seg-btn:nth-child(2)'); await pg.click('.pad-swatches .swatch:nth-child(3)');
await pg.mouse.click(box.x+box.w-30, box.y+box.h-30);
const filled = await pg.evaluate(()=>{const c=document.querySelector('.pad-canvas'); const d=c.getContext('2d').getImageData(c.width-30,c.height-30,1,1).data; return [d[0],d[1],d[2]];});
expect(filled[0]>180 && filled[1]<120, 'fill tool paints the area: '+filled);
await pg.screenshot({path:'out/pad.png'});
// undo
await pg.click('.pad-row .btn:nth-child(1)');
// Escape keeps draft
await pg.keyboard.press('Escape'); await sleep(200);
expect(!(await pg.evaluate(()=>window.__af.padInfo().open)) && (await pg.evaluate(()=>window.__af.mode()))==='play', 'Esc closes the pad and stays in play');
await pg.keyboard.press('KeyQ'); await sleep(200);
const still = await pg.evaluate(()=>{const c=document.querySelector('.pad-canvas'); const d=c.getContext('2d').getImageData(40,40,1,1).data; return d[0]<80;});
expect(still, 'draft is kept when the pad is closed and reopened');
// blank-ish copy scores low, perfect copy scores high
await pg.click('.pad-row .btn:nth-child(2)');
await pg.click('.pad-side .btn.primary'); await sleep(300);
let c = await pg.evaluate(()=>window.__af.copies().map(x=>x.sim));
expect(c.length===1 && c[0]<35, 'blank page scores low: '+c);
await pg.keyboard.press('KeyQ'); await sleep(200);
await pg.evaluate(()=>window.__af.paintPadWithOriginal());
await pg.click('.pad-side .btn.primary'); await sleep(300);
c = await pg.evaluate(()=>window.__af.copies().map(x=>x.sim));
expect(c.length===1 && c[0]>=95, 'a faithful copy scores high and replaces the old one: '+c);
console.log('errors:',errs.join('\n')||'none'); await b.close(); web.close(); process.exit(ok?0:1);
