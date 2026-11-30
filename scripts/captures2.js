const { chromium } = require('playwright');
const BASE = 'http://localhost:3000';
const OUT = '/home/user/ntl-caisse/captures';
const fs = require('fs');
if (!fs.existsSync(OUT)) fs.mkdirSync(OUT, { recursive: true });

async function login(page, user, pass) {
  await page.goto(BASE + '/', { waitUntil: 'networkidle', timeout: 30000 });
  await page.waitForTimeout(800);
  await page.fill('input[type="text"], input[type="email"], input[name="username"]', user, { timeout: 8000 }).catch(()=>{});
  await page.fill('input[type="password"]', pass, { timeout: 8000 }).catch(()=>{});
  await page.click('button[type="submit"], button', { timeout: 8000 }).catch(async()=>{ await page.keyboard.press('Enter'); });
  await page.waitForTimeout(2500);
}

// Cliquer sur un élément de menu dont le texte contient `label`, attendre le chargement, capturer.
async function captureParMenu(page, label, outName) {
  let clicked = false;
  try {
    clicked = await page.evaluate((lbl) => {
      const els = Array.from(document.querySelectorAll('a, button, [role="button"], li, span, div'));
      const el = els.find(e => e.children.length < 4 && e.textContent.trim().toLowerCase().includes(lbl.toLowerCase()));
      if (el) { el.click(); return true; }
      return false;
    }, label);
  } catch(e) {}
  await page.waitForTimeout(3000).catch(()=>{});
  try {
    await page.waitForLoadState('domcontentloaded', { timeout: 8000 }).catch(()=>{});
    await page.screenshot({ path: OUT + '/' + outName, type: 'png' });
    console.log(outName, 'OK', clicked ? '(clic)' : '(courant)');
  } catch(e) {
    console.log(outName, 'ECART', String(e.message).slice(0,40));
  }
}

(async () => {
  const browser = await chromium.launch();

  // ===== Web : sections admin =====
  {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const page = await ctx.newPage();
    await login(page, 'admin', 'Admin@ntl!2026');
    await page.screenshot({ path: OUT + '/web-dashboard.png', type: 'png' });
    console.log('web-dashboard OK');

    const sections = [
      ['versement', 'web-versements'],
      ['caisse', 'web-caisse'],
      ['chauffeur', 'web-chauffeurs'],
      ['véhicule', 'web-vehicules'],
      ['rapport', 'web-rapports'],
      ['sauvegarde', 'web-sauvegardes'],
      ['audit', 'web-audit'],
      ['objectif', 'web-objectifs'],
    ];
    for (const [lbl, out] of sections) {
      await captureParMenu(page, lbl, out);
    }
    await ctx.close();
  }

  // ===== Mobile : caissier =====
  {
    const ctx = await browser.newContext({
      viewport: { width: 390, height: 844 },
      isMobile: true, hasTouch: true,
      userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 16_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/16.0 Mobile/15E148 Safari/604.1'
    });
    const page = await ctx.newPage();
    await login(page, 'caissier1', 'Caisse@ntl!2026');
    await page.screenshot({ path: OUT + '/mobile-dashboard.png', type: 'png' });
    console.log('mobile-dashboard OK');
    const msections = [
      ['versement', 'mobile-versements'],
      ['caisse', 'mobile-caisse'],
      ['historique', 'mobile-historique'],
    ];
    for (const [lbl, out] of msections) {
      await captureParMenu(page, lbl, out);
    }
    await ctx.close();
  }

  await browser.close();
  console.log('=== CAPTURES 2 TERMINÉES ===');
})().catch(e => { console.error('ERR', e); process.exit(1); });
