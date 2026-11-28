import { chromium } from 'playwright';

const BASE = 'http://localhost:3099';
const ROUTES = ['/', '/alerts', '/drivers', '/vehicles', '/assignments', '/rest-days',
  '/units', '/users', '/roles', '/profile', '/targets', '/payments', '/cash', '/reports',
  '/settings', '/audit', '/backups'];

const browser = await chromium.launch();
let totalErrors = 0;

async function testUser(username, password, label) {
  const ctx = await browser.newContext();
  const page = await ctx.newPage();
  const errors = [];
  page.on('console', m => { if (m.type() === 'error') errors.push(`[console.error] ${m.text()}`); });
  page.on('pageerror', e => { errors.push(`[PAGEERROR/crash] ${e.message}`); });

  await page.goto(`${BASE}/login`, { waitUntil: 'networkidle' });
  await page.fill('input[autocomplete="username"]', username);
  await page.fill('input[autocomplete="current-password"]', password);
  await page.click('button.btn');
  await page.waitForTimeout(2500);

  const url = page.url();
  if (url.includes('/change-password')) {
    await page.fill('input[autocomplete="current-password"]', password);
    await page.fill('input[autocomplete="new-password"]', 'NewPass@ntl!2026');
    const inputs = await page.$$('input[autocomplete="new-password"]');
    if (inputs.length >= 2) await inputs[1].fill('NewPass@ntl!2026');
    await page.click('button.btn');
    await page.waitForTimeout(2000);
  }

  console.log(`\n=== TEST ${label} (${username}) ===`);
  for (const route of ROUTES) {
    const before = errors.length;
    await page.goto(`${BASE}${route}`, { waitUntil: 'networkidle' });
    await page.waitForTimeout(1200);
    const newErrs = errors.slice(before);
    const status = newErrs.length === 0 ? 'OK' : `ERREURS(${newErrs.length})`;
    console.log(`  ${route.padEnd(16)} ${status}`);
    for (const e of newErrs) { console.log(`      ⚠ ${e}`); totalErrors++; }
  }
  totalErrors += errors.length;
  await ctx.close();
}

await testUser('admin', 'Admin@ntl!2026', 'ADMIN');
await testUser('pdg', 'Pdg@ntl!2026', 'PDG');
await testUser('caissier1', 'Caisse@ntl!2026', 'CAISSIER');

await browser.close();
console.log(`\n=== TOTAL ERREURS CRASH/CONSOLE : ${totalErrors} ===`);
