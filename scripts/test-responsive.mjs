// Test responsive NTL GESTION CAISSE — iPhone / tablette / desktop.
// Vérifie : connexion, navigation sur pages clés, 0 erreur console/crash,
// icône œil (pas de singe), service worker accessible.
import { chromium } from 'playwright';

const BASE = 'http://localhost:3099';

const VIEWPORTS = [
  { name: 'IPHONE', width: 390, height: 844 },
  { name: 'TABLETTE', width: 768, height: 1024 },
  { name: 'DESKTOP', width: 1440, height: 900 },
];

const ROUTES = ['/dashboard', '/payments', '/reports', '/drivers', '/vehicles',
  '/units', '/users', '/roles', '/profile', '/audit'];

const browser = await chromium.launch();
let totalErrors = 0;

for (const vp of VIEWPORTS) {
  console.log(`\n========== VIEWPORT ${vp.name} (${vp.width}x${vp.height}) ==========`);
  const ctx = await browser.newContext({
    viewport: { width: vp.width, height: vp.height },
    isMobile: vp.name === 'IPHONE',
    hasTouch: vp.name === 'IPHONE',
  });
  const page = await ctx.newPage();
  const errors = [];
  page.on('console', m => { if (m.type() === 'error') errors.push(`[console.error] ${m.text()}`); });
  page.on('pageerror', e => { errors.push(`[PAGEERROR/crash] ${e.message}`); });

  // --- page de connexion + icône œil
  await page.goto(`${BASE}/login`, { waitUntil: 'networkidle' });
  await page.waitForTimeout(800);
  const html = await page.content();
  const hasEye = html.includes('👁️');
  const hasMonkey = html.includes('🙈');
  console.log(`  Icône mot de passe : œil=${hasEye} singe=${hasMonkey}`);
  if (hasMonkey) { errors.push('[UI] icône singe 🙈 encore présente'); totalErrors++; }

  // --- connexion admin
  await page.fill('input[autocomplete="username"]', 'admin');
  await page.fill('input[autocomplete="current-password"]', 'Admin@ntl!2026');
  await page.click('button.btn');
  await page.waitForTimeout(2200);

  // si réinitialisation obligatoire
  if (page.url().includes('/change-password')) {
    await page.fill('input[autocomplete="current-password"]', 'Admin@ntl!2026');
    await page.fill('input[autocomplete="new-password"]', 'NewPass@ntl!2026');
    const inputs = await page.$$('input[autocomplete="new-password"]');
    if (inputs.length >= 2) await inputs[1].fill('NewPass@ntl!2026');
    await page.click('button.btn');
    await page.waitForTimeout(1800);
  }

  // --- navigation sur les pages clés
  for (const route of ROUTES) {
    const before = errors.length;
    await page.goto(`${BASE}${route}`, { waitUntil: 'networkidle' });
    await page.waitForTimeout(1000);
    const newErrs = errors.slice(before);
    const status = newErrs.length === 0 ? 'OK' : `ERREURS(${newErrs.length})`;
    console.log(`  ${route.padEnd(12)} ${status}`);
    for (const e of newErrs) { console.log(`      ⚠ ${e}`); totalErrors++; }
  }

  // --- service worker accessible
  const swResp = await page.request.get(`${BASE}/sw.js`);
  console.log(`  sw.js : HTTP ${swResp.status()}`);
  if (swResp.status() !== 200) { errors.push('[SW] sw.js non accessible'); totalErrors++; }

  await ctx.close();
}

await browser.close();
console.log(`\n=== TOTAL ERREURS CRASH/CONSOLE/SW (multi-appareils) : ${totalErrors} ===`);
