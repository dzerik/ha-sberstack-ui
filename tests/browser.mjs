import { chromium } from 'playwright';
import { readFile } from 'node:fs/promises';

export async function gallery(t, { blank = false } = {}) {
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.route('**/*', async (route) => {
    const url = new URL(route.request().url());
    const path = url.pathname;
    if (blank && url.href === 'http://ui.test/') {
      return route.fulfill({ contentType: 'text/html', body: '<!doctype html><body></body>' });
    }
    if (
      url.origin !== 'http://ui.test' ||
      !/^\/(examples\/gallery\.html|custom_components\/sberstack_ui\/www\/(?:[\w/.-]+\.js|brands\/\w+\.png))$/.test(
        path,
      )
    )
      return route.abort();
    const body = await readFile('.' + path).catch(() => null);
    if (!body) return route.fulfill({ status: 404 });
    return route.fulfill({
      body,
      contentType: path.endsWith('.js')
        ? 'text/javascript'
        : path.endsWith('.png')
          ? 'image/png'
          : 'text/html',
    });
  });
  page.setDefaultTimeout(4000);
  await page.goto(blank ? 'http://ui.test/' : 'http://ui.test/examples/gallery.html');

  return { page, errors };
}
