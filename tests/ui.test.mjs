import test from 'node:test';
import assert from 'node:assert/strict';
import { gallery } from './browser.mjs';

test('independent controls and plain text', async (t) => {
  const { page, errors } = await gallery(t);
  await page.getByRole('searchbox').first().waitFor();
  await page.evaluate(() => {
    window.queries = [];
    document.addEventListener('sberstack-query', (e) => window.queries.push(e.detail.value));
    document.querySelector('sberstack-state').message = '<img src=x>';
  });
  const inputs = page.getByRole('searchbox');
  await inputs.first().fill('AC/DC');
  assert.equal(await inputs.nth(1).inputValue(), '');
  await page.evaluate(() => {
    document.querySelector('sberstack-search').value = '';
  });
  assert.deepEqual(await page.evaluate(() => window.queries), ['AC/DC']);
  assert.equal(await page.getByRole('alert').innerText(), '<img src=x>');
  assert.equal(await page.locator('sberstack-state img').count(), 0);
  assert.equal(await page.locator('img:not(.brand-icon)').count(), 0);
  assert.ok((await page.locator('.brand-icon').count()) > 0);
  await page.waitForFunction(() =>
    [...document.querySelectorAll('sberstack-nav')].every((nav) =>
      [...nav.shadowRoot.querySelectorAll('.brand-icon')].every((img) => img.naturalWidth > 0),
    ),
  );
  assert.equal(await page.locator('a[aria-current=page]').count(), 1);
  assert.deepEqual(errors, []);
});

test('status changes are accessible and gallery navigation stays local', async (t) => {
  const { page, errors } = await gallery(t);
  const links = page.getByRole('navigation').getByRole('link');
  await links.nth(1).click();
  assert.equal(await links.nth(1).getAttribute('aria-current'), 'page');
  assert.match(page.url(), /gallery\.html/);
  const status = page.locator('sberstack-state').first();
  await status.evaluate((el) => {
    el.kind = 'busy';
    el.message = 'Загрузка';
  });
  assert.equal(await status.getByRole('status').getAttribute('aria-busy'), 'true');
  await status.evaluate((el) => {
    el.kind = 'info';
  });
  assert.equal(await status.getByRole('status').getAttribute('aria-busy'), 'false');
  await page.getByRole('button', { name: 'Сменить тему' }).click();
  for (const width of [320, 360, 450, 1280]) {
    await page.setViewportSize({ width, height: 800 });
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  }
  assert.deepEqual(errors, []);
});
