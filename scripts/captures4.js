const { chromium } = require('playwright');
const BASE = 'http://localhost:3000';
const OUT = '/home/user/ntl-caisse/captures';
const fs = require('fs');
if (!fs.existsSync(OUT)) fs.mkdirSync(OUT, { recursive: true });

async function login(page, user, pass) {
  await page.goto(BASE + '/', { waitUntil: 'networkidle', timeout: 30000 });
  await page.waitForTimeout(1500);
  await page.fill('input[type="text"]', user, { timeout: 20000 });
  await page.fill('input[type="password"]', pass, { timeout: 20000 });
  await page.click('button[type="submit"]', { timeout: 20000 });
  await page.waitForTimeout(4000);
}

async function navClic(page, label, outName) {
  try {
    // Clic réel sur l'élément dont le texte contient le label
    await page.click(`text=${label}`, { timeout: 6000 });
  } catch(e) {
    try { await page.click(`a:has-text("${label}")`, { timeout: 4000 }); } catch(e2) {}
  }
  await page.waitForTimeout(3500);
  try {
    await page.screenshot({ path: OUT + '/' + outName, type: 'png' });
    console.log(outName, 'OK');
  } catch(e) { console.log(outName, 'ECART'); }
}

(async () => {
  const browser = await chromium.launch();
  // ===== WEB admin =====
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
  // ===== MOBILE caissier =====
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
  console.log('=== CAPTURES 4 TERMINÉES ===');
})().catch(e => { console.error('ERR', e.message); process.exit(1); });
