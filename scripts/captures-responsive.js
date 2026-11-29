const { chromium } = require('playwright');
const http = require('http');
const BASE = 'http://localhost:3000';
const OUT = '/home/user/ntl-caisse/captures/responsive';
const fs = require('fs');
if (!fs.existsSync(OUT)) fs.mkdirSync(OUT, { recursive: true });
function apiLogin(acc){return new Promise((resolve,reject)=>{const body=JSON.stringify(acc);const req=http.request(BASE+'/api/auth/login',{method:'POST',headers:{'Content-Type':'application/json','Content-Length':Buffer.byteLength(body)}},res=>{let d='';res.on('data',c=>d+=c);res.on('end',()=>{try{resolve(JSON.parse(d));}catch(e){reject(e);}});});req.on('error',reject);req.write(body);req.end();});}
(async () => {
  const browser = await chromium.launch();
  const admin = (await apiLogin({username:'admin',password:'Admin@ntl!2026'})).accessToken;
  const cap = async (w,h,out,token,path) => {
    const ctx = await browser.newContext({viewport:{width:w,height:h},isMobile:w<768,hasTouch:w<768,userAgent:w<768?'Mozilla/5.0 (iPhone; CPU iPhone OS 16_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Safari/604.1':undefined});
    const page = await ctx.newPage();
    if(token){await page.goto(BASE+'/login',{waitUntil:'domcontentloaded'});await page.evaluate(t=>localStorage.setItem('ntl_access',t),token);}
    await page.goto(BASE+path,{waitUntil:'networkidle'});await page.waitForTimeout(1800);
    await page.screenshot({path:OUT+'/'+out+'.png',type:'png'});console.log(out,'OK');
    await ctx.close();
  };
  await cap(390,844,'mobile-dashboard',admin,'/');
  await cap(390,844,'mobile-payments',admin,'/payments');
  await cap(390,844,'mobile-login',null,'/login');
  await cap(768,1024,'tablette-dashboard',admin,'/');
  await cap(1440,900,'pc-dashboard',admin,'/');
  await browser.close();
  console.log('=== CAPTURES RESPONSIVE TERMINÉES ===');
})().catch(e=>{console.error('ERR',e.message);process.exit(1);});
