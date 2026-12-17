import test from 'node:test';
import assert from 'node:assert/strict';
import { gallery } from './browser.mjs';
test('shared kit copies complete data including 0 and false and expands JSON from the keyboard', async (t) => {
  const { page: p, errors } = await gallery(t);
  const json = p.locator('sberstack-json-block').first();
  assert.ok(await json.count());
  await p.evaluate(() => {
    window.copied = [];
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText: async (text) => copied.push(text) },
    });
  });
  const preview = json.locator('pre');
  const content = Array.from({ length: 20 }, (_, i) => 'line ' + i).join('\n');
  await json.evaluate((e, text) => (e.value = text), content);
  assert.equal((await preview.textContent()).split('\n').length, 14);
  const expand = json.getByRole('button', { name: /ещё 6/ });
  await expand.press('Enter');
  assert.equal(await preview.textContent(), content);
  for (const value of [content, 0, false]) {
    await json.evaluate((e, v) => (e.value = v), value);
    await json.getByRole('button', { name: /Копировать/ }).click();
  }
  assert.deepEqual(await p.evaluate(() => copied), [content, '0', 'false']);
  assert.deepEqual(errors, []);
});
test('toast replaces timer, announces an error as text, and clears on disconnect', async (t) => {
  const { page: p } = await gallery(t);
  await p.clock.install();
  const toast = p.locator('sberstack-toast').first();
  assert.ok(await toast.count());
  await toast.evaluate((el) => {
    el.show('done', 'success', 10);
    el.show('<img>', 'error', 1000);
  });
  await p.clock.fastForward(30);
  assert.equal(await toast.getByRole('alert').innerText(), '<img>');
  await toast.evaluate((el) => {
    const parent = el.parentNode;
    el.remove();
    parent.append(el);
  });
  assert.equal(await toast.getByRole('alert').count(), 0);
});
test('confirmation requires user input, Escape cancels and a changed target cannot be confirmed', async (t) => {
  const { page: p } = await gallery(t);
  const ask = p.locator('sberstack-confirm').first();
  assert.ok(await ask.count());
  await ask.evaluate((el) => {
    window.results = [];
    el.addEventListener('sberstack-confirm', (e) => results.push(e.detail.target));
  });
  await ask.getByRole('button').first().click();
  await p.keyboard.press('Escape');
  assert.equal(await ask.getByRole('dialog').count(), 0);
  await ask.getByRole('button').first().click();
  await ask.evaluate((el) => (el.target = 'Новый адресат'));
  assert.equal(await ask.getByRole('dialog').count(), 0);
  await ask.getByRole('button').first().click();
  await ask.getByRole('button', { name: 'Подтвердить' }).click();
  assert.deepEqual(await p.evaluate(() => results), ['Новый адресат']);
});
