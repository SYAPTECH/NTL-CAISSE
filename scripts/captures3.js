const { chromium } = require('playwright');
const BASE = 'http://localhost:3000';
const OUT = '/home/user/ntl-caisse/captures';
const fs = require('fs');
if (!fs.existsSync(OUT)) fs.mkdirSync(OUT, { recursive: true });

async function login(page, user, pass) {
  await page.goto(BASE + '/', { waitUntil: 'domcontentloaded', timeout: 30000 });
  // Attendre le formulaire (avec retry)
  let ok = false;
  for (let i = 0; i < 3 && !ok; i++) {
    try {
      await page.waitForSelector('input[type="text"], input[type="password"]', { timeout: 15000 });
      ok = true;
    } catch(e) { await page.waitForTimeout(3000); }
  }
  if (!ok) throw new Error('formulaire login non trouvé');
  await page.fill('input[type="text"]', user);
  await page.fill('input[type="password"]', pass);
  await page.click('button[type="submit"]');
  await page.waitForTimeout(4000);
}

async function navEtCapture(page, label, outName) {
  // Clic sur un lien/bouton dont le texte contient `label`
  let clicked = false;
  try {
    clicked = await page.evaluate((lbl) => {
      const els = Array.from(document.querySelectorAll('a, button, [role="button"], li, nav a'));
      const el = els.find(e => { const t = e.textContent.trim().toLowerCase(); return t && t.includes(lbl.toLowerCase()); });
      if (el) { el.click(); return true; }
      return false;
    }, label);
  } catch(e) {}
  await page.waitForTimeout(3500);
  try {
    await page.screenshot({ path: OUT + '/' + outName, type: 'png' });
    console.log(outName, clicked ? '(clic '+label+')' : '(courant)');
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
    console.log('web-dashboard OK ->', page.url());
    for (const [lbl,out] of [['versement','web-versements'],['caisse','web-caisse'],['chauffeur','web-chauffeurs'],['véhicule','web-vehicules'],['rapport','web-rapports'],['sauvegarde','web-sauvegardes'],['audit','web-audit'],['objectif','web-objectifs']]) {
      await navEtCapture(page, lbl, out);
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
    console.log('mobile-dashboard OK ->', page.url());
    for (const [lbl,out] of [['versement','mobile-versements'],['caisse','mobile-caisse'],['historique','mobile-historique']]) {
      await navEtCapture(page, lbl, out);
    }
    await ctx.close();
  }
  await browser.close();
  console.log('=== CAPTURES 3 TERMINÉES ===');
})().catch(e => { console.error('ERR', e); process.exit(1); });
