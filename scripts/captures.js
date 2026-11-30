const { chromium } = require('playwright');

const BASE = 'http://localhost:3000';
const OUT = '/home/user/ntl-caisse/captures';
const fs = require('fs');
if (!fs.existsSync(OUT)) fs.mkdirSync(OUT, { recursive: true });

(async () => {
  const browser = await chromium.launch();

  // ===== Web : login =====
  {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const page = await ctx.newPage();
    await page.goto(BASE + '/', { waitUntil: 'networkidle', timeout: 30000 });
    await page.waitForTimeout(1500);
    await page.screenshot({ path: OUT + '/web-login.png', fullPage: false });
    console.log('web-login OK');
    await ctx.close();
  }

  // ===== Web : login admin + dashboard =====
  {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const page = await ctx.newPage();
    await page.goto(BASE + '/', { waitUntil: 'networkidle', timeout: 30000 });
    await page.waitForTimeout(1000);
    // Saisie identifiants
    await page.fill('input[type="text"], input[type="email"], input[name="username"]', 'admin', { timeout: 8000 }).catch(()=>{});
    await page.fill('input[type="password"]', 'Admin@ntl!2026', { timeout: 8000 }).catch(()=>{});
    await page.click('button[type="submit"], button', { timeout: 8000 }).catch(async()=>{ await page.keyboard.press('Enter'); });
    await page.waitForTimeout(3000);
    await page.screenshot({ path: OUT + '/web-dashboard.png', fullPage: false });
    console.log('web-dashboard OK');
    await ctx.close();
  }

  // ===== Web : page versements =====
  {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const page = await ctx.newPage();
    await page.goto(BASE + '/', { waitUntil: 'networkidle', timeout: 30000 });
    await page.waitForTimeout(800);
    await page.fill('input[type="text"], input[type="email"], input[name="username"]', 'financier', { timeout: 8000 }).catch(()=>{});
    await page.fill('input[type="password"]', 'Financier@ntl!2026', { timeout: 8000 }).catch(()=>{});
    await page.click('button[type="submit"], button', { timeout: 8000 }).catch(async()=>{ await page.keyboard.press('Enter'); });
    await page.waitForTimeout(2500);
    // Essayer d'aller sur versements / payments
    for (const p of ['/payments', '/versements', '/cash', '/caisse']) {
      await page.goto(BASE + p, { waitUntil: 'networkidle', timeout: 15000 }).catch(()=>{});
      await page.waitForTimeout(1500);
      const url = page.url();
      await page.screenshot({ path: OUT + '/web-versements.png', fullPage: false });
      console.log('web-versements OK (url ' + url + ')');
      break;
    }
    await ctx.close();
  }

  // ===== Web : rapports =====
  {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const page = await ctx.newPage();
    await page.goto(BASE + '/', { waitUntil: 'networkidle', timeout: 30000 });
    await page.waitForTimeout(800);
    await page.fill('input[type="text"], input[type="email"], input[name="username"]', 'admin', { timeout: 8000 }).catch(()=>{});
    await page.fill('input[type="password"]', 'Admin@ntl!2026', { timeout: 8000 }).catch(()=>{});
    await page.click('button[type="submit"], button', { timeout: 8000 }).catch(async()=>{ await page.keyboard.press('Enter'); });
    await page.waitForTimeout(2500);
    for (const p of ['/reports', '/rapports', '/dashboard']) {
      await page.goto(BASE + p, { waitUntil: 'networkidle', timeout: 15000 }).catch(()=>{});
      await page.waitForTimeout(1500);
      await page.screenshot({ path: OUT + '/web-rapports.png', fullPage: false });
      console.log('web-rapports OK (url ' + page.url() + ')');
      break;
    }
    await ctx.close();
  }

  // ===== Mobile : login + dashboard =====
  {
    const ctx = await browser.newContext({
      viewport: { width: 390, height: 844 },
      isMobile: true,
      hasTouch: true,
      userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 16_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/16.0 Mobile/15E148 Safari/604.1'
    });
    const page = await ctx.newPage();
    await page.goto(BASE + '/', { waitUntil: 'networkidle', timeout: 30000 });
    await page.waitForTimeout(1500);
    await page.screenshot({ path: OUT + '/mobile-login.png', fullPage: false });
    console.log('mobile-login OK');
    // connexion
    await page.fill('input[type="text"], input[type="email"], input[name="username"]', 'caissier1', { timeout: 8000 }).catch(()=>{});
    await page.fill('input[type="password"]', 'Caisse@ntl!2026', { timeout: 8000 }).catch(()=>{});
    await page.click('button[type="submit"], button', { timeout: 8000 }).catch(async()=>{ await page.keyboard.press('Enter'); });
    await page.waitForTimeout(2500);
    await page.screenshot({ path: OUT + '/mobile-dashboard.png', fullPage: false });
    console.log('mobile-dashboard OK');
    await ctx.close();
  }

  await browser.close();
  console.log('=== CAPTURES TERMINÉES ===');
})().catch(e => { console.error('ERR', e); process.exit(1); });
