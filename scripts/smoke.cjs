'use strict';
// Optional, local-only integration tests. See CONTRIBUTING.md for Playwright setup.
const assert = require('node:assert/strict');
const { resolve } = require('node:path');
const { pathToFileURL } = require('node:url');
const { chromium } = require('playwright');

async function exercise(browser, file) {
  const page = await browser.newPage({ viewport:{ width:1260, height:820 } });
  const errors = [], external = [];
  page.setDefaultTimeout(5000);
  page.on('pageerror', error => errors.push(error.message));
  await page.route(/^https?:/, route => {
    external.push(route.request().url());
    return route.abort();
  });
  const url = pathToFileURL(resolve(__dirname,'..',file)).href;
  const click = selector => page.locator(selector).click();
  const value = selector => page.locator(selector).inputValue();
  const filter = async path => {
    await page.fill('#scope',path);
    await page.press('#scope','Enter');
  };
  const metrics = () => page.locator('#line-summary strong').allTextContents();
  const ready = () => page.waitForSelector('#line-summary:visible');
  try {
    await page.goto(url+'?mode=jsonl&lang=en#orders');
    await ready();
    assert.deepEqual(await metrics(),['8','9','3','1']);
    const sample = await value('#source');
    for (const [i,number] of ['9007199254740992','9007199254740993'].entries()) {
      await page.locator('.collision .origin').nth(i).click();
      assert.equal(await page.locator('#source').evaluate(el =>
        el.value.slice(el.selectionStart,el.selectionEnd)),number);
    }
    await click('#scope-presets button:has-text("$.id")');
    await ready();
    assert.deepEqual(await metrics(),['8','8','2','1']);
    await click('#quote');
    assert.equal(await value('#dialog-body textarea'),
      sample.replace(/"id":(9\d{15})/g,'"id":"$1"'));
    await click('#close');
    await click('#mode-inspect');
    await click('#scope-presets button:has-text("$.orders[*].id")');
    assert.equal(await page.locator('#list .finding').count(),1);
    assert.equal(await page.locator('#mirror .clash').count(),2);
    await click('#mode-diff');
    await filter('$.orders[*].id');
    assert.equal(await page.locator('#diff-count').textContent(),'1');
    assert.equal(await page.locator('#diff-first code').textContent(),'$.orders[1].id');
    await filter('$.missing');
    assert(await page.isDisabled('#diff-report'));
    assert.equal(await page.locator('#scope').getAttribute('aria-invalid'),'true');
    await click('#mode-inspect');
    assert.equal(await value('#scope'),'$.orders[*].id');
    await page.fill('#source','{"editing":1}');
    await click('#mode-jsonl');
    assert.equal(await value('#source'),sample);
    assert.equal(await value('#scope'),'$.id');
    await filter('$.secret[');
    await page.waitForSelector('#scope[aria-invalid=true]');
    assert(await page.isDisabled('#quote'));
    assert(!page.url().includes('secret'));
    await click('#scope-clear');
    const malformed = '{"id":1}\n\n{"id":}';
    await page.fill('#source',malformed);
    await page.waitForSelector('#list .message button');
    await click('#list .message button');
    assert.equal(await page.locator('#source').evaluate(el => el.selectionStart),malformed.lastIndexOf('}'));
    await page.fill('#source','{"id":42}');
    await page.waitForSelector('#list .success');
    await click('#samples');
    await click('#sample-menu button:first-child');
    await click('#dialog-body button:not(.primary)');
    assert.equal(await value('#source'),'{"id":42}');
    await click('#mode-inspect');
    assert.equal(await value('#source'),'{"editing":1}');
    await page.setInputFiles('#file',{
      name:'private.ndjson', mimeType:'text/plain',
      buffer:Buffer.from('{"id":9007199254740992}\r\n\r\n{"id":9007199254740993}')
    });
    await click('#dialog-body .primary');
    await ready();
    assert.deepEqual(await metrics(),['2','2','2','1']);
    assert(!page.url().includes('private'));
    await click('#mode-inspect');
    assert.equal(await value('#source'),'{"editing":1}');
    await page.goto(url+'?mode=jsonl&lang=zh#mixed');
    await ready();
    assert.equal((await metrics())[3],'1');
    await filter('$.order_id');
    await ready();
    assert.equal((await metrics())[3],'0');
    await click('#theme');
    await click('#lang');
    assert.equal(await value('#scope'),'$.order_id');
    for (const width of [320,375,680,900,1280]) {
      await page.setViewportSize({ width,height:750 });
      assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),file+' width '+width);
    }
    assert.deepEqual(external,[]);
    assert.deepEqual(errors,[]);
    console.log('Browser checks passed for '+file);
  } finally {
    await page.close();
  }
}

async function main() {
  const browser = await chromium.launch({executablePath:process.env.IDLENS_CHROMIUM || undefined});
  try {
    for (const file of ['docs/index.html','dist/ID-Lens.html','extension/panel.html']) {
      await exercise(browser,file);
    }
  } finally {
    await browser.close();
  }
}
main().catch(e => { console.error(e); process.exitCode = 1; });
