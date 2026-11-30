const { chromium } = require('playwright');
const BASE = 'http://localhost:3000';
const OUT = '/home/user/ntl-caisse/captures';
const fs = require('fs');
if (!fs.existsSync(OUT)) fs.mkdirSync(OUT, { recursive: true });

async function login(page, user, pass) {
  for (let attempt = 1; attempt <= 4; attempt++) {
    await page.goto(BASE + '/login', { waitUntil: 'networkidle', timeout: 30000 });
    try {
      await page.waitForSelector('input[type="password"]', { state: 'visible', timeout: 20000 });
      await page.fill('input[type="text"]', user, { timeout: 15000 });
      await page.fill('input[type="password"]', pass, { timeout: 15000 });
      await page.click('button[type="submit"]', { timeout: 15000 });
      await page.waitForTimeout(4500);
      // Vérifier qu'on a bien quitté /login
      const u = page.url();
      if (!u.includes('/login')) return true;
    } catch(e) {}
    await page.waitForTimeout(3000);
  }
  throw new Error('login impossible pour ' + user);
}

async function navClic(page, label, outName) {
  let clicked = false;
  try { await page.click(`text=${label}`, { timeout: 5000 }); clicked = true; }
  catch(e) { try { await page.click(`a:has-text("${label}")`, { timeout: 4000 }); clicked = true; } catch(e2) {} }
  await page.waitForTimeout(3500);
  try { await page.screenshot({ path: OUT + '/' + outName, type: 'png' }); console.log(outName, clicked?'(clic)':'(courant)'); }
  catch(e) { console.log(outName, 'ECART'); }
}

(async () => {
  const browser = await chromium.launch();
  {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const page = await ctx.newPage();
    await login(page, 'admin', 'Admin@ntl!2026');
    await page.screenshot({ path: OUT + '/web-dashboard.png', type: 'png' });
    console.log('web-dashboard OK');
    for (const [lbl,out] of [['versement','web-versements'],['caisse','web-caisse'],['chauffeur','web-chauffeurs'],['Véhicule','web-vehicules'],['rapport','web-rapports'],['sauvegarde','web-sauvegardes'],['audit','web-audit']]) {
      await navClic(page, lbl, out);
    }
    await ctx.close();
  }
  {
    const ctx = await browser.newContext({
      viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true,
      userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 16_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/16.0 Mobile/15E148 Safari/604.1'
    });
    const page = await ctx.newPage();
    await login(page, 'caissier1', 'Caisse@ntl!2026');
    await page.screenshot({ path: OUT + '/mobile-dashboard.png', type: 'png' });
    console.log('mobile-dashboard OK');
    for (const [lbl,out] of [['versement','mobile-versements'],['caisse','mobile-caisse'],['historique','mobile-historique']]) {
      await navClic(page, lbl, out);
    }
    await ctx.close();
  }
  await browser.close();
  console.log('=== CAPTURES 5 TERMINÉES ===');
})().catch(e => { console.error('ERR', e.message); process.exit(1); });
