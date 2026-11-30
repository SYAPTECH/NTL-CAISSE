const { chromium } = require('playwright');
const http = require('http');

const BASE = 'http://localhost:3000';
const OUT = '/home/user/ntl-caisse/captures';
const fs = require('fs');
if (!fs.existsSync(OUT)) fs.mkdirSync(OUT, { recursive: true });

function apiLogin(user, pass) {
  return new Promise((resolve, reject) => {
    const body = JSON.stringify({ username: user, password: pass });
    const req = http.request(BASE + '/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(body) },
    }, res => {
      let d = '';
      res.on('data', c => d += c);
      res.on('end', () => { try { resolve(JSON.parse(d)); } catch(e) { reject(e); } });
    });
    req.on('error', reject);
    req.write(body);
    req.end();
  });
}

async function captureAuth(page, token, outName, waitMs) {
  // Injecter le token JWT dans localStorage puis charger la page
  await page.goto(BASE + '/login', { waitUntil: 'domcontentloaded', timeout: 30000 });
  await page.evaluate((t) => {
    localStorage.setItem('ntl_access', t);
  }, token);
  await page.goto(BASE + '/', { waitUntil: 'networkidle', timeout: 30000 });
  await page.waitForTimeout(waitMs || 4000);
  await page.screenshot({ path: OUT + '/' + outName, type: 'png' });
  console.log(outName, 'OK');
}

async function navClic(page, label, outName) {
  let clicked = false;
  try { await page.locator(`text=${label}`).first().click({ timeout: 5000 }); clicked = true; }
  catch(e) {}
  await page.waitForTimeout(3500);
  try { await page.screenshot({ path: OUT + '/' + outName, type: 'png' }); console.log(outName, clicked?'(clic)':'(courant)'); }
  catch(e) { console.log(outName, 'ECART'); }
}

(async () => {
  const browser = await chromium.launch();
  // ===== WEB admin =====
  {
    const adm = await apiLogin('admin', 'Admin@ntl!2026');
    console.log('admin login API OK');
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const page = await ctx.newPage();
    await captureAuth(page, adm.accessToken, 'web-dashboard.png', 5000);
    for (const [lbl,out] of [['versement','web-versements'],['caisse','web-caisse'],['chauffeur','web-chauffeurs'],['Véhicule','web-vehicules'],['rapport','web-rapports'],['sauvegarde','web-sauvegardes'],['audit','web-audit']]) {
      await navClic(page, lbl, out);
    }
    await ctx.close();
  }
  // ===== MOBILE caissier =====
  {
    const csh = await apiLogin('caissier1', 'Caisse@ntl!2026');
    console.log('caissier login API OK');
    const ctx = await browser.newContext({
      viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true,
      userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 16_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/16.0 Mobile/15E148 Safari/604.1'
    });
    const page = await ctx.newPage();
    await captureAuth(page, csh.accessToken, 'mobile-dashboard.png', 5000);
    for (const [lbl,out] of [['versement','mobile-versements'],['caisse','mobile-caisse'],['historique','mobile-historique']]) {
      await navClic(page, lbl, out);
    }
    await ctx.close();
  }
  await browser.close();
  console.log('=== CAPTURES 7 TERMINÉES ===');
})().catch(e => { console.error('ERR', e.message); process.exit(1); });
