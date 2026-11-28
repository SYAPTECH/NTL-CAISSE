import { chromium } from 'playwright';
const BASE = 'http://localhost:3099';
const browser = await chromium.launch();
const page = await (await browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
await page.goto(`${BASE}/login`, { waitUntil: 'networkidle' });
await page.locator('input').first().fill('admin');
await page.locator('input[type="password"]').fill('Admin@ntl!2026');
await page.locator('button').last().click();
await page.waitForLoadState('networkidle');
await page.goto(`${BASE}/users`, { waitUntil: 'networkidle' });
const btns = await page.locator('button').allTextContents();
console.log('boutons sur /users :', JSON.stringify(btns));
await page.locator('button:has-text("Créer un compte")').click();
await page.waitForTimeout(600);
const modalCount = await page.locator('.modal').count();
console.log('modal ouvert :', modalCount);
if (modalCount) {
  const inputs = await page.locator('.modal input').count();
  console.log('inputs dans modal :', inputs);
  const labels = await page.locator('.modal .field span').allTextContents();
  console.log('labels :', JSON.stringify(labels));
}
await page.screenshot({ path: '/tmp/debug-users.png', fullPage: true });
await browser.close();
