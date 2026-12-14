// Run against a local preview. Intercept all telemetry and GitHub downloads.
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const apk = require('../downloads.json').android.url;
const origin = 'http://127.0.0.1:' + (process.env.PORT || 8899);
(async () => {
  const browser = await chromium.launch({channel:'chrome'});
  try {
    for (const [locale, prefix] of [['zh-CN','/'], ['en-US','/en/']]) {
      const context = await browser.newContext({locale});
      const page = await context.newPage();
      const views = [];
      let requests = 0;
      const metric = origin + prefix + 'android-click.html';
      await context.route('**/*', route => {
        const request = route.request();
        const url = request.url();
        if (url === apk) { requests++; return route.fulfill({status:204}); }
        if (url.includes('/cdn-cgi/rum')) {
          if (request.method() === 'POST') {
            const data = request.postDataJSON();
            if (data.eventType === 1) views.push(data.location);
          }
          return route.fulfill({status:204, headers:{'Access-Control-Allow-Origin':'*'}});
        }
        if (url === 'https://static.cloudflareinsights.com/beacon.min.js') {
          return process.env.CF_JS ? route.fulfill({path:process.env.CF_JS, contentType:'application/javascript',
            headers:{'Access-Control-Allow-Origin':'*'}}) : route.continue();
        }
        return url.startsWith(origin + '/') ? route.continue() : route.abort();
      });
      await page.goto(metric, {waitUntil:'networkidle'});
      assert.deepEqual(views, []);
      await page.goto(origin + prefix, {waitUntil:'networkidle'});
      const link = page.locator('a[data-apk-download]').first();
      assert.equal(await link.getAttribute('href'), apk);
      await link.click();
      await page.waitForLoadState('networkidle');
      await page.waitForTimeout(1200);
      assert.equal(requests, 1);
      assert.deepEqual(views, [origin + prefix, metric]);
      await page.route('**/android-click.html', r => r.abort());
      await link.press('Enter');
      await page.waitForTimeout(400);
      assert.equal(requests, 2);
      assert.equal(views.length, 2);
      console.log(locale, 'passed');
      await context.close();
    }
  } finally { await browser.close(); }
})();
