import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { chromium } from 'playwright';
import { scan, assemble } from '../tools/registry.mjs';

test('registration scanner handles guards, multiline calls and helper functions without executing sources', () => {
  const source = `
// customElements.define('not-a-tag', Invalid)
throw Error('Do not execute');
if(!customElements.get("real-toast"))customElements.define(
 'real-toast', Toast
);
define('real-second',class {});
const row = html\`<real-toast><button>OK</button></real-toast>\`;
const cssText=css\`.card{color:var(--primary-color)}\`;
`;
  const file = scan(source);
  assert.deepEqual(
    file.tags.map((t) => t.name),
    ['real-toast', 'real-second'],
  );
  assert.equal(file.tags[0].line, 4);
  assert.deepEqual(file.uses, ['real-toast']);
  assert.deepEqual(file.controls, ['button']);
  assert.deepEqual(file.tokens, ['--primary-color']);
});

test('one project can provide several tags, uses span projects, generated cards are included exactly once', async () => {
  const data = await readFile('docs/ui-registry.data.js', 'utf8');
  const snapshot = JSON.parse(
    data
      .slice(data.indexOf('=') + 1)
      .trim()
      .replace(/;$/, ''),
  );
  assert.deepEqual(assemble(snapshot.files), snapshot);
  const tags = snapshot.files.flatMap((f) => f.tags.map((t) => t.name));
  assert.equal(new Set(tags).size, tags.length);
  assert.ok(tags.includes('sberhome-device-picker-field'));
  assert.ok(!tags.some((t) => t.includes('not-a-tag')));
  const cards = snapshot.files.find((f) => f.file.endsWith('/cards.js'));
  const { kinds } = await import('../custom_components/sberstack_ui/www/card-config.js');
  assert.deepEqual(
    cards.tags.map((t) => t.name).sort(),
    Object.keys(kinds)
      .map((k) => 'sberstack-' + k)
      .sort(),
  );
  assert.ok(snapshot.files.some((f) => f.project === 'card' && f.uses.includes('sboom-controls')));
  assert.equal(snapshot.projects.find((p) => p.id === 'zvuk').name, 'Zvuk');
  const groups = snapshot.groups.flatMap((g) => g.tags);
  assert.deepEqual(groups.sort(), tags.sort());
  assert.equal(
    snapshot.groups.find((g) => g.title === 'Уведомления').tags.filter((t) => !t.startsWith('sberstack'))
      .length,
    3,
  );
});

test('registry opens offline, filters by project and query, exposes source and empty state', async (t) => {
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 360, height: 720 } });
  const errors = [];
  page.on('pageerror', (err) => errors.push(err.message));
  await page.goto(pathToFileURL('docs/ui-registry.html').href);
  const filter = page.getByRole('searchbox');
  await filter.fill('toast');
  assert.equal(await page.locator('[data-tag]:visible').count(), 4);
  assert.equal(await page.locator('[data-tag="sberstack-toast"]:visible').count(), 1);
  await page.getByLabel('Проект', { exact: true }).selectOption('mqtt');
  assert.equal(await page.locator('[data-tag]:visible').count(), 1);
  await page.getByText('sber-toast', { exact: true }).click();
  await page
    .getByText(/sber-toast\.js:\d+/)
    .first()
    .waitFor();
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await page.getByLabel('Проект', { exact: true }).selectOption('zvuk');
  await page
    .getByText(/нет собственных/i)
    .first()
    .waitFor();
  await page.getByText('Сбросить', { exact: true }).click();
  assert.ok((await page.locator('[data-tag]:visible').count()) >= 90);
  assert.deepEqual(errors, []);
});
