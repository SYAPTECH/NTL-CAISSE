const { chromium } = require('playwright');
(async () => {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const page = await ctx.newPage();
  await page.goto('http://localhost:3000/', { waitUntil: 'networkidle' });
  await page.waitForTimeout(2000);
  await page.fill('input[type="text"]', 'admin');
  await page.fill('input[type="password"]', 'Admin@ntl!2026');
  await page.click('button[type="submit"]');
  await page.waitForTimeout(4000);
  console.log('URL après login:', page.url());
  const links = await page.evaluate(() => {
    const out = [];
    document.querySelectorAll('a, button, [role="button"], nav li, nav a, [onclick]').forEach(e => {
      const t = e.textContent.trim();
      if (t && t.length < 50 && t.length > 0) out.push({ tag: e.tagName, href: e.getAttribute('href')||'', text: t.slice(0,35), cls: (e.className||'').toString().slice(0,40) });
    });
    return out;
  });
  console.log(JSON.stringify(links, null, 1));
  await browser.close();
})();
