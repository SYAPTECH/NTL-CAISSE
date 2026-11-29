// Captures des pages admin gestion identifiants/remplacements/montants.
const { chromium } = require('playwright');
const http = require('http');
const BASE = 'http://localhost:3000';
const RES = [
  { name: 'pc-identifiants', w: 1440, h: 900, path: '/admin/identifiants' },
  { name: 'pc-remplacements', w: 1440, h: 900, path: '/admin/remplacements' },
  { name: 'pc-montants', w: 1440, h: 900, path: '/admin/montants' },
  { name: 'mobile-identifiants', w: 390, h: 844, path: '/admin/identifiants' },
  { name: 'mobile-montants', w: 390, h: 844, path: '/admin/montants' },
  { name: 'tablette-remplacements', w: 768, h: 1024, path: '/admin/remplacements' },
];

function apiLogin() {
  return new Promise((resolve, reject) => {
    const body = JSON.stringify({ username: 'admin', password: 'Admin@ntl!2026' });
    const req = http.request(BASE + '/api/auth/login', { method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(body) } }, res => {
      let d = ''; res.on('data', c => d += c);
      res.on('end', () => { try { resolve(JSON.parse(d).accessToken); } catch(e) { reject(e); } });
    });
    req.on('error', reject); req.write(body); req.end();
  });
}

(async () => {
  const token = await apiLogin();
  const browser = await chromium.launch();
  for (const r of RES) {
    const isMobile = r.w < 768;
    const ctx = await browser.newContext({
      viewport: { width: r.w, height: r.h },
      isMobile, hasTouch: isMobile,
      userAgent: isMobile ? 'Mozilla/5.0 (iPhone; CPU iPhone OS 16_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Safari/604.1' : undefined,
    });
    const page = await ctx.newPage();
    await page.goto(BASE + '/login', { waitUntil: 'domcontentloaded' });
    await page.evaluate((t) => localStorage.setItem('ntl_access', t), token);
    await page.goto(BASE + r.path, { waitUntil: 'networkidle' });
    await page.waitForTimeout(1500);
    await page.screenshot({ path: `captures/admin/${r.name}.png`, fullPage: true });
    console.log('Capturé:', r.name);
    await ctx.close();
  }
  await browser.close();
  console.log('Captures terminées.');
})().catch(e => { console.error('ERR', e.message); process.exit(1); });
