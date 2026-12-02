import puppeteer from 'puppeteer-core';
const b=await puppeteer.launch({executablePath:process.env.CHROME_PATH||'/usr/bin/google-chrome',headless:true,args:['--no-sandbox']});
const pg=await b.newPage();await pg.setViewport({width:1400,height:800});
await pg.goto('http://127.0.0.1:5199/paintview.html');await new Promise(r=>setTimeout(r,2500));
await pg.screenshot({path:'out/paints.png'});process.exit(0);
