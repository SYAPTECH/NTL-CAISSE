// Test responsive complet NTL GESTION CAISSE — token injection (fiable).
const { chromium } = require('playwright');
const http = require('http');
const BASE = 'http://localhost:3000';

const RES = [
  { name: 'PC-1440', w: 1440, h: 900 },
  { name: 'Laptop-1280', w: 1280, h: 800 },
  { name: 'Tablette-768-portrait', w: 768, h: 1024 },
  { name: 'Tablette-1024-paysage', w: 1024, h: 768 },
  { name: 'Android-390', w: 390, h: 844 },
  { name: 'Petit-360', w: 360, h: 640 },
  { name: 'iPhone-paysage-844x390', w: 844, h: 390 },
];

const PAGES = [
  { path: '/login', name: 'login', token: null },
  { path: '/', name: 'dashboard', token: 'admin' },
  { path: '/payments', name: 'payments', token: 'admin' },
  { path: '/drivers', name: 'drivers', token: 'admin' },
  { path: '/cash', name: 'cash', token: 'caissier1' },
  { path: '/reports', name: 'reports', token: 'admin' },
  { path: '/alerts', name: 'alerts', token: 'admin' },
  { path: '/admin/identifiants', name: 'identifiants', token: 'admin' },
  { path: '/admin/remplacements', name: 'remplacements', token: 'admin' },
  { path: '/admin/montants', name: 'montants', token: 'admin' },
];

const ACCOUNTS = {
  admin: { username: 'admin', password: 'Admin@ntl!2026' },
  caissier1: { username: 'caissier1', password: 'Caisse@ntl!2026' },
};

function apiLogin(acc) {
  return new Promise((resolve, reject) => {
    const body = JSON.stringify(acc);
    const req = http.request(BASE + '/api/auth/login', { method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(body) } }, res => {
      let d = ''; res.on('data', c => d += c);
      res.on('end', () => { try { resolve(JSON.parse(d)); } catch(e) { reject(e); } });
    });
    req.on('error', reject); req.write(body); req.end();
  });
}

const results = [];
const ok = (cond, name, detail = '') => {
  results.push({ ok: !!cond, name, detail });
  console.log((cond ? '  ✓' : '  ✗') + ' ' + name + (detail ? ' — ' + detail : ''));
};

(async () => {
  // Pré-connexion pour récupérer les tokens
  const tokens = {};
  for (const k of Object.keys(ACCOUNTS)) {
    tokens[k] = (await apiLogin(ACCOUNTS[k])).accessToken;
  }
  console.log('Tokens obtenus:', Object.keys(tokens).join(', '));

  const browser = await chromium.launch();
  console.log('\n=== TEST RESPONSIVE NTL GESTION CAISSE ===\n');

  for (const res of RES) {
    const isMobile = res.w < 768;
    console.log(`\n--- ${res.name} (${res.w}×${res.h}) ---`);
    const ctx = await browser.newContext({
      viewport: { width: res.w, height: res.h },
      isMobile, hasTouch: isMobile,
      userAgent: isMobile ? 'Mozilla/5.0 (iPhone; CPU iPhone OS 16_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Safari/604.1' : undefined,
    });
    const page = await ctx.newPage();
    for (const pg of PAGES) {
      try {
        if (pg.token) {
          await page.goto(BASE + '/login', { waitUntil: 'domcontentloaded', timeout: 20000 });
          await page.evaluate((t) => localStorage.setItem('ntl_access', t), tokens[pg.token]);
        }
        await page.goto(BASE + pg.path, { waitUntil: 'networkidle', timeout: 20000 });
        await page.waitForTimeout(1200);

        const si = await page.evaluate(() => {
          const b = document.body;
          return { overflowX: b.scrollWidth > b.clientWidth, sw: b.scrollWidth, cw: b.clientWidth };
        });
        ok(!si.overflowX, `[${res.name}] ${pg.name} — pas de défilement horizontal`,
          si.overflowX ? `sw ${si.sw} > cw ${si.cw}` : 'OK');

        const hasContent = await page.evaluate(() => document.querySelector('#root')?.children.length > 0);
        ok(hasContent, `[${res.name}] ${pg.name} — contenu rendu`, hasContent ? '' : '#root vide');
      } catch (e) {
        ok(false, `[${res.name}] ${pg.name} — erreur`, String(e.message).slice(0, 50));
      }
    }
    await ctx.close();
  }

  await browser.close();
  const pass = results.filter(r => r.ok).length;
  const fail = results.filter(r => !r.ok).length;
  console.log(`\n=== RÉSUMÉ RESPONSIVE ===\nVérifications : ${results.length}\nRéussis : ${pass}\nÉchoués : ${fail}`);
  if (fail > 0) { console.log('\nÉchecs :'); results.filter(r=>!r.ok).forEach(r=>console.log('  ✗ '+r.name+' — '+r.detail)); }
  process.exit(fail > 0 ? 1 : 0);
})().catch(e => { console.error('ERR', e.message); process.exit(1); });
