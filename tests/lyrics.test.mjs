import test from 'node:test';
import assert from 'node:assert/strict';
import { setup } from './card-fixture.mjs';

async function lyrics(t) {
  const page = await setup(t);
  await page.evaluate(() => {
    window.player = 'media_player.room';
    entity(
      player,
      'Комната',
      'cast',
      {
        media_content_id: '/api/zvuk/stream.mp3?demo=ticket',
        supported_features: 514,
        media_position: 1,
        media_duration: 120,
      },
      'paused',
    );
    ha.callWS = async (msg) => {
      calls.push(msg);
      if (msg.type !== 'zvuk/current') throw Error('unexpected command');
      const text = msg.fallback ? 'Внешняя строка' : 'Исходная строка';
      return {
        track_id: '13',
        source: msg.fallback ? 'LRCLIB' : 'Zvuk',
        lines: [
          {
            start: 0,
            text,
            timing: msg.estimated ? 'estimated' : 'line',
            words: msg.estimated ? [{ start: 0, end: 2, text }] : [],
          },
        ],
      };
    };
    window.card = add('lyrics', { entity: player });
  });
  await page.getByText('Исходная строка').waitFor();
  return page;
}

test('LRCLIB requires consent and estimated words have an independent label', async (t) => {
  const page = await lyrics(t);
  const base = { type: 'zvuk/current', player: 'media_player.room', lyrics: true };
  assert.deepEqual(await page.evaluate(() => calls), [base]);
  await page.getByText('Настройки караоке').click();
  const fallback = page.getByRole('checkbox', { name: /LRCLIB/ });
  const estimated = page.getByRole('checkbox', { name: /Приблизительно/ });
  assert.equal(await fallback.isChecked(), false);
  assert.equal(await estimated.isChecked(), false);
  await page.getByText(/название трека, исполнитель, альбом и длительность/).waitFor();
  await fallback.check();
  await page.getByText('Внешняя строка').waitFor();
  await page.getByText('Источник · LRCLIB').waitFor();
  await estimated.check();
  await page.getByText('Время слов приблизительное').waitFor();
  assert.equal(await page.locator('.lyra-active .lyra-s-cur').textContent(), 'Внешняя строка');
  await fallback.uncheck();
  await page.getByText('Исходная строка').waitFor();
  assert.equal(await page.getByText('Источник · LRCLIB').count(), 0);
  assert.deepEqual(await page.evaluate(() => calls), [
    base,
    { ...base, fallback: true },
    { ...base, fallback: true, estimated: true },
    { ...base, estimated: true },
  ]);
});

test('consent follows only this user across remounts and language changes', async (t) => {
  const page = await lyrics(t);
  await page.getByText('Настройки караоке').click();
  await page.getByRole('checkbox', { name: /LRCLIB/ }).check();
  await page.getByText('Внешняя строка').waitFor();
  await page.evaluate(() => {
    card.hass = { ...ha, user: { id: 'guest' }, language: 'en' };
  });
  await page.getByText('Исходная строка').waitFor();
  assert.equal(await page.evaluate(() => calls.at(-1).fallback), undefined);
  const label = page.getByText('Karaoke settings');
  await label.waitFor();
  if (!(await page.getByRole('checkbox', { name: /LRCLIB/ }).isVisible())) await label.click();
  assert.equal(await page.getByRole('checkbox', { name: /LRCLIB/ }).isChecked(), false);
  await page.getByRole('checkbox', { name: 'Estimate word timing' }).check();
  await page.getByText('Estimated word timing').waitFor();
  await page.evaluate(() => {
    card.remove();
    window.card = add('lyrics', { entity: player });
  });
  await page.getByText('Внешняя строка').waitFor();
  assert.deepEqual(await page.evaluate(() => calls.at(-1)), {
    type: 'zvuk/current',
    player: 'media_player.room',
    lyrics: true,
    fallback: true,
  });
  const persisted = await page.evaluate(() => JSON.stringify(localStorage));
  assert.doesNotMatch(persisted, /ticket|Внешняя|Исходная|media_player/);
});

test('revoking consent updates another open card and discards a late LRCLIB reply', async (t) => {
  const page = await lyrics(t);
  await page.evaluate(() => {
    window.second = add('lyrics', { entity: player });
    const original = ha.callWS;
    ha.callWS = async (msg) => {
      if (!msg.fallback) return original(msg);
      calls.push(msg);
      return new Promise((resolve) => (window.finish = resolve));
    };
  });
  const first = page.locator('sberstack-lyrics').first();
  await first.getByText('Настройки караоке').click();
  const consent = first.getByRole('checkbox', { name: /LRCLIB/ });
  await consent.check();
  await page.waitForFunction(() => calls.filter((c) => c.fallback).length === 2);
  await consent.uncheck();
  await page.waitForFunction(() => calls.length >= 6);
  await page.evaluate(() => finish({ track_id: '13', source: 'LRCLIB', lines: [{ text: 'Late' }] }));
  assert.equal(await page.getByText('Late').count(), 0);
  assert.equal(await page.getByText('Исходная строка').count(), 2);
});

test('native speakers use only the original lyrics endpoint, even with saved consent', async (t) => {
  const page = await lyrics(t);
  await page.getByText('Настройки караоке').click();
  await page.getByRole('checkbox', { name: /LRCLIB/ }).check();
  await page.getByText('Внешняя строка').waitFor();
  await page.evaluate(() => {
    card.remove();
    entity(
      'media_player.native',
      'Колонка',
      'sboom_ha',
      {
        media_content_id: '13',
        pair_id: 'pair',
      },
      'playing',
    );
    ha.callWS = async (msg) => {
      calls.push(msg);
      return { track_id: '13', lines: [{ text: 'Текст колонки' }] };
    };
    add('lyrics', { entity: 'media_player.native' });
  });
  await page.getByText('Текст колонки').waitFor();
  assert.equal(await page.getByText('Настройки караоке').count(), 0);
  assert.deepEqual(await page.evaluate(() => calls.at(-1)), {
    type: 'sboom/lyrics',
    pair_id: 'pair',
    track_id: '13',
  });
});
