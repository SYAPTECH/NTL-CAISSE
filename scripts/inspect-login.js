const { chromium } = require('playwright');
(async () => {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const page = await ctx.newPage();
  await page.goto('http://localhost:3000/', { waitUntil: 'networkidle' });
  await page.waitForTimeout(2000);
  console.log('URL:', page.url());
  const inputs = await page.evaluate(() => {
    return Array.from(document.querySelectorAll('input')).map(i => ({ type: i.type, name: i.name, id: i.id, placeholder: i.placeholder, cls: i.className.slice(0,40) }));
  });
  console.log('INPUTS:', JSON.stringify(inputs, null, 1));
  const buttons = await page.evaluate(() => {
    return Array.from(document.querySelectorAll('button, input[type=submit]')).map(b => ({ tag: b.tagName, type: b.type, text: b.textContent.trim().slice(0,30) }));
  });
  console.log('BUTTONS:', JSON.stringify(buttons, null, 1));
  await browser.close();
})();
